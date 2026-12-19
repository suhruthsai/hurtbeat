"""Configuration, app wiring and small infrastructure pieces."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app.config import DEFAULT_DATABASE_URL, load_settings
from app.database import UTCDateTime
from app.dependencies import get_clock
from app.repository import DuplicateSymptomError, SymptomRepository


def test_health_endpoint(client: TestClient) -> None:
    assert client.get("/api/health").json() == {"status": "ok"}


def test_settings_default_values(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("HURTBEAT_DATABASE_URL", raising=False)
    monkeypatch.delenv("HURTBEAT_CORS_ORIGINS", raising=False)

    settings = load_settings(env_file=None)  # ignore any local backend/.env

    assert settings.database_url == DEFAULT_DATABASE_URL
    assert "http://localhost:5173" in settings.cors_origins


def test_settings_read_from_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("HURTBEAT_DATABASE_URL", "sqlite:///./other.db")
    monkeypatch.setenv("HURTBEAT_CORS_ORIGINS", " https://a.example , ,https://b.example ")

    settings = load_settings(env_file=None)  # ignore any local backend/.env

    assert settings.database_url == "sqlite:///./other.db"
    assert settings.cors_origins == ("https://a.example", "https://b.example")


def test_cors_allows_configured_frontend_origin(client: TestClient) -> None:
    response = client.options(
        "/api/symptoms",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"},
    )

    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_cors_rejects_unknown_origin(client: TestClient) -> None:
    response = client.get("/api/health", headers={"Origin": "https://evil.example"})

    assert "access-control-allow-origin" not in response.headers


def test_real_clock_is_timezone_aware_utc() -> None:
    now = get_clock()

    assert now.tzinfo is not None
    assert now.utcoffset() == timezone.utc.utcoffset(now)


def test_utc_datetime_type_passes_none_through() -> None:
    column_type = UTCDateTime()

    assert column_type.process_bind_param(None, dialect=None) is None  # type: ignore[arg-type]
    assert column_type.process_result_value(None, dialect=None) is None  # type: ignore[arg-type]


def test_non_duplicate_integrity_errors_are_not_reported_as_duplicates(repo: SymptomRepository) -> None:
    # A CHECK-constraint failure must surface as-is, not as a misleading 409.
    with pytest.raises(Exception) as exc_info:
        repo.add(patient_id="p1", description="x", severity=11, timestamp=datetime(2026, 12, 1, tzinfo=timezone.utc))

    assert not isinstance(exc_info.value, DuplicateSymptomError)


def test_security_headers_on_success_and_error_responses(client: TestClient) -> None:
    for response in (client.get("/api/health"), client.post("/api/symptoms", json={})):
        assert response.headers["cache-control"] == "no-store"
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["referrer-policy"] == "no-referrer"
        assert response.headers["x-frame-options"] == "DENY"
