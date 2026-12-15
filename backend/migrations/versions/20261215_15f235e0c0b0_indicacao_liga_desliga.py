"""Indicação liga e desliga sem apagar o valor do cupom.

Quem já tinha valor de cupom continua com a indicação ligada.

Revision ID: 15f235e0c0b0
Revises: 1c8cb0e2be2c
Create Date: 2026-12-15 18:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "15f235e0c0b0"
down_revision: str | None = "1c8cb0e2be2c"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "loyalty_settings",
        sa.Column("referral_enabled", sa.Boolean(), server_default="false", nullable=False),
    )
    op.execute(
        "UPDATE loyalty_settings SET referral_enabled = true WHERE referral_discount_cents > 0"
    )


def downgrade() -> None:
    op.drop_column("loyalty_settings", "referral_enabled")
