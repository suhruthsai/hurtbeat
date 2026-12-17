"""POST /api/symptoms (brief requirement 2)."""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.dependencies import get_repository
from tests.conftest import FROZEN_NOW, make_payload


def _field_messages(response: Any) -> dict[str | None, str]:
    return {d["field"]: d["message"] for d in response.json()["error"]["details"]}


def test_valid_entry_returns_201_with_success_message(client: TestClient) -> None:
    response = client.post("/api/symptoms", json=make_payload())

    assert response.status_code == 201
    body = response.json()
    assert body["message"] == "Symptom logged successfully."
    assert body["data"] == {
        "id": 1,
        "patient_id": "patient-001",
        "description": "Dull headache",
        "severity": 4,
        "timestamp": "2026-12-15T09:00:00Z",
        "body_area": None,
    }


def test_entry_is_persisted_and_retrievable(client: TestClient) -> None:
    client.post("/api/symptoms", json=make_payload())

    listed = client.get("/api/patients/patient-001/symptoms").json()

    assert listed["count"] == 1


def test_description_whitespace_is_trimmed(client: TestClient) -> None:
    response = client.post("/api/symptoms", json=make_payload(description="  Nausea after meals \n"))

    assert response.json()["data"]["description"] == "Nausea after meals"


def test_timestamp_defaults_to_now_when_omitted(client: TestClient) -> None:
    payload = make_payload()
    del payload["timestamp"]

    response = client.post("/api/symptoms", json=payload)

    assert response.status_code == 201
    assert response.json()["data"]["timestamp"] == FROZEN_NOW.isoformat().replace("+00:00", "Z")


def test_timestamp_with_offset_is_normalised_to_utc(client: TestClient) -> None:
    response = client.post("/api/symptoms", json=make_payload(timestamp="2026-12-15T09:00:00+05:30"))

    assert response.json()["data"]["timestamp"] == "2026-12-15T03:30:00Z"


@pytest.mark.parametrize("severity", [1, 10])
def test_severity_boundaries_are_accepted(client: TestClient, severity: int) -> None:
    response = client.post("/api/symptoms", json=make_payload(severity=severity))

    assert response.status_code == 201


@pytest.mark.parametrize(
    ("overrides", "field", "message"),
    [
        ({"description": ""}, "description", "Description must not be empty."),
        ({"description": "   \t "}, "description", "Description must not be empty."),
        ({"description": "x" * 501}, "description", "Description must be at most 500 characters."),
        ({"severity": 0}, "severity", "Severity must be between 1 and 10."),
        ({"severity": 11}, "severity", "Severity must be between 1 and 10."),
        ({"severity": -3}, "severity", "Severity must be between 1 and 10."),
        ({"severity": 5.5}, "severity", "Must be a whole number."),
        ({"severity": "5"}, "severity", "Must be a whole number."),
        ({"severity": True}, "severity", "Must be a whole number."),
        ({"severity": None}, "severity", "Must be a whole number."),
        ({"patient_id": ""}, "patient_id", "Patient ID must be 1-64 characters: letters, digits, '-' or '_'."),
        ({"patient_id": "../etc"}, "patient_id", "Patient ID must be 1-64 characters: letters, digits, '-' or '_'."),
        ({"patient_id": "p" * 65}, "patient_id", "Patient ID must be 1-64 characters: letters, digits, '-' or '_'."),
        ({"timestamp": "2026-12-15T09:00:00"}, "timestamp", "Timestamp must include a timezone (e.g. 'Z' or '+05:30')."),
        ({"timestamp": "yesterday"}, "timestamp", "Timestamp must be a valid ISO 8601 date and time."),
        ({"timestamp": "2999-01-01T00:00:00Z"}, "timestamp", "Timestamp cannot be in the future."),
        ({"is_admin": True}, "is_admin", "Unexpected field."),
    ],
)
def test_invalid_input_returns_422_with_field_message(
    client: TestClient, overrides: dict[str, object], field: str, message: str
) -> None:
    response = client.post("/api/symptoms", json=make_payload(**overrides))

    assert response.status_code == 422
    body = response.json()["error"]
    assert body["code"] == "validation_error"
    assert _field_messages(response)[field] == message


@pytest.mark.parametrize("missing", ["patient_id", "description", "severity"])
def test_missing_required_field_is_reported(client: TestClient, missing: str) -> None:
    payload = make_payload()
    del payload[missing]

    response = client.post("/api/symptoms", json=payload)

    assert response.status_code == 422
    assert _field_messages(response)[missing] == "This field is required."


def test_multiple_errors_are_reported_together(client: TestClient) -> None:
    response = client.post("/api/symptoms", json=make_payload(description="", severity=42))

    assert set(_field_messages(response)) == {"description", "severity"}


def test_malformed_json_is_rejected_cleanly(client: TestClient) -> None:
    response = client.post(
        "/api/symptoms", content=b"{not json", headers={"Content-Type": "application/json"}
    )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


def test_invalid_input_is_not_persisted(client: TestClient) -> None:
    client.post("/api/symptoms", json=make_payload(severity=99))

    assert client.get("/api/patients/patient-001/symptoms").json()["count"] == 0


def test_future_check_uses_the_injected_clock(client: TestClient) -> None:
    # 10 minutes after the frozen "now": already in the past in real time,
    # but in the future for the app, so it must be rejected.
    ten_minutes_later = (FROZEN_NOW + timedelta(minutes=10)).isoformat()

    response = client.post("/api/symptoms", json=make_payload(timestamp=ten_minutes_later))

    assert response.status_code == 422
    assert _field_messages(response)["timestamp"] == "Timestamp cannot be in the future."


def test_small_clock_skew_is_tolerated(client: TestClient) -> None:
    four_minutes_later = (FROZEN_NOW + timedelta(minutes=4)).isoformat()

    response = client.post("/api/symptoms", json=make_payload(timestamp=four_minutes_later))

    assert response.status_code == 201


def test_duplicate_timestamp_returns_409(client: TestClient) -> None:
    client.post("/api/symptoms", json=make_payload())

    response = client.post("/api/symptoms", json=make_payload(description="Another"))

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "duplicate_entry"


def test_unexpected_server_error_returns_generic_500(app: FastAPI) -> None:
    class BrokenRepository:
        def add(self, **_: object) -> None:
            raise RuntimeError("database exploded: SELECT * FROM secrets")

    app.dependency_overrides[get_repository] = lambda: BrokenRepository()
    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.post("/api/symptoms", json=make_payload())

    assert response.status_code == 500
    body = response.json()["error"]
    assert body["code"] == "internal_error"
    assert "secrets" not in body["message"]
