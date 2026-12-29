"""aniversário opcional (e-mail e CPF não informados ficam vazios)

Revision ID: e4c9a1f7d620
Revises: b03df045ad8f
Create Date: 2026-12-29 13:30:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e4c9a1f7d620"
down_revision: str | None = "b03df045ad8f"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.alter_column("customers", "birth_date", existing_type=sa.Date(), nullable=True)


def downgrade() -> None:
    op.execute("UPDATE customers SET birth_date = '1900-01-01' WHERE birth_date IS NULL")
    op.alter_column("customers", "birth_date", existing_type=sa.Date(), nullable=False)
