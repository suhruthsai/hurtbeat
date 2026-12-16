"""Database engine, session factory and the declarative base.

The engine is created by the application factory (not at import time) so that
tests can point each app instance at its own throwaway database.
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import DateTime, create_engine
from sqlalchemy.engine import Dialect, Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.types import TypeDecorator


class Base(DeclarativeBase):
    pass


class UTCDateTime(TypeDecorator[datetime]):
    """Store datetimes as naive UTC, always hand back timezone-aware UTC.

    SQLite has no native timezone support and silently drops tzinfo. This type
    makes the contract explicit: naive datetimes are rejected on write (they are
    ambiguous for medical records), and every value read back is aware UTC.
    Because all stored values share one format and one zone, ORDER BY on the
    column is a correct chronological sort.
    """

    impl = DateTime
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        if value is None:
            return None
        if value.tzinfo is None:
            raise ValueError("Refusing to store a naive datetime; attach a timezone first.")
        return value.astimezone(timezone.utc).replace(tzinfo=None)

    def process_result_value(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        if value is None:
            return None
        return value.replace(tzinfo=timezone.utc)


def create_db_engine(database_url: str) -> Engine:
    connect_args = {"check_same_thread": False} if database_url.startswith("sqlite") else {}
    return create_engine(database_url, connect_args=connect_args)


def create_session_factory(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def init_db(engine: Engine) -> None:
    """Create tables if they do not exist.

    A migration tool (Alembic) would replace this once the schema starts
    evolving; for a single-table prototype it would be ceremony.
    """
    from app import models  # noqa: F401  (register models on Base.metadata)

    Base.metadata.create_all(engine)
