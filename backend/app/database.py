"""Database engine, session factory and the declarative base.

The engine is created by the application factory (not at import time) so that
tests can point each app instance at its own throwaway database.
"""

from __future__ import annotations

from datetime import datetime, timezone

from pathlib import Path

from sqlalchemy import Connection, DateTime, create_engine, inspect
from sqlalchemy.engine import Dialect, Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.types import TypeDecorator


MIGRATIONS_DIR = Path(__file__).resolve().parent.parent / "migrations"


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
    """Bring the database schema up to the latest Alembic migration.

    Runs on startup, so a fresh checkout or an older database "just works".
    Databases created before Alembic was introduced (tables but no
    `alembic_version`) are first stamped with the revision their schema
    matches, then upgraded.
    """
    from alembic import command
    from alembic.config import Config

    config = Config()
    config.set_main_option("script_location", str(MIGRATIONS_DIR))
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        legacy_revision = _revision_of_unversioned_schema(connection)
        if legacy_revision is not None:
            command.stamp(config, legacy_revision)
        command.upgrade(config, "head")


def _revision_of_unversioned_schema(connection: Connection) -> str | None:
    """Which migration an un-versioned (pre-Alembic) database already matches."""
    inspector = inspect(connection)
    tables = set(inspector.get_table_names())
    if "symptom_logs" not in tables or "alembic_version" in tables:
        return None
    columns = {column["name"] for column in inspector.get_columns("symptom_logs")}
    checks = {check["name"] for check in inspector.get_check_constraints("symptom_logs")}
    if "client_request_id" in columns:
        return "0003_idempotency_key"
    if "body_area" in columns and "ck_symptom_logs_body_area_known" in checks:
        return "0002_body_area"
    # Either the original schema, or body_area added without its constraint by
    # the old startup step; 0002 handles both.
    return "0001_initial"
