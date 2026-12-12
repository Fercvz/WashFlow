"""Dados do GW Lava Car: serviços com descrição, Instagram e link do Google no agradecimento.

Roda nos lava-rápidos que já existem (hoje só o GW em produção; o de demonstração fica de fora).
Não apaga nada: serviço com o mesmo nome é atualizado; Instagram e link do Google só entram se
estiverem vazios; o agradecimento ganha a linha do Instagram se ainda não tiver.

Revision ID: b7d41e2a9c10
Revises: aec0cfab5c3d
Create Date: 2026-12-12 17:50:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b7d41e2a9c10"
down_revision: str | None = "aec0cfab5c3d"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DEMO_SLUG = "lava-rapido-brilho"
INSTAGRAM = "gwlavacar.londrina"
GOOGLE = "https://share.google/QjZlHE2UHAvZOcFXb"
THANKS = (
    "Obrigado pela preferência, {nome}! Foi um prazer cuidar do seu {modelo}.\n"
    "⭐ Avalie o {lava-rápido} no Google: {avaliação}\n"
    "📸 Siga no Instagram: {instagram}\n"
    "Suas lavagens e fotos ficam aqui: {link}"
)

# (nome, categoria, minutos, preço em centavos, serve para moto, descrição)
SERVICES = [
    ("Lavagem simples", "Lavagem", 30, 3000, True,
     "Limpeza externa da carroceria, enxágue, shampoo automotivo e secagem."),
    ("Lavagem completa", "Lavagem", 60, 6000, True,
     "Lavagem externa, aspiração interna, limpeza do painel, portas e vidros."),
    ("Lavagem premium", "Lavagem", 90, 9000, True,
     "Lavagem completa com acabamento detalhado: rodas, caixas de roda, pretinho nos pneus "
     "e cera rápida para brilho."),
    ("Lavagem de motor", "Lavagem", 30, 5000, False,
     "Limpeza externa do compartimento do motor, com produtos e técnicas apropriadas."),
    ("Higienização de bancos", "Higienização", 120, 15000, False,
     "Limpeza profunda dos bancos de tecido ou couro."),
    ("Higienização interna completa", "Higienização", 180, 25000, False,
     "Tratamento detalhado de bancos, carpetes, painéis e demais superfícies."),
    ("Enceramento", "Estética automotiva", 60, 5000, True,
     "Aplicação de cera para brilho e proteção superficial."),
    ("Polimento", "Estética automotiva", 240, 30000, True,
     "Correção de imperfeições superficiais e recuperação do brilho da pintura."),
    ("Cristalização de vidros", "Estética automotiva", 60, 10000, False,
     "Aplicação de repelente de água nos vidros."),
    ("Vitrificação", "Estética automotiva", 480, 50000, True,
     "Camada de proteção de longa duração sobre a pintura: mais brilho, mais facilidade "
     "para limpar e proteção contra sol e sujeira."),
]  # fmt: skip


def upgrade() -> None:
    conn = op.get_bind()
    conn.execute(
        sa.text(
            "UPDATE tenants SET instagram = coalesce(instagram, :ig),"
            " google_review_url = coalesce(nullif(google_review_url, ''), :g)"
            " WHERE slug <> :demo"
        ),
        {"ig": INSTAGRAM, "g": GOOGLE, "demo": DEMO_SLUG},
    )
    tenants = conn.execute(
        sa.text("SELECT id FROM tenants WHERE slug <> :demo"), {"demo": DEMO_SLUG}
    )
    for (tenant_id,) in list(tenants):
        # As tabelas abaixo têm RLS forçado: grava o lava-rápido na transação.
        conn.execute(sa.text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(tenant_id)})
        conn.execute(
            sa.text(
                "UPDATE message_templates SET body = :body"
                " WHERE key = 'thanks' AND position('{instagram}' in body) = 0"
            ),
            {"body": THANKS},
        )
        types = conn.execute(sa.text("SELECT id, name FROM vehicle_types")).all()
        next_order = conn.scalar(sa.text("SELECT coalesce(max(sort_order), -1) + 1 FROM services"))
        for i, (name, cat, minutes, cents, moto, desc) in enumerate(SERVICES):
            service_id = conn.scalar(
                sa.text("SELECT id FROM services WHERE lower(trim(name)) = lower(:n) LIMIT 1"),
                {"n": name},
            )
            if service_id is None:
                service_id = conn.scalar(
                    sa.text(
                        "INSERT INTO services (id, name, description, category,"
                        " estimated_minutes, sort_order, active)"
                        " VALUES (gen_random_uuid(), :n, :d, :c, :m, :o, true) RETURNING id"
                    ),
                    {"n": name, "d": desc, "c": cat, "m": minutes, "o": next_order + i},
                )
            else:
                conn.execute(
                    sa.text(
                        "UPDATE services SET description = :d, category = :c,"
                        " estimated_minutes = :m, active = true WHERE id = :id"
                    ),
                    {"d": desc, "c": cat, "m": minutes, "id": service_id},
                )
            for type_id, type_name in types:
                if not moto and type_name.strip().lower().startswith("moto"):
                    continue
                conn.execute(
                    sa.text(
                        "INSERT INTO service_prices (service_id, vehicle_type_id, price_cents)"
                        " VALUES (:s, :t, :p) ON CONFLICT (service_id, vehicle_type_id)"
                        " DO UPDATE SET price_cents = excluded.price_cents"
                    ),
                    {"s": service_id, "t": type_id, "p": cents},
                )
    conn.execute(sa.text("SELECT set_config('app.tenant_id', '', true)"))


def downgrade() -> None:
    # Dados do lava-rápido: nada a desfazer (o dono ajusta em Ajustes).
    pass
