"""Dono pode excluir assinatura e pacote: ficam no banco, marcados com quem excluiu e quando.

Revision ID: 1c8cb0e2be2c
Revises: 8b2e4f6a1c09
Create Date: 2026-12-15 15:57:08
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "1c8cb0e2be2c"
down_revision: str | None = "8b2e4f6a1c09"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    for table in ("subscription_plans", "package_plans"):
        op.add_column(table, sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
        op.add_column(table, sa.Column("deleted_by", sa.String(length=120), nullable=True))


def downgrade() -> None:
    for table in ("subscription_plans", "package_plans"):
        op.drop_column(table, "deleted_by")
        op.drop_column(table, "deleted_at")
