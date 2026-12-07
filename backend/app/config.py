"""Runtime configuration, read from environment variables (see .env.example)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field

try:  # python-dotenv is optional at runtime (e.g. on Render env vars are injected)
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:  # pragma: no cover
    pass


def _bool(name: str, default: bool = False) -> bool:
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except (TypeError, ValueError):
        return default


@dataclass(frozen=True)
class Settings:
    gemini_api_key: str = ""
    # Model names change over time; keep this configurable (see HOWTORUN.md).
    gemini_model: str = "gemini-2.5-flash"
    llm_timeout_seconds: int = 15
    force_fallback: bool = False  # skip the LLM entirely (demo / failure-injection)
    min_input_chars: int = 8
    max_input_chars: int = 6000
    max_questions: int = 6
    rate_limit_per_minute: int = 30
    frontend_origins: tuple[str, ...] = field(default_factory=lambda: ("http://localhost:5173",))
    database_path: str = "briefready.db"
    jwt_secret: str = "briefready-dev-secret-change-in-production"
    seed_demo_data: bool = True
    strict_email_dns: bool = False

    @property
    def ai_enabled(self) -> bool:
        return bool(self.gemini_api_key) and not self.force_fallback


def load_settings() -> Settings:
    origins = tuple(
        o.strip()
        for o in os.getenv("FRONTEND_ORIGINS", "http://localhost:5173").split(",")
        if o.strip()
    )
    return Settings(
        gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
        gemini_model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip(),
        llm_timeout_seconds=_int("LLM_TIMEOUT_SECONDS", 15),
        force_fallback=_bool("FORCE_FALLBACK", False),
        min_input_chars=_int("MIN_INPUT_CHARS", 8),
        max_input_chars=_int("MAX_INPUT_CHARS", 6000),
        max_questions=6,  # locked by the product spec
        rate_limit_per_minute=_int("RATE_LIMIT_PER_MINUTE", 30),
        frontend_origins=origins or ("http://localhost:5173",),
        database_path=os.getenv("DATABASE_PATH", "briefready.db").strip() or "briefready.db",
        jwt_secret=os.getenv("JWT_SECRET", "briefready-dev-secret-change-in-production").strip(),
        seed_demo_data=_bool("SEED_DEMO_DATA", True),
        strict_email_dns=_bool("STRICT_EMAIL_DNS", False),
    )
