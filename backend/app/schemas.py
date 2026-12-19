"""Request and response contracts for the public API.

All validation of user input happens here, at the edge, so the service and
repository layers can assume they are working with clean data. Error messages
are written for patients, not developers, because the frontend shows them.
"""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Annotated, Literal

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StrictInt,
    StringConstraints,
    field_validator,
)

from app.models import BODY_AREAS, DESCRIPTION_MAX_LENGTH, PATIENT_ID_MAX_LENGTH, SEVERITY_MAX, SEVERITY_MIN

# Letters, digits, '-' and '_'; must start with a letter or digit. Restricting
# the alphabet keeps IDs safe to place in URLs and log lines.
PATIENT_ID_PATTERN = rf"^[A-Za-z0-9][A-Za-z0-9_-]{{0,{PATIENT_ID_MAX_LENGTH - 1}}}$"

PatientId = Annotated[str, StringConstraints(pattern=PATIENT_ID_PATTERN)]

# Client-generated idempotency key, e.g. a UUID.
REQUEST_KEY_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9_-]{7,63}$"

BodyArea = Literal[
    "head", "neck", "chest", "abdomen", "pelvis", "upper_back", "lower_back",
    "left_arm", "right_arm", "left_leg", "right_leg", "general",
]
assert set(BodyArea.__args__) == set(BODY_AREAS), "schema and model body areas must match"  # type: ignore[attr-defined]


class SymptomCreate(BaseModel):
    """Payload for logging a new symptom."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "examples": [
                {
                    "patient_id": "patient-001",
                    "description": "Throbbing headache behind the eyes",
                    "severity": 6,
                    "timestamp": "2026-12-16T08:30:00Z",
                    "body_area": "head",
                }
            ]
        },
    )

    patient_id: PatientId
    description: str
    # StrictInt rejects 5.5, "5" and true: a severity score is a whole number.
    severity: StrictInt
    timestamp: AwareDatetime | None = Field(
        default=None,
        description="When the symptom occurred (ISO 8601 with timezone). Defaults to now.",
    )
    body_area: BodyArea | None = Field(
        default=None,
        description="Where it is felt (the patient's own left/right). Optional.",
    )

    @field_validator("description")
    @classmethod
    def _description_is_meaningful(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Description must not be empty.")
        if len(cleaned) > DESCRIPTION_MAX_LENGTH:
            raise ValueError(f"Description must be at most {DESCRIPTION_MAX_LENGTH} characters.")
        return cleaned

    @field_validator("severity")
    @classmethod
    def _severity_in_range(cls, value: int) -> int:
        if not SEVERITY_MIN <= value <= SEVERITY_MAX:
            raise ValueError(f"Severity must be between {SEVERITY_MIN} and {SEVERITY_MAX}.")
        return value

    @field_validator("timestamp")
    @classmethod
    def _timestamp_to_utc(cls, value: datetime | None) -> datetime | None:
        # The "not in the future" rule needs the injectable clock, so it lives
        # in app.domain.resolve_timestamp rather than here.
        return value.astimezone(timezone.utc) if value is not None else None


class SymptomRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    patient_id: str
    description: str
    severity: int
    timestamp: datetime
    body_area: str | None = None


class SymptomCreatedResponse(BaseModel):
    message: str
    data: SymptomRead


class SymptomListResponse(BaseModel):
    patient_id: str
    count: int = Field(description="Number of logs in this response")
    data: list[SymptomRead]
    next_cursor: str | None = Field(
        default=None, description="Pass as `after` to get the next page; null when there are no more logs."
    )


class TrendPoint(BaseModel):
    date: date
    average_severity: float | None = Field(description="Mean severity that day; null when nothing was logged.")
    entry_count: int
    min_severity: int | None = Field(default=None, description="Lowest score that day")
    max_severity: int | None = Field(default=None, description="Highest score that day")
    rolling_average_7d: float | None = Field(
        default=None, description="Mean of all entries in the 7 days ending this day; null if none."
    )


class SeverityTrendResponse(BaseModel):
    patient_id: str
    timezone: str
    days: int
    start_date: date
    end_date: date
    overall_average: float | None
    total_entries: int
    points: list[TrendPoint]


class DirectionOut(BaseModel):
    status: Literal["improving", "worsening", "stable", "insufficient_data"]
    recent_average: float | None = Field(description="Mean severity, last 14 days")
    previous_average: float | None = Field(description="Mean severity, the 14 days before")
    change_percent: float | None


class SymptomFrequencyOut(BaseModel):
    symptom: str
    count: int
    average_severity: float


class BodyAreaFrequencyOut(BaseModel):
    area: str
    count: int
    average_severity: float


class TimeOfDayOut(BaseModel):
    period: Literal["morning", "afternoon", "evening", "night"]
    average_severity: float
    entry_count: int
    overall_average: float


class AlertOut(BaseModel):
    level: Literal["urgent", "warning"]
    code: str
    message: str


class InsightsResponse(BaseModel):
    patient_id: str
    timezone: str
    days: int
    start_date: date
    end_date: date
    total_entries: int
    days_logged: int
    average_severity: float | None
    severe_count: int
    direction: DirectionOut
    top_symptoms: list[SymptomFrequencyOut]
    body_areas: list[BodyAreaFrequencyOut] = Field(description="Most affected areas, most frequent first")
    time_of_day: TimeOfDayOut | None
    severe_episodes: list[SymptomRead]
    alerts: list[AlertOut]


class DoctorSummaryOut(BaseModel):
    overview: str
    patterns: list[str]
    notable_episodes: list[str]
    questions_for_doctor: list[str]


class SummaryResponse(BaseModel):
    patient_id: str
    timezone: str
    days: int
    start_date: date
    end_date: date
    total_entries: int
    source: Literal["ai", "rules"] = Field(description="Who wrote the summary: the AI model, or the rule engine")
    model: str | None = Field(description="AI model used, when source is 'ai'")
    notice: str | None = Field(description="Why the rule-based summary was used instead of AI, if it was")
    summary: DoctorSummaryOut
    alerts: list[AlertOut] = Field(description="Safety alerts from the rule engine, whatever wrote the summary")


class ErrorDetail(BaseModel):
    field: str | None = None
    message: str


class ErrorBody(BaseModel):
    code: str
    message: str
    details: list[ErrorDetail] = []


class ErrorResponse(BaseModel):
    error: ErrorBody
