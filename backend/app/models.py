"""ORM model for a single patient-reported symptom entry."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import CheckConstraint, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, UTCDateTime

PATIENT_ID_MAX_LENGTH = 64
DESCRIPTION_MAX_LENGTH = 500
SEVERITY_MIN = 1
SEVERITY_MAX = 10

# Where the symptom is felt. "Left"/"right" are the patient's own sides.
# "general" covers symptoms not in one place (fatigue, fever, dizziness).
BODY_AREAS: tuple[str, ...] = (
    "head",
    "neck",
    "chest",
    "abdomen",
    "pelvis",
    "upper_back",
    "lower_back",
    "left_arm",
    "right_arm",
    "left_leg",
    "right_leg",
    "general",
)
BODY_AREA_MAX_LENGTH = 16
REQUEST_KEY_MAX_LENGTH = 64


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class SymptomLog(Base):
    """One symptom a patient reported, with a 1-10 severity score.

    Validation lives in the API schemas, but the core invariants are repeated
    as database constraints so that no other write path (scripts, future
    services) can store an out-of-range severity or a blank description.

    The unique (patient_id, timestamp) constraint doubles as the index that
    serves the main query: "all logs for patient X ordered by time".
    """

    __tablename__ = "symptom_logs"
    __table_args__ = (
        UniqueConstraint("patient_id", "timestamp", name="uq_symptom_logs_patient_timestamp"),
        UniqueConstraint("patient_id", "client_request_id", name="uq_symptom_logs_patient_request"),
        CheckConstraint(
            f"severity BETWEEN {SEVERITY_MIN} AND {SEVERITY_MAX}",
            name="ck_symptom_logs_severity_range",
        ),
        CheckConstraint("length(trim(description)) > 0", name="ck_symptom_logs_description_not_blank"),
        CheckConstraint(
            "body_area IS NULL OR body_area IN (" + ", ".join(f"'{a}'" for a in BODY_AREAS) + ")",
            name="ck_symptom_logs_body_area_known",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    patient_id: Mapped[str] = mapped_column(String(PATIENT_ID_MAX_LENGTH), nullable=False)
    description: Mapped[str] = mapped_column(String(DESCRIPTION_MAX_LENGTH), nullable=False)
    severity: Mapped[int] = mapped_column(Integer, nullable=False)
    timestamp: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)
    # Optional: added after launch, so older rows have no location.
    body_area: Mapped[str | None] = mapped_column(String(BODY_AREA_MAX_LENGTH), nullable=True)
    # Idempotency key sent by the client; a retry with the same key returns
    # this entry instead of creating a duplicate. Never exposed in responses.
    client_request_id: Mapped[str | None] = mapped_column(String(REQUEST_KEY_MAX_LENGTH), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, default=_utcnow)

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"<SymptomLog id={self.id} patient={self.patient_id!r} severity={self.severity}>"
