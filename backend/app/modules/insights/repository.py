"""Consultas dos indicadores e das Ações do dia (só leitura, sempre dentro do lava-rápido)."""

import uuid
from datetime import datetime

from sqlalchemy import func, literal_column, select
from sqlalchemy.orm import Session

from app.modules.catalog.models import Service, VehicleType
from app.modules.customers.models import Customer
from app.modules.recurring.models import LoyaltyEntry, Subscription
from app.modules.recurring.rules import SubscriptionStatus
from app.modules.scheduling.models import Appointment
from app.modules.service_orders.models import (
    ExtraStatus,
    ItemKind,
    OrderExtra,
    OrderStatus,
    Payment,
    PaymentMethod,
    ServiceOrder,
    ServiceOrderItem,
)

_COUNTED = ServiceOrder.status != OrderStatus.CANCELLED
_REAL_MONEY = (Payment.voided_at.is_(None), Payment.amount_cents > 0)


def visits(db: Session, until: datetime | None = None) -> list[tuple[uuid.UUID, datetime]]:
    """Todas as visitas (OS não canceladas), por cliente; opcionalmente só até uma data.

    Avulsos ficam de fora: sem os dados, não são clientes novos, inativos nem a chamar de volta."""
    stmt = (
        select(ServiceOrder.customer_id, ServiceOrder.created_at)
        .join(Customer, Customer.id == ServiceOrder.customer_id)
        .where(_COUNTED, Customer.is_walk_in.is_(False))
    )
    if until is not None:
        stmt = stmt.where(ServiceOrder.created_at < until)
    rows = db.execute(stmt).all()
    return [(r[0], r[1]) for r in rows]


def paid_revenue(db: Session, start: datetime, end: datetime) -> tuple[int, int]:
    row = db.execute(
        select(func.coalesce(func.sum(Payment.amount_cents), 0), func.count(Payment.id)).where(
            *_REAL_MONEY, Payment.created_at >= start, Payment.created_at < end
        )
    ).one()
    return int(row[0]), int(row[1])


def orders_between(db: Session, start: datetime, end: datetime) -> list[ServiceOrder]:
    return list(
        db.scalars(
            select(ServiceOrder).where(
                _COUNTED, ServiceOrder.created_at >= start, ServiceOrder.created_at < end
            )
        )
    )


def service_ranking(
    db: Session, start: datetime, end: datetime, limit: int = 8
) -> list[tuple[uuid.UUID | None, str, int, int]]:
    """Serviços feitos no período: (id, nome, quantidade, valor de tabela somado).

    Os digitados em "Outros" entram juntos numa linha só, sem id."""
    name = func.coalesce(Service.name, literal_column("'Outros'"))
    rows = db.execute(
        select(
            Service.id,
            name,
            func.sum(ServiceOrderItem.quantity),
            func.sum(ServiceOrderItem.total_cents),
        )
        .join(ServiceOrder, ServiceOrder.id == ServiceOrderItem.order_id)
        .outerjoin(Service, Service.id == ServiceOrderItem.service_id)
        .where(
            _COUNTED,
            ServiceOrderItem.kind == ItemKind.SERVICE,
            ServiceOrder.created_at >= start,
            ServiceOrder.created_at < end,
        )
        .group_by(Service.id, Service.name)
        .order_by(func.sum(ServiceOrderItem.quantity).desc(), name)
        .limit(limit)
    ).all()
    return [(r[0], r[1], int(r[2] or 0), int(r[3] or 0)) for r in rows]


def vehicle_types(db: Session) -> list[VehicleType]:
    """Todos, também os inativos e excluídos: as OS antigas continuam apontando para eles."""
    return list(db.scalars(select(VehicleType).order_by(VehicleType.sort_order, VehicleType.name)))


def revenue_by_vehicle_type(
    db: Session, start: datetime, end: datetime
) -> list[tuple[str, int, int]]:
    rows = db.execute(
        select(VehicleType.name, func.sum(Payment.amount_cents), func.count(Payment.id))
        .join(ServiceOrder, ServiceOrder.id == Payment.order_id)
        .join(VehicleType, VehicleType.id == ServiceOrder.vehicle_type_id)
        .where(*_REAL_MONEY, Payment.created_at >= start, Payment.created_at < end)
        .group_by(VehicleType.name)
        .order_by(func.sum(Payment.amount_cents).desc())
    ).all()
    return [(r[0], int(r[1] or 0), int(r[2])) for r in rows]


def approved_extras(db: Session, start: datetime, end: datetime) -> tuple[int, int]:
    row = db.execute(
        select(func.count(OrderExtra.id), func.coalesce(func.sum(OrderExtra.price_cents), 0)).where(
            OrderExtra.status == ExtraStatus.APPROVED,
            OrderExtra.decided_at >= start,
            OrderExtra.decided_at < end,
        )
    ).one()
    return int(row[0]), int(row[1])


def appointments_by_status(db: Session, start: datetime, end: datetime) -> dict[str, int]:
    rows = db.execute(
        select(Appointment.status, func.count(Appointment.id))
        .where(Appointment.starts_at >= start, Appointment.starts_at < end)
        .group_by(Appointment.status)
    ).all()
    return {str(r[0]): int(r[1]) for r in rows}


def zero_payments(db: Session, start: datetime, end: datetime) -> dict[str, int]:
    """Lavagens sem cobrança no período, por forma (assinatura, pacote, fidelidade)."""
    rows = db.execute(
        select(Payment.method, func.count(Payment.id))
        .where(
            Payment.voided_at.is_(None),
            Payment.method.in_(
                [PaymentMethod.SUBSCRIPTION, PaymentMethod.PACKAGE, PaymentMethod.LOYALTY]
            ),
            Payment.created_at >= start,
            Payment.created_at < end,
        )
        .group_by(Payment.method)
    ).all()
    return {str(r[0]): int(r[1]) for r in rows}


def active_subscriptions(db: Session) -> list[Subscription]:
    return list(
        db.scalars(select(Subscription).where(Subscription.status == SubscriptionStatus.ACTIVE))
    )


def stamp_counts(db: Session, now: datetime) -> dict[uuid.UUID, int]:
    rows = db.execute(
        select(LoyaltyEntry.customer_id, func.count(LoyaltyEntry.id))
        .where(
            LoyaltyEntry.kind == "stamp",
            LoyaltyEntry.voided_at.is_(None),
            LoyaltyEntry.used_order_id.is_(None),
            (LoyaltyEntry.expires_at.is_(None)) | (LoyaltyEntry.expires_at > now),
        )
        .group_by(LoyaltyEntry.customer_id)
    ).all()
    return {r[0]: int(r[1]) for r in rows}


def customers_by_id(db: Session, ids: list[uuid.UUID]) -> dict[uuid.UUID, Customer]:
    if not ids:
        return {}
    return {c.id: c for c in db.scalars(select(Customer).where(Customer.id.in_(ids)))}


def last_vehicle_models(db: Session, ids: list[uuid.UUID]) -> dict[uuid.UUID, str]:
    """Modelo do carro da última visita de cada cliente."""
    if not ids:
        return {}
    rows = db.execute(
        select(ServiceOrder.customer_id, ServiceOrder.vehicle_model)
        .where(_COUNTED, ServiceOrder.customer_id.in_(ids))
        .order_by(ServiceOrder.customer_id, ServiceOrder.created_at.desc())
        .distinct(ServiceOrder.customer_id)
    ).all()
    return {r[0]: r[1] for r in rows}
