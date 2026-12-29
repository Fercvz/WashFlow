"""Único lugar do módulo de clientes que fala com o banco."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Select, and_, case, func, or_, select
from sqlalchemy.orm import Session

from app.modules.catalog.models import Service
from app.modules.customers.models import Customer, Vehicle
from app.modules.service_orders.models import (
    ItemKind,
    OrderStatus,
    Payment,
    PaymentStatus,
    ServiceOrder,
    ServiceOrderItem,
)
from app.modules.service_orders.rules import OPEN_STATUSES

_COUNTED = ServiceOrder.status != OrderStatus.CANCELLED


def vehicles_by_plate_prefix(db: Session, prefixes: list[str], limit: int = 6) -> list[Vehicle]:
    conds = [Vehicle.plate_key.like(f"{p}%") for p in prefixes if p]
    if not conds:
        return []
    return list(
        db.scalars(select(Vehicle).where(or_(*conds)).order_by(Vehicle.plate_key).limit(limit))
    )


def customer_by_cpf(db: Session, cpf: str) -> Customer | None:
    return db.scalar(select(Customer).where(Customer.cpf == cpf).order_by(Customer.created_at))


def customer_by_contact(db: Session, name: str, whatsapp: str) -> Customer | None:
    """Mesmo nome e mesmo WhatsApp (só o número não basta: a família pode dividir o telefone)."""
    return db.scalar(
        select(Customer)
        .where(
            Customer.whatsapp == whatsapp,
            Customer.name == name,
            Customer.is_walk_in.is_(False),
            Customer.is_deleted_bucket.is_(False),
            Customer.erased_at.is_(None),
        )
        .order_by(Customer.created_at)
    )


def vehicle_by_key(db: Session, key: str) -> Vehicle | None:
    return db.scalar(select(Vehicle).where(Vehicle.plate_key == key))


def stats_query() -> Select[tuple[uuid.UUID, int, int, datetime | None, int]]:
    return (
        select(
            ServiceOrder.customer_id,
            func.count(ServiceOrder.id),
            func.coalesce(
                func.sum(
                    case(
                        (
                            ServiceOrder.payment_status == PaymentStatus.PAID,
                            # O que foi recebido: lavagem de assinatura/pacote/fidelidade = 0.
                            func.coalesce(Payment.amount_cents, ServiceOrder.total_cents),
                        ),
                        else_=0,
                    )
                ),
                0,
            ),
            func.max(ServiceOrder.created_at),
            func.coalesce(
                func.sum(
                    case(
                        (
                            ServiceOrder.payment_status == PaymentStatus.RECEIVABLE,
                            ServiceOrder.total_cents,
                        ),
                        else_=0,
                    )
                ),
                0,
            ),
        )
        .outerjoin(Payment, and_(Payment.order_id == ServiceOrder.id, Payment.voided_at.is_(None)))
        .where(_COUNTED)
        .group_by(ServiceOrder.customer_id)
    )


def stats_for(
    db: Session, customer_ids: list[uuid.UUID]
) -> dict[uuid.UUID, tuple[int, int, datetime | None, int]]:
    if not customer_ids:
        return {}
    stmt = stats_query().where(ServiceOrder.customer_id.in_(customer_ids))
    rows: list[Any] = list(db.execute(stmt))
    return {r[0]: (int(r[1]), int(r[2]), r[3], int(r[4])) for r in rows}


def all_stats(db: Session) -> dict[uuid.UUID, tuple[int, int, datetime | None, int]]:
    """Lavagens, gasto, última visita e a receber de todos os clientes (campanhas, indicadores)."""
    rows: list[Any] = list(db.execute(stats_query()))
    return {r[0]: (int(r[1]), int(r[2]), r[3], int(r[4])) for r in rows}


def marketing_customers(db: Session) -> list[Customer]:
    """Só quem aceitou receber promoções."""
    return list(
        db.scalars(
            select(Customer)
            .where(Customer.accepts_marketing.is_(True), Customer.is_walk_in.is_(False))
            .order_by(Customer.name)
        )
    )


def contactable_customers(db: Session) -> list[Customer]:
    """Clientes de verdade, com contato (fora o registro dos excluídos, os apagados pela LGPD
    e os avulsos)."""
    return list(
        db.scalars(
            select(Customer)
            .where(
                Customer.is_deleted_bucket.is_(False),
                Customer.erased_at.is_(None),
                Customer.is_walk_in.is_(False),
            )
            .order_by(Customer.name)
        )
    )


def search_customers(db: Session, q: str | None, limit: int, offset: int) -> list[Customer]:
    stmt = (
        select(Customer)
        .where(Customer.is_walk_in.is_(False))
        .order_by(Customer.name)
        .limit(limit)
        .offset(offset)
    )
    if q:
        like = f"%{q.strip()}%"
        digits = "".join(c for c in q if c.isdigit())
        conds = [Customer.name.ilike(like), Customer.email.ilike(like)]
        if digits:
            conds += [Customer.whatsapp.like(f"%{digits}%"), Customer.cpf.like(f"{digits}%")]
        plate = "".join(c for c in q.upper() if c.isalnum())
        if len(plate) >= 3:
            conds.append(
                Customer.id.in_(
                    select(Vehicle.customer_id).where(Vehicle.plate_key.like(f"{plate}%"))
                )
            )
        stmt = stmt.where(or_(*conds))
    return list(db.scalars(stmt))


def vehicles_of(db: Session, customer_ids: list[uuid.UUID]) -> list[Vehicle]:
    if not customer_ids:
        return []
    return list(db.scalars(select(Vehicle).where(Vehicle.customer_id.in_(customer_ids))))


def orders_of(db: Session, customer_id: uuid.UUID, limit: int = 50) -> list[ServiceOrder]:
    return list(
        db.scalars(
            select(ServiceOrder)
            .where(ServiceOrder.customer_id == customer_id, ServiceOrder.deleted_at.is_(None))
            .order_by(ServiceOrder.created_at.desc())
            .limit(limit)
        )
    )


def open_order_for_vehicle(db: Session, vehicle_id: uuid.UUID) -> ServiceOrder | None:
    return db.scalar(
        select(ServiceOrder).where(
            ServiceOrder.vehicle_id == vehicle_id,
            ServiceOrder.status.in_(OPEN_STATUSES),
        )
    )


def last_use_per_service(
    db: Session, customer_id: uuid.UUID
) -> list[tuple[uuid.UUID, str, datetime]]:
    rows = db.execute(
        select(Service.id, Service.name, func.max(ServiceOrder.created_at))
        .join(ServiceOrderItem, ServiceOrderItem.service_id == Service.id)
        .join(ServiceOrder, ServiceOrder.id == ServiceOrderItem.order_id)
        .where(
            ServiceOrder.customer_id == customer_id,
            ServiceOrderItem.kind == ItemKind.SERVICE,
            _COUNTED,
            Service.active.is_(True),
            Service.is_fee.is_(False),
        )
        .group_by(Service.id, Service.name)
    ).all()
    return [(r[0], r[1], r[2]) for r in rows]


def paid_orders_of(
    db: Session, customer_id: uuid.UUID
) -> list[tuple[ServiceOrder, Payment | None]]:
    """Lavagens pagas do cliente, com o pagamento (o que foi recebido de fato)."""
    rows = db.execute(
        select(ServiceOrder, Payment)
        .outerjoin(Payment, and_(Payment.order_id == ServiceOrder.id, Payment.voided_at.is_(None)))
        .where(
            ServiceOrder.customer_id == customer_id,
            ServiceOrder.payment_status == PaymentStatus.PAID,
            _COUNTED,
        )
        .order_by(ServiceOrder.created_at.desc())
    ).all()
    return [(r[0], r[1]) for r in rows]


def item_names(db: Session, order_ids: list[uuid.UUID]) -> dict[uuid.UUID, list[str]]:
    if not order_ids:
        return {}
    out: dict[uuid.UUID, list[str]] = {}
    for order_id, description in db.execute(
        select(ServiceOrderItem.order_id, ServiceOrderItem.description).where(
            ServiceOrderItem.order_id.in_(order_ids)
        )
    ).all():
        out.setdefault(order_id, []).append(description)
    return out
