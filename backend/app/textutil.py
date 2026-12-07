"""Small text helpers shared by the analyzer, verifier and API layer."""
from __future__ import annotations

import re

_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_QUOTES = "'\u2019\u2018\u02bc"


def sanitize(text: str) -> str:
    """Normalise newlines, drop control characters, trim. Never alters wording."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = _CONTROL.sub("", text)
    return text.strip()


def quote_pattern(quote: str) -> re.Pattern[str] | None:
    """Regex matching ``quote`` verbatim, tolerant only of whitespace runs,
    letter case and straight/curly apostrophes. Returns None for empty quotes."""
    tokens = quote.split()
    if not tokens:
        return None
    cls = f"[{_QUOTES}]"
    parts = ["".join(cls if ch in _QUOTES else re.escape(ch) for ch in tok) for tok in tokens]
    return re.compile(r"\s+".join(parts), re.IGNORECASE)


def locate(quote: str, text: str) -> tuple[int, int] | None:
    """Find ``quote`` inside ``text``; return (start, end) of the real span."""
    pat = quote_pattern(quote)
    if pat is None:
        return None
    m = pat.search(text)
    return (m.start(), m.end()) if m else None


def clip(s: str, n: int) -> str:
    s = s.strip()
    return s if len(s) <= n else s[: n - 1].rstrip() + "\u2026"


