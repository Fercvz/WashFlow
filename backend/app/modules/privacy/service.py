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
            "sexo": {"F": "feminino", "M": "masculino"}.get(c.gender or ""),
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


def _bucket(db: Session, now: datetime) -> Customer:
    """O "Cliente excluído" do lava-rápido (criado na primeira exclusão)."""
    bucket = repo.deleted_bucket(db)
    if bucket is None:
        bucket = Customer(
            name=rules.ERASED_NAME,
            whatsapp="",
            email="",
            cpf="",
            birth_date=rules.ERASED_BIRTH,
            accepts_marketing=False,
            erased_at=now,
            is_deleted_bucket=True,
        )
        db.add(bucket)
        db.flush()
    return bucket


def erase(
    db: Session,
    customer_id: uuid.UUID,
    confirm_name: str,
    actor: str,
    user_id: uuid.UUID,
    now: datetime,
) -> None:
    """Exclui o cliente: o cadastro, os carros e o histórico dele somem da lista. Os valores
    (lavagens, pagamentos, mensalidades, pacotes) passam, anônimos, para o "Cliente excluído",
    porque o faturamento e os números do lava-rápido precisam deles."""
    c = repo.customer_for_update(db, customer_id)
    if c is None:
        raise NotFound("Cliente")
    rules.check_can_erase(c.is_deleted_bucket, *repo.blockers(db, c.id))
    rules.check_confirmation(confirm_name, c.name)
    bucket = _bucket(db, now)
    cars = repo.vehicles(db, c.id)
    car_ids = [v.id for v in cars]
    repo.anonymize_snapshots(db, c.id, car_ids, rules.ERASED_NAME)
    # A placa sai do cadastro: se o carro voltar, entra como cliente novo.
    for v in cars:
        v.plate_key = None
        v.plate_display = None
        v.provisional_label = rules.ERASED_VEHICLE
    db.flush()
    repo.move_history(db, c.id, car_ids, bucket.id, now)
    db.delete(c)
    # A auditoria guarda só que houve a exclusão, nunca os dados apagados.
    record(
        db,
        actor=actor,
        user_id=user_id,
        action="customer.erased",
        entity="customer",
        entity_id=customer_id,
    )
    db.flush()
