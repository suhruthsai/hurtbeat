"""FastAPI dependencies. Overridable in tests via `app.dependency_overrides`."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import datetime, timezone
from typing import Annotated
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import Depends, Query, Request
from sqlalchemy.orm import Session

from app.domain import InvalidTimezoneError
from app.repository import SymptomRepository


def get_session(request: Request) -> Iterator[Session]:
    session = request.app.state.session_factory()
    try:
        yield session
    finally:
        session.close()


def get_clock() -> datetime:
    """Current time. A dependency so tests can freeze 'now' for trend windows."""
    return datetime.now(timezone.utc)


def get_repository(session: Session = Depends(get_session)) -> SymptomRepository:
    return SymptomRepository(session)


def get_timezone(
    tz: Annotated[str, Query(max_length=64, description="IANA timezone, e.g. Asia/Kolkata")] = "UTC",
) -> ZoneInfo:
    """The patient's timezone, used to decide which calendar day an entry belongs to."""
    try:
        return ZoneInfo(tz)
    except (ZoneInfoNotFoundError, ValueError) as exc:  # ValueError: malformed keys like "../x"
        raise InvalidTimezoneError(tz) from exc
