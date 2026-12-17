"""Alembic migrations: fresh databases, legacy databases, and model parity."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

import pytest
from alembic.autogenerate import compare_metadata
from alembic.runtime.migration import MigrationContext
from sqlalchemy import Engine, create_engine, inspect, text
from sqlalchemy.exc import IntegrityError

from app.database import Base, create_db_engine, create_session_factory, init_db
from app.repository import SymptomRepository

HEAD = "0003_idempotency_key"

ORIGINAL_SCHEMA = (
    "CREATE TABLE symptom_logs (id INTEGER PRIMARY KEY, patient_id VARCHAR(64) NOT NULL, "
    "description VARCHAR(500) NOT NULL, severity INTEGER NOT NULL, timestamp DATETIME NOT NULL, "
    "created_at DATETIME NOT NULL, "
    "CONSTRAINT uq_symptom_logs_patient_timestamp UNIQUE (patient_id, timestamp), "
    "CONSTRAINT ck_symptom_logs_severity_range CHECK (severity BETWEEN 1 AND 10), "
    "CONSTRAINT ck_symptom_logs_description_not_blank CHECK (length(trim(description)) > 0))"
)
OLD_ROW = (
    "INSERT INTO symptom_logs (patient_id, description, severity, timestamp, created_at) "
    "VALUES ('p', 'Old entry', 4, '2026-12-01 08:00:00.000000', '2026-12-01 08:00:00.000000')"
)


@pytest.fixture
def engine(tmp_path: Path):
    db = create_db_engine(f"sqlite:///{tmp_path / 'm.db'}")
    yield db
    db.dispose()


def _version(engine: Engine) -> str:
    with engine.connect() as connection:
        return connection.execute(text("SELECT version_num FROM alembic_version")).scalar_one()


def _checks(engine: Engine) -> set[str]:
    return {c["name"] for c in inspect(engine).get_check_constraints("symptom_logs")}


def _logs(engine: Engine):
    session = create_session_factory(engine)()
    try:
        return SymptomRepository(session).list_for_patient("p")
    finally:
        session.close()


def test_fresh_database_is_built_by_migrations(engine: Engine) -> None:
    init_db(engine)

    assert _version(engine) == HEAD
    assert "ck_symptom_logs_body_area_known" in _checks(engine)


def test_migrations_produce_exactly_the_schema_the_models_describe(engine: Engine) -> None:
    init_db(engine)

    with engine.connect() as connection:
        diff = compare_metadata(MigrationContext.configure(connection), Base.metadata)

    assert diff == []


def test_running_twice_is_harmless(engine: Engine) -> None:
    init_db(engine)
    init_db(engine)

    assert _version(engine) == HEAD


def test_original_pre_alembic_database_is_upgraded_and_keeps_its_rows(engine: Engine) -> None:
    with engine.begin() as connection:
        connection.execute(text(ORIGINAL_SCHEMA))
        connection.execute(text(OLD_ROW))

    init_db(engine)

    assert _version(engine) == HEAD
    assert [(log.description, log.body_area) for log in _logs(engine)] == [("Old entry", None)]


def test_database_patched_by_the_old_startup_step_gains_the_missing_constraint(engine: Engine) -> None:
    # What the pre-Alembic version did to existing databases: column, no CHECK.
    with engine.begin() as connection:
        connection.execute(text(ORIGINAL_SCHEMA))
        connection.execute(text("ALTER TABLE symptom_logs ADD COLUMN body_area VARCHAR(16)"))
        connection.execute(text(OLD_ROW))

    init_db(engine)

    assert "ck_symptom_logs_body_area_known" in _checks(engine)
    assert len(_logs(engine)) == 1
    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(text(
            "INSERT INTO symptom_logs (patient_id, description, severity, timestamp, created_at, body_area) "
            "VALUES ('p', 'x', 3, '2026-12-02 08:00:00.000000', '2026-12-02 08:00:00.000000', 'tail')"
        ))


def test_new_entries_work_after_upgrading_a_legacy_database(engine: Engine) -> None:
    with engine.begin() as connection:
        connection.execute(text(ORIGINAL_SCHEMA))
        connection.execute(text(OLD_ROW))
    init_db(engine)

    session = create_session_factory(engine)()
    try:
        SymptomRepository(session).add(
            patient_id="p", description="New", severity=5,
            timestamp=datetime(2026, 12, 2, tzinfo=timezone.utc), body_area="head",
        )
    finally:
        session.close()

    assert [log.body_area for log in _logs(engine)] == [None, "head"]


def test_cli_config_points_at_the_migrations() -> None:
    from alembic.config import Config
    from alembic.script import ScriptDirectory

    config = Config(str(Path(__file__).resolve().parent.parent / "alembic.ini"))

    assert ScriptDirectory.from_config(config).get_current_head() == HEAD


def test_plain_create_engine_url_also_works(tmp_path: Path) -> None:
    raw = create_engine(f"sqlite:///{tmp_path / 'raw.db'}")
    try:
        init_db(raw)
        assert _version(raw) == HEAD
    finally:
        raw.dispose()


def test_database_created_by_the_pre_alembic_app_is_adopted_without_rebuilding(engine: Engine) -> None:
    # The previous release built the schema with metadata.create_all (incl. the CHECK).
    from app import models  # noqa: F401

    Base.metadata.create_all(engine)
    with engine.begin() as connection:  # that release had no idempotency column
        connection.execute(text("DROP INDEX IF EXISTS uq_symptom_logs_patient_request"))
    with engine.begin() as connection:
        rebuilt = ORIGINAL_SCHEMA.replace(
            "created_at DATETIME NOT NULL, ",
            "created_at DATETIME NOT NULL, body_area VARCHAR(16), ",
        ).replace(
            "CHECK (length(trim(description)) > 0))",
            "CHECK (length(trim(description)) > 0), CONSTRAINT ck_symptom_logs_body_area_known "
            "CHECK (body_area IS NULL OR body_area IN ('head')))",
        )
        connection.execute(text("DROP TABLE symptom_logs"))
        connection.execute(text(rebuilt))
        connection.execute(text(OLD_ROW))

    init_db(engine)

    assert _version(engine) == HEAD
    assert len(_logs(engine)) == 1
    assert "client_request_id" in {c["name"] for c in inspect(engine).get_columns("symptom_logs")}


def test_database_already_at_the_idempotency_schema_is_adopted(engine: Engine) -> None:
    # A database whose schema already matches head but has no version table.
    from app import models  # noqa: F401

    Base.metadata.create_all(engine)

    init_db(engine)

    assert _version(engine) == HEAD


def test_upgrading_from_0002_adds_the_idempotency_key(tmp_path: Path) -> None:
    from alembic import command
    from alembic.config import Config

    from app.database import MIGRATIONS_DIR

    engine = create_db_engine(f"sqlite:///{tmp_path / 'step.db'}")
    try:
        config = Config()
        config.set_main_option("script_location", str(MIGRATIONS_DIR))
        with engine.begin() as connection:
            config.attributes["connection"] = connection
            command.upgrade(config, "0002_body_area")
            connection.execute(text(OLD_ROW))
        init_db(engine)

        columns = {c["name"] for c in inspect(engine).get_columns("symptom_logs")}
        uniques = {u["name"] for u in inspect(engine).get_unique_constraints("symptom_logs")}
        assert "client_request_id" in columns
        assert "uq_symptom_logs_patient_request" in uniques
        assert len(_logs(engine)) == 1
    finally:
        engine.dispose()
