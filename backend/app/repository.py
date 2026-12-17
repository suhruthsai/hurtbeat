"""Data access for symptom logs.

The repository is the only module that talks SQL. Routes and services depend on
it rather than on the session directly, which keeps queries in one place and
makes the ordering guarantee (ascending by timestamp) easy to find and test.
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import SymptomLog


class DuplicateSymptomError(Exception):
    """A log already exists for this patient at exactly this timestamp."""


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
    ) -> SymptomLog:
        log = SymptomLog(
            patient_id=patient_id,
            description=description,
            severity=severity,
            timestamp=timestamp,
            body_area=body_area,
        )
        self._session.add(log)
        try:
            self._session.commit()
        except IntegrityError as exc:
            self._session.rollback()
            if "uq_symptom_logs_patient_timestamp" in str(exc.orig) or "UNIQUE" in str(exc.orig):
                raise DuplicateSymptomError from exc
            raise
        self._session.refresh(log)
        return log

    def list_for_patient(
        self,
        patient_id: str,
        *,
        start: datetime | None = None,
        end: datetime | None = None,
    ) -> list[SymptomLog]:
        """Logs for one patient, oldest first. `start` is inclusive, `end` exclusive.

        `id` is a secondary sort key so the order is deterministic even if two
        rows ever share a timestamp (e.g. data imported from elsewhere).
        """
        stmt = select(SymptomLog).where(SymptomLog.patient_id == patient_id)
        if start is not None:
            stmt = stmt.where(SymptomLog.timestamp >= start)
        if end is not None:
            stmt = stmt.where(SymptomLog.timestamp < end)
        stmt = stmt.order_by(SymptomLog.timestamp.asc(), SymptomLog.id.asc())
        return list(self._session.scalars(stmt))
