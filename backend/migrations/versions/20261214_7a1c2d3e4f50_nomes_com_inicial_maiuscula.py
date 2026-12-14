"""Nomes de clientes já cadastrados passam para o padrão: primeira letra de cada nome
maiúscula, o resto minúsculo, acentos mantidos ("MARIA DA SILVA" vira "Maria da Silva").

Vale para o cadastro e para o nome copiado nas OS e nos agendamentos.

Revision ID: 7a1c2d3e4f50
Revises: 5e8f0a1b2c3d
Create Date: 2026-12-14 08:30:00
"""

import re
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "7a1c2d3e4f50"
down_revision: str | None = "5e8f0a1b2c3d"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Cópia da regra de app/modules/customers/rules.py (a migração não muda se a regra mudar).
PARTICLES = frozenset({"da", "das", "de", "di", "do", "dos", "du", "e"})


def _name(raw: str) -> str:
    def cap(word: str) -> str:
        return "".join(p[:1].upper() + p[1:] for p in re.split(r"([-'’])", word))

    return " ".join(
        w.lower() if i > 0 and w.lower() in PARTICLES else cap(w.lower())
        for i, w in enumerate(raw.split())
    )


TABLES = [
    ("customers", "name"),
    ("service_orders", "customer_name"),
    ("appointments", "customer_name"),
]
# Nomes que o próprio sistema grava nos excluídos: ficam como estão.
KEEP = {"Cliente excluído", "Cliente removido"}


def upgrade() -> None:
    conn = op.get_bind()
    for (tenant_id,) in list(conn.execute(sa.text("SELECT id FROM tenants"))):
        conn.execute(sa.text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(tenant_id)})
        for table, col in TABLES:
            rows = conn.execute(sa.text(f"SELECT id, {col} FROM {table}")).all()
            for row_id, value in rows:
                fixed = _name(value or "")
                if fixed and fixed != value and value not in KEEP:
                    conn.execute(
                        sa.text(f"UPDATE {table} SET {col} = :v WHERE id = :id"),
                        {"v": fixed, "id": row_id},
                    )
    conn.execute(sa.text("SELECT set_config('app.tenant_id', '', true)"))


def downgrade() -> None:
    pass
