import uuid
from datetime import date, datetime, time

from pydantic import Field

from app.core.schemas import Schema
from app.modules.recurring.rules import SubscriptionState
from app.modules.service_orders.models import PaymentMethod

MONEY_METHOD = "^(cash|pix|debit|credit)$"


class PlanPriceIO(Schema):
    vehicle_type_id: uuid.UUID
    price_cents: int = Field(gt=0, le=10_000_000)


class SubscriptionPlanIn(Schema):
    name: str = Field(min_length=2, max_length=80)
    washes_per_cycle: int | None = Field(default=None, ge=1, le=100)
    service_ids: list[uuid.UUID] = Field(min_length=1)
    prices: list[PlanPriceIO] = Field(min_length=1)
    active: bool = True


class SubscriptionPlanOut(Schema):
    id: uuid.UUID
    name: str
    washes_per_cycle: int | None
    service_ids: list[uuid.UUID]
    prices: list[PlanPriceIO]
    active: bool


class ClubSubscriptionIn(Schema):
    plan_id: uuid.UUID
    vehicle_id: uuid.UUID
    started_on: date
    due_day: int = Field(ge=1, le=28)
    # Receber a 1ª mensalidade junto com a adesão (um passo só no balcão).
    pay_now_method: str | None = Field(default=None, pattern=MONEY_METHOD)
    idempotency_key: str | None = Field(default=None, min_length=8, max_length=64)


class ChargeOut(Schema):
    id: uuid.UUID
    subscription_id: uuid.UUID
    due_date: date
    amount_cents: int
    paid_at: datetime | None
    method: PaymentMethod | None
    recorded_by: str | None


class SubscriptionOut(Schema):
    id: uuid.UUID
    plan_id: uuid.UUID
    plan_name: str
    customer_id: uuid.UUID
    customer_name: str
    vehicle_id: uuid.UUID
    plate: str | None
    vehicle_model: str
    price_cents: int
    started_on: date
    due_day: int
    state: SubscriptionState
    washes_per_cycle: int | None
    used_in_cycle: int
    cycle_start: date
    cycle_end: date
    charges: list[ChargeOut]
    service_ids: list[uuid.UUID] = Field(default_factory=list)  # o que a assinatura cobre


class ChargePayIn(Schema):
    idempotency_key: str = Field(min_length=8, max_length=64)
    method: str = Field(pattern=MONEY_METHOD)


class OverdueOut(Schema):
    charge: ChargeOut
    subscription_id: uuid.UUID
    customer_name: str
    whatsapp: str
    plan_name: str
    plate: str | None
    days_late: int


class PackagePlanIn(Schema):
    name: str = Field(min_length=2, max_length=80)
    service_id: uuid.UUID
    vehicle_type_id: uuid.UUID
    quantity: int = Field(ge=1, le=100)
    price_cents: int = Field(gt=0, le=10_000_000)
    valid_days: int | None = Field(default=None, ge=1, le=1000)
    active: bool = True


class PackagePlanOut(PackagePlanIn):
    id: uuid.UUID


class PackageSaleIn(Schema):
    idempotency_key: str = Field(min_length=8, max_length=64)
    package_plan_id: uuid.UUID
    customer_id: uuid.UUID
    method: str = Field(pattern=MONEY_METHOD)


class CustomerPackageOut(Schema):
    id: uuid.UUID
    package_plan_id: uuid.UUID
    name: str
    customer_id: uuid.UUID
    service_id: uuid.UUID
    vehicle_type_id: uuid.UUID
    quantity: int
    used: int
    balance: int
    price_cents: int
    expires_on: date | None
    created_at: datetime


class PackageHolderOut(CustomerPackageOut):
    """Quem tem o pacote, para a lista dentro de cada pacote no Clube."""

    customer_name: str
    expired: bool


class LoyaltyMemberOut(Schema):
    """Quem tem carimbo na cartela."""

    customer_id: uuid.UUID
    customer_name: str
    stamps: int
    rewards_available: int


class LoyaltySettingsIO(Schema):
    enabled: bool = False
    washes_required: int = Field(default=10, ge=2, le=50)
    reward_service_id: uuid.UUID | None = None
    valid_days: int | None = Field(default=None, ge=30, le=1000)
    referral_discount_cents: int = Field(default=0, ge=0, le=100_000)
    # Vazio (apps antigos): ligada quando há valor.
    referral_enabled: bool | None = None
    counted_service_ids: list[uuid.UUID] = Field(default_factory=list)


class LoyaltySavedOut(LoyaltySettingsIO):
    stamps_added: int = 0  # lavagens já pagas que entraram nas cartelas ao salvar


class LoyaltyCard(Schema):
    enabled: bool
    stamps: int
    required: int
    reward_name: str | None
    rewards_available: int


class ReferralRewardOut(Schema):
    id: uuid.UUID
    amount_cents: int
    created_at: datetime


class BenefitsOut(Schema):
    """O que o cliente tem para usar: aparece na entrada e no pagamento."""

    subscription: SubscriptionOut | None
    subscriptions: list[SubscriptionOut] = Field(default_factory=list)  # todas as ativas
    packages: list[CustomerPackageOut]
    loyalty: LoyaltyCard
    referral_code: str | None
    referral_rewards: list[ReferralRewardOut]


class PromotionIn(Schema):
    name: str = Field(min_length=2, max_length=80)
    weekdays: list[int] = Field(min_length=1, max_length=7)
    starts: time
    ends: time
    percent: int = Field(ge=1, le=100)
    active: bool = True
    gender: str | None = Field(default=None, pattern="^[FM]$")  # vazio = todos
    vehicle_type_ids: list[uuid.UUID] = Field(default_factory=list, max_length=50)


class PromotionOut(PromotionIn):
    id: uuid.UUID


class UseRewardIn(Schema):
    version: int
    reward_id: uuid.UUID


# ---- Clube de cada cliente (lista de clientes, listas do Clube e filtros) ---------------


class ClubSubscription(Schema):
    subscription_id: uuid.UUID
    plan_id: uuid.UUID
    plan_name: str
    state: str  # ok | overdue
    used_in_cycle: int
    washes_per_cycle: int | None
    uses: int  # lavagens feitas com a assinatura, desde o começo
    price_cents: int


class ClubPackage(Schema):
    package_id: uuid.UUID
    package_plan_id: uuid.UUID
    name: str
    quantity: int
    balance: int
    expires_on: date | None
    expired: bool


class ClubFlags(Schema):
    """O que o cliente tem no clube, para bater o olho e filtrar."""

    subscriptions: list[ClubSubscription] = Field(default_factory=list)
    packages: list[ClubPackage] = Field(default_factory=list)  # só os que têm lavagens
    package_uses: int = 0  # lavagens feitas com pacote, desde o começo
    stamps: int = 0  # carimbos na cartela atual (0 a N-1)
    loyalty_missing: int | None = None  # quantas faltam para o prêmio; vazio = fidelidade desligada
    rewards_available: int = 0
    overdue_cents: int = 0  # mensalidades vencidas e não pagas
    overdue_since: date | None = None


class ReadyMessage(Schema):
    """Mensagem pronta para um cliente, já com os dados dele."""

    key: str
    label: str
    text: str
    whatsapp_url: str
