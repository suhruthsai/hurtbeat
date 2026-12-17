"""Optional body area: validation, storage, insights and the schema migration."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import create_session_factory, init_db
from app.insights import body_area_frequency
from app.models import BODY_AREAS, SymptomLog
from app.repository import SymptomRepository
from tests.conftest import FROZEN_NOW, make_payload


@pytest.mark.parametrize("area", BODY_AREAS)
def test_every_listed_area_is_accepted(client: TestClient, area: str) -> None:
    response = client.post("/api/symptoms", json=make_payload(body_area=area))

    assert response.status_code == 201
    assert response.json()["data"]["body_area"] == area


def test_body_area_is_optional(client: TestClient) -> None:
    response = client.post("/api/symptoms", json=make_payload())

    assert response.status_code == 201
    assert response.json()["data"]["body_area"] is None


@pytest.mark.parametrize("area", ["elbow", "HEAD", "", 3])
def test_unknown_area_is_rejected_with_friendly_message(client: TestClient, area: object) -> None:
    response = client.post("/api/symptoms", json=make_payload(body_area=area))

    assert response.status_code == 422
    details = response.json()["error"]["details"]
    assert {"field": "body_area", "message": "Choose a body area from the map, or leave it empty."} in details


def test_body_area_is_returned_when_listing(client: TestClient) -> None:
    client.post("/api/symptoms", json=make_payload(body_area="lower_back"))

    assert client.get("/api/patients/patient-001/symptoms").json()["data"][0]["body_area"] == "lower_back"


def test_database_rejects_unknown_area_even_without_api(session: Session) -> None:
    session.add(SymptomLog(patient_id="p", description="x", severity=3, timestamp=FROZEN_NOW, body_area="tail"))
    with pytest.raises(IntegrityError):
        session.commit()


def test_body_area_frequency_ranks_and_skips_unlocated() -> None:
    def log(area: str | None, severity: int) -> SymptomLog:
        return SymptomLog(patient_id="p", description="x", severity=severity, timestamp=FROZEN_NOW, body_area=area)

    result = body_area_frequency([log("head", 6), log("head", 8), log("neck", 9), log(None, 10), log("chest", 2)])

    assert [(a.area, a.count, a.average_severity) for a in result] == [("head", 2, 7.0), ("neck", 1, 9.0), ("chest", 1, 2.0)]


def test_insights_endpoint_reports_body_areas(client: TestClient) -> None:
    for hours, area in ((1, "head"), (2, "head"), (3, "neck")):
        when = (FROZEN_NOW - timedelta(hours=hours)).isoformat()
        client.post("/api/symptoms", json=make_payload(timestamp=when, body_area=area, severity=5))

    body = client.get("/api/patients/patient-001/insights").json()

    assert body["body_areas"] == [
        {"area": "head", "count": 2, "average_severity": 5.0},
        {"area": "neck", "count": 1, "average_severity": 5.0},
    ]


def test_migration_adds_column_to_a_database_from_the_previous_version(tmp_path: Path) -> None:
    url = f"sqlite:///{tmp_path / 'old.db'}"
    engine = create_engine(url)
    with engine.begin() as connection:  # schema as shipped before body_area existed
        connection.execute(text(
            "CREATE TABLE symptom_logs (id INTEGER PRIMARY KEY, patient_id VARCHAR(64) NOT NULL, "
            "description VARCHAR(500) NOT NULL, severity INTEGER NOT NULL, timestamp DATETIME NOT NULL, "
            "created_at DATETIME NOT NULL)"
        ))
        connection.execute(text(
            "INSERT INTO symptom_logs (patient_id, description, severity, timestamp, created_at) "
            "VALUES ('p', 'Old entry', 4, '2026-12-01 08:00:00.000000', '2026-12-01 08:00:00.000000')"
        ))

    init_db(engine)
    init_db(engine)  # idempotent: running twice must not fail

    assert "body_area" in {c["name"] for c in inspect(engine).get_columns("symptom_logs")}
    session = create_session_factory(engine)()
    try:
        repo = SymptomRepository(session)
        old = repo.list_for_patient("p")
        assert [(log.description, log.body_area) for log in old] == [("Old entry", None)]
        repo.add(patient_id="p", description="New", severity=5,
                 timestamp=datetime(2026, 12, 2, tzinfo=timezone.utc), body_area="head")
        assert [log.body_area for log in repo.list_for_patient("p")] == [None, "head"]
    finally:
        session.close()
        engine.dispose()
