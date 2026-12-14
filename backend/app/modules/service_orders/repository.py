"""Único lugar do módulo de OS que fala com o banco."""

import uuid
from datetime import datetime

from sqlalchemy import ColumnElement, func, or_, select, update
from sqlalchemy.orm import Session

from app.modules.inspections.models import DamagePoint, InspectionMedia
from app.modules.service_orders.models import (
    CancelRequest,
    CancelStatus,
    ExtraStatus,
    ItemKind,
    OrderCounter,
    OrderExtra,
    OrderStatus,
    Payment,
    PaymentStatus,
    ServiceOrder,
    ServiceOrderItem,
)


def next_number(db: Session) -> int:
    """Trava a linha do contador: duas entradas simultâneas nunca pegam o mesmo número."""
    number = db.scalar(
        update(OrderCounter)
        .values(last_number=OrderCounter.last_number + 1)
        .returning(OrderCounter.last_number)
    )
    assert number is not None, "contador do lava-rápido não existe"
    return int(number)


def by_idempotency_key(db: Session, key: str) -> ServiceOrder | None:
    return db.scalar(select(ServiceOrder).where(ServiceOrder.idempotency_key == key))


def get_for_update(db: Session, order_id: uuid.UUID) -> ServiceOrder | None:
    return db.scalar(select(ServiceOrder).where(ServiceOrder.id == order_id).with_for_update())


def items_of(db: Session, order_ids: list[uuid.UUID]) -> list[ServiceOrderItem]:
    if not order_ids:
        return []
    return list(
        db.scalars(select(ServiceOrderItem).where(ServiceOrderItem.order_id.in_(order_ids)))
    )


def active_payment(db: Session, order_id: uuid.UUID) -> Payment | None:
    return db.scalar(
        select(Payment)
        .where(Payment.order_id == order_id, Payment.voided_at.is_(None))
        .order_by(Payment.created_at.desc())
    )


def payment_by_key(db: Session, key: str) -> Payment | None:
    return db.scalar(select(Payment).where(Payment.idempotency_key == key))


def media_of(db: Session, order_id: uuid.UUID) -> list[InspectionMedia]:
    return list(
        db.scalars(
            select(InspectionMedia)
            .where(InspectionMedia.order_id == order_id, InspectionMedia.deleted_at.is_(None))
            .order_by(InspectionMedia.created_at)
        )
    )


def damage_of(db: Session, order_id: uuid.UUID) -> list[DamagePoint]:
    return list(
        db.scalars(
            select(DamagePoint)
            .where(DamagePoint.order_id == order_id)
            .order_by(DamagePoint.created_at)
        )
    )


def pending_cancel_order_ids(
    db: Session, order_ids: list[uuid.UUID] | None = None
) -> set[uuid.UUID]:
    stmt = select(CancelRequest.order_id).where(CancelRequest.status == CancelStatus.PENDING)
    if order_ids is not None:
        stmt = stmt.where(CancelRequest.order_id.in_(order_ids))
    return set(db.scalars(stmt))


def pending_cancel_for(db: Session, order_id: uuid.UUID) -> CancelRequest | None:
    return db.scalar(
        select(CancelRequest).where(
            CancelRequest.order_id == order_id, CancelRequest.status == CancelStatus.PENDING
        )
    )


def cancel_requests(
    db: Session, status: CancelStatus | None
) -> list[tuple[CancelRequest, ServiceOrder]]:
    stmt = (
        select(CancelRequest, ServiceOrder)
        .join(ServiceOrder, ServiceOrder.id == CancelRequest.order_id)
        .order_by(CancelRequest.created_at.desc())
        .limit(100)
    )
    if status:
        stmt = stmt.where(CancelRequest.status == status)
    return [(r[0], r[1]) for r in db.execute(stmt).all()]


def open_orders(db: Session) -> list[ServiceOrder]:
    return list(
        db.scalars(
            select(ServiceOrder)
            .where(ServiceOrder.status.in_([OrderStatus.IN_PROGRESS, OrderStatus.READY]))
            .order_by(ServiceOrder.created_at)
        )
    )


def delivered_since(db: Session, since: datetime, limit: int = 40) -> list[ServiceOrder]:
    """Carros retirados desde a hora dada, o mais recente primeiro."""
    return list(
        db.scalars(
            select(ServiceOrder)
            .where(ServiceOrder.status == OrderStatus.DELIVERED, ServiceOrder.delivered_at >= since)
            .order_by(ServiceOrder.delivered_at.desc())
            .limit(limit)
        )
    )


