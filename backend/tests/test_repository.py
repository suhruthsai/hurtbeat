"""Data-model and repository behaviour (brief requirement 1)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import SymptomLog
from app.repository import DuplicateSymptomError, SymptomRepository

BASE = datetime(2026, 12, 1, 8, 0, tzinfo=timezone.utc)


def test_stores_and_retrieves_five_logs_with_unique_timestamps(repo: SymptomRepository) -> None:
    for i in range(5):
        repo.add(
            patient_id="patient-001",
            description=f"Symptom {i}",
            severity=i + 1,
            timestamp=BASE + timedelta(hours=i),
        )

    logs = repo.list_for_patient("patient-001")

    assert len(logs) == 5
    assert len({log.timestamp for log in logs}) == 5
    assert [log.severity for log in logs] == [1, 2, 3, 4, 5]
    assert all(log.id is not None for log in logs)


def test_list_is_sorted_ascending_even_when_inserted_out_of_order(repo: SymptomRepository) -> None:
    for offset in (3, 0, 4, 1, 2):
        repo.add(patient_id="p1", description="x", severity=5, timestamp=BASE + timedelta(days=offset))

    timestamps = [log.timestamp for log in repo.list_for_patient("p1")]

    assert timestamps == sorted(timestamps)


def test_logs_are_isolated_per_patient(repo: SymptomRepository) -> None:
    repo.add(patient_id="alice", description="Cough", severity=3, timestamp=BASE)
    repo.add(patient_id="bob", description="Fever", severity=7, timestamp=BASE)

    assert [log.description for log in repo.list_for_patient("alice")] == ["Cough"]
    assert repo.list_for_patient("nobody") == []


def test_timestamps_round_trip_as_timezone_aware_utc(repo: SymptomRepository) -> None:
    ist = timezone(timedelta(hours=5, minutes=30))
    repo.add(patient_id="p1", description="x", severity=2, timestamp=datetime(2026, 12, 1, 10, 0, tzinfo=ist))

    stored = repo.list_for_patient("p1")[0].timestamp

    assert stored.tzinfo is not None
    assert stored == datetime(2026, 12, 1, 4, 30, tzinfo=timezone.utc)


def test_naive_datetimes_are_rejected(repo: SymptomRepository) -> None:
    with pytest.raises(Exception, match="naive datetime"):
        repo.add(patient_id="p1", description="x", severity=2, timestamp=datetime(2026, 12, 1, 10, 0))


def test_duplicate_timestamp_for_same_patient_raises(repo: SymptomRepository) -> None:
    repo.add(patient_id="p1", description="first", severity=2, timestamp=BASE)

    with pytest.raises(DuplicateSymptomError):
        repo.add(patient_id="p1", description="second", severity=3, timestamp=BASE)

    # Session is usable again after the rollback.
    repo.add(patient_id="p1", description="third", severity=3, timestamp=BASE + timedelta(seconds=1))
    assert len(repo.list_for_patient("p1")) == 2


def test_same_timestamp_is_allowed_for_different_patients(repo: SymptomRepository) -> None:
    repo.add(patient_id="p1", description="x", severity=2, timestamp=BASE)
    repo.add(patient_id="p2", description="x", severity=2, timestamp=BASE)


def test_time_window_is_start_inclusive_end_exclusive(repo: SymptomRepository) -> None:
    for offset in range(4):
        repo.add(patient_id="p1", description="x", severity=1, timestamp=BASE + timedelta(days=offset))

    logs = repo.list_for_patient("p1", start=BASE + timedelta(days=1), end=BASE + timedelta(days=3))

    assert [log.timestamp for log in logs] == [BASE + timedelta(days=1), BASE + timedelta(days=2)]


@pytest.mark.parametrize("severity", [0, 11])
def test_database_rejects_out_of_range_severity_even_without_api(session: Session, severity: int) -> None:
    session.add(SymptomLog(patient_id="p1", description="x", severity=severity, timestamp=BASE))
    with pytest.raises(IntegrityError):
        session.commit()


def test_database_rejects_blank_description_even_without_api(session: Session) -> None:
    session.add(SymptomLog(patient_id="p1", description="   ", severity=3, timestamp=BASE))
    with pytest.raises(IntegrityError):
        session.commit()
