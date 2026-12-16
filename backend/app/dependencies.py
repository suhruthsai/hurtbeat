"""FastAPI dependencies. Overridable in tests via `app.dependency_overrides`."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import datetime, timezone

from fastapi import Depends, Request
from sqlalchemy.orm import Session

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
