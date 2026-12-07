"""Tiny in-memory sliding-window rate limiter (per client IP).

It protects the Groq key from abuse. It keeps only timestamps, never content.
For multi-instance deployments put a shared limiter (Redis / the platform edge) in front.
"""
from __future__ import annotations

import time
from collections import defaultdict, deque
from threading import Lock


class SlidingWindowLimiter:
    def __init__(self, limit: int, window_seconds: int = 60, clock=time.monotonic):
        self.limit, self.window, self._clock = limit, window_seconds, clock
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def _cleanup_stale(self, now: float) -> None:
        if len(self._hits) <= 5000:
            return
        stale = [k for k, v in self._hits.items() if not v or now - v[-1] >= self.window]
        for k in stale:
            self._hits.pop(k, None)

    def check(self, key: str) -> tuple[bool, int]:
        """Return (allowed, retry_after_seconds)."""
        if self.limit <= 0:
            return True, 0
        now = self._clock()
        with self._lock:
            q = self._hits[key]
            while q and now - q[0] >= self.window:
                q.popleft()
            if len(q) >= self.limit:
                self._cleanup_stale(now)
                return False, max(1, int(self.window - (now - q[0])) + 1)
            q.append(now)
            self._cleanup_stale(now)
            return True, 0

        