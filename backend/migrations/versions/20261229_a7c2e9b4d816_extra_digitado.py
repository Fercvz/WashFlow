"""serviço extra digitado em "Outros", sem serviço do catálogo

Revision ID: a7c2e9b4d816
Revises: f1a6d3c80b57
Create Date: 2026-12-29 14:10:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a7c2e9b4d816"
down_revision: str | None = "f1a6d3c80b57"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.alter_column("order_extras", "service_id", existing_type=sa.Uuid(), nullable=True)


def downgrade() -> None:
    op.alter_column("order_extras", "service_id", existing_type=sa.Uuid(), nullable=False)
