"""HTTP routes for symptom logs. Thin by design: validate, delegate, shape the response."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, Path, Query, status

from app import trends
from app.domain import resolve_timestamp
from app.dependencies import get_clock, get_repository
from app.errors import error_response
from app.repository import SymptomRepository
from app.schemas import (
    PATIENT_ID_PATTERN,
    ErrorDetail,
    ErrorResponse,
    SeverityTrendResponse,
    SymptomCreate,
    SymptomCreatedResponse,
    SymptomListResponse,
    SymptomRead,
    TrendPoint,
)

router = APIRouter(prefix="/api", tags=["symptoms"])

Repo = Annotated[SymptomRepository, Depends(get_repository)]
PatientIdPath = Annotated[str, Path(pattern=PATIENT_ID_PATTERN, examples=["patient-001"])]

_ERRORS = {
    422: {"model": ErrorResponse, "description": "Invalid input"},
    500: {"model": ErrorResponse, "description": "Unexpected server error"},
}


@router.post(
    "/symptoms",
    status_code=status.HTTP_201_CREATED,
    response_model=SymptomCreatedResponse,
    responses={**_ERRORS, 409: {"model": ErrorResponse, "description": "Duplicate timestamp"}},
    summary="Log a new symptom",
)
def create_symptom(
    payload: SymptomCreate,
    repo: Repo,
    now: Annotated[datetime, Depends(get_clock)],
) -> SymptomCreatedResponse:
    log = repo.add(
        patient_id=payload.patient_id,
        description=payload.description,
        severity=payload.severity,
        timestamp=resolve_timestamp(payload.timestamp, now),
    )
    return SymptomCreatedResponse(message="Symptom logged successfully.", data=SymptomRead.model_validate(log))


@router.get(
    "/patients/{patient_id}/symptoms",
    response_model=SymptomListResponse,
    responses=_ERRORS,
    summary="List a patient's symptom logs, oldest first",
)
def list_symptoms(patient_id: PatientIdPath, repo: Repo) -> SymptomListResponse:
    # An unknown patient is not an error: there is no patient registry, and
    # "no logs yet" is a normal state for a new patient.
    logs = repo.list_for_patient(patient_id)
    return SymptomListResponse(
        patient_id=patient_id,
        count=len(logs),
        data=[SymptomRead.model_validate(log) for log in logs],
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
    now: Annotated[datetime, Depends(get_clock)],
    days: Annotated[int, Query(ge=1, le=365)] = 30,
    tz: Annotated[str, Query(max_length=64, description="IANA timezone, e.g. Asia/Kolkata")] = "UTC",
):
    try:
        zone = ZoneInfo(tz)
    except (ZoneInfoNotFoundError, ValueError):
        return error_response(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "validation_error",
            "Some of the information provided is not valid.",
            [ErrorDetail(field="tz", message=f"Unknown timezone '{tz}'.")],
        )

    window = trends.trend_window(now.astimezone(timezone.utc), days, zone)
    logs = repo.list_for_patient(patient_id, start=window.start_utc, end=window.end_utc)
    points = trends.daily_averages(logs, window, zone)
    return SeverityTrendResponse(
        patient_id=patient_id,
        timezone=tz,
        days=days,
        start_date=window.start_date,
        end_date=window.end_date,
        overall_average=trends.overall_average(logs),
        total_entries=len(logs),
        points=[
            TrendPoint(date=p.day, average_severity=p.average_severity, entry_count=p.entry_count)
            for p in points
        ],
    )
