"""Seed the database with realistic demo data for one patient.

    python -m scripts.seed            # adds data for patient-001
    python -m scripts.seed --reset    # deletes that patient's logs first

The story: a patient with recurring migraines logs symptoms for ~6 weeks.
Severity climbs over the first fortnight, a preventive treatment starts around
day 18, and scores trend down afterwards, with the occasional bad day. This is
the kind of pattern the trend chart is meant to make obvious to a clinician.
Deterministic (fixed RNG seed) so demos and screenshots are reproducible.
"""

from __future__ import annotations

import argparse
import random
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete

from app.config import load_settings
from app.database import create_db_engine, create_session_factory, init_db
from app.models import SymptomLog
from app.repository import DuplicateSymptomError, SymptomRepository

PATIENT_ID = "patient-001"
DAYS = 42

SYMPTOMS = [
    "Throbbing headache on the left side",
    "Headache with sensitivity to light",
    "Nausea with headache",
    "Dull pressure behind the eyes",
    "Visual aura (zig-zag lines) before headache",
    "Neck stiffness and tension",
    "Fatigue after poor sleep",
    "Dizziness when standing up",
]


# Where each seeded symptom is felt, so the body map has a realistic story.
BODY_AREA_FOR = {
    "Throbbing headache on the left side": "head",
    "Headache with sensitivity to light": "head",
    "Nausea with headache": "abdomen",
    "Dull pressure behind the eyes": "head",
    "Visual aura (zig-zag lines) before headache": "head",
    "Neck stiffness and tension": "neck",
    "Fatigue after poor sleep": "general",
    "Dizziness when standing up": "general",
}


def _severity_for(day: int, rng: random.Random) -> int:
    if day < 18:  # untreated: worsening
        base = 4 + day * 0.2
    else:  # on treatment: gradual improvement
        base = 7.4 - (day - 18) * 0.18
    if rng.random() < 0.08:  # occasional flare
        base += 3
    return max(1, min(10, round(base + rng.uniform(-1.2, 1.2))))


def seed(reset: bool, database_url: str | None = None) -> int:
    """Insert demo logs and return how many were created."""
    engine = create_db_engine(database_url or load_settings().database_url)
    init_db(engine)
    session = create_session_factory(engine)()
    rng = random.Random(42)
    try:
        if reset:
            session.execute(delete(SymptomLog).where(SymptomLog.patient_id == PATIENT_ID))
            session.commit()

        repo = SymptomRepository(session)
        start = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0) - timedelta(days=DAYS)
        created = 0
        for day in range(DAYS):
            if rng.random() < 0.2:  # realistic gaps: patients skip days
                continue
            for _ in range(rng.choice([1, 1, 1, 2])):
                when = start + timedelta(days=day, hours=rng.randint(7, 22), minutes=rng.choice([0, 15, 30, 45]))
                try:
                    description = rng.choice(SYMPTOMS)
                    repo.add(
                        patient_id=PATIENT_ID,
                        description=description,
                        severity=_severity_for(day, rng),
                        timestamp=when,
                        body_area=BODY_AREA_FOR.get(description),
                    )
                    created += 1
                except DuplicateSymptomError:
                    continue
        return created
    finally:
        session.close()
        engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--reset", action="store_true", help=f"delete existing logs for {PATIENT_ID} first")
    args = parser.parse_args()
    print(f"Seeded {seed(args.reset)} symptom logs for {PATIENT_ID}.")


if __name__ == "__main__":
    main()
