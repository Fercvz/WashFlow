"""Único lugar da receita recorrente que consulta o banco."""

import uuid
from datetime import datetime

from sqlalchemy import delete, exists, func, select, update
from sqlalchemy.orm import Session

from app.modules.customers.models import Customer
from app.modules.recurring.models import (
    CustomerPackage,
    LoyaltyEntry,
    LoyaltyService,
    LoyaltySettings,
    PackagePlan,
    Promotion,
    ReferralCode,
    ReferralReward,
    Subscription,
    SubscriptionCharge,
    SubscriptionPlan,
    SubscriptionPlanPrice,
    SubscriptionPlanService,
)
from app.modules.recurring.rules import SubscriptionStatus
from app.modules.service_orders.models import (
    Payment,
    PaymentMethod,
    PaymentStatus,
    ServiceOrder,
)

# ---- Planos e assinaturas --------------------------------------------------------------


def plans(db: Session) -> list[SubscriptionPlan]:
    return list(
        db.scalars(
            select(SubscriptionPlan)
            .where(SubscriptionPlan.deleted_at.is_(None))
            .order_by(SubscriptionPlan.name)
        )
    )


def active_subscriptions_of_plan(db: Session, plan_id: uuid.UUID) -> int:
    return (
        db.scalar(
            select(func.count())
            .select_from(Subscription)
            .where(
                Subscription.plan_id == plan_id, Subscription.status == SubscriptionStatus.ACTIVE
            )
        )
        or 0
    )


def plan_services(db: Session, plan_id: uuid.UUID) -> list[uuid.UUID]:
    return list(
        db.scalars(
            select(SubscriptionPlanService.service_id).where(
                SubscriptionPlanService.plan_id == plan_id
            )
        )
    )


def plan_prices(db: Session, plan_id: uuid.UUID) -> list[SubscriptionPlanPrice]:
    return list(
        db.scalars(select(SubscriptionPlanPrice).where(SubscriptionPlanPrice.plan_id == plan_id))
    )


def replace_plan_children(db: Session, plan_id: uuid.UUID) -> None:
    db.execute(delete(SubscriptionPlanService).where(SubscriptionPlanService.plan_id == plan_id))
    db.execute(delete(SubscriptionPlanPrice).where(SubscriptionPlanPrice.plan_id == plan_id))


def active_subscription_for_vehicle(db: Session, vehicle_id: uuid.UUID) -> Subscription | None:
    return db.scalar(
        select(Subscription).where(
            Subscription.vehicle_id == vehicle_id,
            Subscription.status == SubscriptionStatus.ACTIVE,
        )
    )


def active_subscriptions_of(db: Session, customer_id: uuid.UUID) -> list[Subscription]:
    return list(
        db.scalars(
            select(Subscription)
            .where(
                Subscription.customer_id == customer_id,
                Subscription.status == SubscriptionStatus.ACTIVE,
            )
            .order_by(Subscription.created_at)
        )
    )


def active_subscription_for_customer(db: Session, customer_id: uuid.UUID) -> Subscription | None:
    """A assinatura ativa mais recente do cliente (qualquer carro)."""
    return db.scalar(
        select(Subscription)
        .where(
            Subscription.customer_id == customer_id,
            Subscription.status == SubscriptionStatus.ACTIVE,
        )
        .order_by(Subscription.created_at.desc())
        .limit(1)
    )


def subscriptions(db: Session, active_only: bool = True) -> list[Subscription]:
    q = select(Subscription).order_by(Subscription.created_at.desc())
    if active_only:
        q = q.where(Subscription.status == SubscriptionStatus.ACTIVE)
    return list(db.scalars(q))


def charges_of(db: Session, subscription_id: uuid.UUID) -> list[SubscriptionCharge]:
    return list(
        db.scalars(
            select(SubscriptionCharge)
            .where(SubscriptionCharge.subscription_id == subscription_id)
            .order_by(SubscriptionCharge.due_date)
        )
    )


def unpaid_charges(db: Session) -> list[SubscriptionCharge]:
    return list(
        db.scalars(
            select(SubscriptionCharge)
            .join(Subscription, Subscription.id == SubscriptionCharge.subscription_id)
            .where(
                SubscriptionCharge.paid_at.is_(None),
                SubscriptionCharge.voided_at.is_(None),
                Subscription.status == SubscriptionStatus.ACTIVE,
            )
            .order_by(SubscriptionCharge.due_date)
        )
    )


