"""Initial schema: symptom logs.

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-16
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "0001_initial"
down_revision: str | None = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "symptom_logs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("patient_id", sa.String(64), nullable=False),
        sa.Column("description", sa.String(500), nullable=False),
        sa.Column("severity", sa.Integer(), nullable=False),
        sa.Column("timestamp", sa.DateTime(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("patient_id", "timestamp", name="uq_symptom_logs_patient_timestamp"),
        sa.CheckConstraint("severity BETWEEN 1 AND 10", name="ck_symptom_logs_severity_range"),
        sa.CheckConstraint("length(trim(description)) > 0", name="ck_symptom_logs_description_not_blank"),
    )


def downgrade() -> None:
    op.drop_table("symptom_logs")
