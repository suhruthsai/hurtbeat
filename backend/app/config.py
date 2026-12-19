"""Runtime configuration, read from environment variables.

Kept deliberately small: plain environment variables with safe defaults. The
only secret is the optional xAI API key for AI summaries. It is read from the
environment, never logged, and hidden from `repr(settings)`. See `.env.example`
for the supported keys.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field

DEFAULT_DATABASE_URL = "sqlite:///./hurtbeat.db"
DEFAULT_CORS_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173"
DEFAULT_SUMMARY_MODEL = "grok-4.7"
DEFAULT_XAI_BASE_URL = "https://api.grok.com/v1"
DEFAULT_SUMMARY_TIMEOUT_SECONDS = 25.0


def parse_origins(raw: str) -> tuple[str, ...]:
    return tuple(origin.strip() for origin in raw.split(",") if origin.strip())


def _positive_float(raw: str | None, default: float) -> float:
    try:
        value = float(raw) if raw else default
    except ValueError:
        return default
    return value if value > 0 else default


@dataclass(frozen=True)
class Settings:
    database_url: str = DEFAULT_DATABASE_URL
    cors_origins: tuple[str, ...] = parse_origins(DEFAULT_CORS_ORIGINS)
    # AI summaries are off unless a key is set; the app works fully without it.
    xai_api_key: str | None = field(default=None, repr=False)
    summary_model: str = DEFAULT_SUMMARY_MODEL
    xai_base_url: str = DEFAULT_XAI_BASE_URL
    summary_timeout_seconds: float = DEFAULT_SUMMARY_TIMEOUT_SECONDS


def load_settings() -> Settings:
    return Settings(
        database_url=os.getenv("HURTBEAT_DATABASE_URL", DEFAULT_DATABASE_URL),
        cors_origins=parse_origins(os.getenv("HURTBEAT_CORS_ORIGINS", DEFAULT_CORS_ORIGINS)),
        xai_api_key=os.getenv("XAI_API_KEY", "").strip() or None,
        summary_model=os.getenv("HURTBEAT_SUMMARY_MODEL", "").strip() or DEFAULT_SUMMARY_MODEL,
        xai_base_url=os.getenv("HURTBEAT_XAI_BASE_URL", "").strip() or DEFAULT_XAI_BASE_URL,
        summary_timeout_seconds=_positive_float(
            os.getenv("HURTBEAT_SUMMARY_TIMEOUT_SECONDS"), DEFAULT_SUMMARY_TIMEOUT_SECONDS
        ),
    )
