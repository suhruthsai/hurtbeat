"""One consistent error envelope for every failure the API can return.

    {"error": {"code": "...", "message": "...", "details": [{"field": "...", "message": "..."}]}}

The frontend relies on this shape to show field-level messages next to inputs
and a general message otherwise. Unexpected exceptions are logged server-side
and returned as a generic 500 so internals (SQL, stack traces) never leak.
"""

from __future__ import annotations

import logging
from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.domain import FutureTimestampError, InvalidRangeError, InvalidTimezoneError
from app.pagination import InvalidCursorError
from app.repository import DuplicateSymptomError
from app.services import IdempotencyConflictError
from app.schemas import ErrorBody, ErrorDetail, ErrorResponse

logger = logging.getLogger("hurtbeat")

# Friendlier wording for pydantic's built-in (non-custom) error types.
_FRIENDLY_MESSAGES: dict[str, str] = {
    "missing": "This field is required.",
    "int_type": "Must be a whole number.",
    "string_type": "Must be text.",
    "timezone_aware": "Timestamp must include a timezone (e.g. 'Z' or '+05:30').",
    "datetime_parsing": "Timestamp must be a valid ISO 8601 date and time.",
    "datetime_from_date_parsing": "Timestamp must be a valid ISO 8601 date and time.",
    "extra_forbidden": "Unexpected field.",
    "literal_error": "Choose one of the listed options.",
    "json_invalid": "Request body is not valid JSON.",
}

_FIELD_SPECIFIC: dict[tuple[str, str], str] = {
    ("patient_id", "string_pattern_mismatch"): (
        "Patient ID must be 1-64 characters: letters, digits, '-' or '_'."
    ),
    ("days", "greater_than_equal"): "days must be between 1 and 365.",
    ("limit", "greater_than_equal"): "limit must be between 1 and 500.",
    ("limit", "less_than_equal"): "limit must be between 1 and 500.",
    ("days", "less_than_equal"): "days must be between 1 and 365.",
    ("body_area", "literal_error"): "Choose a body area from the map, or leave it empty.",
    ("Idempotency-Key", "string_pattern_mismatch"): "Idempotency-Key must be 8-64 letters, digits, '-' or '_'.",
}


def error_response(
    status_code: int, code: str, message: str, details: list[ErrorDetail] | None = None
) -> JSONResponse:
    body = ErrorResponse(error=ErrorBody(code=code, message=message, details=details or []))
    return JSONResponse(status_code=status_code, content=body.model_dump())


def _field_name(loc: tuple[Any, ...]) -> str | None:
    # loc looks like ("body", "severity") or ("path", "patient_id") or ("query", "days").
    parts = [str(p) for p in loc if p not in ("body", "path", "query", "header")]
    return ".".join(parts) or None


def _message_for(error: dict[str, Any], field: str | None) -> str:
    err_type = error.get("type", "")
    if field and (field, err_type) in _FIELD_SPECIFIC:
        return _FIELD_SPECIFIC[(field, err_type)]
    if err_type == "value_error":
        # Messages raised by our own validators: drop pydantic's "Value error, " prefix.
        return str(error.get("ctx", {}).get("error", error.get("msg", "Invalid value.")))
    return _FRIENDLY_MESSAGES.get(err_type, error.get("msg", "Invalid value."))


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError) -> JSONResponse:
        details = []
        for error in exc.errors():
            field = _field_name(tuple(error.get("loc", ())))
            details.append(ErrorDetail(field=field, message=_message_for(error, field)))
        return error_response(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "validation_error",
            "Some of the information provided is not valid.",
            details,
        )

    @app.exception_handler(InvalidTimezoneError)
    async def _timezone(_: Request, exc: InvalidTimezoneError) -> JSONResponse:
        return error_response(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "validation_error",
            "Some of the information provided is not valid.",
            [ErrorDetail(field="tz", message=f"Unknown timezone '{exc.name}'.")],
        )

    @app.exception_handler(InvalidCursorError)
    async def _cursor(_: Request, __: InvalidCursorError) -> JSONResponse:
        return error_response(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "validation_error",
            "Some of the information provided is not valid.",
            [ErrorDetail(field="after", message="This page cursor is not valid. Start again without 'after'.")],
        )

    @app.exception_handler(InvalidRangeError)
    async def _range(_: Request, exc: InvalidRangeError) -> JSONResponse:
        return error_response(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "validation_error",
            "Some of the information provided is not valid.",
            [ErrorDetail(field=exc.field, message=exc.message)],
        )

    @app.exception_handler(FutureTimestampError)
    async def _future(_: Request, __: FutureTimestampError) -> JSONResponse:
        return error_response(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "validation_error",
            "Some of the information provided is not valid.",
            [ErrorDetail(field="timestamp", message="Timestamp cannot be in the future.")],
        )

    @app.exception_handler(IdempotencyConflictError)
    async def _idempotency(_: Request, __: IdempotencyConflictError) -> JSONResponse:
        return error_response(
            status.HTTP_409_CONFLICT,
            "idempotency_conflict",
            "This Idempotency-Key was already used for a different entry. Use a new key for a new entry.",
        )

    @app.exception_handler(DuplicateSymptomError)
    async def _duplicate(_: Request, __: DuplicateSymptomError) -> JSONResponse:
        return error_response(
            status.HTTP_409_CONFLICT,
            "duplicate_entry",
            "A symptom is already logged for this patient at exactly this time.",
            [ErrorDetail(field="timestamp", message="Choose a different time for this entry.")],
        )

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        code = "not_found" if exc.status_code == 404 else "http_error"
        return error_response(exc.status_code, code, str(exc.detail))

    @app.exception_handler(Exception)
    async def _unexpected(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path, exc_info=exc)
        return error_response(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "internal_error",
            "Something went wrong on our side. Your data was not changed; please try again.",
        )
