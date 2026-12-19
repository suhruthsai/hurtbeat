"""Application factory: builds a fully wired FastAPI app for given settings."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.symptoms import router as symptoms_router
from app.config import Settings, load_settings
from app.database import create_db_engine, create_session_factory, init_db
from app.errors import register_error_handlers
from app.summary import GroqSummarizer


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()
    engine = create_db_engine(settings.database_url)
    init_db(engine)
    summarizer = (
        GroqSummarizer(
            api_key=settings.groq_api_key,
            model=settings.summary_model,
            base_url=settings.groq_base_url,
            timeout_seconds=settings.summary_timeout_seconds,
        )
        if settings.groq_api_key
        else None
    )

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        engine.dispose()  # close pooled connections on shutdown
        if summarizer is not None:
            summarizer.close()

    app = FastAPI(
        lifespan=lifespan,
        title="Hurtbeat API",
        version="0.1.0",
        description="Log patient-reported symptoms and summarise severity trends for clinicians.",
    )

    app.state.engine = engine
    app.state.session_factory = create_session_factory(engine)
    app.state.summarizer = summarizer

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "Idempotency-Key"],
        expose_headers=["Idempotent-Replayed"],
    )
    @app.middleware("http")
    async def security_headers(request: Request, call_next) -> Response:  # type: ignore[no-untyped-def]
        response: Response = await call_next(request)
        # Health data must never be cached by browsers or proxies.
        response.headers.setdefault("Cache-Control", "no-store")
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("X-Frame-Options", "DENY")
        return response

    register_error_handlers(app)
    app.include_router(symptoms_router)

    @app.get("/api/health", tags=["meta"], summary="Liveness check")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return app