def search(
    db: Session,
    *,
    status: OrderStatus | None,
    payment_status: PaymentStatus | None,
    date_from: datetime | None,
    date_to: datetime | None,
    plate: str | None,
    q: str | None = None,
    limit: int,
    offset: int,
) -> list[ServiceOrder]:
    stmt = (
        select(ServiceOrder)
        .where(ServiceOrder.deleted_at.is_(None))
        .order_by(ServiceOrder.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    if status:
        stmt = stmt.where(ServiceOrder.status == status)
    if payment_status:
        stmt = stmt.where(ServiceOrder.payment_status == payment_status)
    if date_from:
        stmt = stmt.where(ServiceOrder.created_at >= date_from)
    if date_to:
        stmt = stmt.where(ServiceOrder.created_at < date_to)
    if plate:
        clean = "".join(c for c in plate.upper() if c.isalnum())
        stmt = stmt.where(ServiceOrder.plate.ilike(f"%{clean[:3]}%{clean[3:]}%"))
    if q and q.strip():
        stmt = stmt.where(_matches(q.strip()))
    return list(db.scalars(stmt))


def extras_of(db: Session, order_id: uuid.UUID) -> list[OrderExtra]:
    return list(
        db.scalars(
            select(OrderExtra)
            .where(OrderExtra.order_id == order_id)
            .order_by(OrderExtra.created_at)
        )
    )


def latest_extra_status(db: Session, order_ids: list[uuid.UUID]) -> dict[uuid.UUID, ExtraStatus]:
    """Situação do serviço extra mais recente de cada OS (para o cartão do pátio)."""
    if not order_ids:
        return {}
    rows = db.execute(
        select(OrderExtra.order_id, OrderExtra.status)
        .where(OrderExtra.order_id.in_(order_ids), OrderExtra.status != ExtraStatus.WITHDRAWN)
        .order_by(OrderExtra.created_at)
    )
    return {order_id: status for order_id, status in rows}  # o mais recente sobrescreve


def pending_extra_for_service(
    db: Session, order_id: uuid.UUID, service_id: uuid.UUID
) -> OrderExtra | None:
    return db.scalar(
        select(OrderExtra).where(
            OrderExtra.order_id == order_id,
            OrderExtra.service_id == service_id,
            OrderExtra.status == ExtraStatus.PENDING,
        )
    )


def pending_extras_of_customer(
    db: Session, customer_id: uuid.UUID
) -> list[tuple[OrderExtra, ServiceOrder]]:
    rows = db.execute(
        select(OrderExtra, ServiceOrder)
        .join(ServiceOrder, ServiceOrder.id == OrderExtra.order_id)
        .where(
            ServiceOrder.customer_id == customer_id,
            OrderExtra.status == ExtraStatus.PENDING,
            ServiceOrder.status.in_((OrderStatus.IN_PROGRESS, OrderStatus.READY)),
        )
        .order_by(OrderExtra.created_at)
    )
    return [(e, o) for e, o in rows]


def order_by_id(db: Session, order_id: uuid.UUID) -> ServiceOrder | None:
    return db.get(ServiceOrder, order_id)


def media_by_id(db: Session, media_id: uuid.UUID) -> InspectionMedia | None:
    return db.get(InspectionMedia, media_id)


def extra_by_id(db: Session, extra_id: uuid.UUID) -> OrderExtra | None:
    return db.get(OrderExtra, extra_id)


def _matches(q: str) -> ColumnElement[bool]:
    """Busca única do painel: nome do cliente, placa (com ou sem hífen) ou modelo do carro."""
    like = f"%{q}%"
    conds: list[ColumnElement[bool]] = [
        ServiceOrder.customer_name.ilike(like),
        ServiceOrder.vehicle_model.ilike(like),
    ]
    clean = "".join(c for c in q.upper() if c.isalnum())
    if clean:
        conds.append(func.replace(ServiceOrder.plate, "-", "").ilike(f"%{clean}%"))
    return or_(*conds)


def type_totals(db: Session, start: datetime, end: datetime) -> list[tuple[uuid.UUID, int]]:
    """Carros por tipo de veículo que entraram no período (sem as OS canceladas)."""
    rows = db.execute(
        select(ServiceOrder.vehicle_type_id, func.count(ServiceOrder.id))
        .where(
            ServiceOrder.created_at >= start,
            ServiceOrder.created_at < end,
            ServiceOrder.status != OrderStatus.CANCELLED,
        )
        .group_by(ServiceOrder.vehicle_type_id)
    ).all()
    return [(t, int(n)) for t, n in rows]


def service_totals(db: Session, start: datetime, end: datetime) -> list[tuple[str, int, int]]:
    """Serviços feitos no período: nome, quantidade e valor (sem as OS canceladas)."""
    rows = db.execute(
        select(
            ServiceOrderItem.description,
            func.sum(ServiceOrderItem.quantity),
            func.sum(ServiceOrderItem.total_cents),
        )
        .join(ServiceOrder, ServiceOrder.id == ServiceOrderItem.order_id)
        .where(
            ServiceOrderItem.kind == ItemKind.SERVICE,
            ServiceOrder.created_at >= start,
            ServiceOrder.created_at < end,
            ServiceOrder.status != OrderStatus.CANCELLED,
        )
        .group_by(ServiceOrderItem.description)
        .order_by(func.sum(ServiceOrderItem.quantity).desc(), ServiceOrderItem.description)
    ).all()
    return [(d, int(n or 0), int(c or 0)) for d, n, c in rows]
