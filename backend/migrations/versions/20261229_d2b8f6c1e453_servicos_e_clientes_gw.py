"""GW Lava Car: serviços, preços e tipos de veículo novos, e clientes zerados.

Pedido do dono em 29/12/2026:
- apaga os clientes e os carros, com tudo o que é deles (OS, pagamentos, fotos, agendamentos,
  assinaturas e pacotes vendidos, carimbos, indicações e contatos). A numeração das OS volta a 1;
- deixa os tipos Carro, Caminhonete, Moto até 300cc, Moto bigtrail e Bicicleta;
- deixa os 7 serviços abaixo e a taxa de barro opcional.

Ficam como estão: logins, funcionários, dados do estabelecimento, horários, mensagens, produtos,
planos, pacotes à venda e promoções. Os serviços e tipos equivalentes são renomeados (não
recriados), para os planos, os pacotes e a fidelidade continuarem apontando para eles; os que não
têm equivalente são excluídos como no botão Excluir de Ajustes.

Revision ID: d2b8f6c1e453
Revises: c1a7e5b0d342
Create Date: 2026-12-29 12:45:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d2b8f6c1e453"
down_revision: str | None = "c1a7e5b0d342"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DEMO_SLUG = "lava-rapido-brilho"

# Ordem: quem aponta vem antes de para quem aponta.
CUSTOMER_TABLES = [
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
    "campaign_recipients",
    "contact_logs",
    "customer_links",
    "vehicles",
    "customers",
]

CARRO, CAMINHONETE, MOTO, BIGTRAIL, BICICLETA = (
    "Carro",
    "Caminhonete",
    "Moto até 300cc",
    "Moto bigtrail",
    "Bicicleta",
)
# (nome, nome antigo equivalente)
TYPES: list[tuple[str, str | None]] = [
    (CARRO, "Pequeno (hatch)"),
    (CAMINHONETE, "Grande (SUV/caminhonete)"),
    (MOTO, "Moto"),
    (BIGTRAIL, None),
    (BICICLETA, None),
]
# (nome, nome antigo equivalente, categoria, minutos, taxa?, preço em centavos por tipo)
SERVICES: list[tuple[str, str | None, str, int, bool, dict[str, int]]] = [
    ("Ducha", "Lavagem simples", "Lavagem", 30, False, {CARRO: 5000, CAMINHONETE: 7000}),
    ("Lavagem interna", None, "Lavagem", 30, False, {CARRO: 5000, CAMINHONETE: 5000}),
    (
        "Interno e externo",
        "Lavagem completa",
        "Lavagem",
        60,
        False,
        {CARRO: 8000, CAMINHONETE: 10000},
    ),
    (
        "Interno e externo com cera",
        "Lavagem premium",
        "Lavagem",
        90,
        False,
        {CARRO: 10000, CAMINHONETE: 12000},
    ),
    ("Lavagem moto até 300cc", None, "Lavagem", 30, False, {MOTO: 4000}),
    ("Lavagem moto bigtrail", None, "Lavagem", 45, False, {BIGTRAIL: 8000}),
    ("Lavagem bicicleta", None, "Lavagem", 20, False, {BICICLETA: 2500}),
    ("Taxa de barro", None, "Taxa", 10, True, {CARRO: 2000, CAMINHONETE: 2000}),
]


def _target(conn: sa.Connection) -> str | None:
    """Só o GW. Com mais de um lava-rápido no servidor, os outros não podem ser tocados."""
    rows = conn.execute(
        sa.text("SELECT id, slug FROM tenants WHERE slug <> :demo"), {"demo": DEMO_SLUG}
    ).all()
    if len(rows) > 1:
        rows = [r for r in rows if r.slug.startswith("gw")]
    if len(rows) != 1:
        print(f"Cadastros do GW: {len(rows)} lava-rápidos possíveis, nada foi mudado.")
        return None
    return str(rows[0].id)


def _pick(rows: Sequence[sa.Row], name: str, old: str | None) -> str | None:
    """O cadastro que já tem o nome novo ou, na falta dele, o equivalente antigo."""
    by_name = {r.name.strip().lower(): str(r.id) for r in rows}
    return by_name.get(name.lower()) or (by_name.get(old.lower()) if old else None)


def _wipe_customers(conn: sa.Connection) -> list[str]:
    files = [k for (k,) in conn.execute(sa.text("SELECT storage_key FROM inspection_media")).all()]
    for table in CUSTOMER_TABLES:
        conn.execute(sa.text(f"DELETE FROM {table}"))  # noqa: S608 (nomes fixos acima)
    conn.execute(sa.text("UPDATE order_counters SET last_number = 0"))
    # Avisos na fila podiam citar uma OS apagada; e-mails guardam o endereço do cliente.
    conn.execute(sa.text("DELETE FROM jobs WHERE status = 'pending' OR kind = 'email'"))
    return files


def _types(conn: sa.Connection) -> dict[str, str]:
    rows = conn.execute(
        sa.text("SELECT id, name FROM vehicle_types WHERE deleted_at IS NULL")
    ).all()
    ids: dict[str, str] = {}
    for i, (name, old) in enumerate(TYPES):
        type_id = _pick(rows, name, old)
        if type_id is None:
            type_id = str(
                conn.scalar(
                    sa.text(
                        "INSERT INTO vehicle_types (id, name, sort_order, active)"
                        " VALUES (gen_random_uuid(), :n, :o, true) RETURNING id"
                    ),
                    {"n": name, "o": i},
                )
            )
        else:
            conn.execute(
                sa.text(
                    "UPDATE vehicle_types SET name = :n, sort_order = :o, active = true"
                    " WHERE id = :id"
                ),
                {"n": name, "o": i, "id": type_id},
            )
        ids[name] = type_id
    for r in rows:
        if str(r.id) in ids.values():
            continue
        p = {"id": r.id}
        conn.execute(sa.text("DELETE FROM service_prices WHERE vehicle_type_id = :id"), p)
        conn.execute(sa.text("DELETE FROM subscription_plan_prices WHERE vehicle_type_id = :id"), p)
        conn.execute(
            sa.text("UPDATE package_plans SET active = false WHERE vehicle_type_id = :id"), p
        )
        conn.execute(
            sa.text("UPDATE vehicle_types SET active = false, deleted_at = now() WHERE id = :id"), p
        )
    return ids


def _services(conn: sa.Connection, types: dict[str, str]) -> None:
    rows = conn.execute(sa.text("SELECT id, name FROM services WHERE deleted_at IS NULL")).all()
    kept: set[str] = set()
    for i, (name, old, category, minutes, is_fee, prices) in enumerate(SERVICES):
        values = {"n": name, "c": category, "m": minutes, "f": is_fee, "o": i}
        service_id = _pick(rows, name, old)
        if service_id is None:
            service_id = str(
                conn.scalar(
                    sa.text(
                        "INSERT INTO services (id, name, category, estimated_minutes, is_fee,"
                        " sort_order, active)"
                        " VALUES (gen_random_uuid(), :n, :c, :m, :f, :o, true) RETURNING id"
                    ),
                    values,
                )
            )
        else:
            # A descrição antiga falava do serviço antigo: sai, e o dono escreve a nova se quiser.
            conn.execute(
                sa.text(
                    "UPDATE services SET name = :n, category = :c, estimated_minutes = :m,"
                    " is_fee = :f, sort_order = :o, description = NULL, active = true"
                    " WHERE id = :id"
                ),
                {**values, "id": service_id},
            )
        kept.add(service_id)
        conn.execute(
            sa.text("DELETE FROM service_prices WHERE service_id = :id"), {"id": service_id}
        )
        for type_name, cents in prices.items():
            conn.execute(
                sa.text(
                    "INSERT INTO service_prices (service_id, vehicle_type_id, price_cents)"
                    " VALUES (:s, :t, :p)"
                ),
                {"s": service_id, "t": types[type_name], "p": cents},
            )
    for r in rows:
        if str(r.id) in kept:
            continue
        p = {"id": r.id}
        conn.execute(sa.text("DELETE FROM subscription_plan_services WHERE service_id = :id"), p)
        conn.execute(sa.text("DELETE FROM loyalty_services WHERE service_id = :id"), p)
        conn.execute(
            sa.text(
                "UPDATE loyalty_settings SET enabled = false, reward_service_id = NULL"
                " WHERE reward_service_id = :id"
            ),
            p,
        )
        conn.execute(sa.text("UPDATE package_plans SET active = false WHERE service_id = :id"), p)
        conn.execute(
            sa.text("UPDATE services SET active = false, deleted_at = now() WHERE id = :id"), p
        )


def upgrade() -> None:
    conn = op.get_bind()
    tenant_id = _target(conn)
    if tenant_id is None:
        return
    # As tabelas têm RLS forçado: grava o lava-rápido na transação.
    conn.execute(sa.text("SELECT set_config('app.tenant_id', :t, true)"), {"t": tenant_id})
    files = _wipe_customers(conn)
    _services(conn, _types(conn))
    conn.execute(sa.text("SELECT set_config('app.tenant_id', '', true)"))
    if not files:
        return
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
