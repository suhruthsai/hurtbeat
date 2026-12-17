"""GET /api/patients/{id}/symptoms (brief requirement 3)."""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import make_payload


def test_logs_are_returned_in_ascending_timestamp_order(client: TestClient) -> None:
    submitted = [
        "2026-12-10T08:00:00Z",
        "2026-12-02T21:15:00Z",
        "2026-12-14T06:30:00Z",
        "2026-12-01T12:00:00Z",
        "2026-12-05T18:45:00Z",
    ]
    for ts in submitted:
        assert client.post("/api/symptoms", json=make_payload(timestamp=ts)).status_code == 201

    body = client.get("/api/patients/patient-001/symptoms").json()

    assert body["patient_id"] == "patient-001"
    assert body["count"] == 5
    assert [log["timestamp"] for log in body["data"]] == sorted(submitted)


def test_ordering_uses_instant_in_time_not_local_clock_text(client: TestClient) -> None:
    # 10:00 in India (04:30 UTC) happened *before* 06:00 UTC, despite the larger hour.
    client.post("/api/symptoms", json=make_payload(timestamp="2026-12-10T06:00:00Z", description="later"))
    client.post("/api/symptoms", json=make_payload(timestamp="2026-12-10T10:00:00+05:30", description="earlier"))

    descriptions = [log["description"] for log in client.get("/api/patients/patient-001/symptoms").json()["data"]]

    assert descriptions == ["earlier", "later"]


def test_only_the_requested_patients_logs_are_returned(client: TestClient) -> None:
    client.post("/api/symptoms", json=make_payload(patient_id="alice"))
    client.post("/api/symptoms", json=make_payload(patient_id="bob"))

    body = client.get("/api/patients/alice/symptoms").json()

    assert [log["patient_id"] for log in body["data"]] == ["alice"]


def test_patient_without_logs_gets_empty_list(client: TestClient) -> None:
    response = client.get("/api/patients/new-patient/symptoms")

    assert response.status_code == 200
    assert response.json() == {"patient_id": "new-patient", "count": 0, "data": [], "next_cursor": None}


def test_invalid_patient_id_in_path_returns_422(client: TestClient) -> None:
    response = client.get("/api/patients/bad%20id!/symptoms")

    assert response.status_code == 422
    assert response.json()["error"]["details"][0]["field"] == "patient_id"


def test_unknown_route_uses_error_envelope(client: TestClient) -> None:
    response = client.get("/api/does-not-exist")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
