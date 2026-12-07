"""Orchestration: LLM (structured JSON) -> validate -> verify quotes -> retry once -> fallback.

Stateless: nothing is stored or logged about the client message.
"""
from __future__ import annotations

import time
from typing import Any

from . import fallback
from .config import Settings
from .lexicon import DIMENSION_BY_ID, DIMENSION_IDS, PRIORITY_RANK
from .llm import GroqClient, LLMClient, LLMError
from .prompts import user_prompt
from .questions import build_questions, strip_private
from .textutil import sanitize
from .verifier import validate_structure, verify_quotes

MAX_ATTEMPTS = 2  # first try + exactly one retry on schema/quote violations


class InputError(ValueError):
    """Raised for unusable input (too short / too long)."""


def check_input(text: str, settings: Settings) -> str:
    cleaned = sanitize(text)
    if len(cleaned) < settings.min_input_chars:
        raise InputError(f"Paste at least {settings.min_input_chars} characters of the client's message.")
    if len(cleaned) > settings.max_input_chars:
        raise InputError(f"Message is too long ({len(cleaned)} chars). The limit is {settings.max_input_chars}.")
    return cleaned


def build_llm(settings: Settings) -> LLMClient | None:
    if not settings.ai_enabled:
        return None
    return GroqClient(settings.groq_api_key, settings.groq_model, settings.llm_timeout_seconds)


