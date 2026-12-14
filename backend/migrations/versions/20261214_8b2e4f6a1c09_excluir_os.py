"""Dono pode excluir OS: a OS fica no banco, marcada com quem excluiu e quando.

Revision ID: 8b2e4f6a1c09
Revises: 7a1c2d3e4f50
Create Date: 2026-12-14 17:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "8b2e4f6a1c09"
down_revision: str | None = "7a1c2d3e4f50"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "service_orders", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column("service_orders", sa.Column("deleted_by", sa.String(length=80), nullable=True))


def downgrade() -> None:
    op.drop_column("service_orders", "deleted_by")
    op.drop_column("service_orders", "deleted_at")
