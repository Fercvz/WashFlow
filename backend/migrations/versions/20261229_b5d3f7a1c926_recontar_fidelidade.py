"""Fidelidade: desde quando as lavagens valem, e carimbos que faltaram no GW Lava Car.

Pedido do dono em 29/12/2026: alguns serviços não estavam marcados na fidelidade. Ele marcou, mas
as lavagens já pagas desses serviços não entraram nas cartelas. Aqui elas entram, uma vez, com as
mesmas regras do app (grátis, assinatura e avulso não contam). Nenhum carimbo existente muda.

Revision ID: b5d3f7a1c926
Revises: a7c2e9b4d816
Create Date: 2026-12-29 20:15:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b5d3f7a1c926"
down_revision: str | None = "a7c2e9b4d816"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DEMO_SLUG = "lava-rapido-brilho"

RECOUNT = """
INSERT INTO loyalty_entries (id, customer_id, kind, order_id, created_at, expires_at)
SELECT gen_random_uuid(), o.customer_id, 'stamp', o.id, o.paid_at,
       o.paid_at + make_interval(days => s.valid_days)
FROM service_orders o
JOIN customers c ON c.id = o.customer_id
CROSS JOIN loyalty_settings s
WHERE s.enabled
  AND o.payment_status = 'paid' AND o.paid_at IS NOT NULL AND o.deleted_at IS NULL
  AND NOT c.is_walk_in AND NOT c.is_deleted_bucket AND c.erased_at IS NULL
  AND (s.valid_days IS NULL OR o.paid_at + make_interval(days => s.valid_days) > now())
  AND EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.voided_at IS NULL
              AND p.method NOT IN ('loyalty', 'subscription'))
  AND EXISTS (SELECT 1 FROM service_order_items i JOIN loyalty_services l
              ON l.service_id = i.service_id WHERE i.order_id = o.id AND i.kind = 'service')
  AND NOT EXISTS (SELECT 1 FROM loyalty_entries e
                  WHERE e.order_id = o.id AND e.voided_at IS NULL)
"""


def _gw(conn: sa.Connection) -> str | None:
    """Só o GW. Com mais de um lava-rápido no servidor, os outros não podem ser tocados."""
    rows = conn.execute(
        sa.text("SELECT id, slug FROM tenants WHERE slug <> :demo"), {"demo": DEMO_SLUG}
    ).all()
    if len(rows) > 1:
        rows = [r for r in rows if r.slug.startswith("gw")]
    return str(rows[0].id) if len(rows) == 1 else None


def recount(conn: sa.Connection) -> None:
    gw = _gw(conn)
    for tenant_id in [str(t) for t in conn.scalars(sa.text("SELECT id FROM tenants")).all()]:
        # As tabelas têm RLS forçado: grava o lava-rápido na transação.
        conn.execute(sa.text("SELECT set_config('app.tenant_id', :t, true)"), {"t": tenant_id})
        if tenant_id == gw:
            added = conn.execute(sa.text(RECOUNT)).rowcount
            print(f"Fidelidade do GW: {added} lavagens entraram nas cartelas.")
        else:
            # Nos outros, salvar a fidelidade não pode dar carimbo por lavagens antigas.
            conn.execute(sa.text("UPDATE loyalty_settings SET enabled_at = now() WHERE enabled"))
    conn.execute(sa.text("SELECT set_config('app.tenant_id', '', true)"))


def upgrade() -> None:
    op.add_column("loyalty_settings", sa.Column("enabled_at", sa.DateTime(timezone=True)))
    recount(op.get_bind())


def downgrade() -> None:
    op.drop_column("loyalty_settings", "enabled_at")
