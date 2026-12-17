"""Use cases that coordinate rules and storage.

Kept separate from the HTTP layer so the idempotency logic, the subtle part,
is unit-testable without requests.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from app.domain import resolve_timestamp
from app.models import SymptomLog
from app.repository import DuplicateRequestKeyError, SymptomRepository
from app.schemas import SymptomCreate


class IdempotencyConflictError(Exception):
    """The idempotency key was already used for a different entry."""


@dataclass(frozen=True)
class LoggedSymptom:
    log: SymptomLog
    replayed: bool  # True when an earlier request with the same key is returned


def log_symptom(
    repo: SymptomRepository,
    payload: SymptomCreate,
    now: datetime,
    request_key: str | None = None,
) -> LoggedSymptom:
    """Store a symptom, or return the original one if this is a retry.

    A retry (same key, same content) returns the stored entry untouched, even
    if the first attempt's response was lost and "now" has moved on. The same
    key with different content is a client bug, not a retry, and is rejected.
    """
    if request_key is not None:
        existing = repo.find_by_request_key(payload.patient_id, request_key)
        if existing is not None:
            return LoggedSymptom(_matching(existing, payload), replayed=True)

    try:
        log = repo.add(
            patient_id=payload.patient_id,
            description=payload.description,
            severity=payload.severity,
            timestamp=resolve_timestamp(payload.timestamp, now),
            body_area=payload.body_area,
            client_request_id=request_key,
        )
    except DuplicateRequestKeyError:
        # Two retries raced; the other one won. Answer as a replay.
        assert request_key is not None
        existing = repo.find_by_request_key(payload.patient_id, request_key)
        if existing is None:  # pragma: no cover - would need the row deleted mid-request
            raise
        return LoggedSymptom(_matching(existing, payload), replayed=True)
    return LoggedSymptom(log, replayed=False)


def _matching(existing: SymptomLog, payload: SymptomCreate) -> SymptomLog:
    same = (
        existing.description == payload.description
        and existing.severity == payload.severity
        and existing.body_area == payload.body_area
        and (payload.timestamp is None or existing.timestamp == payload.timestamp)
    )
    if not same:
        raise IdempotencyConflictError
    return existing
