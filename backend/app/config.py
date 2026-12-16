"""Runtime configuration, read from environment variables.

Kept deliberately small: there are no secrets in this service (no auth, no
third-party integrations), so plain environment variables with safe defaults
are enough. See `.env.example` for the supported keys.
"""

from __future__ import annotations

import os
from dataclasses import dataclass

DEFAULT_DATABASE_URL = "sqlite:///./hurtbeat.db"
DEFAULT_CORS_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173"


def parse_origins(raw: str) -> tuple[str, ...]:
    return tuple(origin.strip() for origin in raw.split(",") if origin.strip())


@dataclass(frozen=True)
class Settings:
    database_url: str = DEFAULT_DATABASE_URL
    cors_origins: tuple[str, ...] = parse_origins(DEFAULT_CORS_ORIGINS)


def load_settings() -> Settings:
    return Settings(
        database_url=os.getenv("HURTBEAT_DATABASE_URL", DEFAULT_DATABASE_URL),
        cors_origins=parse_origins(os.getenv("HURTBEAT_CORS_ORIGINS", DEFAULT_CORS_ORIGINS)),
    )
