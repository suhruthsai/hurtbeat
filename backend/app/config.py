"""Runtime configuration, read from environment variables.

Kept deliberately small: plain environment variables with safe defaults. The
only secret is the optional Groq API key for AI summaries. It can live in
`backend/.env` (git-ignored) or the shell environment, is never logged, and is
hidden from `repr(settings)`. See `.env.example` for the supported keys.
"""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

DEFAULT_DATABASE_URL = "sqlite:///./hurtbeat.db"
DEFAULT_CORS_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173"
DEFAULT_SUMMARY_MODEL = "openai/gpt-oss-120b"
DEFAULT_GROQ_BASE_URL = "https://api.groq.com/openai/v1"
DEFAULT_SUMMARY_TIMEOUT_SECONDS = 25.0
# backend/.env, next to requirements.txt; never committed (see .gitignore).
DEFAULT_ENV_FILE = Path(__file__).resolve().parents[1] / ".env"


def parse_origins(raw: str) -> tuple[str, ...]:
    return tuple(origin.strip() for origin in raw.split(",") if origin.strip())


def _positive_float(raw: str | None, default: float) -> float:
    try:
        value = float(raw) if raw else default
    except ValueError:
        return default
    return value if value > 0 else default


def read_env_file(path: Path) -> dict[str, str]:
    """`KEY=value` lines from a .env file. Comments, blanks and junk lines are skipped."""
    if not path.is_file():
        return {}
    values: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.removeprefix("export ").strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        if key:
            values[key] = value
    return values


@dataclass(frozen=True)
class Settings:
    database_url: str = DEFAULT_DATABASE_URL
    cors_origins: tuple[str, ...] = parse_origins(DEFAULT_CORS_ORIGINS)
    # AI summaries are off unless a key is set; the app works fully without it.
    groq_api_key: str | None = field(default=None, repr=False)
    summary_model: str = DEFAULT_SUMMARY_MODEL
    groq_base_url: str = DEFAULT_GROQ_BASE_URL
    summary_timeout_seconds: float = DEFAULT_SUMMARY_TIMEOUT_SECONDS


def load_settings(env_file: Path | None = DEFAULT_ENV_FILE, environ: Mapping[str, str] | None = None) -> Settings:
    """Settings from the environment, with `.env` filling in anything not already set."""
    env = {**(read_env_file(env_file) if env_file else {}), **(os.environ if environ is None else environ)}

    def get(name: str) -> str:
        return env.get(name, "").strip()

    return Settings(
        database_url=get("HURTBEAT_DATABASE_URL") or DEFAULT_DATABASE_URL,
        cors_origins=parse_origins(get("HURTBEAT_CORS_ORIGINS") or DEFAULT_CORS_ORIGINS),
        groq_api_key=get("GROQ_API_KEY") or None,
        summary_model=get("HURTBEAT_SUMMARY_MODEL") or DEFAULT_SUMMARY_MODEL,
        groq_base_url=get("HURTBEAT_GROQ_BASE_URL") or DEFAULT_GROQ_BASE_URL,
        summary_timeout_seconds=_positive_float(get("HURTBEAT_SUMMARY_TIMEOUT_SECONDS"), DEFAULT_SUMMARY_TIMEOUT_SECONDS),
    )
