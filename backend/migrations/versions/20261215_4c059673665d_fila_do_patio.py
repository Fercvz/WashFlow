"""fila do patio: OS nasce "na fila" e só vai para em andamento quando alguém inicia

Revision ID: 4c059673665d
Revises: 15f235e0c0b0
Create Date: 2026-12-15 21:33:31.300704
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '4c059673665d'
down_revision: str | None = '15f235e0c0b0'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'queued' BEFORE 'in_progress'")
    op.add_column(
        'service_orders', sa.Column('started_at', sa.DateTime(timezone=True), nullable=True)
    )
    # OS que já existiam começaram a lavar na entrada.
    op.execute("UPDATE service_orders SET started_at = created_at WHERE status <> 'cancelled'")


def downgrade() -> None:
    # O valor 'queued' fica no tipo (o Postgres não remove valores de enum).
    op.execute("UPDATE service_orders SET status = 'in_progress' WHERE status = 'queued'")
    op.drop_column('service_orders', 'started_at')
