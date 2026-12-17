"""Idempotency key per entry, unique per patient.

Revision ID: 0003_idempotency_key
Revises: 0002_body_area
Create Date: 2026-12-17

Lets a client retry a submission (e.g. after a timeout) without creating a
duplicate. NULLs are allowed for entries logged without a key; SQLite and
PostgreSQL both treat NULLs as distinct in unique constraints.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "0003_idempotency_key"
down_revision: str | None = "0002_body_area"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("symptom_logs") as batch:
        batch.add_column(sa.Column("client_request_id", sa.String(64), nullable=True))
        batch.create_unique_constraint("uq_symptom_logs_patient_request", ["patient_id", "client_request_id"])


def downgrade() -> None:
    with op.batch_alter_table("symptom_logs") as batch:
        batch.drop_constraint("uq_symptom_logs_patient_request", type_="unique")
        batch.drop_column("client_request_id")
