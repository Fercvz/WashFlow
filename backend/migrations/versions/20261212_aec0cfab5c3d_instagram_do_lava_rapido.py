"""Instagram do lava-rápido e agradecimento com Instagram.

Revision ID: aec0cfab5c3d
Revises: 33dcd4bc01b0
Create Date: 2026-12-12 16:54:22.236071
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "aec0cfab5c3d"
down_revision: str | None = "33dcd4bc01b0"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_THANKS = (
    "Obrigado pela preferência, {nome}! Foi um prazer cuidar do seu {modelo}.\n"
    "Se puder, deixe sua avaliação no Google. Ajuda muito o {lava-rápido}: {avaliação}\n"
    "Suas lavagens e fotos ficam aqui: {link}"
)
NEW_THANKS = (
    "Obrigado pela preferência, {nome}! Foi um prazer cuidar do seu {modelo}.\n"
    "⭐ Avalie o {lava-rápido} no Google: {avaliação}\n"
    "📸 Siga no Instagram: {instagram}\n"
    "Suas lavagens e fotos ficam aqui: {link}"
)


def _swap_thanks(old: str, new: str) -> None:
    """Troca o agradecimento só de quem nunca mexeu no texto. A tabela tem RLS forçado, então
    passa lava-rápido por lava-rápido."""
    conn = op.get_bind()
    for (tenant_id,) in conn.execute(sa.text("SELECT id FROM tenants")):
        conn.execute(sa.text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(tenant_id)})
        conn.execute(
            sa.text("UPDATE message_templates SET body = :new WHERE key = 'thanks' AND body = :old"),
            {"new": new, "old": old},
        )
    conn.execute(sa.text("SELECT set_config('app.tenant_id', '', true)"))


def upgrade() -> None:
    op.add_column("tenants", sa.Column("instagram", sa.String(length=30), nullable=True))
    _swap_thanks(OLD_THANKS, NEW_THANKS)


def downgrade() -> None:
    _swap_thanks(NEW_THANKS, OLD_THANKS)
    op.drop_column("tenants", "instagram")
