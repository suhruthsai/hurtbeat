"""Runtime configuration, read from environment variables.

Kept deliberately small: there are no secrets in this service (no auth, no
third-party integrations), so plain environment variables with safe defaults
are enough. See `.env.example` for the supported keys.
"""

from __future__ import annotations

import os
from dataclasses import dataclass

DEFAULT_DATABASE_URL = "sqlite:///./healthtrack.db"
DEFAULT_CORS_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173"


@dataclass(frozen=True)
class Settings:
    database_url: str = DEFAULT_DATABASE_URL
    cors_origins: tuple[str, ...] = ()


def load_settings() -> Settings:
    raw_origins = os.getenv("HEALTHTRACK_CORS_ORIGINS", DEFAULT_CORS_ORIGINS)
    return Settings(
        database_url=os.getenv("HEALTHTRACK_DATABASE_URL", DEFAULT_DATABASE_URL),
        cors_origins=tuple(o.strip() for o in raw_origins.split(",") if o.strip()),
    )
