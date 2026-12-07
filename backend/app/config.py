"""Runtime configuration, read from environment variables (see .env.example)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field

try:  # python-dotenv is optional at runtime (e.g. on Render env vars are injected)
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:  # pragma: no cover
    pass

DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile"


def _bool(name: str, default: bool = False) -> bool:
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except (TypeError, ValueError):
        return default


@dataclass(frozen=True)
class Settings:
    groq_api_key: str = ""
    # Model names change over time; keep this configurable (see HOWTORUN.md).
    groq_model: str = DEFAULT_GROQ_MODEL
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

    def __init__(
        self,
        groq_api_key: str = "",
        groq_model: str = DEFAULT_GROQ_MODEL,
        llm_timeout_seconds: int = 15,
        force_fallback: bool = False,
        min_input_chars: int = 8,
        max_input_chars: int = 6000,
        max_questions: int = 6,
        rate_limit_per_minute: int = 30,
        frontend_origins: tuple[str, ...] | None = None,
        database_path: str = "briefready.db",
        jwt_secret: str = "briefready-dev-secret-change-in-production",
        seed_demo_data: bool = True,
        strict_email_dns: bool = False,
        *,
        gemini_api_key: str = "",
        gemini_model: str = "",
    ) -> None:
        resolved_key = (groq_api_key or gemini_api_key or "").strip()
        resolved_model = (groq_model or gemini_model or DEFAULT_GROQ_MODEL).strip() or DEFAULT_GROQ_MODEL
        resolved_origins = (
            tuple(frontend_origins)
            if frontend_origins is not None
            else ("http://localhost:5173",)
        )

        object.__setattr__(self, "groq_api_key", resolved_key)
        object.__setattr__(self, "groq_model", resolved_model)
        object.__setattr__(self, "llm_timeout_seconds", llm_timeout_seconds)
        object.__setattr__(self, "force_fallback", force_fallback)
        object.__setattr__(self, "min_input_chars", min_input_chars)
        object.__setattr__(self, "max_input_chars", max_input_chars)
        object.__setattr__(self, "max_questions", max_questions)
        object.__setattr__(self, "rate_limit_per_minute", rate_limit_per_minute)
        object.__setattr__(self, "frontend_origins", resolved_origins)
        object.__setattr__(self, "database_path", database_path)
        object.__setattr__(self, "jwt_secret", jwt_secret)
        object.__setattr__(self, "seed_demo_data", seed_demo_data)
        object.__setattr__(self, "strict_email_dns", strict_email_dns)

    @property
    def ai_enabled(self) -> bool:
        return bool(self.groq_api_key) and not self.force_fallback


def load_settings() -> Settings:
    origins = tuple(
        o.strip()
        for o in os.getenv("FRONTEND_ORIGINS", "http://localhost:5173").split(",")
        if o.strip()
    )
    return Settings(
        groq_api_key=os.getenv("GROQ_API_KEY", "").strip(),
        groq_model=os.getenv("GROQ_MODEL", DEFAULT_GROQ_MODEL).strip() or DEFAULT_GROQ_MODEL,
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

