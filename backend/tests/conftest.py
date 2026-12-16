"""Shared fixtures: every test gets its own SQLite file and a frozen clock."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import datetime, timezone
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.config import Settings
from app.dependencies import get_clock
from app.factory import create_app
from app.repository import SymptomRepository

FROZEN_NOW = datetime(2026, 12, 16, 12, 0, tzinfo=timezone.utc)


@pytest.fixture
def app(tmp_path: Path) -> Iterator[FastAPI]:
    application = create_app(Settings(database_url=f"sqlite:///{tmp_path / 'test.db'}"))
    application.dependency_overrides[get_clock] = lambda: FROZEN_NOW
    yield application
    application.state.engine.dispose()


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def session(app: FastAPI) -> Iterator[Session]:
    db = app.state.session_factory()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture
def repo(session: Session) -> SymptomRepository:
    return SymptomRepository(session)


def make_payload(**overrides: object) -> dict[str, object]:
    payload: dict[str, object] = {
        "patient_id": "patient-001",
        "description": "Dull headache",
        "severity": 4,
        "timestamp": "2026-12-15T09:00:00Z",
    }
    payload.update(overrides)
    return payload