def charge_for_update(db: Session, charge_id: uuid.UUID) -> SubscriptionCharge | None:
    return db.scalar(
        select(SubscriptionCharge).where(SubscriptionCharge.id == charge_id).with_for_update()
    )


def charge_by_key(db: Session, key: str) -> SubscriptionCharge | None:
    return db.scalar(select(SubscriptionCharge).where(SubscriptionCharge.idempotency_key == key))


def subscription_uses(
    db: Session, subscription_id: uuid.UUID, start: datetime, end: datetime
) -> int:
    return int(
        db.scalar(
            select(func.count(Payment.id)).where(
                Payment.subscription_id == subscription_id,
                Payment.voided_at.is_(None),
                Payment.created_at >= start,
                Payment.created_at < end,
            )
        )
        or 0
    )


# ---- Pacotes ---------------------------------------------------------------------------


def package_plans(db: Session) -> list[PackagePlan]:
    return list(
        db.scalars(
            select(PackagePlan).where(PackagePlan.deleted_at.is_(None)).order_by(PackagePlan.name)
        )
    )


def packages_of(db: Session, customer_id: uuid.UUID) -> list[CustomerPackage]:
    return list(
        db.scalars(
            select(CustomerPackage)
            .where(CustomerPackage.customer_id == customer_id, CustomerPackage.voided_at.is_(None))
            .order_by(CustomerPackage.created_at)
        )
    )


def package_by_key(db: Session, key: str) -> CustomerPackage | None:
    return db.scalar(select(CustomerPackage).where(CustomerPackage.idempotency_key == key))


def package_for_update(db: Session, package_id: uuid.UUID) -> CustomerPackage | None:
    return db.scalar(
        select(CustomerPackage).where(CustomerPackage.id == package_id).with_for_update()
    )


