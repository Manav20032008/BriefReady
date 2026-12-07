"""Deterministic rule-based analyzer.

Used (a) whenever the LLM is unavailable / times out / violates the schema or the
verbatim-quote rule, and (b) *always* to audit the 7 dimensions so that the
checklist never depends on LLM behaviour.

Guarantee: every ``quote`` returned here is a real substring of the input text.
"""
from __future__ import annotations

import re
from typing import Any

from .lexicon import (
    BUDGET_PATTERNS,
    CONSTRAINT_PATTERNS,
    DATE_PATTERNS,
    DELIVERABLE_HEADS,
    DELIVERABLE_MODIFIERS,
    DIMENSIONS,
    FEATURE_PATTERNS,
    RESPONSIBILITY_PATTERN,
    TECH_PATTERN,
    VAGUE_CATEGORIES,
    VAGUE_RE,
    vague_category,
)
from .textutil import clip

# ---------------------------------------------------------------- deliverables
_HEADS_SORTED = sorted(set(DELIVERABLE_HEADS), key=len, reverse=True)
_HEAD_RE = re.compile(
    r"(?<![\w-])(?:" + "|".join(re.escape(h).replace(r"\ ", r"\s+") for h in _HEADS_SORTED) + r")(?![\w-])",
    re.IGNORECASE,
)
# phrase that may follow a deliverable: "for tracking orders and inventory"
_TAIL_START = re.compile(r"\s+(?:for|to|that|which|with|of|about)\s+", re.IGNORECASE)
_TAIL_STOP = re.compile(
    r"[,.;!?\n]|\s+(?:asap|by|before|within|until|so|but|also|because|as|looks?|should|must|and\s+(?:i|we|it)\b)\b",
    re.IGNORECASE,
)
_WORD_BEFORE = re.compile(r"([A-Za-z][\w-]*)\s+$")
_GENERIC_HEADS = {"app", "site", "store", "shop", "blog", "api", "video", "backend", "redesign", "portfolio"}


def _extend_left(text: str, start: int) -> int:
    """Pull in up to 2 preceding modifier words (never vague ones)."""
    for _ in range(2):
        m = _WORD_BEFORE.search(text[:start])
        if not m:
            break
        word = m.group(1)
        if word.lower() not in DELIVERABLE_MODIFIERS or VAGUE_RE.fullmatch(word):
            break
        start = m.start(1)
    return start


def _extend_right(text: str, end: int) -> int:
    m = _TAIL_START.match(text, end)
    if not m:
        return end
    tail_start = m.end()
    stop = _TAIL_STOP.search(text, tail_start)
    tail_end = stop.start() if stop else len(text)
    chunk = text[tail_start:tail_end]
    vm = VAGUE_RE.search(chunk)  # cut the phrase before any vague term
    if vm:
        tail_end = tail_start + vm.start()
    phrase = text[end:tail_end].rstrip()
    if len(phrase.split()) < 2:  # nothing meaningful after the preposition
        return end
    return end + len(phrase)


def _extract_deliverables(text: str) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    taken: list[tuple[int, int]] = []
    for m in _HEAD_RE.finditer(text):
        head = m.group(0).lower()
        s, e = m.start(), m.end()
        # skip generic heads that are part of an already-captured longer phrase
        if any(ts <= s and e <= te for ts, te in taken):
            continue
        s = _extend_left(text, s)
        e = _extend_right(text, e)
        if head in _GENERIC_HEADS and (e - s) == len(m.group(0)):
            # a bare "app"/"site" is only a deliverable if nothing richer exists
            if any(h in text.lower() for h in ("landing page", "website", "web app", "mobile app")):
                continue
        if any(not (e <= ts or s >= te) for ts, te in taken):
            continue
        taken.append((s, e))
        quote = text[s:e].strip()
        out.append({"item": quote[0].upper() + quote[1:], "quote": quote, "category": "deliverable", "_span": (s, e)})
    return out


