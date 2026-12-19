"""HTTP routes for symptom logs. Thin by design: validate, delegate, shape the response."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Header, Path, Query, Response, status

from app import insights, summary, trends
from app.dependencies import get_clock, get_repository, get_summarizer, get_timezone
from app.domain import InvalidRangeError
from app.pagination import Cursor
from app.repository import SymptomRepository
from app.services import log_symptom
from app.schemas import (
    PATIENT_ID_PATTERN,
    REQUEST_KEY_PATTERN,
    AlertOut,
    BodyAreaFrequencyOut,
    DirectionOut,
    ErrorResponse,
    InsightsResponse,
    SeverityTrendResponse,
    SymptomFrequencyOut,
    SummaryResponse,
    DoctorSummaryOut,
    SymptomCreate,
    SymptomCreatedResponse,
    SymptomListResponse,
    SymptomRead,
    TimeOfDayOut,
    TrendPoint,
)

router = APIRouter(prefix="/api", tags=["symptoms"])

Repo = Annotated[SymptomRepository, Depends(get_repository)]
Now = Annotated[datetime, Depends(get_clock)]
Zone = Annotated[ZoneInfo, Depends(get_timezone)]
AI = Annotated[summary.Summarizer | None, Depends(get_summarizer)]
PatientIdPath = Annotated[str, Path(pattern=PATIENT_ID_PATTERN, examples=["patient-001"])]

_ERRORS = {
    422: {"model": ErrorResponse, "description": "Invalid input"},
    500: {"model": ErrorResponse, "description": "Unexpected server error"},
}


@router.post(
    "/symptoms",
    status_code=status.HTTP_201_CREATED,
    response_model=SymptomCreatedResponse,
    responses={
        **_ERRORS,
        409: {"model": ErrorResponse, "description": "Duplicate timestamp, or idempotency key reused for different content"},
    },
    summary="Log a new symptom",
    description=(
        "Send an `Idempotency-Key` header (e.g. a UUID) to make retries safe: repeating a request "
        "with the same key and content returns the original entry (header `Idempotent-Replayed: true`) "
        "instead of creating a duplicate."
    ),
)
def create_symptom(
    payload: SymptomCreate,
    repo: Repo,
    now: Now,
    response: Response,
    idempotency_key: Annotated[
        str | None, Header(alias="Idempotency-Key", pattern=REQUEST_KEY_PATTERN, examples=["2b0f6c9e-6a1d-4c1e-9d0a-7e2f5c3b8a41"])
    ] = None,
) -> SymptomCreatedResponse:
    result = log_symptom(repo, payload, now, idempotency_key)
    if result.replayed:
        response.headers["Idempotent-Replayed"] = "true"
    return SymptomCreatedResponse(message="Symptom logged successfully.", data=SymptomRead.model_validate(result.log))


@router.get(
    "/patients/{patient_id}/symptoms",
    response_model=SymptomListResponse,
    responses=_ERRORS,
    summary="List a patient's symptom logs, oldest first",
    description=(
        "Without parameters, returns every log sorted ascending by timestamp. Optionally filter by "
        "time (`from` inclusive, `to` exclusive, ISO 8601 with timezone) and page with `limit`; pass "
        "the returned `next_cursor` as `after` to continue."
    ),
)
def list_symptoms(
    patient_id: PatientIdPath,
    repo: Repo,
    start: Annotated[datetime | None, Query(alias="from", examples=["2026-11-01T00:00:00Z"])] = None,
    end: Annotated[datetime | None, Query(alias="to", examples=["2026-12-01T00:00:00Z"])] = None,
    limit: Annotated[int | None, Query(ge=1, le=500)] = None,
    after: Annotated[str | None, Query(max_length=200, description="Cursor from a previous page")] = None,
) -> SymptomListResponse:
    # An unknown patient is not an error: there is no patient registry, and
    # "no logs yet" is a normal state for a new patient.
    for field, bound in (("from", start), ("to", end)):
        if bound is not None and bound.tzinfo is None:
            raise InvalidRangeError(field, f"'{field}' must include a timezone (e.g. 'Z').")
    if start is not None and end is not None and start >= end:
        raise InvalidRangeError("to", "'to' must be later than 'from'.")

    cursor = Cursor.decode(after) if after is not None else None
    # Fetch one extra row to know whether another page exists.
    rows = repo.list_for_patient(
        patient_id, start=start, end=end, after=cursor, limit=None if limit is None else limit + 1
    )
    has_more = limit is not None and len(rows) > limit
    page = rows[:limit] if has_more else rows
    last = page[-1] if has_more and page else None
    return SymptomListResponse(
        patient_id=patient_id,
        count=len(page),
        data=[SymptomRead.model_validate(log) for log in page],
        next_cursor=Cursor(last.timestamp, last.id).encode() if last else None,
    )


@router.get(
    "/patients/{patient_id}/symptoms/trend",
    response_model=SeverityTrendResponse,
    responses=_ERRORS,
    summary="Average daily severity over the last N days",
)
def severity_trend(
    patient_id: PatientIdPath,
    repo: Repo,
    now: Now,
    zone: Zone,
    days: Annotated[int, Query(ge=1, le=365)] = 30,
) -> SeverityTrendResponse:
    window = trends.trend_window(now.astimezone(timezone.utc), days, zone)
    # Include the week before the window so the first day's rolling average is complete.
    with_history = repo.list_for_patient(patient_id, start=window.history_start_utc, end=window.end_utc)
    logs = [log for log in with_history if log.timestamp >= window.start_utc]
    points = trends.daily_averages(with_history, window, zone)
    return SeverityTrendResponse(
        patient_id=patient_id,
        timezone=zone.key,
        days=days,
        start_date=window.start_date,
        end_date=window.end_date,
        overall_average=trends.overall_average(logs),
        total_entries=len(logs),
        points=[
            TrendPoint(
                date=p.day,
                average_severity=p.average_severity,
                entry_count=p.entry_count,
                min_severity=p.min_severity,
                max_severity=p.max_severity,
                rolling_average_7d=p.rolling_average,
            )
            for p in points
        ],
    )


INSIGHT_DAYS = 30


@router.get(
    "/patients/{patient_id}/insights",
    response_model=InsightsResponse,
    responses=_ERRORS,
    summary="Rule-based insights over the last 30 days",
)
def symptom_insights(patient_id: PatientIdPath, repo: Repo, now: Now, zone: Zone) -> InsightsResponse:
    window = trends.trend_window(now.astimezone(timezone.utc), INSIGHT_DAYS, zone)
    logs = repo.list_for_patient(patient_id, start=window.start_utc, end=window.end_utc)
    result = insights.build_insights(logs, now, zone)
    pattern = result.time_of_day
    return InsightsResponse(
        patient_id=patient_id,
        timezone=zone.key,
        days=INSIGHT_DAYS,
        start_date=window.start_date,
        end_date=window.end_date,
        total_entries=len(logs),
        days_logged=len({log.timestamp.astimezone(zone).date() for log in logs}),
        average_severity=trends.overall_average(logs),
        severe_count=result.severe_count,
        direction=DirectionOut(
            status=result.direction.status.value,
            recent_average=result.direction.recent_average,
            previous_average=result.direction.previous_average,
            change_percent=result.direction.change_percent,
        ),
        top_symptoms=[
            SymptomFrequencyOut(symptom=s.symptom, count=s.count, average_severity=s.average_severity)
            for s in result.top_symptoms
        ],
        body_areas=[
            BodyAreaFrequencyOut(area=a.area, count=a.count, average_severity=a.average_severity)
            for a in result.body_areas
        ],
        time_of_day=(
            TimeOfDayOut(
                period=pattern.period.value,
                average_severity=pattern.average_severity,
                entry_count=pattern.entry_count,
                overall_average=pattern.overall_average,
            )
            if pattern
            else None
        ),
        severe_episodes=[SymptomRead.model_validate(log) for log in result.severe_episodes],
        alerts=[AlertOut(level=a.level.value, code=a.code, message=a.message) for a in result.alerts],
    )


@router.post(
    "/patients/{patient_id}/summary",
    response_model=SummaryResponse,
    responses=_ERRORS,
    summary="Doctor-facing summary of the last 30 days (AI when configured, rules otherwise)",
)
def doctor_summary(patient_id: PatientIdPath, repo: Repo, now: Now, zone: Zone, ai: AI) -> SummaryResponse:
    # POST, not GET: it can call a paid external service, so it should only run
    # when the patient asks, never from a prefetch or a cached link.
    window = trends.trend_window(now.astimezone(timezone.utc), INSIGHT_DAYS, zone)
    logs = repo.list_for_patient(patient_id, start=window.start_utc, end=window.end_utc)
    found = insights.build_insights(logs, now, zone)
    facts = summary.SummaryFacts(
        period_days=INSIGHT_DAYS,
        start_date=window.start_date,
        end_date=window.end_date,
        zone=zone,
        logs=logs,
        insights=found,
        average_severity=trends.overall_average(logs),
        days_logged=len({log.timestamp.astimezone(zone).date() for log in logs}),
    )
    result = summary.summarize(facts, ai)
    return SummaryResponse(
        patient_id=patient_id,
        timezone=zone.key,
        days=INSIGHT_DAYS,
        start_date=window.start_date,
        end_date=window.end_date,
        total_entries=len(logs),
        source=result.source,
        model=result.model,
        notice=result.notice,
        summary=DoctorSummaryOut(**result.summary.model_dump()),
        alerts=[AlertOut(level=a.level.value, code=a.code, message=a.message) for a in found.alerts],
    )
