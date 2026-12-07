#!/usr/bin/env python3
"""Gold-standard benchmark for BriefReady.

Usage (from backend/):
    python -m eval.run_eval                         # offline rule-based analyzer (no key needed)
    python -m eval.run_eval --mode ai --delay 18    # real Groq paced for free-tier TPM limits
    python -m eval.run_eval --mode ai --repeat 3    # consistency check across runs
    python -m eval.run_eval --json out.json

Metrics (targets come from the Round 1 plan):
    missing-dimension recall   >= 85%
    false-confirmed rate       == 0%  (confirmed quote not verbatim, or containing a vague term)
Also reported: vague-term recall, deliverable recall, over-flag rate (informational),
question-count compliance (<= 6) and schema validity.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.config import load_settings  # noqa: E402
from app.pipeline import analyze_text, build_llm  # noqa: E402
from app.verifier import find_confirmed_violations  # noqa: E402

GOLD = Path(__file__).with_name("gold_set.json")


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", s.strip().lower())


def _serialize_violations(bad: Any) -> list[Any]:
    if not bad:
        return []
    out: list[Any] = []
    for item in bad:
        if isinstance(item, (str, int, float, bool)) or item is None:
            out.append(item)
        elif isinstance(item, dict):
            out.append({str(k): v for k, v in item.items()})
        elif isinstance(item, (tuple, list)):
            out.append(list(item))
        else:
            out.append(str(item))
    return out


def score_case(case: dict, out: dict) -> dict:
    text = case["text"]
    detected_missing = {m["dimension"] for m in out["missing"] if m.get("dimension")}
    exp_missing = set(case["expected_missing"])
    hit_missing = exp_missing & detected_missing
    unclear_terms = " | ".join(norm(u["term"]) + " " + norm(u["quote"]) for u in out["unclear"])
    vague_hits = [v for v in case["expected_vague"] if norm(v) in unclear_terms]
    confirmed_quotes = " | ".join(norm(c["quote"]) for c in out["confirmed"])
    deliv_hits = [d for d in case["expected_deliverables"] if norm(d) in confirmed_quotes]
    bad = _serialize_violations(find_confirmed_violations(out["confirmed"], text))
    return {
        "id": case["id"],
        "source": out["meta"]["source"],
        "fallback_reason": out["meta"].get("fallback_reason"),
        "missing_expected": len(exp_missing),
        "missing_hit": len(hit_missing),
        "missing_overflag": sorted(detected_missing - exp_missing),
        "missing_missed": sorted(exp_missing - detected_missing),
        "vague_expected": len(case["expected_vague"]),
        "vague_hit": len(vague_hits),
        "vague_missed": [v for v in case["expected_vague"] if v not in vague_hits],
        "deliv_expected": len(case["expected_deliverables"]),
        "deliv_hit": len(deliv_hits),
        "deliv_missed": [d for d in case["expected_deliverables"] if d not in deliv_hits],
        "confirmed_total": len(out["confirmed"]),
        "false_confirmed": bad,
        "questions": len(out["questions"]),
        "questions_ok": len(out["questions"]) <= 6,
        "dimensions_ok": len(out["dimensions"]) == 7,
    }


def pct(a: int, b: int) -> str:
    return "n/a" if b == 0 else f"{100 * a / b:.1f}%"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["fallback", "ai"], default="fallback")
    ap.add_argument("--repeat", type=int, default=1, help="runs per case (consistency check)")
    ap.add_argument("--delay", type=float, default=0.0, help="seconds to sleep between AI calls (avoids free-tier TPM limits)")
    ap.add_argument("--json", help="write per-case results to this path")
    ap.add_argument("-v", "--verbose", action="store_true")
    args = ap.parse_args()

    if args.repeat < 1:
        print("--repeat must be >= 1", file=sys.stderr)
        return 2

    settings = load_settings()
    llm = None
    if args.mode == "ai":
        if not settings.groq_api_key:
            print("GROQ_API_KEY is not set; cannot run --mode ai", file=sys.stderr)
            return 2
        if settings.force_fallback or not settings.ai_enabled:
            print("AI is disabled (check FORCE_FALLBACK); cannot run --mode ai", file=sys.stderr)
            return 2
        llm = build_llm(settings)

    cases = json.loads(GOLD.read_text(encoding="utf-8"))
    rows, unstable = [], []
    call_idx = 0
    for case in cases:
        signatures = set()
        for _ in range(args.repeat):
            if args.mode == "ai" and args.delay > 0 and call_idx > 0:
                time.sleep(args.delay)
            call_idx += 1
            out = analyze_text(case["text"], settings, llm)
            row = score_case(case, out)
            signatures.add(
                json.dumps(
                    [
                        sorted(m["dimension"] or "" for m in out["missing"]),
                        sorted(c["quote"] for c in out["confirmed"]),
                    ]
                )
            )
        rows.append(row)
        if len(signatures) > 1:
            unstable.append(case["id"])

    tot = lambda k: sum(r[k] for r in rows)  # noqa: E731
    fc = sum(len(r["false_confirmed"]) for r in rows)
    ai_used = sum(1 for r in rows if r["source"] == "ai")
    recall = tot("missing_hit") / max(1, tot("missing_expected"))

    print(f"BriefReady gold-set evaluation  mode={args.mode}  cases={len(rows)}  runs/case={args.repeat}")
    print("-" * 78)
    print(f"{'id':5} {'src':8} {'missing':>9} {'vague':>7} {'deliv':>7} {'false-conf':>10} {'Qs':>3}  notes")
    for r in rows:
        notes = []
        if r["fallback_reason"] and args.mode == "ai":
            notes.append(f"fb:{r['fallback_reason']}")
        if r["missing_missed"]:
            notes.append("missed:" + ",".join(r["missing_missed"]))
        if r["vague_missed"]:
            notes.append("vague-missed:" + ",".join(r["vague_missed"]))
        if r["deliv_missed"]:
            notes.append("deliv-missed:" + ",".join(r["deliv_missed"]))
        print(
            f"{r['id']:5} {r['source']:8} {r['missing_hit']:>4}/{r['missing_expected']:<4} "
            f"{r['vague_hit']:>3}/{r['vague_expected']:<3} {r['deliv_hit']:>3}/{r['deliv_expected']:<3} "
            f"{len(r['false_confirmed']):>10} {r['questions']:>3}  {'; '.join(notes)}"
        )
        if args.verbose and r["missing_overflag"]:
            print(f"      over-flagged: {', '.join(r['missing_overflag'])}")
    print("-" * 78)
    overflag = sum(len(r["missing_overflag"]) for r in rows)
    print(f"Missing-dimension recall : {pct(tot('missing_hit'), tot('missing_expected'))}   (target >= 85%)")
    print(f"False-confirmed claims   : {fc}  (target 0)")
    print(f"Vague-term recall        : {pct(tot('vague_hit'), tot('vague_expected'))}")
    print(f"Deliverable recall       : {pct(tot('deliv_hit'), tot('deliv_expected'))}")
    print(f"Over-flagged dimensions  : {overflag} (informational: flagged missing but annotator considered them settled/not applicable)")
    print(f"Question cap (<=6) ok    : {sum(r['questions_ok'] for r in rows)}/{len(rows)}")
    print(f"7-dimension audit present: {sum(r['dimensions_ok'] for r in rows)}/{len(rows)}")
    if args.mode == "ai":
        print(f"Served by AI (not fallback): {ai_used}/{len(rows)}")
    if args.repeat > 1:
        print(f"Unstable across runs     : {unstable or 'none'}")
    if args.json:
        Path(args.json).write_text(json.dumps(rows, indent=2), encoding="utf-8")

    ok = recall >= 0.85 and fc == 0 and all(r["questions_ok"] and r["dimensions_ok"] for r in rows)
    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())