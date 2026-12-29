"""Casos de uso da receita recorrente.

A OS chama este módulo em quatro momentos: na entrada (promoção e indicação), no pagamento
com forma sem cobrança (assinatura, pacote, fidelidade), depois de pago (carimbo) e ao desfazer."""

import uuid
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.core.audit import record
from app.core.errors import Conflict, DomainError, NotFound
from app.modules.catalog import repository as catalog
from app.modules.customers import rules as customer_rules
from app.modules.customers.models import Customer, Vehicle
from app.modules.messaging import service as messaging
from app.modules.messaging.rules import (
    DEBT,
    LOYALTY_PROGRESS,
    OFFER_PACKAGES,
    OFFER_SUBSCRIPTIONS,
    PACKAGE_USE,
    REWARD_READY,
    SUBSCRIPTION_DUE,
    SUBSCRIPTION_USE,
    TEMPLATE_LABELS,
    format_brl,
)
from app.modules.recurring import repository as repo
from app.modules.recurring import rules
from app.modules.recurring.models import (
    CustomerPackage,
    LoyaltyEntry,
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
from app.modules.recurring.rules import SubscriptionState, SubscriptionStatus
from app.modules.recurring.schemas import (
    BenefitsOut,
    ChargeOut,
    ClubFlags,
    ClubPackage,
    ClubSubscription,
    ClubSubscriptionIn,
    CustomerPackageOut,
    LoyaltyCard,
    LoyaltyMemberOut,
    LoyaltySettingsIO,
    OverdueOut,
    PackageHolderOut,
    PackagePlanIn,
    PackageSaleIn,
    PlanPriceIO,
    PromotionIn,
    PromotionOut,
    ReadyMessage,
    ReferralRewardOut,
    SubscriptionOut,
    SubscriptionPlanIn,
    SubscriptionPlanOut,
)
from app.modules.scheduling import repository as scheduling
from app.modules.scheduling.rules import shop_url
from app.modules.service_orders import repository as orders_repo
from app.modules.service_orders.models import ItemKind, PaymentMethod, ServiceOrder
from app.modules.tenants.models import Tenant

PROMO_PREFIX = "Promoção"


def _now() -> datetime:
    return datetime.now(UTC)


def _tz(db: Session, tenant_id: uuid.UUID) -> ZoneInfo:
    tenant = db.get(Tenant, tenant_id)
    assert tenant is not None
    return ZoneInfo(tenant.timezone)


def today_of(db: Session, tenant_id: uuid.UUID) -> date:
    return datetime.now(_tz(db, tenant_id)).date()


def _local_start(d: date, tz: ZoneInfo) -> datetime:
    return datetime.combine(d, time.min, tzinfo=tz)


# ---- Planos de assinatura --------------------------------------------------------------


def plan_out(db: Session, plan: SubscriptionPlan) -> SubscriptionPlanOut:
    return SubscriptionPlanOut(
        id=plan.id,
        name=plan.name,
        washes_per_cycle=plan.washes_per_cycle,
        service_ids=repo.plan_services(db, plan.id),
        prices=[PlanPriceIO.model_validate(p) for p in repo.plan_prices(db, plan.id)],
        active=plan.active,
    )


def save_plan(
    db: Session, data: SubscriptionPlanIn, plan_id: uuid.UUID | None = None
) -> SubscriptionPlan:
    if plan_id is None:
        plan = SubscriptionPlan()
        db.add(plan)
    else:
        found = db.get(SubscriptionPlan, plan_id)
        if found is None or found.deleted_at is not None:
            raise NotFound("Plano")
        plan = found
    plan.name = data.name.strip()
    plan.washes_per_cycle = data.washes_per_cycle
    plan.active = data.active
    db.flush()
    for sid in data.service_ids:
        if catalog.get_service(db, sid) is None:
            raise DomainError("invalid_service", "Serviço inválido.")
    for p in data.prices:
        if catalog.get_vehicle_type(db, p.vehicle_type_id) is None:
            raise DomainError("invalid_vehicle_type", "Tipo de veículo inválido.")
    repo.replace_plan_children(db, plan.id)
    db.flush()
    for sid in dict.fromkeys(data.service_ids):
        db.add(SubscriptionPlanService(plan_id=plan.id, service_id=sid))
    seen: set[uuid.UUID] = set()
    for p in data.prices:
        if p.vehicle_type_id not in seen:
            seen.add(p.vehicle_type_id)
            db.add(
                SubscriptionPlanPrice(
                    plan_id=plan.id, vehicle_type_id=p.vehicle_type_id, price_cents=p.price_cents
                )
            )
    db.flush()
    return plan


# ---- Assinaturas -----------------------------------------------------------------------


def ensure_charges(db: Session, sub: Subscription, today: date) -> list[SubscriptionCharge]:
    """Cria as mensalidades que já venceram ou vencem hoje (uma por ciclo, nunca repetida)."""
    charges = repo.charges_of(db, sub.id)
    if sub.status == SubscriptionStatus.ACTIVE:
        existing = {c.due_date for c in charges}
        for due in rules.due_dates(sub.started_on, sub.due_day, today):
            if due not in existing:
                charge = SubscriptionCharge(
                    subscription_id=sub.id, due_date=due, amount_cents=sub.price_cents
                )
                db.add(charge)
                charges.append(charge)
        db.flush()
    return sorted(charges, key=lambda c: c.due_date)


def _state(sub: Subscription, charges: list[SubscriptionCharge], today: date) -> SubscriptionState:
    unpaid = [c.due_date for c in charges if c.paid_at is None and c.voided_at is None]
    return rules.subscription_state(sub.status, unpaid, today)


def subscription_out(db: Session, sub: Subscription) -> SubscriptionOut:
    tz = _tz(db, sub.tenant_id)
    today = datetime.now(tz).date()
    charges = ensure_charges(db, sub, today)
    plan = db.get(SubscriptionPlan, sub.plan_id)
    customer = db.get(Customer, sub.customer_id)
    vehicle = db.get(Vehicle, sub.vehicle_id)
    assert plan and customer and vehicle
    begin, end = rules.cycle_bounds(sub.started_on, sub.due_day, today)
    used = repo.subscription_uses(db, sub.id, _local_start(begin, tz), _local_start(end, tz))
    return SubscriptionOut(
        id=sub.id,
        plan_id=plan.id,
        plan_name=plan.name,
        customer_id=customer.id,
        customer_name=customer.name,
        vehicle_id=vehicle.id,
        plate=vehicle.plate_display or vehicle.provisional_label,
        vehicle_model=vehicle.model,
        price_cents=sub.price_cents,
        started_on=sub.started_on,
        due_day=sub.due_day,
        state=_state(sub, charges, today),
        washes_per_cycle=plan.washes_per_cycle,
        used_in_cycle=used,
        cycle_start=begin,
        cycle_end=end,
        charges=[ChargeOut.model_validate(c) for c in charges],
        service_ids=repo.plan_services(db, plan.id),
    )


def _is_walk_in(db: Session, customer_id: uuid.UUID) -> bool:
    """Avulso (lavagem única, sem dados) não participa do clube."""
    customer = db.get(Customer, customer_id)
    return customer is not None and customer.is_walk_in


def create_subscription(
    db: Session, data: ClubSubscriptionIn, actor: str, user_id: uuid.UUID
) -> Subscription:
    if data.pay_now_method:
        if not data.idempotency_key:
            raise DomainError("missing_key", "Falta a chave da operação. Tente de novo.")
        done = repo.charge_by_key(db, data.idempotency_key)
        if done is not None:  # mesmo toque reenviado
            found = db.get(Subscription, done.subscription_id)
            assert found is not None
            return found
    plan = db.get(SubscriptionPlan, data.plan_id)
    if plan is None or not plan.active:
        raise DomainError("invalid_plan", "Plano indisponível.")
    vehicle = db.get(Vehicle, data.vehicle_id)
    if vehicle is None:
        raise NotFound("Veículo")
    customer_rules.check_registered(_is_walk_in(db, vehicle.customer_id))
    if repo.active_subscription_for_vehicle(db, vehicle.id) is not None:
        raise Conflict("already_subscribed", "Este carro já tem uma assinatura ativa.")
    price = next(
        (
            p.price_cents
            for p in repo.plan_prices(db, plan.id)
            if p.vehicle_type_id == vehicle.vehicle_type_id
        ),
        None,
    )
    if price is None:
        raise DomainError(
            "plan_not_offered", "Este plano não é oferecido para este tipo de veículo."
        )
    rules.check_due_day(data.due_day)
    sub = Subscription(
        plan_id=plan.id,
        customer_id=vehicle.customer_id,
        vehicle_id=vehicle.id,
        price_cents=price,
        started_on=data.started_on,
        due_day=data.due_day,
        status=SubscriptionStatus.ACTIVE,
        created_by=actor,
    )
    db.add(sub)
    db.flush()
    record(
        db,
        actor=actor,
        user_id=user_id,
        action="subscription.create",
        entity="subscription",
        entity_id=sub.id,
        price_cents=price,
    )
    if data.pay_now_method and data.idempotency_key:
        today = datetime.now(_tz(db, sub.tenant_id)).date()
        first = next((c for c in ensure_charges(db, sub, today) if c.paid_at is None), None)
        if first is None:
            raise DomainError("nothing_due", "A 1ª mensalidade só vence no início. Receba no dia.")
        pay_charge(db, first.id, data.idempotency_key, data.pay_now_method, actor, user_id)
    return sub


def cancel_subscription(
    db: Session, subscription_id: uuid.UUID, actor: str, user_id: uuid.UUID
) -> Subscription:
    sub = db.get(Subscription, subscription_id)
    if sub is None:
        raise NotFound("Assinatura")
    if sub.status == SubscriptionStatus.CANCELLED:
        raise Conflict("already_cancelled", "Esta assinatura já foi cancelada.")
    sub.status = SubscriptionStatus.CANCELLED
    sub.cancelled_at = _now()
    sub.cancelled_by = actor
    # Mensalidades ainda não pagas deixam de ser cobradas (anuladas, não apagadas).
    for c in repo.charges_of(db, sub.id):
        if c.paid_at is None and c.voided_at is None:
            c.voided_at = _now()
            c.voided_by = actor
    record(
        db,
        actor=actor,
        user_id=user_id,
        action="subscription.cancel",
        entity="subscription",
        entity_id=sub.id,
    )
    db.flush()
    return sub


def pay_charge(
    db: Session, charge_id: uuid.UUID, key: str, method: str, actor: str, user_id: uuid.UUID
) -> SubscriptionCharge:
    done = repo.charge_by_key(db, key)
    if done is not None:
        return done  # mesmo toque reenviado
    charge = repo.charge_for_update(db, charge_id)
    if charge is None:
        raise NotFound("Mensalidade")
    if charge.voided_at is not None:
        raise Conflict("charge_voided", "Esta mensalidade foi anulada.")
    if charge.paid_at is not None:
        raise Conflict("already_paid", "Esta mensalidade já foi paga.")
    charge.paid_at = _now()
    charge.method = PaymentMethod(method)
    charge.idempotency_key = key
    charge.recorded_by = actor
    record(
        db,
        actor=actor,
        user_id=user_id,
        action="subscription.charge_paid",
        entity="subscription_charge",
        entity_id=charge.id,
        amount_cents=charge.amount_cents,
        method=method,
    )
    db.flush()
    return charge


def undo_charge(
    db: Session, charge_id: uuid.UUID, actor: str, user_id: uuid.UUID
) -> SubscriptionCharge:
    """Correção: o pagamento da mensalidade é anulado e ela volta a ficar em aberto."""
    charge = repo.charge_for_update(db, charge_id)
    if charge is None or charge.paid_at is None:
        raise NotFound("Pagamento da mensalidade")
    record(
        db,
        actor=actor,
        user_id=user_id,
        action="subscription.charge_undo",
        entity="subscription_charge",
        entity_id=charge.id,
        amount_cents=charge.amount_cents,
        method=charge.method.value if charge.method else None,
        paid_at=charge.paid_at.isoformat(),
    )
    charge.paid_at = None
    charge.method = None
    charge.idempotency_key = None
    charge.recorded_by = None
    db.flush()
    return charge


def overdue(db: Session, tenant_id: uuid.UUID) -> list[OverdueOut]:
    tz = _tz(db, tenant_id)
    today = datetime.now(tz).date()
    for sub in repo.subscriptions(db):
        ensure_charges(db, sub, today)
    out: list[OverdueOut] = []
    for c in repo.unpaid_charges(db):
        if c.due_date >= today:
            continue
        owner = db.get(Subscription, c.subscription_id)
        assert owner is not None
        customer = db.get(Customer, owner.customer_id)
        vehicle = db.get(Vehicle, owner.vehicle_id)
        plan = db.get(SubscriptionPlan, owner.plan_id)
        assert customer and vehicle and plan
        out.append(
            OverdueOut(
                charge=ChargeOut.model_validate(c),
                subscription_id=owner.id,
                customer_name=customer.name,
                whatsapp=customer.whatsapp,
                plan_name=plan.name,
                plate=vehicle.plate_display or vehicle.provisional_label,
                days_late=(today - c.due_date).days,
            )
        )
    return out


def charge_message(db: Session, charge_id: uuid.UUID) -> tuple[str, str]:
    charge = db.get(SubscriptionCharge, charge_id)
    if charge is None:
        raise NotFound("Mensalidade")
    sub = db.get(Subscription, charge.subscription_id)
    assert sub is not None
    customer = db.get(Customer, sub.customer_id)
    plan = db.get(SubscriptionPlan, sub.plan_id)
    tenant = db.get(Tenant, sub.tenant_id)
    assert customer and plan and tenant
    return messaging.whatsapp_message(
        db,
        SUBSCRIPTION_DUE,
        customer.whatsapp,
        {
            "nome": customer.name.split()[0],
            "plano": plan.name,
            "valor": format_brl(charge.amount_cents),
            "vencimento": charge.due_date.strftime("%d/%m"),
            "lava-rápido": tenant.name,
        },
    )


# ---- Pacotes ---------------------------------------------------------------------------


def save_package_plan(
    db: Session, data: PackagePlanIn, plan_id: uuid.UUID | None = None
) -> PackagePlan:
    if catalog.price_of(db, data.service_id, data.vehicle_type_id) is None:
        raise DomainError("service_not_offered", "Este serviço não é oferecido para este tipo.")
    if plan_id is None:
        plan = PackagePlan(**data.model_dump())
        db.add(plan)
    else:
        found = db.get(PackagePlan, plan_id)
        if found is None or found.deleted_at is not None:
            raise NotFound("Pacote")
        plan = found
        for k, v in data.model_dump().items():
            setattr(plan, k, v)
    db.flush()
    return plan


def delete_plan(db: Session, plan_id: uuid.UUID, actor: str, user_id: uuid.UUID) -> None:
    """Excluir assinatura: sai das listas e da venda; o histórico de quem assinou fica."""
    plan = db.get(SubscriptionPlan, plan_id)
    if plan is None:
        raise NotFound("Plano")
    rules.check_can_delete_plan(plan.deleted_at, repo.active_subscriptions_of_plan(db, plan.id))
    plan.active = False
    plan.deleted_at = _now()
    plan.deleted_by = actor
    record(
        db,
        actor=actor,
        action="delete",
        entity="subscription_plan",
        entity_id=plan.id,
        user_id=user_id,
        name=plan.name,
    )
    db.flush()


def delete_package_plan(db: Session, plan_id: uuid.UUID, actor: str, user_id: uuid.UUID) -> None:
    """Excluir pacote: para de vender. Quem já comprou continua com as lavagens que sobraram."""
    plan = db.get(PackagePlan, plan_id)
    if plan is None or plan.deleted_at is not None:
        raise NotFound("Pacote")
    plan.active = False
    plan.deleted_at = _now()
    plan.deleted_by = actor
    record(
        db,
        actor=actor,
        action="delete",
        entity="package_plan",
        entity_id=plan.id,
        user_id=user_id,
        name=plan.name,
    )
    db.flush()


def sell_package(
    db: Session, data: PackageSaleIn, actor: str, user_id: uuid.UUID, tenant_id: uuid.UUID
) -> CustomerPackage:
    done = repo.package_by_key(db, data.idempotency_key)
    if done is not None:
        return done
    plan = db.get(PackagePlan, data.package_plan_id)
    if plan is None or not plan.active:
        raise DomainError("invalid_package", "Pacote indisponível.")
    if db.get(Customer, data.customer_id) is None:
        raise NotFound("Cliente")
    customer_rules.check_registered(_is_walk_in(db, data.customer_id))
    today = datetime.now(_tz(db, tenant_id)).date()
    sold = CustomerPackage(
        package_plan_id=plan.id,
        customer_id=data.customer_id,
        service_id=plan.service_id,
        vehicle_type_id=plan.vehicle_type_id,
        name=plan.name,
        quantity=plan.quantity,
        price_cents=plan.price_cents,
        method=PaymentMethod(data.method),
        idempotency_key=data.idempotency_key,
        sold_by=actor,
        expires_on=today + timedelta(days=plan.valid_days) if plan.valid_days else None,
    )
    db.add(sold)
    db.flush()
    record(
        db,
        actor=actor,
        user_id=user_id,
        action="package.sell",
        entity="customer_package",
        entity_id=sold.id,
        price_cents=plan.price_cents,
        method=data.method,
    )
    return sold


def packages_out(db: Session, packages: list[CustomerPackage]) -> list[CustomerPackageOut]:
    uses = repo.package_uses(db, [p.id for p in packages])
    return [
        CustomerPackageOut(
            id=p.id,
            package_plan_id=p.package_plan_id,
            name=p.name,
            customer_id=p.customer_id,
            service_id=p.service_id,
            vehicle_type_id=p.vehicle_type_id,
            quantity=p.quantity,
            used=uses.get(p.id, 0),
            balance=p.quantity - uses.get(p.id, 0),
            price_cents=p.price_cents,
            expires_on=p.expires_on,
            created_at=p.created_at,
        )
        for p in packages
    ]


# ---- Fidelidade ------------------------------------------------------------------------


def loyalty_of(db: Session) -> LoyaltySettings:
    row = repo.loyalty_settings(db)
    if row is None:
        row = LoyaltySettings(enabled=False, washes_required=10, referral_discount_cents=0)
        db.add(row)
        db.flush()
    return row


def loyalty_settings_out(db: Session) -> LoyaltySettingsIO:
    s = loyalty_of(db)
    return LoyaltySettingsIO(
        enabled=s.enabled,
        washes_required=s.washes_required,
        reward_service_id=s.reward_service_id,
        valid_days=s.valid_days,
        referral_discount_cents=s.referral_discount_cents,
        referral_enabled=s.referral_enabled,
        counted_service_ids=repo.loyalty_services(db),
    )


def update_loyalty(db: Session, data: LoyaltySettingsIO, actor: str, user_id: uuid.UUID) -> int:
    """Salva a fidelidade e devolve quantas lavagens já pagas entraram nas cartelas."""
    if data.enabled and (data.reward_service_id is None or not data.counted_service_ids):
        raise DomainError(
            "invalid_loyalty", "Escolha o serviço prêmio e os serviços que contam carimbo."
        )
    for sid in [
        *data.counted_service_ids,
        *([data.reward_service_id] if data.reward_service_id else []),
    ]:
        if catalog.get_service(db, sid) is None:
            raise DomainError("invalid_service", "Serviço inválido.")
    s = loyalty_of(db)
    repo.lock_loyalty_settings(db)
    if data.enabled and not s.enabled:
        s.enabled_at = _now()  # ligar não dá carimbo pelas lavagens de antes
    s.enabled = data.enabled
    s.washes_required = data.washes_required
    s.reward_service_id = data.reward_service_id
    s.valid_days = data.valid_days
    s.referral_discount_cents = data.referral_discount_cents
    s.referral_enabled = (
        data.referral_enabled
        if data.referral_enabled is not None
        else data.referral_discount_cents > 0
    )
    repo.replace_loyalty_services(db, data.counted_service_ids)
    record(
        db,
        actor=actor,
        user_id=user_id,
        action="loyalty.update",
        entity="loyalty_settings",
        **data.model_dump(mode="json"),
    )
    db.flush()
    added = recount_stamps(db, s)
    if added:
        record(
            db,
            actor=actor,
            user_id=user_id,
            action="loyalty.recount",
            entity="loyalty_settings",
            stamps_added=added,
        )
        db.flush()
    return added


def recount_stamps(db: Session, s: LoyaltySettings) -> int:
    """Serviço que passou a contar: as lavagens dele já pagas também viram carimbo.

    Só acrescenta o que falta. Tirar um serviço não tira carimbo já ganho."""
    if not s.enabled:
        return 0
    rows = repo.paid_without_stamp(db, s.enabled_at)
    services: dict[uuid.UUID, set[str]] = {}
    for i in orders_repo.items_of(db, [order.id for order, _ in rows]):
        if i.kind == ItemKind.SERVICE and i.service_id is not None:
            services.setdefault(i.order_id, set()).add(str(i.service_id))
    counted = {str(x) for x in repo.loyalty_services(db)}
    added = 0
    for order, method in rows:
        assert order.paid_at is not None
        expires_at = rules.stamp_expiry(order.paid_at, s.valid_days)
        if expires_at is not None and expires_at <= _now():
            continue
        if rules.earns_stamp(s.enabled, method.value, services.get(order.id, set()), counted):
            db.add(
                LoyaltyEntry(
                    customer_id=order.customer_id,
                    kind="stamp",
                    order_id=order.id,
                    created_at=order.paid_at,  # os mais antigos são trocados primeiro
                    expires_at=expires_at,
                )
            )
            added += 1
    db.flush()
    return added


def loyalty_card(db: Session, customer_id: uuid.UUID) -> LoyaltyCard:
    s = loyalty_of(db)
    stamps = len(repo.available_stamps(db, customer_id, _now()))
    reward = catalog.get_service(db, s.reward_service_id) if s.reward_service_id else None
    return LoyaltyCard(
        enabled=s.enabled,
        stamps=stamps,
        required=s.washes_required,
        reward_name=reward.name if reward else None,
        rewards_available=stamps // s.washes_required if s.enabled else 0,
    )


def _order_services(db: Session, order: ServiceOrder) -> tuple[list[str], bool]:
    items = orders_repo.items_of(db, [order.id])
    # Serviço digitado em "Outros" não tem id: nunca é coberto nem vira carimbo.
    services = [str(i.service_id or "outros") for i in items if i.kind == ItemKind.SERVICE]
    has_products = any(i.kind == ItemKind.PRODUCT for i in items)
    return services, has_products


def on_paid(db: Session, order: ServiceOrder, zero_method: str | None) -> None:
    """Depois de pago: lavagem paga (ou de pacote) que tem serviço que conta vira carimbo."""
    if _is_walk_in(db, order.customer_id):
        return
    s = loyalty_of(db)
    services, _ = _order_services(db, order)
    counted = {str(x) for x in repo.loyalty_services(db)}
    if not rules.earns_stamp(s.enabled, zero_method, set(services), counted):
        return
    db.add(
        LoyaltyEntry(
            customer_id=order.customer_id,
            kind="stamp",
            order_id=order.id,
            expires_at=rules.stamp_expiry(_now(), s.valid_days),
        )
    )
    db.flush()


def on_payment_voided(db: Session, order: ServiceOrder) -> None:
    """Desfazer o pagamento desfaz o carimbo ganho e devolve os carimbos trocados."""
    now = _now()
    for entry in repo.entries_of_order(db, order.id):
        entry.voided_at = now
    for stamp in repo.stamps_used_by(db, order.id):
        stamp.used_order_id = None
    db.flush()


# ---- Lavagem sem cobrança --------------------------------------------------------------


def cover(
    db: Session, order: ServiceOrder, method: PaymentMethod, benefit_id: uuid.UUID | None
) -> dict[str, uuid.UUID | None]:
    """Confere se a forma sem cobrança vale para esta OS e reserva o uso.

    Devolve os campos que ligam o pagamento à assinatura ou ao pacote."""
    services, has_products = _order_services(db, order)
    tz = _tz(db, order.tenant_id)
    today = datetime.now(tz).date()
    if method == PaymentMethod.SUBSCRIPTION:
        sub = repo.active_subscription_for_vehicle(db, order.vehicle_id)
        if sub is None or (benefit_id is not None and sub.id != benefit_id):
            raise DomainError("no_subscription", "Este carro não tem assinatura ativa.")
        plan = db.get(SubscriptionPlan, sub.plan_id)
        assert plan is not None
        rules.check_covered(
            services, has_products, {str(x) for x in repo.plan_services(db, plan.id)}, "plano"
        )
        charges = ensure_charges(db, sub, today)
        begin, end = rules.cycle_bounds(sub.started_on, sub.due_day, today)
        used = repo.subscription_uses(db, sub.id, _local_start(begin, tz), _local_start(end, tz))
        rules.check_subscription_use(_state(sub, charges, today), used, plan.washes_per_cycle)
        return {"subscription_id": sub.id, "customer_package_id": None}
    if method == PaymentMethod.PACKAGE:
        if benefit_id is None:
            raise DomainError("no_package", "Escolha o pacote.")
        pkg = repo.package_for_update(db, benefit_id)
        if pkg is None or pkg.voided_at is not None or pkg.customer_id != order.customer_id:
            raise NotFound("Pacote")
        if pkg.vehicle_type_id != order.vehicle_type_id:
            raise DomainError("not_covered", "Este pacote é de outro tipo de veículo.")
        rules.check_covered(services, has_products, {str(pkg.service_id)}, "pacote")
        used = repo.package_uses(db, [pkg.id]).get(pkg.id, 0)
        expired = pkg.expires_on is not None and pkg.expires_on < today
        rules.check_package_balance(pkg.quantity - used, expired)
        return {"subscription_id": None, "customer_package_id": pkg.id}
    # Fidelidade: troca N carimbos pelo serviço prêmio.
    s = loyalty_of(db)
    stamps = repo.available_stamps(db, order.customer_id, _now())
    rules.check_can_redeem(len(stamps), s.washes_required, s.enabled)
    assert s.reward_service_id is not None
    rules.check_covered(services, has_products, {str(s.reward_service_id)}, "prêmio da fidelidade")
    for stamp in stamps[: s.washes_required]:
        stamp.used_order_id = order.id
    db.add(LoyaltyEntry(customer_id=order.customer_id, kind="reward", order_id=order.id))
    db.flush()
    return {"subscription_id": None, "customer_package_id": None}


# ---- Indicação -------------------------------------------------------------------------


def referral_code(db: Session, customer_id: uuid.UUID) -> str:
    row = repo.referral_code_of(db, customer_id)
    if row is None:
        code = rules.new_referral_code()
        while repo.code_taken(db, code):
            code = rules.new_referral_code()
        row = ReferralCode(customer_id=customer_id, code=code)
        db.add(row)
        db.flush()
    return row.code


def apply_referral(db: Session, new_customer_id: uuid.UUID, code: str, order_id: uuid.UUID) -> None:
    """Cliente novo informou o código na primeira visita: os dois ganham o desconto."""
    s = loyalty_of(db)
    discount = rules.referral_value(s.referral_enabled, s.referral_discount_cents)
    if discount <= 0:
        raise DomainError("referral_off", "A indicação está desligada.")
    referrer = repo.customer_by_code(db, rules.normalize_referral_code(code))
    if referrer is None or referrer == new_customer_id:
        raise DomainError("invalid_referral", "Código de indicação não encontrado.")
    if repo.was_referred(db, new_customer_id):
        return
    for who in (referrer, new_customer_id):
        db.add(
            ReferralReward(
                customer_id=who,
                referred_customer_id=new_customer_id,
                amount_cents=discount,
                source_order_id=order_id,
            )
        )
    db.flush()


def use_reward(db: Session, order: ServiceOrder, reward_id: uuid.UUID) -> int:
    """Usa o desconto de indicação na OS. Devolve quanto de desconto entrou."""
    reward = db.get(ReferralReward, reward_id)
    if reward is None or reward.customer_id != order.customer_id:
        raise NotFound("Desconto de indicação")
    if reward.used_at is not None:
        raise Conflict("reward_used", "Este desconto já foi usado.")
    if reward.source_order_id == order.id:
        raise DomainError(
            "reward_next_visit", "O desconto da indicação vale a partir da próxima lavagem."
        )
    room = order.subtotal_cents - order.discount_cents
    amount = min(reward.amount_cents, room)
    if amount <= 0:
        raise DomainError("zero_total", "Esta OS já está sem valor.")
    reward.used_at = _now()
    reward.used_order_id = order.id
    db.flush()
    return amount


def release_rewards(db: Session, order_id: uuid.UUID) -> None:
    """OS cancelada: o desconto de indicação usado nela volta para o cliente."""
    for reward in repo.rewards_used_by(db, order_id):
        reward.used_at = None
        reward.used_order_id = None
    db.flush()


def benefits(db: Session, customer_id: uuid.UUID, vehicle_id: uuid.UUID | None) -> BenefitsOut:
    # Na OS vale a do carro; na ficha do cliente (sem carro), a assinatura ativa dele.
    sub = (
        repo.active_subscription_for_vehicle(db, vehicle_id)
        if vehicle_id
        else repo.active_subscription_for_customer(db, customer_id)
    )
    s = loyalty_of(db)
    return BenefitsOut(
        subscription=subscription_out(db, sub) if sub else None,
        subscriptions=[
            subscription_out(db, x) for x in repo.active_subscriptions_of(db, customer_id)
        ],
        packages=[p for p in packages_out(db, repo.packages_of(db, customer_id)) if p.balance > 0],
        loyalty=loyalty_card(db, customer_id),
        referral_code=(
            referral_code(db, customer_id)
            if rules.referral_value(s.referral_enabled, s.referral_discount_cents)
            and not _is_walk_in(db, customer_id)
            else None
        ),
        referral_rewards=[
            ReferralRewardOut.model_validate(r) for r in repo.open_rewards(db, customer_id)
        ],
    )


# ---- Quem está em cada benefício (listas do Clube) -------------------------------------


def _people(db: Session, ids: set[uuid.UUID]) -> dict[uuid.UUID, Customer]:
    """Clientes de verdade (o registro dos excluídos fica de fora das listas)."""
    if not ids:
        return {}
    found = (db.get(Customer, i) for i in ids)
    return {c.id: c for c in found if c is not None and not c.is_deleted_bucket}


def package_holders(db: Session, today: date) -> list[PackageHolderOut]:
    """Pacotes com lavagens sobrando, com o nome de quem comprou."""
    packages = repo.open_packages(db)
    people = _people(db, {p.customer_id for p in packages})
    return [
        PackageHolderOut(
            **p.model_dump(),
            customer_name=people[p.customer_id].name,
            expired=bool(p.expires_on and p.expires_on < today),
        )
        for p in packages_out(db, [x for x in packages if x.customer_id in people])
        if p.balance > 0
    ]


def loyalty_members(db: Session) -> list[LoyaltyMemberOut]:
    """Quem tem carimbo na cartela, de quem está mais perto do prêmio para o mais longe."""
    s = loyalty_of(db)
    stamps = repo.stamps_by_customer(db, _now())
    people = _people(db, set(stamps))
    out = [
        LoyaltyMemberOut(
            customer_id=cid,
            customer_name=people[cid].name,
            stamps=n,
            rewards_available=n // s.washes_required if s.enabled else 0,
        )
        for cid, n in stamps.items()
        if cid in people
    ]
    return sorted(out, key=lambda m: (-m.stamps, m.customer_name))


# ---- Catálogo: serviço ou tipo excluído ------------------------------------------------


def forget_service(db: Session, service_id: uuid.UUID) -> None:
    """Antes de excluir um serviço: o prêmio da fidelidade precisa existir."""
    if loyalty_of(db).reward_service_id == service_id:
        raise DomainError(
            "loyalty_reward",
            "Este serviço é o prêmio da fidelidade. Troque o prêmio em Clube › Fidelidade antes.",
        )
    repo.drop_service(db, service_id)


def forget_vehicle_type(db: Session, type_id: uuid.UUID) -> None:
    repo.drop_vehicle_type(db, type_id)


# ---- Promoções -------------------------------------------------------------------------


def _weekday_mask(days: list[int]) -> int:
    mask = 0
    for d in days:
        if not 0 <= d <= 6:
            raise DomainError("invalid_promotion", "Dia da semana inválido.")
        mask |= 1 << d
    return mask


def promotion_out(p: Promotion) -> PromotionOut:
    return PromotionOut(
        id=p.id,
        name=p.name,
        weekdays=[d for d in range(7) if p.weekdays & (1 << d)],
        starts=p.starts,
        ends=p.ends,
        percent=p.percent,
        active=p.active,
        gender=p.gender,
        vehicle_type_ids=list(p.vehicle_type_ids or []),
    )


def save_promotion(db: Session, data: PromotionIn, promo_id: uuid.UUID | None = None) -> Promotion:
    mask = _weekday_mask(data.weekdays)
    rules.check_promo(rules.Promo("", data.name, mask, data.starts, data.ends, data.percent))
    if promo_id is None:
        promo = Promotion()
        db.add(promo)
    else:
        found = db.get(Promotion, promo_id)
        if found is None:
            raise NotFound("Promoção")
        promo = found
    promo.name = data.name.strip()
    promo.weekdays = mask
    promo.starts = data.starts
    promo.ends = data.ends
    promo.percent = data.percent
    promo.active = data.active
    promo.gender = data.gender
    valid = {t.id for t in catalog.active_vehicle_types(db)}
    if any(t not in valid for t in data.vehicle_type_ids):
        raise DomainError("invalid_vehicle_type", "Tipo de veículo inválido.")
    promo.vehicle_type_ids = list(dict.fromkeys(data.vehicle_type_ids))
    db.flush()
    return promo


def promotion_discount(
    db: Session,
    tenant_id: uuid.UUID,
    when: datetime,
    services_cents: int,
    customer_id: uuid.UUID | None = None,
    vehicle_type_id: uuid.UUID | None = None,
) -> tuple[str, int] | None:
    """Desconto automático no momento `when` (fuso do lava-rápido), para este cliente e
    tipo de veículo."""
    promos = [
        rules.Promo(
            str(p.id),
            p.name,
            p.weekdays,
            p.starts,
            p.ends,
            p.percent,
            p.gender,
            frozenset(str(t) for t in p.vehicle_type_ids or []),
        )
        for p in repo.promotions(db, active_only=True)
    ]
    customer = db.get(Customer, customer_id) if customer_id else None
    who = rules.Audience(
        customer.gender if customer else None, str(vehicle_type_id) if vehicle_type_id else None
    )
    best = rules.best_promotion(promos, when.astimezone(_tz(db, tenant_id)), services_cents, who)
    if best is None or best[1] <= 0:
        return None
    return f"{PROMO_PREFIX} {best[0].name}", best[1]


# ---- Clube de cada cliente: o que tem, o que deve e as mensagens prontas -----------------


class ClubSummary:
    """Clube de todos os clientes (ou de alguns), calculado de uma vez para listas e filtros."""

    def __init__(self, flags: dict[uuid.UUID, ClubFlags], required: int | None) -> None:
        self.flags = flags
        self.required = required  # lavagens da cartela; vazio = fidelidade desligada

    def get(self, customer_id: uuid.UUID) -> ClubFlags:
        f = self.flags.get(customer_id)
        if f is None:
            f = ClubFlags(loyalty_missing=self.required)
        return f


def club_summary(
    db: Session, tenant_id: uuid.UUID, customer_ids: set[uuid.UUID] | None = None
) -> ClubSummary:
    tz = _tz(db, tenant_id)
    today = datetime.now(tz).date()
    s = loyalty_of(db)
    required = s.washes_required if s.enabled else None
    flags: dict[uuid.UUID, ClubFlags] = {}

    def of(cid: uuid.UUID) -> ClubFlags:
        if cid not in flags:
            flags[cid] = ClubFlags(loyalty_missing=required)
        return flags[cid]

    def wanted(cid: uuid.UUID) -> bool:
        return customer_ids is None or cid in customer_ids

    plans = {p.id: p for p in repo.plans(db)}
    subs = [x for x in repo.subscriptions(db) if wanted(x.customer_id)]
    total_uses = repo.subscription_total_uses(db, [x.id for x in subs])
    for sub in subs:
        charges = ensure_charges(db, sub, today)
        state = _state(sub, charges, today)
        begin, end = rules.cycle_bounds(sub.started_on, sub.due_day, today)
        used = repo.subscription_uses(db, sub.id, _local_start(begin, tz), _local_start(end, tz))
        plan = plans[sub.plan_id]
        f = of(sub.customer_id)
        f.subscriptions.append(
            ClubSubscription(
                subscription_id=sub.id,
                plan_id=plan.id,
                plan_name=plan.name,
                state=state.value,
                used_in_cycle=used,
                washes_per_cycle=plan.washes_per_cycle,
                uses=total_uses.get(sub.id, 0),
                price_cents=sub.price_cents,
            )
        )
        for c in charges:
            if c.paid_at is None and c.voided_at is None and c.due_date < today:
                f.overdue_cents += c.amount_cents
                if f.overdue_since is None or c.due_date < f.overdue_since:
                    f.overdue_since = c.due_date
    packages = [p for p in repo.open_packages(db) if wanted(p.customer_id)]
    uses = repo.package_uses(db, [p.id for p in packages])
    for p in sorted(packages, key=lambda x: x.created_at):
        used = uses.get(p.id, 0)
        f = of(p.customer_id)
        f.package_uses += used
        if p.quantity - used > 0:
            f.packages.append(
                ClubPackage(
                    package_id=p.id,
                    package_plan_id=p.package_plan_id,
                    name=p.name,
                    quantity=p.quantity,
                    balance=p.quantity - used,
                    expires_on=p.expires_on,
                    expired=bool(p.expires_on and p.expires_on < today),
                )
            )
    if required:
        for cid, n in repo.stamps_by_customer(db, _now()).items():
            if wanted(cid):
                f = of(cid)
                f.stamps, f.loyalty_missing, f.rewards_available = rules.loyalty_progress(
                    n, required
                )
    return ClubSummary(flags, required)


def booking_url(db: Session, tenant: Tenant, base_url: str) -> str | None:
    settings = scheduling.settings(db)
    return shop_url(base_url, tenant.slug) if settings and settings.online_enabled else None


def _offers(db: Session) -> tuple[str | None, str | None]:
    """Assinaturas e pacotes à venda, uma linha por item, para as mensagens de oferta."""
    subs: list[tuple[str, str]] = []
    for plan in repo.plans(db):
        prices = sorted(p.price_cents for p in repo.plan_prices(db, plan.id))
        if plan.active and prices:
            start = "a partir de " if prices[0] != prices[-1] else ""
            subs.append((plan.name, f"{start}{format_brl(prices[0])}/mês"))
    pkgs = []
    for p in repo.package_plans(db):
        if p.active:
            vt = catalog.get_vehicle_type(db, p.vehicle_type_id)
            pkgs.append((f"{p.name} ({vt.name})" if vt else p.name, format_brl(p.price_cents)))
    return (rules.offer_lines(subs) or None), (rules.offer_lines(pkgs) or None)


def club_values(
    db: Session,
    tenant: Tenant,
    base_url: str,
    customers: list[Customer],
    receivable: dict[uuid.UUID, int],
) -> dict[uuid.UUID, dict[str, str | None]]:
    """Os dados de cada cliente que as mensagens do clube e das campanhas usam.
    Campo sem valor (ex.: {restam} na assinatura sem limite) apaga a linha dele."""
    summary = club_summary(db, tenant.id, {c.id for c in customers})
    subs_offer, packages_offer = _offers(db)
    s = loyalty_of(db)
    reward = catalog.get_service(db, s.reward_service_id) if s.reward_service_id else None
    book = booking_url(db, tenant, base_url)
    out: dict[uuid.UUID, dict[str, str | None]] = {}
    for c in customers:
        f = summary.get(c.id)
        sub = f.subscriptions[0] if f.subscriptions else None
        pkg = f.packages[0] if f.packages else None
        debt = f.overdue_cents + receivable.get(c.id, 0)
        left = (
            max(0, sub.washes_per_cycle - sub.used_in_cycle)
            if sub and sub.washes_per_cycle
            else None
        )
        out[c.id] = {
            "nome": c.name.split()[0],
            "lava-rápido": tenant.name,
            "agendar": book,
            "devendo": format_brl(debt) if debt > 0 else None,
            "plano": sub.plan_name if sub else None,
            "restam": rules.washes_text(left) if left else None,
            "pacote": pkg.name if pkg else None,
            "saldo": rules.washes_text(pkg.balance) if pkg else None,
            "validade": pkg.expires_on.strftime("%d/%m/%Y") if pkg and pkg.expires_on else None,
            "faltam": (
                rules.washes_text(f.loyalty_missing)
                if f.loyalty_missing and reward and not f.rewards_available
                else None
            ),
            "prêmio": reward.name if reward and summary.required else None,
            "assinaturas": subs_offer,
            "pacotes": packages_offer,
        }
    return out


def ready_messages(
    db: Session, tenant: Tenant, base_url: str, customer: Customer, receivable_cents: int
) -> list[ReadyMessage]:
    """As mensagens que fazem sentido para este cliente agora, já com os dados dele."""
    f = club_summary(db, tenant.id, {customer.id}).get(customer.id)
    values = club_values(db, tenant, base_url, [customer], {customer.id: receivable_cents})[
        customer.id
    ]
    keys: list[str] = []
    if values["devendo"]:
        keys.append(DEBT)
    if f.subscriptions:
        keys.append(SUBSCRIPTION_USE)
    if f.packages:
        keys.append(PACKAGE_USE)
    if values["prêmio"]:
        keys.append(REWARD_READY if f.rewards_available else LOYALTY_PROGRESS)
    if customer.accepts_marketing:  # oferta só para quem aceitou promoções
        if not f.subscriptions and values["assinaturas"]:
            keys.append(OFFER_SUBSCRIPTIONS)
        if not f.packages and values["pacotes"]:
            keys.append(OFFER_PACKAGES)
    out = []
    for key in keys:
        text, url = messaging.whatsapp_message(db, key, customer.whatsapp, values)
        out.append(ReadyMessage(key=key, label=TEMPLATE_LABELS[key], text=text, whatsapp_url=url))
    return out
