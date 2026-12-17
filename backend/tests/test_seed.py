"""The demo seed script produces valid, deterministic data."""

from __future__ import annotations

from pathlib import Path

from app.database import create_db_engine, create_session_factory
from app.repository import SymptomRepository
from scripts.seed import PATIENT_ID, seed


def _logs(url: str):
    engine = create_db_engine(url)
    session = create_session_factory(engine)()
    try:
        return SymptomRepository(session).list_for_patient(PATIENT_ID)
    finally:
        session.close()
        engine.dispose()


def test_seed_creates_valid_chronological_logs(tmp_path: Path) -> None:
    url = f"sqlite:///{tmp_path / 'seed.db'}"

    created = seed(reset=False, database_url=url)
    logs = _logs(url)

    assert created == len(logs) >= 20
    assert all(1 <= log.severity <= 10 for log in logs)
    assert all(log.body_area is not None for log in logs)
    assert [log.timestamp for log in logs] == sorted(log.timestamp for log in logs)


def test_reset_makes_seeding_repeatable(tmp_path: Path) -> None:
    url = f"sqlite:///{tmp_path / 'seed.db'}"

    first = seed(reset=False, database_url=url)
    second = seed(reset=True, database_url=url)

    assert first == second == len(_logs(url))
