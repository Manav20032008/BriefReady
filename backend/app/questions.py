"""Builds the prioritised, max-6 client question list."""
from __future__ import annotations

from typing import Any

from .lexicon import DIMENSION_BY_ID, PRIORITY_RANK, VAGUE_CATEGORIES, vague_category


def _dim_question(dim_id: str) -> dict[str, str]:
    d = DIMENSION_BY_ID[dim_id]
    return {"question": d.question, "priority": d.priority, "_dim": dim_id}


def build_questions(
    missing_dims: list[str],
    unclear: list[dict[str, Any]],
    limit: int = 6,
) -> list[dict[str, str]]:
    """Rank by risk (high > medium > low), keep at most ``limit``.

    * Missing dimensions produce their canned question.
    * Unclear TIME/MONEY terms are folded into the deadline/budget question when
      that dimension is missing (no duplicate asks); otherwise they stand alone.
    * One question per vague *category*, so "clean, modern, minimal" asks once.
    """
    questions: list[dict[str, str]] = [_dim_question(d) for d in missing_dims]
    covered_by_dim = {"TIME": "deadline", "MONEY": "budget"}
    seen_categories: set[str] = set()
    for u in unclear:
        cat = u.get("_category") or vague_category(u["term"]) or "QUALITY"
        if cat in seen_categories:
            continue
        seen_categories.add(cat)
        if covered_by_dim.get(cat) in missing_dims:
            continue
        spec = VAGUE_CATEGORIES[cat]
        questions.append({
            "question": spec["question"].format(term=u["term"]),
            "priority": spec["priority"],
            "_dim": f"unclear:{cat}",
        })
    questions.sort(key=lambda q: PRIORITY_RANK[q["priority"]])  # stable: keeps source order
    return questions[:limit]


def strip_private(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [{k: v for k, v in it.items() if not k.startswith("_")} for it in items]


