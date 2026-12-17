"""Idempotency keys make retries safe (requirement 2 + 5: no duplicate entries)."""

from __future__ import annotations

from datetime import timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.dependencies import get_clock
from app.models import SymptomLog
from app.repository import DuplicateRequestKeyError
from app.schemas import SymptomCreate
from app.services import IdempotencyConflictError, log_symptom
from tests.conftest import FROZEN_NOW

KEY = {"Idempotency-Key": "7f3c2a10-retry-key"}
ENTRY = {"patient_id": "patient-001", "description": "Throbbing headache", "severity": 6}


def _count(client: TestClient) -> int:
    return client.get("/api/patients/patient-001/symptoms").json()["count"]


def test_retry_with_same_key_returns_the_original_entry(client: TestClient) -> None:
    first = client.post("/api/symptoms", json=ENTRY, headers=KEY)
    retry = client.post("/api/symptoms", json=ENTRY, headers=KEY)

    assert first.status_code == retry.status_code == 201
    assert retry.json() == first.json()
    assert retry.headers["Idempotent-Replayed"] == "true"
    assert "Idempotent-Replayed" not in first.headers
    assert _count(client) == 1


def test_retry_after_lost_response_does_not_duplicate_even_when_time_moved_on(app: FastAPI, client: TestClient) -> None:
    # The first request was stored but its response never reached the client.
    client.post("/api/symptoms", json=ENTRY, headers=KEY)
    app.dependency_overrides[get_clock] = lambda: FROZEN_NOW + timedelta(seconds=40)

    retry = client.post("/api/symptoms", json=ENTRY, headers=KEY)

    assert retry.status_code == 201
    assert retry.json()["data"]["timestamp"] == FROZEN_NOW.isoformat().replace("+00:00", "Z")
    assert _count(client) == 1


def test_same_key_with_different_content_is_rejected(client: TestClient) -> None:
    client.post("/api/symptoms", json=ENTRY, headers=KEY)

    response = client.post("/api/symptoms", json={**ENTRY, "severity": 9}, headers=KEY)

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "idempotency_conflict"
    assert _count(client) == 1


def test_keys_are_scoped_to_the_patient(client: TestClient) -> None:
    client.post("/api/symptoms", json=ENTRY, headers=KEY)
    other = client.post("/api/symptoms", json={**ENTRY, "patient_id": "patient-002"}, headers=KEY)

    assert other.status_code == 201
    assert "Idempotent-Replayed" not in other.headers


def test_different_keys_create_separate_entries(client: TestClient) -> None:
    client.post("/api/symptoms", json={**ENTRY, "timestamp": "2026-12-15T08:00:00Z"}, headers=KEY)
    second = client.post(
        "/api/symptoms",
        json={**ENTRY, "timestamp": "2026-12-15T09:00:00Z"},
        headers={"Idempotency-Key": "another-key-123"},
    )

    assert second.status_code == 201
    assert _count(client) == 2


def test_key_is_optional_and_never_exposed(client: TestClient) -> None:
    response = client.post("/api/symptoms", json=ENTRY)

    assert response.status_code == 201
    assert "client_request_id" not in response.json()["data"]


@pytest.mark.parametrize("key", ["short", "has spaces in it", "-leading-dash", "x" * 65])
def test_malformed_key_is_rejected(client: TestClient, key: str) -> None:
    response = client.post("/api/symptoms", json=ENTRY, headers={"Idempotency-Key": key})

    assert response.status_code == 422
    assert response.json()["error"]["details"] == [
        {"field": "Idempotency-Key", "message": "Idempotency-Key must be 8-64 letters, digits, '-' or '_'."}
    ]


def test_explicit_timestamp_must_also_match_for_a_replay(client: TestClient) -> None:
    client.post("/api/symptoms", json={**ENTRY, "timestamp": "2026-12-15T08:00:00Z"}, headers=KEY)

    response = client.post("/api/symptoms", json={**ENTRY, "timestamp": "2026-12-15T09:00:00Z"}, headers=KEY)

    assert response.status_code == 409


def test_concurrent_retry_that_loses_the_race_is_answered_as_a_replay() -> None:
    """Both retries see 'no entry yet'; the database's unique key stops the second."""
    stored = SymptomLog(id=1, patient_id="p", description="Cough", severity=3, timestamp=FROZEN_NOW, body_area=None)

    class RacingRepository:
        def __init__(self) -> None:
            self.lookups = 0

        def find_by_request_key(self, patient_id: str, key: str) -> SymptomLog | None:
            self.lookups += 1
            return None if self.lookups == 1 else stored  # the other request commits in between

        def add(self, **_: object) -> SymptomLog:
            raise DuplicateRequestKeyError

    payload = SymptomCreate(patient_id="p", description="Cough", severity=3)
    result = log_symptom(RacingRepository(), payload, FROZEN_NOW, "race-key-1234")  # type: ignore[arg-type]

    assert result.replayed is True
    assert result.log is stored


def test_racing_retry_with_different_content_is_still_a_conflict() -> None:
    stored = SymptomLog(id=1, patient_id="p", description="Cough", severity=3, timestamp=FROZEN_NOW, body_area=None)

    class RacingRepository:
        calls = 0

        def find_by_request_key(self, patient_id: str, key: str) -> SymptomLog | None:
            RacingRepository.calls += 1
            return None if RacingRepository.calls == 1 else stored

        def add(self, **_: object) -> SymptomLog:
            raise DuplicateRequestKeyError

    payload = SymptomCreate(patient_id="p", description="Cough", severity=8)
    with pytest.raises(IdempotencyConflictError):
        log_symptom(RacingRepository(), payload, FROZEN_NOW, "race-key-1234")  # type: ignore[arg-type]
