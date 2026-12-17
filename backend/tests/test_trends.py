"""Severity trend maths and endpoint (brief requirement 6)."""

from __future__ import annotations

from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from app.models import SymptomLog
from app.trends import ROLLING_DAYS, daily_averages, overall_average, trend_window
from tests.conftest import FROZEN_NOW, make_payload

UTC = ZoneInfo("UTC")


def _log(ts: str, severity: int) -> SymptomLog:
    return SymptomLog(patient_id="p", description="x", severity=severity, timestamp=datetime.fromisoformat(ts))


# --- pure functions -------------------------------------------------------

def test_window_covers_thirty_days_ending_today() -> None:
    window = trend_window(FROZEN_NOW, 30, UTC)

    assert window.end_date == date(2026, 12, 16)
    assert window.start_date == date(2026, 11, 17)
    assert window.start_utc == datetime(2026, 11, 17, tzinfo=timezone.utc)
    assert window.end_utc == datetime(2026, 12, 17, tzinfo=timezone.utc)


def test_window_respects_patient_timezone() -> None:
    # 12:00 UTC on 16 Dec is already 17 Dec 01:00 in Auckland (UTC+13 in summer).
    window = trend_window(FROZEN_NOW, 1, ZoneInfo("Pacific/Auckland"))

    assert window.end_date == date(2026, 12, 17)


def test_window_rejects_non_positive_days() -> None:
    with pytest.raises(ValueError):
        trend_window(FROZEN_NOW, 0, UTC)


def test_daily_average_is_mean_of_that_days_entries() -> None:
    window = trend_window(FROZEN_NOW, 3, UTC)
    logs = [
        _log("2026-12-15T08:00:00+00:00", 2),
        _log("2026-12-15T20:00:00+00:00", 7),
        _log("2026-12-16T09:00:00+00:00", 5),
    ]

    points = daily_averages(logs, window, UTC)

    assert [(p.day.isoformat(), p.average_severity, p.entry_count) for p in points] == [
        ("2026-12-14", None, 0),
        ("2026-12-15", 4.5, 2),
        ("2026-12-16", 5.0, 1),
    ]


def test_days_without_entries_are_none_not_zero() -> None:
    points = daily_averages([], trend_window(FROZEN_NOW, 30, UTC), UTC)

    assert len(points) == 30
    assert all(p.average_severity is None and p.entry_count == 0 for p in points)


def test_averages_are_rounded_to_one_decimal() -> None:
    window = trend_window(FROZEN_NOW, 1, UTC)
    logs = [_log(f"2026-12-16T0{h}:00:00+00:00", s) for h, s in ((1, 3), (2, 3), (3, 4))]

    assert daily_averages(logs, window, UTC)[0].average_severity == 3.3


def test_entries_are_bucketed_by_local_day() -> None:
    kolkata = ZoneInfo("Asia/Kolkata")
    window = trend_window(FROZEN_NOW, 2, kolkata)
    # 20:00 UTC on the 15th is 01:30 on the 16th in India.
    points = daily_averages([_log("2026-12-15T20:00:00+00:00", 8)], window, kolkata)

    assert [(p.day.isoformat(), p.average_severity) for p in points] == [("2026-12-15", None), ("2026-12-16", 8.0)]


def test_overall_average_is_weighted_by_entry() -> None:
    logs = [_log("2026-12-15T08:00:00+00:00", 2), _log("2026-12-15T09:00:00+00:00", 2), _log("2026-12-16T09:00:00+00:00", 8)]

    assert overall_average(logs) == 4.0
    assert overall_average([]) is None


# --- endpoint -------------------------------------------------------------

def test_trend_endpoint_returns_30_daily_points_by_default(client: TestClient) -> None:
    client.post("/api/symptoms", json=make_payload(timestamp="2026-12-16T08:00:00Z", severity=6))
    client.post("/api/symptoms", json=make_payload(timestamp="2026-12-16T10:00:00Z", severity=8))

    body = client.get("/api/patients/patient-001/symptoms/trend").json()

    assert body["days"] == 30
    assert len(body["points"]) == 30
    assert body["start_date"] == "2026-11-17"
    assert body["end_date"] == "2026-12-16"
    assert body["points"][-1] == {
        "date": "2026-12-16",
        "average_severity": 7.0,
        "entry_count": 2,
        "min_severity": 6,
        "max_severity": 8,
        "rolling_average_7d": 7.0,
    }
    assert body["overall_average"] == 7.0
    assert body["total_entries"] == 2


