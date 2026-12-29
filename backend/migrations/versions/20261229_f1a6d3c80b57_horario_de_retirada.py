"""horário combinado para o cliente retirar o carro

Revision ID: f1a6d3c80b57
Revises: e4c9a1f7d620
Create Date: 2026-12-29 14:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f1a6d3c80b57"
down_revision: str | None = "e4c9a1f7d620"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("service_orders", sa.Column("pickup_at", sa.DateTime(timezone=True)))


def downgrade() -> None:
    op.drop_column("service_orders", "pickup_at")