# ------------------------------------------------------------------ merging
def _merge_unclear(ai_unclear: list[dict[str, Any]], det_unclear: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Union by term; the rule lexicon guarantees vague-word recall."""
    seen = {u["term"].strip().lower() for u in ai_unclear}
    merged = list(ai_unclear)
    for u in det_unclear:
        if u["term"].strip().lower() not in seen:
            seen.add(u["term"].strip().lower())
            merged.append(u)
    merged.sort(key=lambda u: u["_span"][0] if u.get("_span") else 10**9)
    return merged


def _merge_dimensions(det_rows: list[dict[str, Any]], ai_missing_dims: set[str]) -> list[dict[str, Any]]:
    """The deterministic audit is authoritative for "missing". If it found evidence but
    the model says the dimension is unsettled, mark it "unclear" so the freelancer checks."""
    rows = []
    for r in det_rows:
        r = dict(r)
        if r["status"] == "covered" and r["id"] in ai_missing_dims:
            r["status"] = "unclear"
        rows.append(r)
    return rows


def _merge_missing(ai_missing: list[dict[str, Any]], dims: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out, have = [], set()
    for m in ai_missing:
        dim = m.get("dimension")
        if dim in DIMENSION_IDS:
            if dim in have:
                continue
            have.add(dim)
        out.append({"item": m["item"], "why_it_matters": m["why_it_matters"], "dimension": dim})
    for r in dims:
        if r["status"] == "missing" and r["id"] not in have:
            have.add(r["id"])
            out.append({"item": r["label"], "why_it_matters": r["why_it_matters"], "dimension": r["id"]})
    order = {d: i for i, d in enumerate(DIMENSION_IDS)}
    out.sort(key=lambda m: order.get(m.get("dimension"), 99))
    return out


def _merge_questions(ai_qs: list[dict[str, Any]], missing_dims: list[str], unclear: list[dict[str, Any]], limit: int) -> list[dict[str, str]]:
    qs, seen = [], set()
    for q in ai_qs:
        key = q["question"].strip().lower()
        if key not in seen:
            seen.add(key)
            qs.append({"question": q["question"].strip(), "priority": q["priority"]})
    qs.sort(key=lambda q: PRIORITY_RANK[q["priority"]])
    # make sure every missing HIGH-priority dimension is actually asked about
    for dim_id in missing_dims:
        d = DIMENSION_BY_ID[dim_id]
        if d.priority != "high":
            continue
        if any(d.question_hint.search(q["question"]) for q in qs):
            continue
        qs.append({"question": d.question, "priority": d.priority})
        qs.sort(key=lambda q: PRIORITY_RANK[q["priority"]])
    if not qs:  # model returned nothing useful
        return [{k: v for k, v in q.items() if not k.startswith("_")} for q in build_questions(missing_dims, unclear, limit)]
    return qs[:limit]


# ----------------------------------------------------------------- finishing
def _finish(
    *,
    source: str,
    text: str,
    confirmed: list[dict[str, Any]],
    unclear: list[dict[str, Any]],
    missing: list[dict[str, Any]],
    dims: list[dict[str, Any]],
    questions: list[dict[str, Any]],
    meta: dict[str, Any],
    started: float,
) -> dict[str, Any]:
    def with_span(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
        out = []
        for it in items:
            span = it.get("_span")
            clean = {k: v for k, v in it.items() if not k.startswith("_")}
            clean["span"] = list(span) if span else None
            out.append(clean)
        return out

    meta.update(source=source, latency_ms=int((time.perf_counter() - started) * 1000), chars=len(text))
    return {
        "confirmed": with_span(confirmed),
        "unclear": with_span(unclear),
        "missing": missing,
        "questions": strip_private(questions),
        "dimensions": dims,
        "meta": meta,
    }


def _fallback_result(text: str, settings: Settings, reason: str, retries: int, warnings: list[str], started: float) -> dict[str, Any]:
    fb = fallback.analyze(text)
    dims = fb["dimensions"]
    missing_ids = [m["dimension"] for m in fb["missing"]]
    questions = build_questions(missing_ids, fb["unclear"], settings.max_questions)
    meta = {"model": None, "retries": retries, "fallback_reason": reason, "warnings": warnings}
    return _finish(
        source="fallback", text=text, confirmed=fb["confirmed"], unclear=fb["unclear"],
        missing=fb["missing"], dims=dims, questions=questions, meta=meta, started=started,
    )


# ---------------------------------------------------------------------- main
def analyze_text(text: str, settings: Settings, llm: LLMClient | None = None) -> dict[str, Any]:
    started = time.perf_counter()
    text = check_input(text, settings)

    if llm is None:
        reason = "forced" if settings.force_fallback else "no_api_key"
        return _fallback_result(text, settings, reason, 0, [], started)

    violations: list[str] = []
    warnings: list[str] = []
    for attempt in range(MAX_ATTEMPTS):
        try:
            raw = llm.generate(user_prompt(text, violations or None))
        except LLMError as e:  # transport problems: do not burn latency on a retry
            return _fallback_result(text, settings, e.kind, attempt, warnings, started)
        except Exception:  # defensive: never let a provider bug become a 500
            return _fallback_result(text, settings, "unexpected_llm_error", attempt, warnings, started)

        violations = validate_structure(raw)
        if not violations:
            verified, violations = verify_quotes(raw, text)
            if not violations:
                fb = fallback.analyze(text)
                ai_missing_dims = {m.get("dimension") for m in verified["missing"] if m.get("dimension") in DIMENSION_IDS}
                dims = _merge_dimensions(fb["dimensions"], ai_missing_dims)
                missing = _merge_missing(verified["missing"], dims)
                missing_ids = [m["dimension"] for m in missing if m["dimension"] in DIMENSION_IDS]
                unclear = _merge_unclear(verified["unclear"], fb["unclear"])
                questions = _merge_questions(verified["questions"], missing_ids, unclear, settings.max_questions)
                meta = {"model": settings.groq_model, "retries": attempt, "fallback_reason": None, "warnings": warnings}
                return _finish(
                    source="ai", text=text, confirmed=verified["confirmed"], unclear=unclear,
                    missing=missing, dims=dims, questions=questions, meta=meta, started=started,
                )
        warnings.append(f"attempt {attempt + 1} rejected: {len(violations)} violation(s)")

    reason = "schema_invalid" if any("must" in v or "needs" in v for v in violations) else "quote_violation"
    return _fallback_result(text, settings, reason, MAX_ATTEMPTS - 1, warnings, started)