def test_entries_older_than_window_feed_only_the_rolling_average(client: TestClient) -> None:
    client.post("/api/symptoms", json=make_payload(timestamp="2026-11-10T12:00:00Z", severity=9))  # > 7 days back
    client.post("/api/symptoms", json=make_payload(timestamp="2026-11-16T23:59:59Z", severity=10))  # day before window
    client.post("/api/symptoms", json=make_payload(timestamp="2026-11-17T00:00:00Z", severity=2))

    body = client.get("/api/patients/patient-001/symptoms/trend").json()

    assert body["total_entries"] == 1
    assert body["overall_average"] == 2.0
    assert body["points"][0] == {
        "date": "2026-11-17",
        "average_severity": 2.0,
        "entry_count": 1,
        "min_severity": 2,
        "max_severity": 2,
        "rolling_average_7d": 6.0,  # (10 + 2) / 2: the look-back day counts, 10 Nov is too old
    }


def test_trend_for_patient_without_data(client: TestClient) -> None:
    body = client.get("/api/patients/nobody/symptoms/trend").json()

    assert body["total_entries"] == 0
    assert body["overall_average"] is None


def test_trend_accepts_timezone(client: TestClient) -> None:
    body = client.get("/api/patients/patient-001/symptoms/trend?tz=Asia/Kolkata&days=7").json()

    assert body["timezone"] == "Asia/Kolkata"
    assert len(body["points"]) == 7


@pytest.mark.parametrize("query", ["days=0", "days=366", "days=abc", "tz=Not/AZone", "tz=../../etc/passwd"])
def test_invalid_trend_parameters_return_422(client: TestClient, query: str) -> None:
    response = client.get(f"/api/patients/patient-001/symptoms/trend?{query}")

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


# --- daily range and rolling average ----------------------------------------

def test_each_day_reports_its_range() -> None:
    window = trend_window(FROZEN_NOW, 1, UTC)
    logs = [_log("2026-12-16T01:00:00+00:00", 2), _log("2026-12-16T02:00:00+00:00", 9), _log("2026-12-16T03:00:00+00:00", 4)]

    point = daily_averages(logs, window, UTC)[0]

    assert (point.min_severity, point.max_severity, point.average_severity) == (2, 9, 5.0)


def test_empty_days_have_no_range() -> None:
    point = daily_averages([], trend_window(FROZEN_NOW, 1, UTC), UTC)[0]

    assert (point.min_severity, point.max_severity, point.rolling_average) == (None, None, None)


def test_rolling_average_covers_the_seven_days_ending_each_day() -> None:
    window = trend_window(FROZEN_NOW, 10, UTC)  # 7 Dec .. 16 Dec
    logs = [
        _log("2026-12-07T08:00:00+00:00", 8),
        _log("2026-12-10T08:00:00+00:00", 2),
        _log("2026-12-10T09:00:00+00:00", 2),
        _log("2026-12-14T08:00:00+00:00", 5),
    ]

    rolling = {p.day.isoformat(): p.rolling_average for p in daily_averages(logs, window, UTC)}

    assert rolling["2026-12-07"] == 8.0
    assert rolling["2026-12-10"] == 4.0  # entry-weighted: (8 + 2 + 2) / 3
    assert rolling["2026-12-13"] == 4.0  # 7..13 Dec still includes the 7th
    assert rolling["2026-12-14"] == 3.0  # 8..14 Dec: (2 + 2 + 5) / 3
    assert rolling["2026-12-16"] == 3.0
    assert ROLLING_DAYS == 7


def test_rolling_average_is_none_after_a_quiet_week() -> None:
    window = trend_window(FROZEN_NOW, 10, UTC)
    rolling = [p.rolling_average for p in daily_averages([_log("2026-12-07T08:00:00+00:00", 6)], window, UTC)]

    assert rolling[:7] == [6.0] * 7
    assert rolling[7:] == [None, None, None]


def test_history_start_is_local_midnight_six_days_before_even_across_dst() -> None:
    # London moves clocks back on 25 Oct 2026; a fixed 144h offset would land at 23:00.
    london = ZoneInfo("Europe/London")
    window = trend_window(datetime(2026, 10, 30, 12, 0, tzinfo=timezone.utc), 1, london)

    local = window.history_start_utc.astimezone(london)
    assert (local.date().isoformat(), local.hour, local.minute) == ("2026-10-24", 0, 0)
