"""Zera os clientes do GW Lava Car (pedido do dono em 14/12/2026: eram dados de teste).

Apaga, em cada lava-rápido que já existe (hoje só o GW em produção; o de demonstração fica de
fora): clientes, carros, OS (itens, pagamentos, fotos, extras), agendamentos, assinaturas e
mensalidades, pacotes vendidos e ofertados, fidelidade, indicação, campanhas e links. A
numeração das OS volta a 1. Serviços, tipos de veículo, funcionários, planos de assinatura,
promoções, mensagens, horários e logins ficam como estão.

Revision ID: 5e8f0a1b2c3d
Revises: 3cd74c70a2bb
Create Date: 2026-12-14 01:30:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "5e8f0a1b2c3d"
down_revision: str | None = "3cd74c70a2bb"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DEMO_SLUG = "lava-rapido-brilho"

# Ordem: quem aponta vem antes de para quem aponta.
TABLES = [
    "order_extras",
    "inspection_damage_points",
    "inspection_media",
    "cancel_requests",
    "payments",
    "loyalty_entries",
    "referral_rewards",
    "referral_codes",
    "appointment_items",
    "appointments",
    "service_order_items",
    "service_orders",
    "subscription_charges",
    "subscriptions",
    "customer_packages",
    "package_plans",
    "campaign_recipients",
    "campaigns",
    "contact_logs",
    "customer_links",
    "vehicles",
    "customers",
]


def upgrade() -> None:
    conn = op.get_bind()
    tenants = conn.execute(
        sa.text("SELECT id FROM tenants WHERE slug <> :demo"), {"demo": DEMO_SLUG}
    )
    files: list[str] = []
    for (tenant_id,) in list(tenants):
        # As tabelas têm RLS forçado: grava o lava-rápido na transação.
        conn.execute(sa.text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(tenant_id)})
        files += [
            k for (k,) in conn.execute(sa.text("SELECT storage_key FROM inspection_media")).all()
        ]
        for table in TABLES:
            conn.execute(sa.text(f"DELETE FROM {table}"))  # noqa: S608 (nomes fixos acima)
        conn.execute(sa.text("UPDATE order_counters SET last_number = 0"))
        # Avisos e e-mails ainda na fila podiam citar uma OS apagada.
        conn.execute(sa.text("DELETE FROM jobs WHERE status = 'pending'"))
    conn.execute(sa.text("SELECT set_config('app.tenant_id', '', true)"))
    if files:
        # Fotos e vídeos das OS apagadas saem do armazenamento (melhor esforço: o banco manda).
        try:
            from app.modules.inspections.storage import get_storage

            storage = get_storage()
            for key in files:
                try:
                    storage.delete(key)
                except Exception:  # noqa: BLE001, S112 - arquivo já ausente ou inacessível
                    continue
        except Exception:  # noqa: BLE001, S110 - sem acesso ao armazenamento: segue
            pass


def downgrade() -> None:
    # Dados apagados não voltam (o backup diário do servidor é o caminho, se precisar).
    pass