def package_uses(db: Session, package_ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
    if not package_ids:
        return {}
    rows = db.execute(
        select(Payment.customer_package_id, func.count(Payment.id))
        .where(Payment.customer_package_id.in_(package_ids), Payment.voided_at.is_(None))
        .group_by(Payment.customer_package_id)
    ).all()
    return {r[0]: int(r[1]) for r in rows if r[0] is not None}


# ---- Faturamento que não vem de OS -----------------------------------------------------


def other_revenue(db: Session, start: datetime, end: datetime) -> int:
    """Mensalidades e pacotes recebidos no período (cada real uma vez só)."""
    charges = db.scalar(
        select(func.coalesce(func.sum(SubscriptionCharge.amount_cents), 0)).where(
            SubscriptionCharge.paid_at >= start,
            SubscriptionCharge.paid_at < end,
            SubscriptionCharge.voided_at.is_(None),
        )
    )
    packages = db.scalar(
        select(func.coalesce(func.sum(CustomerPackage.price_cents), 0)).where(
            CustomerPackage.created_at >= start,
            CustomerPackage.created_at < end,
            CustomerPackage.voided_at.is_(None),
        )
    )
    return int(charges or 0) + int(packages or 0)


def other_revenue_by_method(
    db: Session, start: datetime, end: datetime
) -> list[tuple[str, int, int]]:
    rows = list(
        db.execute(
            select(
                SubscriptionCharge.method,
                func.sum(SubscriptionCharge.amount_cents),
                func.count(SubscriptionCharge.id),
            )
            .where(
                SubscriptionCharge.paid_at >= start,
                SubscriptionCharge.paid_at < end,
                SubscriptionCharge.voided_at.is_(None),
            )
            .group_by(SubscriptionCharge.method)
        ).all()
    ) + list(
        db.execute(
            select(
                CustomerPackage.method,
                func.sum(CustomerPackage.price_cents),
                func.count(CustomerPackage.id),
            )
            .where(
                CustomerPackage.created_at >= start,
                CustomerPackage.created_at < end,
                CustomerPackage.voided_at.is_(None),
            )
            .group_by(CustomerPackage.method)
        ).all()
    )
    return [(m.value if m else "?", int(a or 0), int(c)) for m, a, c in rows]


# ---- Fidelidade e indicação ------------------------------------------------------------


def loyalty_settings(db: Session) -> LoyaltySettings | None:
    return db.scalar(select(LoyaltySettings))


def lock_loyalty_settings(db: Session) -> None:
    """Dois "Salvar" ao mesmo tempo não podem lançar o mesmo carimbo duas vezes."""
    db.execute(select(LoyaltySettings.tenant_id).with_for_update())


def paid_without_stamp(
    db: Session, since: datetime | None
) -> list[tuple[ServiceOrder, PaymentMethod]]:
    """OS pagas que não mexeram na cartela, com a forma de pagamento, da mais antiga à mais nova.
    Ficam de fora as excluídas, as de cliente avulso e as de quem teve os dados apagados."""
    q = (
        select(ServiceOrder, Payment.method)
        .join(Payment, Payment.order_id == ServiceOrder.id)
        .join(Customer, Customer.id == ServiceOrder.customer_id)
        .where(
            Payment.voided_at.is_(None),
            ServiceOrder.payment_status == PaymentStatus.PAID,
            ServiceOrder.paid_at.is_not(None),
            ServiceOrder.deleted_at.is_(None),
            Customer.is_walk_in.is_(False),
            Customer.is_deleted_bucket.is_(False),
            Customer.erased_at.is_(None),
            ~exists().where(
                LoyaltyEntry.order_id == ServiceOrder.id, LoyaltyEntry.voided_at.is_(None)
            ),
        )
        .order_by(ServiceOrder.paid_at)
    )
    if since is not None:
        q = q.where(ServiceOrder.paid_at >= since)
    return [(r[0], r[1]) for r in db.execute(q).all()]


def loyalty_services(db: Session) -> list[uuid.UUID]:
    return list(db.scalars(select(LoyaltyService.service_id)))


def replace_loyalty_services(db: Session, ids: list[uuid.UUID]) -> None:
    db.execute(delete(LoyaltyService))
    for sid in dict.fromkeys(ids):
        db.add(LoyaltyService(service_id=sid))


def available_stamps(db: Session, customer_id: uuid.UUID, now: datetime) -> list[LoyaltyEntry]:
    return list(
        db.scalars(
            select(LoyaltyEntry)
            .where(
                LoyaltyEntry.customer_id == customer_id,
                LoyaltyEntry.kind == "stamp",
                LoyaltyEntry.voided_at.is_(None),
                LoyaltyEntry.used_order_id.is_(None),
                (LoyaltyEntry.expires_at.is_(None)) | (LoyaltyEntry.expires_at > now),
            )
            .order_by(LoyaltyEntry.created_at)
            .with_for_update()
        )
    )


def entries_of_order(db: Session, order_id: uuid.UUID) -> list[LoyaltyEntry]:
    return list(
        db.scalars(
            select(LoyaltyEntry).where(
                LoyaltyEntry.order_id == order_id, LoyaltyEntry.voided_at.is_(None)
            )
        )
    )


def stamps_used_by(db: Session, order_id: uuid.UUID) -> list[LoyaltyEntry]:
    return list(db.scalars(select(LoyaltyEntry).where(LoyaltyEntry.used_order_id == order_id)))


def loyalty_history(db: Session, customer_id: uuid.UUID) -> list[LoyaltyEntry]:
    return list(
        db.scalars(
            select(LoyaltyEntry)
            .where(LoyaltyEntry.customer_id == customer_id)
            .order_by(LoyaltyEntry.created_at)
        )
    )


def referral_code_of(db: Session, customer_id: uuid.UUID) -> ReferralCode | None:
    return db.scalar(select(ReferralCode).where(ReferralCode.customer_id == customer_id))


def customer_by_code(db: Session, code: str) -> uuid.UUID | None:
    return db.scalar(select(ReferralCode.customer_id).where(ReferralCode.code == code))


def code_taken(db: Session, code: str) -> bool:
    return db.scalar(select(ReferralCode.customer_id).where(ReferralCode.code == code)) is not None


def open_rewards(db: Session, customer_id: uuid.UUID) -> list[ReferralReward]:
    return list(
        db.scalars(
            select(ReferralReward)
            .where(ReferralReward.customer_id == customer_id, ReferralReward.used_at.is_(None))
            .order_by(ReferralReward.created_at)
        )
    )


def rewards_used_by(db: Session, order_id: uuid.UUID) -> list[ReferralReward]:
    return list(db.scalars(select(ReferralReward).where(ReferralReward.used_order_id == order_id)))


def was_referred(db: Session, customer_id: uuid.UUID) -> bool:
    return (
        db.scalar(
            select(ReferralReward.id).where(ReferralReward.referred_customer_id == customer_id)
        )
        is not None
    )


# ---- Promoções -------------------------------------------------------------------------


def promotions(db: Session, active_only: bool = False) -> list[Promotion]:
    q = select(Promotion).order_by(Promotion.name)
    if active_only:
        q = q.where(Promotion.active.is_(True))
    return list(db.scalars(q))


# ---- Serviço ou tipo de veículo excluído do catálogo -----------------------------------


def drop_service(db: Session, service_id: uuid.UUID) -> None:
    """Tira o serviço dos planos, da fidelidade e desliga os pacotes que dependem dele."""
    db.execute(
        delete(SubscriptionPlanService).where(SubscriptionPlanService.service_id == service_id)
    )
    db.execute(delete(LoyaltyService).where(LoyaltyService.service_id == service_id))
    db.execute(update(PackagePlan).where(PackagePlan.service_id == service_id).values(active=False))


def drop_vehicle_type(db: Session, type_id: uuid.UUID) -> None:
    """Tira o tipo dos preços dos planos e desliga os pacotes feitos para ele."""
    db.execute(
        delete(SubscriptionPlanPrice).where(SubscriptionPlanPrice.vehicle_type_id == type_id)
    )
    db.execute(
        update(PackagePlan).where(PackagePlan.vehicle_type_id == type_id).values(active=False)
    )


# ---- Quem está em cada benefício (listas do Clube) -------------------------------------


def open_packages(db: Session) -> list[CustomerPackage]:
    return list(
        db.scalars(
            select(CustomerPackage)
            .where(CustomerPackage.voided_at.is_(None))
            .order_by(CustomerPackage.created_at.desc())
        )
    )


def stamps_by_customer(db: Session, now: datetime) -> dict[uuid.UUID, int]:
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


# ---- Gasto do cliente no clube (mensalidades pagas e pacotes comprados) ----------------


def club_spent(db: Session, customer_ids: list[uuid.UUID] | None = None) -> dict[uuid.UUID, int]:
    """Mensalidades pagas e pacotes comprados, por cliente (entram no gasto total)."""
    charges = (
        select(Subscription.customer_id, func.sum(SubscriptionCharge.amount_cents))
        .join(Subscription, Subscription.id == SubscriptionCharge.subscription_id)
        .where(SubscriptionCharge.paid_at.is_not(None), SubscriptionCharge.voided_at.is_(None))
        .group_by(Subscription.customer_id)
    )
    packages = (
        select(CustomerPackage.customer_id, func.sum(CustomerPackage.price_cents))
        .where(CustomerPackage.voided_at.is_(None))
        .group_by(CustomerPackage.customer_id)
    )
    if customer_ids is not None:
        if not customer_ids:
            return {}
        charges = charges.where(Subscription.customer_id.in_(customer_ids))
        packages = packages.where(CustomerPackage.customer_id.in_(customer_ids))
    out: dict[uuid.UUID, int] = {}
    for cid, cents in [*db.execute(charges).all(), *db.execute(packages).all()]:
        out[cid] = out.get(cid, 0) + int(cents or 0)
    return out


def paid_charges_of(db: Session, customer_id: uuid.UUID) -> list[tuple[SubscriptionCharge, str]]:
    """Mensalidades pagas do cliente, com o nome da assinatura."""
    rows = db.execute(
        select(SubscriptionCharge, SubscriptionPlan.name)
        .join(Subscription, Subscription.id == SubscriptionCharge.subscription_id)
        .join(SubscriptionPlan, SubscriptionPlan.id == Subscription.plan_id)
        .where(
            Subscription.customer_id == customer_id,
            SubscriptionCharge.paid_at.is_not(None),
            SubscriptionCharge.voided_at.is_(None),
        )
    ).all()
    return [(r[0], r[1]) for r in rows]


def subscription_total_uses(db: Session, subscription_ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
    """Lavagens feitas com cada assinatura, desde o começo."""
    if not subscription_ids:
        return {}
    rows = db.execute(
        select(Payment.subscription_id, func.count(Payment.id))
        .where(Payment.subscription_id.in_(subscription_ids), Payment.voided_at.is_(None))
        .group_by(Payment.subscription_id)
    ).all()
    return {r[0]: int(r[1]) for r in rows if r[0] is not None}


def last_package_use(db: Session, package_ids: list[uuid.UUID]) -> dict[uuid.UUID, datetime]:
    if not package_ids:
        return {}
    rows = db.execute(
        select(Payment.customer_package_id, func.max(Payment.created_at))
        .where(Payment.customer_package_id.in_(package_ids), Payment.voided_at.is_(None))
        .group_by(Payment.customer_package_id)
    ).all()
    return {r[0]: r[1] for r in rows if r[0] is not None}