# ----------------------------------------------------------- other confirmed
def _first(patterns, text: str):
    for p in patterns:
        m = p.search(text)
        if m:
            return m
    return None


def _extract_features(text: str) -> list[dict[str, Any]]:
    seen, out = set(), []
    for label, pat in FEATURE_PATTERNS:
        m = pat.search(text)
        if m and label not in seen:
            seen.add(label)
            out.append({"item": label, "quote": m.group(0), "category": "feature", "_span": m.span()})
    return out


def _extract_constraints(text: str) -> list[dict[str, Any]]:
    out = []
    for label, pat in CONSTRAINT_PATTERNS:
        m = pat.search(text)
        if m:
            out.append({"item": label, "quote": m.group(0), "category": "constraint", "_span": m.span()})
    tech = sorted({m.group(0).lower(): m for m in TECH_PATTERN.finditer(text)}.values(), key=lambda m: m.start())
    for m in tech:
        out.append({"item": f"Technology: {m.group(0)}", "quote": m.group(0), "category": "constraint", "_span": m.span()})
    bm = _first(BUDGET_PATTERNS, text)
    if bm:
        out.append({"item": "Budget", "quote": bm.group(0).strip(), "category": "constraint", "_span": bm.span()})
    return out


def _extract_dates(text: str) -> list[dict[str, Any]]:
    m = _first(DATE_PATTERNS, text)
    if not m:
        return []
    return [{"item": "Deadline", "quote": m.group(0).strip(), "category": "date", "_span": m.span()}]


def _extract_responsibilities(text: str) -> list[dict[str, Any]]:
    out = []
    for m in RESPONSIBILITY_PATTERN.finditer(text):
        quote = clip(m.group(0).strip(), 80)
        if quote and quote in text:
            out.append({"item": quote[0].upper() + quote[1:], "quote": quote, "category": "responsibility", "_span": m.span()})
    return out[:3]


# -------------------------------------------------------------------- unclear
def _extract_unclear(text: str) -> list[dict[str, Any]]:
    seen, out = set(), []
    for m in VAGUE_RE.finditer(text):
        term = m.group(0)
        key = re.sub(r"\s+", " ", term.lower())
        if key in seen:
            continue
        seen.add(key)
        cat = vague_category(term) or "QUALITY"
        out.append({
            "term": term,
            "quote": term,
            "issue": VAGUE_CATEGORIES[cat]["issue"],
            "_span": m.span(),
            "_category": cat,
        })
    return out


# ----------------------------------------------------------------- dimensions
def audit_dimensions(text: str) -> list[dict[str, Any]]:
    """Status for each of the 7 dimensions: covered (with evidence) or missing."""
    feature_hits = _extract_features(text)
    rows = []
    for d in DIMENSIONS:
        evidence = None
        if d.id == "features":
            if len(feature_hits) >= 2:
                evidence = ", ".join(h["quote"] for h in feature_hits[:4])
        else:
            m = _first(d.evidence, text)
            if m:
                evidence = m.group(0).strip()
        rows.append({
            "id": d.id,
            "label": d.label,
            "status": "covered" if evidence else "missing",
            "evidence": evidence,
            "why_it_matters": d.why_it_matters,
        })
    return rows


# ------------------------------------------------------------------ top level
def analyze(text: str) -> dict[str, Any]:
    """Run the full offline analysis. Output keys mirror the LLM schema."""
    confirmed = (
        _extract_deliverables(text)
        + _extract_features(text)
        + _extract_constraints(text)
        + _extract_dates(text)
        + _extract_responsibilities(text)
    )
    confirmed.sort(key=lambda c: c["_span"][0])
    unclear = _extract_unclear(text)
    dims = audit_dimensions(text)
    missing = [
        {"item": r["label"], "why_it_matters": r["why_it_matters"], "dimension": r["id"]}
        for r in dims
        if r["status"] == "missing"
    ]
    return {"confirmed": confirmed, "unclear": unclear, "missing": missing, "dimensions": dims}


