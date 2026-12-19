"""Rule-based insights: each rule, its thresholds, and the endpoint."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from app.insights import (
    AlertLevel,
    Direction,
    TimeOfDay,
    alerts,
    build_insights,
    direction_of_travel,
    period_of_day,
    severe_episodes,
    symptom_concepts,
    top_symptoms,
    worst_time_of_day,
)
from app.models import SymptomLog
from tests.conftest import FROZEN_NOW, make_payload

UTC = ZoneInfo("UTC")


def _log(days_ago: float, severity: int, description: str = "Headache", hour: int | None = None) -> SymptomLog:
    when = FROZEN_NOW - timedelta(days=days_ago)
    if hour is not None:
        when = when.replace(hour=hour, minute=0)
    return SymptomLog(patient_id="p", description=description, severity=severity, timestamp=when)


# --- vocabulary -------------------------------------------------------------

@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Throbbing headache on the left side", ["Headache"]),
        ("Nausea with headache", ["Headache", "Nausea"]),
        ("Felt DIZZY when standing up", ["Dizziness"]),
        ("Headache with sensitivity to light", ["Headache", "Light sensitivity"]),
        ("Sharp pain in my left knee", []),
    ],
)
def test_symptom_concepts_are_matched_case_insensitively(text: str, expected: list[str]) -> None:
    assert symptom_concepts(text) == expected


def test_matching_uses_word_starts_not_substrings() -> None:
    # "throat" must not match inside "cutthroat"; "cough" not inside "Scough".
    assert symptom_concepts("A cutthroat week at work") == []


# --- direction of travel -----------------------------------------------------

def test_lower_recent_severity_is_improving() -> None:
    logs = [_log(d, 8) for d in (20, 18, 16)] + [_log(d, 4) for d in (5, 3, 1)]

    result = direction_of_travel(logs, FROZEN_NOW)

    assert result.status is Direction.IMPROVING
    assert (result.previous_average, result.recent_average, result.change_percent) == (8.0, 4.0, -50.0)


def test_higher_recent_severity_is_worsening() -> None:
    logs = [_log(d, 3) for d in (20, 18, 16)] + [_log(d, 6) for d in (5, 3, 1)]

    assert direction_of_travel(logs, FROZEN_NOW).status is Direction.WORSENING


def test_small_change_is_stable() -> None:
    logs = [_log(d, 5) for d in (20, 18, 16)] + [_log(5, 5), _log(3, 5), _log(1, 6)]  # +6.7%

    assert direction_of_travel(logs, FROZEN_NOW).status is Direction.STABLE


def test_too_few_entries_in_either_period_is_insufficient() -> None:
    logs = [_log(d, 8) for d in (20, 18)] + [_log(d, 2) for d in (5, 3, 1)]

    result = direction_of_travel(logs, FROZEN_NOW)

    assert result.status is Direction.INSUFFICIENT_DATA
    assert result.change_percent is None


def test_entries_older_than_28_days_are_ignored_for_direction() -> None:
    logs = [_log(d, 9) for d in (40, 35, 30)] + [_log(d, 3) for d in (5, 3, 1)]

    assert direction_of_travel(logs, FROZEN_NOW).status is Direction.INSUFFICIENT_DATA


# --- top symptoms ------------------------------------------------------------

def test_top_symptoms_are_ranked_by_frequency_then_severity() -> None:
    logs = [
        _log(1, 6, "Headache"),
        _log(2, 4, "Headache and nausea"),
        _log(3, 9, "Nausea"),
        _log(4, 2, "Cough"),
        _log(5, 3, "Mild cough"),
        _log(6, 5, "Knee pain"),
    ]

    result = top_symptoms(logs)

    assert [(s.symptom, s.count, s.average_severity) for s in result] == [
        ("Nausea", 2, 6.5),
        ("Headache", 2, 5.0),
        ("Cough", 2, 2.5),
    ]


def test_top_symptoms_empty_when_nothing_matches() -> None:
    assert top_symptoms([_log(1, 5, "Knee pain")]) == []


# --- time of day -------------------------------------------------------------

@pytest.mark.parametrize(
    ("hour", "period"),
    [(5, TimeOfDay.MORNING), (11, TimeOfDay.MORNING), (12, TimeOfDay.AFTERNOON), (17, TimeOfDay.EVENING),
     (21, TimeOfDay.EVENING), (22, TimeOfDay.NIGHT), (4, TimeOfDay.NIGHT)],
)
def test_period_boundaries(hour: int, period: TimeOfDay) -> None:
    assert period_of_day(datetime(2026, 12, 1, hour, 30, tzinfo=timezone.utc), UTC) is period


def test_period_uses_the_patients_timezone() -> None:
    # 14:00 UTC is 19:30 in India: evening, not afternoon.
    assert period_of_day(datetime(2026, 12, 1, 14, 0, tzinfo=timezone.utc), ZoneInfo("Asia/Kolkata")) is TimeOfDay.EVENING


def test_clearly_worse_period_is_reported() -> None:
    logs = [_log(d, 8, hour=19) for d in (1, 2, 3)] + [_log(d, 3, hour=9) for d in (1, 2, 3)]

    result = worst_time_of_day(logs, UTC)

    assert result is not None
    assert (result.period, result.average_severity, result.entry_count, result.overall_average) == (
        TimeOfDay.EVENING, 8.0, 3, 5.5,
    )


def test_no_pattern_when_difference_is_small() -> None:
    logs = [_log(d, 5, hour=19) for d in (1, 2, 3)] + [_log(d, 4, hour=9) for d in (1, 2, 3)]

    assert worst_time_of_day(logs, UTC) is None


def test_no_pattern_with_too_little_data() -> None:
    logs = [_log(d, 9, hour=19) for d in (1, 2, 3)] + [_log(1, 1, hour=9)]

    assert worst_time_of_day(logs, UTC) is None


def test_period_needs_enough_entries_of_its_own() -> None:
    # Evening has one very high score but only 2 entries: not a pattern.
    logs = [_log(1, 10, hour=19), _log(2, 9, hour=20)] + [_log(d, 3, hour=9) for d in (1, 2, 3, 4)]

    assert worst_time_of_day(logs, UTC) is None


# --- severe episodes & alerts -------------------------------------------------

def test_severe_episodes_most_severe_then_most_recent() -> None:
    logs = [_log(5, 7, "a"), _log(1, 7, "b"), _log(3, 10, "c"), _log(2, 6, "not severe")]

    assert [log.description for log in severe_episodes(logs)] == ["c", "b", "a"]


def test_severe_episodes_are_capped() -> None:
    assert len(severe_episodes([_log(d, 9) for d in range(1, 9)])) == 5


def test_no_alerts_for_ordinary_entries() -> None:
    assert alerts([_log(1, 5), _log(2, 6)], FROZEN_NOW) == []


def test_red_flag_phrase_in_last_week_raises_urgent_alert() -> None:
    result = alerts([_log(2, 4, "Mild chest pain after climbing stairs")], FROZEN_NOW)

    assert [(a.level, a.code) for a in result] == [(AlertLevel.URGENT, "red_flag_symptom")]
    assert "emergency" in result[0].message


def test_old_red_flag_does_not_alert() -> None:
    assert alerts([_log(10, 4, "Chest pain")], FROZEN_NOW) == []


def test_repeated_severe_scores_raise_warning() -> None:
    result = alerts([_log(0.5, 8), _log(1, 7), _log(2, 9)], FROZEN_NOW)

    assert [(a.level, a.code) for a in result] == [(AlertLevel.WARNING, "repeated_severe_scores")]
    assert "3 severe scores" in result[0].message


def test_two_severe_scores_are_not_enough_for_warning() -> None:
    assert alerts([_log(0.5, 8), _log(1, 7), _log(2, 6)], FROZEN_NOW) == []


def test_build_insights_combines_everything() -> None:
    logs = [_log(d, 8) for d in (20, 18, 16)] + [_log(d, 4) for d in (5, 3, 1)]

    result = build_insights(logs, FROZEN_NOW, UTC)

    assert result.direction.status is Direction.IMPROVING
    assert result.severe_count == 3
    assert result.top_symptoms[0].symptom == "Headache"


# --- endpoint ----------------------------------------------------------------

def test_insights_endpoint_for_new_patient(client: TestClient) -> None:
    body = client.get("/api/patients/nobody/insights").json()

    assert body["total_entries"] == 0
    assert body["average_severity"] is None
    assert body["direction"]["status"] == "insufficient_data"
    assert body["top_symptoms"] == [] and body["severe_episodes"] == [] and body["alerts"] == []
    assert body["time_of_day"] is None


def test_insights_endpoint_reports_trend_symptoms_and_alerts(client: TestClient) -> None:
    def post(days_ago: float, severity: int, description: str, hour: int) -> None:
        when = (FROZEN_NOW - timedelta(days=days_ago)).replace(hour=hour, minute=0)
        assert client.post(
            "/api/symptoms", json=make_payload(timestamp=when.isoformat(), severity=severity, description=description)
        ).status_code == 201

    for d in (20, 18, 16):
        post(d, 3, "Headache", hour=9)
    for d in (3, 2, 1):  # evenings of the last three days (all before the frozen noon)
        post(d, 8, "Headache with nausea", hour=19)
    post(1, 6, "Chest tightness at rest", hour=10)

    body = client.get("/api/patients/patient-001/insights").json()

    assert body["total_entries"] == 7
    assert body["days_logged"] == 6
    assert body["severe_count"] == 3
    assert body["direction"]["status"] == "worsening"
    assert body["top_symptoms"][0] == {"symptom": "Headache", "count": 6, "average_severity": 5.5}
    assert body["time_of_day"]["period"] == "evening"
    assert [e["severity"] for e in body["severe_episodes"]] == [8, 8, 8]
    assert {a["code"] for a in body["alerts"]} == {"red_flag_symptom", "repeated_severe_scores"}


@pytest.mark.parametrize("tz", ["Not/AZone", "../../etc/passwd"])
def test_insights_rejects_bad_timezone(client: TestClient, tz: str) -> None:
    response = client.get(f"/api/patients/patient-001/insights?tz={tz}")

    assert response.status_code == 422
    assert response.json()["error"]["details"] == [{"field": "tz", "message": f"Unknown timezone '{tz}'."}]


def test_insights_rejects_bad_patient_id(client: TestClient) -> None:
    assert client.get("/api/patients/bad%20id/insights").status_code == 422


# --- tapped body area + pain words ------------------------------------------


def _area_log(description: str, area: str | None, days_ago: float = 1) -> SymptomLog:
    return SymptomLog(
        patient_id="p",
        description=description,
        severity=5,
        timestamp=FROZEN_NOW - timedelta(days=days_ago),
        body_area=area,
    )


@pytest.mark.parametrize(
    ("description", "area"),
    [
        ("Chest: sharp pain when breathing", "chest"),  # the starter the app writes on tap
        ("sharp pain when breathing", "chest"),  # area tapped, text doesn't say where
        ("Chest: tightness", None),  # area cleared, label kept in the text
        ("Chest: sharp pain", "left_arm"),  # text and area disagree: either is enough
    ],
)
def test_chest_area_with_pain_words_raises_the_urgent_alert(description: str, area: str | None) -> None:
    found = alerts([_area_log(description, area)], FROZEN_NOW)

    assert [a.level for a in found] == [AlertLevel.URGENT]


def test_area_without_pain_words_or_other_areas_do_not_alert() -> None:
    logs = [_area_log("Chest: itchy rash", "chest"), _area_log("sharp pain", "left_leg"), _area_log("sharp pain", None)]

    assert alerts(logs, FROZEN_NOW) == []


def test_head_area_with_pain_words_counts_as_headache() -> None:
    logs = [_area_log("Head: throbbing pain", "head"), _area_log("Head: dizzy", "head", days_ago=2)]

    counted = {s.symptom: s.count for s in top_symptoms(logs)}

    assert counted == {"Headache": 1, "Dizziness": 1}


def test_insights_endpoint_flags_chest_pain_logged_via_the_body_map(client: TestClient) -> None:
    client.post(
        "/api/symptoms",
        json=make_payload(description="Chest: sharp pain when breathing", body_area="chest", severity=6),
    )

    body = client.get("/api/patients/patient-001/insights").json()

    assert [a["code"] for a in body["alerts"]] == ["red_flag_symptom"]
