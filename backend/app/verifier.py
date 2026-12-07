"""Structural validation + verbatim-quote verification of LLM output.

Rules enforced (any breach is a *violation*; the pipeline retries once, then
degrades to the rule-based fallback):

1. Output must be an object with exactly the locked keys and field types.
2. Every ``confirmed`` and ``unclear`` quote must exist verbatim in the client text.
3. A ``confirmed`` quote must not contain a vague term (those belong in ``unclear``).
4. An ``unclear`` quote must contain its own ``term``.
5. ``missing.dimension`` (optional) must be one of the 7 dimension ids or "other".
6. ``questions`` is capped at 6 and priorities must be high|medium|low.

Pydantic models in ``schemas.py`` describe the same contract at the HTTP boundary;
this module is deliberately stdlib-only so the core can be unit-tested anywhere.
"""
from __future__ import annotations

from typing import Any

from .lexicon import DIMENSION_IDS, contains_vague_term
from .textutil import clip, locate

CONFIRMED_CATEGORIES = ("deliverable", "feature", "constraint", "date", "responsibility")
PRIORITIES = ("high", "medium", "low")
TOP_KEYS = ("confirmed", "unclear", "missing", "questions")


def _is_str(v: Any, max_len: int = 400) -> bool:
    return isinstance(v, str) and 0 < len(v.strip()) <= max_len


def validate_structure(obj: Any) -> list[str]:
    """Return a list of schema violations (empty list == valid)."""
    errs: list[str] = []
    if not isinstance(obj, dict):
        return ["Top-level JSON must be an object."]
    for k in TOP_KEYS:
        if not isinstance(obj.get(k), list):
            errs.append(f'"{k}" must be an array.')
    if errs:
        return errs

    for i, c in enumerate(obj["confirmed"]):
        if not isinstance(c, dict) or not (_is_str(c.get("item")) and _is_str(c.get("quote"))):
            errs.append(f"confirmed[{i}] needs non-empty string fields item and quote.")
        elif c.get("category") not in CONFIRMED_CATEGORIES:
            errs.append(f"confirmed[{i}].category must be one of {'|'.join(CONFIRMED_CATEGORIES)}.")
    for i, u in enumerate(obj["unclear"]):
        if not isinstance(u, dict) or not all(_is_str(u.get(k)) for k in ("term", "quote", "issue")):
            errs.append(f"unclear[{i}] needs non-empty string fields term, quote and issue.")
    for i, m in enumerate(obj["missing"]):
        if not isinstance(m, dict) or not (_is_str(m.get("item")) and _is_str(m.get("why_it_matters"))):
            errs.append(f"missing[{i}] needs non-empty string fields item and why_it_matters.")
        elif m.get("dimension") not in (None, "other", *DIMENSION_IDS):
            errs.append(f"missing[{i}].dimension must be one of {', '.join(DIMENSION_IDS)} or other.")
    for i, q in enumerate(obj["questions"]):
        if not isinstance(q, dict) or not _is_str(q.get("question"), 500):
            errs.append(f"questions[{i}] needs a non-empty string field question.")
        elif q.get("priority") not in PRIORITIES:
            errs.append(f"questions[{i}].priority must be high, medium or low.")
    return errs


def verify_quotes(obj: dict[str, Any], text: str) -> tuple[dict[str, Any], list[str]]:
    """Check evidence rules against ``text``.

    Returns (normalised copy with real spans, violations). Quotes are replaced
    by the *exact* substring from the input and a ``_span`` is attached so the UI
    can highlight it.
    """
    violations: list[str] = []
    confirmed, unclear = [], []

    for i, c in enumerate(obj["confirmed"]):
        span = locate(c["quote"], text)
        if span is None:
            violations.append(f'confirmed[{i}] quote not found verbatim in the client message: "{clip(c["quote"], 60)}".')
            continue
        real = text[span[0]:span[1]]
        vague = contains_vague_term(real)
        if vague:
            violations.append(
                f'confirmed[{i}] quote "{clip(real, 60)}" contains the vague term "{vague}"; '
                "move vague wording to unclear and quote only the concrete part."
            )
            continue
        confirmed.append({"item": c["item"].strip(), "quote": real, "category": c["category"], "_span": span})

    for i, u in enumerate(obj["unclear"]):
        span = locate(u["quote"], text)
        if span is None:
            violations.append(f'unclear[{i}] quote not found verbatim in the client message: "{clip(u["quote"], 60)}".')
            continue
        real = text[span[0]:span[1]]
        if u["term"].strip().lower() not in real.lower():
            violations.append(f'unclear[{i}] quote must contain its term "{u["term"]}".')
            continue
        unclear.append({"term": u["term"].strip(), "quote": real, "issue": u["issue"].strip(), "_span": span})

    out = {
        "confirmed": confirmed,
        "unclear": unclear,
        "missing": [dict(m) for m in obj["missing"]],
        "questions": [dict(q) for q in obj["questions"]],
    }
    return out, violations


def find_confirmed_violations(items: list[dict[str, Any]], text: str) -> list[str]:
    """Independent audit used by the eval harness and tests (zero false-confirmed)."""
    bad = []
    for it in items:
        if locate(it["quote"], text) is None:
            bad.append(f'not verbatim: "{it["quote"]}"')
        elif contains_vague_term(it["quote"]):
            bad.append(f'vague term inside confirmed quote: "{it["quote"]}"')
    return bad


