"""LGPD: exportar e apagar os dados de um cliente quando ele pedir."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy.orm import Session

from app.core.audit import record
from app.core.errors import NotFound
from app.modules.customers.models import Customer
from app.modules.privacy import repository as repo
from app.modules.privacy import rules


def _iso(v: Any) -> Any:
    return v.isoformat() if v is not None and hasattr(v, "isoformat") else v


def export_data(
    db: Session, customer_id: uuid.UUID, actor: str, user_id: uuid.UUID
) -> dict[str, Any]:
    """Tudo o que o lava-rápido guarda do cliente, num arquivo que ele pode levar."""
    c = db.get(Customer, customer_id)
    if c is None:
        raise NotFound("Cliente")
    cars = repo.vehicles(db, c.id)
    orders = repo.orders(db, c.id)
    order_ids = [o.id for o in orders]
    by_order: dict[uuid.UUID, list[dict[str, Any]]] = {o.id: [] for o in orders}
    for i in repo.items(db, order_ids):
        by_order[i.order_id].append(
            {"descricao": i.description, "quantidade": i.quantity, "valor_centavos": i.total_cents}
        )
    pays: dict[uuid.UUID, list[dict[str, Any]]] = {o.id: [] for o in orders}
    for p in repo.payments(db, order_ids):
        pays[p.order_id].append(
            {
                "forma": p.method.value,
                "valor_centavos": p.amount_cents,
                "data": _iso(p.created_at),
                "anulado_em": _iso(p.voided_at),
            }
        )
    subs = repo.subscriptions(db, c.id)
    charges = repo.charges(db, [s.id for s, _ in subs])
    code = repo.referral_code(db, c.id)
    data: dict[str, Any] = {
        "gerado_em": _iso(datetime.now().astimezone()),
        "cliente": {
            "nome": c.name,
            "whatsapp": c.whatsapp,
            "email": c.email,
            "cpf": c.cpf,
            "data_de_nascimento": _iso(c.birth_date),
            "aceita_promocoes": c.accepts_marketing,
            "cadastrado_em": _iso(c.created_at),
            "dados_apagados_em": _iso(c.erased_at),
        },
        "veiculos": [
            {
                "placa": v.plate_display or v.provisional_label,
                "modelo": v.model,
                "cor": v.color,
                "cadastrado_em": _iso(v.created_at),
            }
            for v in cars
        ],
        "lavagens": [
            {
                "numero": o.number,
                "data": _iso(o.created_at),
                "placa": o.plate,
                "modelo": o.vehicle_model,
                "situacao": o.status.value,
                "pagamento": o.payment_status.value,
                "desconto_centavos": o.discount_cents,
                "total_centavos": o.total_cents,
                "itens": by_order[o.id],
                "pagamentos": pays[o.id],
                "observacoes": o.notes,
                "pertences": o.belongings,
            }
            for o in orders
        ],
        "agendamentos": [
            {
                "inicio": _iso(a.starts_at),
                "situacao": str(a.status),
                "placa": a.plate,
                "total_centavos": a.total_cents,
                "observacoes": a.notes,
            }
            for a in repo.appointments(db, c.id, [v.id for v in cars])
        ],
        "assinaturas": [
            {
                "plano": plan,
                "inicio": _iso(s.started_on),
                "dia_de_vencimento": s.due_day,
                "situacao": str(s.status),
                "mensalidades": [
                    {
                        "vencimento": _iso(ch.due_date),
                        "valor_centavos": ch.amount_cents,
                        "paga_em": _iso(ch.paid_at),
                    }
                    for ch in charges
                    if ch.subscription_id == s.id
                ],
            }
            for s, plan in subs
        ],
        "pacotes": [
            {
                "nome": p.name,
                "quantidade": p.quantity,
                "valor_centavos": p.price_cents,
                "comprado_em": _iso(p.created_at),
                "validade": _iso(p.expires_on),
            }
            for p in repo.packages(db, c.id)
        ],
        "fidelidade": [
            {"tipo": e.kind, "data": _iso(e.created_at), "validade": _iso(e.expires_at)}
            for e in repo.loyalty(db, c.id)
        ],
        "indicacao": {
            "codigo": code.code if code else None,
            "descontos": [
                {
                    "valor_centavos": r.amount_cents,
                    "ganho_em": _iso(r.created_at),
                    "usado_em": _iso(r.used_at),
                }
                for r in repo.referral_rewards(db, c.id)
            ],
        },
        "campanhas_recebidas": [
            {"campanha": name, "enviada_em": _iso(sent)} for name, sent in repo.campaigns(db, c.id)
        ],
        "links_pessoais": [
            {"criado_em": _iso(link.created_at), "cancelado_em": _iso(link.revoked_at)}
            for link in repo.links(db, c.id)
        ],
    }
    record(
        db,
        actor=actor,
        user_id=user_id,
        action="customer.exported",
        entity="customer",
        entity_id=c.id,
    )
    return data


def erase(
    db: Session,
    customer_id: uuid.UUID,
    confirm_name: str,
    actor: str,
    user_id: uuid.UUID,
    now: datetime,
) -> Customer:
    """Apaga os dados pessoais. O histórico de dinheiro (OS, pagamentos, mensalidades) fica,
    anônimo, porque o lava-rápido precisa dele para as contas e a contabilidade."""
    c = repo.customer_for_update(db, customer_id)
    if c is None:
        raise NotFound("Cliente")
    rules.check_confirmation(confirm_name, c.name)
    rules.check_can_erase(c.erased_at is not None, *repo.blockers(db, c.id))
    cars = repo.vehicles(db, c.id)
    repo.anonymize_snapshots(db, c.id, [v.id for v in cars], rules.ERASED_NAME)
    c.name = rules.ERASED_NAME
    c.whatsapp = ""
    c.email = ""
    c.cpf = ""
    c.birth_date = rules.ERASED_BIRTH
    c.accepts_marketing = False
    c.erased_at = now
    # A placa sai do cadastro: se o carro voltar, entra como cliente novo.
    for v in cars:
        v.plate_key = None
        v.plate_display = None
        v.provisional_label = rules.ERASED_VEHICLE
    for link in repo.links(db, c.id):
        if link.revoked_at is None:
            link.revoked_at = now
            link.revoked_by = actor
    repo.delete_referral_code(db, c.id)
    # A auditoria guarda só que houve o pedido, nunca os dados apagados.
    record(
        db,
        actor=actor,
        user_id=user_id,
        action="customer.erased",
        entity="customer",
        entity_id=c.id,
    )
    db.flush()
    return c
