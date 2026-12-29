"""Assinaturas, pacotes, fidelidade, indicação e promoções."""

import uuid

from fastapi import APIRouter, Depends

from app.core.errors import NotFound
from app.core.schemas import Ok, Schema
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import OPERATION_ROLES, STAFF_ROLES, Role
from app.modules.customers import repository as customers_repo
from app.modules.customers.models import Customer
from app.modules.recurring import repository as repo
from app.modules.recurring import service
from app.modules.recurring.models import PackagePlan, Subscription
from app.modules.recurring.schemas import (
    BenefitsOut,
    ChargeOut,
    ChargePayIn,
    ClubSubscriptionIn,
    CustomerPackageOut,
    LoyaltyMemberOut,
    LoyaltySavedOut,
    LoyaltySettingsIO,
    OverdueOut,
    PackageHolderOut,
    PackagePlanIn,
    PackagePlanOut,
    PackageSaleIn,
    PromotionIn,
    PromotionOut,
    ReadyMessage,
    SubscriptionOut,
    SubscriptionPlanIn,
    SubscriptionPlanOut,
    UseRewardIn,
)
from app.modules.service_orders import service as orders
from app.modules.service_orders.schemas import OrderOut
from app.modules.tenants.models import Tenant

router = APIRouter(prefix="/api", tags=["recurring"])
op = require(*OPERATION_ROLES)
staff = require(*STAFF_ROLES)
owner = require(Role.OWNER)


class MessageOut(Schema):
    message: str
    whatsapp_url: str


# ---- Planos e assinaturas --------------------------------------------------------------


@router.get("/subscription-plans", response_model=list[SubscriptionPlanOut])
def list_plans(ctx: Ctx = Depends(staff)) -> list[SubscriptionPlanOut]:
    return [service.plan_out(ctx.db, p) for p in repo.plans(ctx.db)]


@router.post("/subscription-plans", response_model=SubscriptionPlanOut, status_code=201)
def create_plan(body: SubscriptionPlanIn, ctx: Ctx = Depends(owner)) -> SubscriptionPlanOut:
    return service.plan_out(ctx.db, service.save_plan(ctx.db, body))


@router.put("/subscription-plans/{plan_id}", response_model=SubscriptionPlanOut)
def update_plan(
    plan_id: uuid.UUID, body: SubscriptionPlanIn, ctx: Ctx = Depends(owner)
) -> SubscriptionPlanOut:
    return service.plan_out(ctx.db, service.save_plan(ctx.db, body, plan_id))


@router.delete("/subscription-plans/{plan_id}", response_model=Ok)
def delete_plan(plan_id: uuid.UUID, ctx: Ctx = Depends(owner)) -> Ok:
    service.delete_plan(ctx.db, plan_id, ctx.me.name, ctx.me.user_id)
    return Ok()


@router.get("/subscriptions", response_model=list[SubscriptionOut])
def list_subscriptions(ctx: Ctx = Depends(staff)) -> list[SubscriptionOut]:
    return [service.subscription_out(ctx.db, s) for s in repo.subscriptions(ctx.db)]


@router.post("/subscriptions", response_model=SubscriptionOut, status_code=201)
def create_subscription(body: ClubSubscriptionIn, ctx: Ctx = Depends(staff)) -> SubscriptionOut:
    sub = service.create_subscription(ctx.db, body, ctx.me.name, ctx.me.user_id)
    return service.subscription_out(ctx.db, sub)


@router.get("/subscriptions/{subscription_id}", response_model=SubscriptionOut)
def get_subscription(subscription_id: uuid.UUID, ctx: Ctx = Depends(staff)) -> SubscriptionOut:
    sub = ctx.db.get(Subscription, subscription_id)
    if sub is None:
        raise NotFound("Assinatura")
    return service.subscription_out(ctx.db, sub)


@router.post("/subscriptions/{subscription_id}/cancel", response_model=SubscriptionOut)
def cancel_subscription(subscription_id: uuid.UUID, ctx: Ctx = Depends(staff)) -> SubscriptionOut:
    sub = service.cancel_subscription(ctx.db, subscription_id, ctx.me.name, ctx.me.user_id)
    return service.subscription_out(ctx.db, sub)


@router.get("/subscription-charges/overdue", response_model=list[OverdueOut])
def overdue(ctx: Ctx = Depends(owner)) -> list[OverdueOut]:
    """Mensalidades vencidas, com a mensagem de cobrança pronta."""
    return service.overdue(ctx.db, ctx.tenant_id)


@router.post("/subscription-charges/{charge_id}/pay", response_model=ChargeOut)
def pay_charge(charge_id: uuid.UUID, body: ChargePayIn, ctx: Ctx = Depends(staff)) -> ChargeOut:
    charge = service.pay_charge(
        ctx.db, charge_id, body.idempotency_key, body.method, ctx.me.name, ctx.me.user_id
    )
    return ChargeOut.model_validate(charge)


@router.post("/subscription-charges/{charge_id}/undo", response_model=ChargeOut)
def undo_charge(charge_id: uuid.UUID, ctx: Ctx = Depends(owner)) -> ChargeOut:
    return ChargeOut.model_validate(
        service.undo_charge(ctx.db, charge_id, ctx.me.name, ctx.me.user_id)
    )


@router.get("/subscription-charges/{charge_id}/message", response_model=MessageOut)
def charge_message(charge_id: uuid.UUID, ctx: Ctx = Depends(owner)) -> MessageOut:
    text, url = service.charge_message(ctx.db, charge_id)
    return MessageOut(message=text, whatsapp_url=url)


# ---- Pacotes ---------------------------------------------------------------------------


