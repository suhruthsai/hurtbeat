"""Paging and time filters on the list endpoint (requirement 3 at scale)."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app.pagination import Cursor, InvalidCursorError
from tests.conftest import make_payload

URL = "/api/patients/patient-001/symptoms"


@pytest.fixture
def seven_logs(client: TestClient) -> list[str]:
    stamps = [f"2026-12-0{d}T08:00:00Z" for d in (7, 2, 5, 1, 6, 3, 4)]  # submitted out of order
    for ts in stamps:
        assert client.post("/api/symptoms", json=make_payload(timestamp=ts)).status_code == 201
    return sorted(stamps)


def test_default_still_returns_everything_with_no_cursor(client: TestClient, seven_logs: list[str]) -> None:
    body = client.get(URL).json()

    assert [x["timestamp"] for x in body["data"]] == seven_logs
    assert body["count"] == 7
    assert body["next_cursor"] is None


def test_pages_cover_every_log_exactly_once_in_order(client: TestClient, seven_logs: list[str]) -> None:
    seen: list[str] = []
    cursor = None
    pages = 0
    while True:
        params = {"limit": 3, **({"after": cursor} if cursor else {})}
        body = client.get(URL, params=params).json()
        seen += [x["timestamp"] for x in body["data"]]
        pages += 1
        cursor = body["next_cursor"]
        if cursor is None:
            break

    assert seen == seven_logs
    assert pages == 3  # 3 + 3 + 1


def test_exact_multiple_of_limit_has_no_dangling_page(client: TestClient, seven_logs: list[str]) -> None:
    body = client.get(URL, params={"limit": 7}).json()

    assert body["count"] == 7
    assert body["next_cursor"] is None


def test_entries_added_while_paging_are_not_skipped_or_repeated(client: TestClient, seven_logs: list[str]) -> None:
    first = client.get(URL, params={"limit": 3}).json()
    # A new entry lands *before* the cursor position and one *after* it.
    client.post("/api/symptoms", json=make_payload(timestamp="2026-11-30T08:00:00Z"))
    client.post("/api/symptoms", json=make_payload(timestamp="2026-12-08T08:00:00Z"))

    rest = client.get(URL, params={"after": first["next_cursor"]}).json()
    timestamps = [x["timestamp"] for x in first["data"] + rest["data"]]

    assert timestamps == seven_logs + ["2026-12-08T08:00:00Z"]
    assert len(timestamps) == len(set(timestamps))


def test_time_range_is_from_inclusive_to_exclusive(client: TestClient, seven_logs: list[str]) -> None:
    body = client.get(URL, params={"from": "2026-12-03T08:00:00Z", "to": "2026-12-06T08:00:00Z"}).json()

    assert [x["timestamp"] for x in body["data"]] == [
        "2026-12-03T08:00:00Z", "2026-12-04T08:00:00Z", "2026-12-05T08:00:00Z",
    ]


def test_range_and_paging_combine(client: TestClient, seven_logs: list[str]) -> None:
    params = {"from": "2026-12-02T00:00:00Z", "limit": 2}
    first = client.get(URL, params=params).json()
    second = client.get(URL, params={**params, "after": first["next_cursor"]}).json()

    assert [x["timestamp"][:10] for x in first["data"] + second["data"]] == [
        "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05",
    ]


def test_offsets_in_range_bounds_are_respected(client: TestClient, seven_logs: list[str]) -> None:
    # 13:30 in India on 3 Dec is 08:00 UTC on 3 Dec.
    body = client.get(URL, params={"from": "2026-12-03T13:30:00+05:30", "to": "2026-12-04T00:00:00Z"}).json()

    assert [x["timestamp"] for x in body["data"]] == ["2026-12-03T08:00:00Z"]


@pytest.mark.parametrize(
    ("params", "field", "message"),
    [
        ({"limit": 0}, "limit", "limit must be between 1 and 500."),
        ({"limit": 501}, "limit", "limit must be between 1 and 500."),
        ({"after": "not-a-cursor!!"}, "after", "This page cursor is not valid. Start again without 'after'."),
        ({"from": "2026-12-01T00:00:00"}, "from", "'from' must include a timezone (e.g. 'Z')."),
        ({"to": "2026-12-01T00:00:00"}, "to", "'to' must include a timezone (e.g. 'Z')."),
        ({"from": "2026-12-05T00:00:00Z", "to": "2026-12-01T00:00:00Z"}, "to", "'to' must be later than 'from'."),
        ({"from": "2026-12-05T00:00:00Z", "to": "2026-12-05T00:00:00Z"}, "to", "'to' must be later than 'from'."),
    ],
)
def test_invalid_parameters_are_rejected_clearly(
    client: TestClient, params: dict[str, object], field: str, message: str
) -> None:
    response = client.get(URL, params=params)

    assert response.status_code == 422
    assert {"field": field, "message": message} in response.json()["error"]["details"]


def test_cursor_round_trips() -> None:
    cursor = Cursor(datetime(2026, 12, 1, 8, 0, tzinfo=timezone.utc), 42)

    assert Cursor.decode(cursor.encode()) == cursor
    assert "=" not in cursor.encode()  # URL-safe, unpadded


@pytest.mark.parametrize("token", ["", "%%%", "bm9waXBl", "MjAyNi0xMi0wMVQwODowMDowMHw0Mg"])
def test_malformed_cursors_raise(token: str) -> None:
    # last one decodes to a naive timestamp ("2026-12-01T08:00:00|42")
    with pytest.raises(InvalidCursorError):
        Cursor.decode(token)
