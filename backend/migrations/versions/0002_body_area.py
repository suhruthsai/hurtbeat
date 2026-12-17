"""Optional body area, constrained to a known set.

Revision ID: 0002_body_area
Revises: 0001_initial
Create Date: 2026-12-17

Tolerates databases where an earlier, pre-Alembic startup step already
added the column (without its CHECK constraint): the column is only added
if missing, and the constraint is always added.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision: str = "0002_body_area"
down_revision: str | None = "0001_initial"
branch_labels = None
depends_on = None

BODY_AREAS = (
    "head", "neck", "chest", "abdomen", "pelvis", "upper_back", "lower_back",
    "left_arm", "right_arm", "left_leg", "right_leg", "general",
)  # frozen copy: migrations must not change when the app's list does


def upgrade() -> None:
    columns = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("symptom_logs")}
    with op.batch_alter_table("symptom_logs") as batch:
        if "body_area" not in columns:
            batch.add_column(sa.Column("body_area", sa.String(16), nullable=True))
        batch.create_check_constraint(
            "ck_symptom_logs_body_area_known",
            "body_area IS NULL OR body_area IN (" + ", ".join(f"'{a}'" for a in BODY_AREAS) + ")",
        )


def downgrade() -> None:
    with op.batch_alter_table("symptom_logs") as batch:
        batch.drop_constraint("ck_symptom_logs_body_area_known", type_="check")
        batch.drop_column("body_area")
