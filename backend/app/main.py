"""FastAPI app: stateless POST /analyze, GET /health."""
from __future__ import annotations

import logging
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

from . import __version__
from .config import Settings, load_settings
from .database import Database
from .pipeline import InputError, analyze_text, build_llm
from .ratelimit import SlidingWindowLimiter
from .routes import build_platform_router
from .schemas import AnalyzeRequest, AnalyzeResponse

log = logging.getLogger("briefready")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")  # Render / Vercel proxies set this
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def create_app(settings: Settings | None = None, llm: Any = None, db: Database | None = None) -> FastAPI:
    settings = settings or load_settings()
    llm = llm if llm is not None else build_llm(settings)
    db = db if db is not None else Database(settings.database_path, seed_demo=settings.seed_demo_data, settings=settings)
    limiter = SlidingWindowLimiter(settings.rate_limit_per_minute)

    app = FastAPI(
        title="BriefReady API",
        version=__version__,
        description="AI-powered Freelancer-Client Project Management & Collaboration Platform.",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.frontend_origins),
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization"],
        max_age=600,
    )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    def rate_limit(request: Request) -> None:
        ok, retry = limiter.check(client_ip(request))
        if not ok:
            raise HTTPException(
                status_code=429,
                detail="Too many requests. Please wait a moment.",
                headers={"Retry-After": str(retry)},
            )

    @app.get("/health")
    def health() -> dict[str, Any]:
        active_ai = bool(settings.ai_enabled and llm is not None)
        return {
            "status": "ok",
            "version": __version__,
            "ai_enabled": active_ai,
            "model": settings.groq_model if active_ai else None,
        }

    @app.post("/analyze", response_model=AnalyzeResponse, dependencies=[Depends(rate_limit)])
    def analyze(body: AnalyzeRequest) -> dict[str, Any]:
        # Sync endpoint -> runs in FastAPI's threadpool, so the blocking Groq call does not stall the loop.
        try:
            result = analyze_text(body.text, settings, llm)
        except InputError as e:
            raise HTTPException(status_code=422, detail=str(e)) from None
        m = result["meta"]
        # Privacy: log metadata only, never the client's message.
        log.info(
            "analyze source=%s reason=%s retries=%s chars=%s latency_ms=%s",
            m["source"],
            m["fallback_reason"],
            m["retries"],
            m["chars"],
            m["latency_ms"],
        )
        return result

    app.include_router(build_platform_router(db, settings, llm))

    return app


app = create_app()

