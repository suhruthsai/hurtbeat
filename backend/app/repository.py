"""Data access for symptom logs.

The repository is the only module that talks SQL. Routes and services depend on
it rather than on the session directly, which keeps queries in one place and
makes the ordering guarantee (ascending by timestamp) easy to find and test.
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import and_, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import SymptomLog
from app.pagination import Cursor


class DuplicateSymptomError(Exception):
    """A log already exists for this patient at exactly this timestamp."""


class DuplicateRequestKeyError(Exception):
    """A log with this idempotency key already exists (e.g. a concurrent retry)."""


class SymptomRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def add(
        self,
        *,
        patient_id: str,
        description: str,
        severity: int,
        timestamp: datetime,
        body_area: str | None = None,
        client_request_id: str | None = None,
    ) -> SymptomLog:
        log = SymptomLog(
            patient_id=patient_id,
            description=description,
            severity=severity,
            timestamp=timestamp,
            body_area=body_area,
            client_request_id=client_request_id,
        )
        self._session.add(log)
        try:
            self._session.commit()
        except IntegrityError as exc:
            self._session.rollback()
            message = str(exc.orig)
            if "client_request_id" in message or "uq_symptom_logs_patient_request" in message:
                raise DuplicateRequestKeyError from exc
            if "UNIQUE" in message or "uq_symptom_logs_patient_timestamp" in message:
                raise DuplicateSymptomError from exc
            raise
        self._session.refresh(log)
        return log

    def find_by_request_key(self, patient_id: str, key: str) -> SymptomLog | None:
        stmt = select(SymptomLog).where(
            SymptomLog.patient_id == patient_id, SymptomLog.client_request_id == key
        )
        return self._session.scalars(stmt).first()

    def list_for_patient(
        self,
        patient_id: str,
        *,
        start: datetime | None = None,
        end: datetime | None = None,
        after: Cursor | None = None,
        limit: int | None = None,
    ) -> list[SymptomLog]:
        """Logs for one patient, oldest first. `start` is inclusive, `end` exclusive.

        `id` is a secondary sort key so the order is deterministic even if two
        rows ever share a timestamp (e.g. data imported from elsewhere), and so
        keyset paging (`after`) has a strict total order to resume from. The
        (patient_id, timestamp) unique index serves both the filter and sort.
        """
        stmt = select(SymptomLog).where(SymptomLog.patient_id == patient_id)
        if start is not None:
            stmt = stmt.where(SymptomLog.timestamp >= start)
        if end is not None:
            stmt = stmt.where(SymptomLog.timestamp < end)
        if after is not None:
            stmt = stmt.where(
                or_(
                    SymptomLog.timestamp > after.timestamp,
                    and_(SymptomLog.timestamp == after.timestamp, SymptomLog.id > after.id),
                )
            )
        stmt = stmt.order_by(SymptomLog.timestamp.asc(), SymptomLog.id.asc())
        if limit is not None:
            stmt = stmt.limit(limit)
        return list(self._session.scalars(stmt))
