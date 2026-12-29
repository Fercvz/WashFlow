"""Tudo o que o sistema guarda de um cliente, para exportar ou apagar (LGPD)."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.modules.campaigns.models import Campaign, CampaignRecipient, ContactLog
from app.modules.customer_portal.models import CustomerLink
from app.modules.customers.models import Customer, Vehicle
from app.modules.recurring.models import (
    CustomerPackage,
    LoyaltyEntry,
    ReferralCode,
    ReferralReward,
    Subscription,
    SubscriptionCharge,
    SubscriptionPlan,
)
from app.modules.recurring.rules import SubscriptionStatus
from app.modules.scheduling.models import Appointment
from app.modules.service_orders.models import (
    ItemKind,
    OrderExtra,
    OrderStatus,
    Payment,
    PaymentStatus,
    ServiceOrder,
    ServiceOrderItem,
)
from app.modules.service_orders.rules import OPEN_STATUSES


def customer_for_update(db: Session, customer_id: uuid.UUID) -> Customer | None:
    return db.scalar(select(Customer).where(Customer.id == customer_id).with_for_update())


def vehicles(db: Session, customer_id: uuid.UUID) -> list[Vehicle]:
    return list(db.scalars(select(Vehicle).where(Vehicle.customer_id == customer_id)))


def orders(db: Session, customer_id: uuid.UUID) -> list[ServiceOrder]:
    return list(
        db.scalars(
            select(ServiceOrder)
            .where(ServiceOrder.customer_id == customer_id)
            .order_by(ServiceOrder.created_at)
        )
    )


def items(db: Session, order_ids: list[uuid.UUID]) -> list[ServiceOrderItem]:
    if not order_ids:
        return []
    return list(
        db.scalars(select(ServiceOrderItem).where(ServiceOrderItem.order_id.in_(order_ids)))
    )


def payments(db: Session, order_ids: list[uuid.UUID]) -> list[Payment]:
    if not order_ids:
        return []
    return list(db.scalars(select(Payment).where(Payment.order_id.in_(order_ids))))


def appointments(
    db: Session, customer_id: uuid.UUID, vehicle_ids: list[uuid.UUID]
) -> list[Appointment]:
    cond = Appointment.customer_id == customer_id
    if vehicle_ids:
        cond = cond | Appointment.vehicle_id.in_(vehicle_ids)
    return list(db.scalars(select(Appointment).where(cond).order_by(Appointment.starts_at)))


def subscriptions(db: Session, customer_id: uuid.UUID) -> list[tuple[Subscription, str]]:
    rows = db.execute(
        select(Subscription, SubscriptionPlan.name)
        .join(SubscriptionPlan, SubscriptionPlan.id == Subscription.plan_id)
        .where(Subscription.customer_id == customer_id)
    ).all()
    return [(r[0], r[1]) for r in rows]


def charges(db: Session, subscription_ids: list[uuid.UUID]) -> list[SubscriptionCharge]:
    if not subscription_ids:
        return []
    return list(
        db.scalars(
            select(SubscriptionCharge).where(
                SubscriptionCharge.subscription_id.in_(subscription_ids)
            )
        )
    )


def packages(db: Session, customer_id: uuid.UUID) -> list[CustomerPackage]:
    return list(
        db.scalars(select(CustomerPackage).where(CustomerPackage.customer_id == customer_id))
    )


def loyalty(db: Session, customer_id: uuid.UUID) -> list[LoyaltyEntry]:
    return list(db.scalars(select(LoyaltyEntry).where(LoyaltyEntry.customer_id == customer_id)))


def referral_code(db: Session, customer_id: uuid.UUID) -> ReferralCode | None:
    return db.get(ReferralCode, customer_id)


def referral_rewards(db: Session, customer_id: uuid.UUID) -> list[ReferralReward]:
    return list(db.scalars(select(ReferralReward).where(ReferralReward.customer_id == customer_id)))


def links(db: Session, customer_id: uuid.UUID) -> list[CustomerLink]:
    return list(db.scalars(select(CustomerLink).where(CustomerLink.customer_id == customer_id)))


def campaigns(db: Session, customer_id: uuid.UUID) -> list[tuple[str, Any]]:
    rows = db.execute(
        select(Campaign.name, CampaignRecipient.sent_at)
        .join(Campaign, Campaign.id == CampaignRecipient.campaign_id)
        .where(CampaignRecipient.customer_id == customer_id)
    ).all()
    return [(r[0], r[1]) for r in rows]


def blockers(db: Session, customer_id: uuid.UUID) -> tuple[int, int, int]:
    """OS em andamento, valor a receber e assinaturas ativas."""
    open_orders = db.scalar(
        select(func.count(ServiceOrder.id)).where(
            ServiceOrder.customer_id == customer_id,
            ServiceOrder.status.in_(OPEN_STATUSES),
        )
    )
    receivable = db.scalar(
        select(func.coalesce(func.sum(ServiceOrder.total_cents), 0)).where(
            ServiceOrder.customer_id == customer_id,
            ServiceOrder.payment_status == PaymentStatus.RECEIVABLE,
            ServiceOrder.status != OrderStatus.CANCELLED,
        )
    )
    subs = db.scalar(
        select(func.count(Subscription.id)).where(
            Subscription.customer_id == customer_id,
            Subscription.status == SubscriptionStatus.ACTIVE,
        )
    )
    return int(open_orders or 0), int(receivable or 0), int(subs or 0)


def deleted_bucket(db: Session) -> Customer | None:
    return db.scalar(select(Customer).where(Customer.is_deleted_bucket.is_(True)))


def anonymize_snapshots(
    db: Session, customer_id: uuid.UUID, vehicle_ids: list[uuid.UUID], name: str
) -> None:
    """Nome, WhatsApp, placa e anotações copiados nas OS e nos agendamentos também saem."""
    db.execute(
        update(ServiceOrder)
        .where(ServiceOrder.customer_id == customer_id)
        .values(customer_name=name, customer_whatsapp="", plate=None, notes=None, belongings=None)
    )
    # O serviço digitado em "Outros" é texto livre: pode citar a pessoa. O valor fica.
    db.execute(
        update(ServiceOrderItem)
        .where(
            ServiceOrderItem.order_id.in_(
                select(ServiceOrder.id).where(ServiceOrder.customer_id == customer_id)
            ),
            ServiceOrderItem.kind == ItemKind.SERVICE,
            ServiceOrderItem.service_id.is_(None),
        )
        .values(description="Outros")
        .execution_options(synchronize_session=False)
    )
    db.execute(
        update(OrderExtra)
        .where(
            OrderExtra.order_id.in_(
                select(ServiceOrder.id).where(ServiceOrder.customer_id == customer_id)
            ),
            OrderExtra.service_id.is_(None),
        )
        .values(description="Outros")
        .execution_options(synchronize_session=False)
    )
    cond = Appointment.customer_id == customer_id
    if vehicle_ids:
        cond = cond | Appointment.vehicle_id.in_(vehicle_ids)
    db.execute(
        update(Appointment)
        .where(cond)
        .values(customer_name=name, whatsapp="", email=None, notes=None, plate=None)
    )


def move_history(
    db: Session,
    customer_id: uuid.UUID,
    vehicle_ids: list[uuid.UUID],
    bucket_id: uuid.UUID,
    now: datetime,
) -> None:
    """Os valores (OS, agendamentos, assinaturas, pacotes) passam para o "Cliente excluído".

    O que só faz sentido para a pessoa (cartela, indicação, campanhas, contatos, links) sai."""
    for model in (ServiceOrder, Subscription, CustomerPackage):
        db.execute(
            update(model).where(model.customer_id == customer_id).values(customer_id=bucket_id)
        )
    cond = Appointment.customer_id == customer_id
    if vehicle_ids:
        cond = cond | Appointment.vehicle_id.in_(vehicle_ids)
    db.execute(update(Appointment).where(cond).values(customer_id=bucket_id))
    db.execute(
        update(LoyaltyEntry)
        .where(LoyaltyEntry.customer_id == customer_id)
        .values(customer_id=bucket_id, voided_at=func.coalesce(LoyaltyEntry.voided_at, now))
    )
    db.execute(
        delete(ReferralReward).where(
            (ReferralReward.customer_id == customer_id)
            | (ReferralReward.referred_customer_id == customer_id)
        )
    )
    db.execute(delete(ReferralCode).where(ReferralCode.customer_id == customer_id))
    db.execute(delete(CampaignRecipient).where(CampaignRecipient.customer_id == customer_id))
    db.execute(delete(ContactLog).where(ContactLog.customer_id == customer_id))
    db.execute(delete(CustomerLink).where(CustomerLink.customer_id == customer_id))
    if vehicle_ids:
        db.execute(update(Vehicle).where(Vehicle.id.in_(vehicle_ids)).values(customer_id=bucket_id))