@router.get("/package-plans", response_model=list[PackagePlanOut])
def list_package_plans(ctx: Ctx = Depends(op)) -> list[PackagePlan]:
    return repo.package_plans(ctx.db)


@router.post("/package-plans", response_model=PackagePlanOut, status_code=201)
def create_package_plan(body: PackagePlanIn, ctx: Ctx = Depends(owner)) -> PackagePlan:
    return service.save_package_plan(ctx.db, body)


@router.put("/package-plans/{plan_id}", response_model=PackagePlanOut)
def update_package_plan(
    plan_id: uuid.UUID, body: PackagePlanIn, ctx: Ctx = Depends(owner)
) -> PackagePlan:
    return service.save_package_plan(ctx.db, body, plan_id)


@router.delete("/package-plans/{plan_id}", response_model=Ok)
def delete_package_plan(plan_id: uuid.UUID, ctx: Ctx = Depends(owner)) -> Ok:
    service.delete_package_plan(ctx.db, plan_id, ctx.me.name, ctx.me.user_id)
    return Ok()


@router.post("/customer-packages", response_model=CustomerPackageOut, status_code=201)
def sell_package(body: PackageSaleIn, ctx: Ctx = Depends(staff)) -> CustomerPackageOut:
    sold = service.sell_package(ctx.db, body, ctx.me.name, ctx.me.user_id, ctx.tenant_id)
    return service.packages_out(ctx.db, [sold])[0]


@router.get("/customer-packages", response_model=list[PackageHolderOut])
def package_holders(ctx: Ctx = Depends(staff)) -> list[PackageHolderOut]:
    """Quem tem pacote com lavagens sobrando."""
    return service.package_holders(ctx.db, service.today_of(ctx.db, ctx.tenant_id))


# ---- Fidelidade, indicação e benefícios ------------------------------------------------


@router.get("/loyalty/members", response_model=list[LoyaltyMemberOut])
def loyalty_members(ctx: Ctx = Depends(staff)) -> list[LoyaltyMemberOut]:
    return service.loyalty_members(ctx.db)


@router.get("/loyalty/settings", response_model=LoyaltySettingsIO)
def get_loyalty(ctx: Ctx = Depends(staff)) -> LoyaltySettingsIO:
    return service.loyalty_settings_out(ctx.db)


@router.put("/loyalty/settings", response_model=LoyaltySavedOut)
def put_loyalty(body: LoyaltySettingsIO, ctx: Ctx = Depends(owner)) -> LoyaltySavedOut:
    added = service.update_loyalty(ctx.db, body, ctx.me.name, ctx.me.user_id)
    saved = service.loyalty_settings_out(ctx.db)
    return LoyaltySavedOut(**saved.model_dump(), stamps_added=added)


@router.get("/customers/{customer_id}/benefits", response_model=BenefitsOut)
def customer_benefits(
    customer_id: uuid.UUID, vehicle_id: uuid.UUID | None = None, ctx: Ctx = Depends(op)
) -> BenefitsOut:
    """Assinatura do carro, pacotes, cartela de fidelidade e descontos de indicação."""
    if ctx.db.get(Customer, customer_id) is None:
        raise NotFound("Cliente")
    return service.benefits(ctx.db, customer_id, vehicle_id)


@router.get("/customers/{customer_id}/club-messages", response_model=list[ReadyMessage])
def club_messages(customer_id: uuid.UUID, ctx: Ctx = Depends(owner)) -> list[ReadyMessage]:
    """Cobrança, lembrete da assinatura, do pacote e da fidelidade, e ofertas para este cliente.
    Só o dono: a equipe manda apenas as mensagens do carro (pronto, extra, agradecimento)."""
    customer = ctx.db.get(Customer, customer_id)
    if (
        customer is None
        or customer.is_deleted_bucket
        or customer.is_walk_in
        or customer.erased_at is not None
    ):
        raise NotFound("Cliente")
    shop = ctx.db.get(Tenant, ctx.tenant_id)
    assert shop is not None
    stats = customers_repo.stats_for(ctx.db, [customer_id]).get(customer_id)
    return service.ready_messages(ctx.db, shop, ctx.base_url, customer, stats[3] if stats else 0)


@router.get("/orders/{order_id}/benefits", response_model=BenefitsOut)
def order_benefits(order_id: uuid.UUID, ctx: Ctx = Depends(op)) -> BenefitsOut:
    order = orders.get_order(ctx.db, order_id)
    return service.benefits(ctx.db, order.customer_id, order.vehicle_id)


@router.post("/orders/{order_id}/referral-reward", response_model=OrderOut)
def use_reward(order_id: uuid.UUID, body: UseRewardIn, ctx: Ctx = Depends(op)) -> OrderOut:
    order = orders.use_referral_reward(ctx, order_id, body.version, body.reward_id)
    return orders.to_out(ctx.db, order)


# ---- Promoções -------------------------------------------------------------------------


@router.get("/promotions", response_model=list[PromotionOut])
def list_promotions(ctx: Ctx = Depends(staff)) -> list[PromotionOut]:
    return [service.promotion_out(p) for p in repo.promotions(ctx.db)]


@router.post("/promotions", response_model=PromotionOut, status_code=201)
def create_promotion(body: PromotionIn, ctx: Ctx = Depends(owner)) -> PromotionOut:
    return service.promotion_out(service.save_promotion(ctx.db, body))


@router.put("/promotions/{promo_id}", response_model=PromotionOut)
def update_promotion(
    promo_id: uuid.UUID, body: PromotionIn, ctx: Ctx = Depends(owner)
) -> PromotionOut:
    return service.promotion_out(service.save_promotion(ctx.db, body, promo_id))
