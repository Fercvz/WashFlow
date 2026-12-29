"""taxa opcional: serviço que só a equipe marca na entrada (ex.: barro)

Revision ID: c1a7e5b0d342
Revises: 4c059673665d
Create Date: 2026-12-29 12:40:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c1a7e5b0d342"
down_revision: str | None = "4c059673665d"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "services", sa.Column("is_fee", sa.Boolean(), server_default="false", nullable=False)
    )


def downgrade() -> None:
    op.drop_column("services", "is_fee")
