import uuid
from datetime import date, datetime, time

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    SmallInteger,
    String,
    Time,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, IdMixin, TenantMixin, TimestampMixin, tenant_fk, tenant_unique
from app.modules.recurring.rules import SubscriptionStatus
from app.modules.service_orders.models import PaymentMethod, _enum

# ---- Assinaturas -----------------------------------------------------------------------


class SubscriptionPlan(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "subscription_plans"
    __table_args__ = (tenant_unique(), CheckConstraint("washes_per_cycle > 0", name="limit"))

    name: Mapped[str] = mapped_column(String(80))
    washes_per_cycle: Mapped[int | None] = mapped_column(Integer)  # vazio = ilimitado
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Excluir não apaga: some das listas e guarda quem excluiu e quando.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_by: Mapped[str | None] = mapped_column(String(120))


class SubscriptionPlanService(TenantMixin, Base):
    """Serviços incluídos no plano."""

    __tablename__ = "subscription_plan_services"
    __table_args__ = (
        tenant_fk("plan_id", "subscription_plans", ondelete="CASCADE"),
        tenant_fk("service_id", "services"),
    )

    plan_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    service_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)


class SubscriptionPlanPrice(TenantMixin, Base):
    """Mensalidade por tipo de veículo. Sem linha = plano não oferecido para o tipo."""

    __tablename__ = "subscription_plan_prices"
    __table_args__ = (
        tenant_fk("plan_id", "subscription_plans", ondelete="CASCADE"),
        tenant_fk("vehicle_type_id", "vehicle_types"),
        CheckConstraint("price_cents > 0", name="price"),
    )

    plan_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    vehicle_type_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    price_cents: Mapped[int] = mapped_column(Integer)


class Subscription(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "subscriptions"
    __table_args__ = (
        tenant_unique(),
        tenant_fk("plan_id", "subscription_plans"),
        tenant_fk("customer_id", "customers"),
        tenant_fk("vehicle_id", "vehicles"),
        CheckConstraint("due_day BETWEEN 1 AND 28", name="due_day"),
    )

    plan_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    customer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    vehicle_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    price_cents: Mapped[int] = mapped_column(Integer)  # retrato do momento da adesão
    started_on: Mapped[date] = mapped_column(Date)
    due_day: Mapped[int] = mapped_column(SmallInteger)
    status: Mapped[SubscriptionStatus] = mapped_column(
        _enum(SubscriptionStatus, "subscription_status"), default=SubscriptionStatus.ACTIVE
    )
    created_by: Mapped[str] = mapped_column(String(120))
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancelled_by: Mapped[str | None] = mapped_column(String(120))


class SubscriptionCharge(IdMixin, TenantMixin, TimestampMixin, Base):
    """Mensalidade. Paga = entra no faturamento no dia do pagamento."""

    __tablename__ = "subscription_charges"
    __table_args__ = (
        tenant_unique(),
        tenant_fk("subscription_id", "subscriptions"),
        UniqueConstraint("subscription_id", "due_date"),
        UniqueConstraint("tenant_id", "idempotency_key"),
        CheckConstraint("amount_cents > 0", name="amount"),
    )

    subscription_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    due_date: Mapped[date] = mapped_column(Date)
    amount_cents: Mapped[int] = mapped_column(Integer)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    method: Mapped[PaymentMethod | None] = mapped_column(_enum(PaymentMethod, "payment_method"))
    idempotency_key: Mapped[str | None] = mapped_column(String(64))
    recorded_by: Mapped[str | None] = mapped_column(String(120))
    voided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    voided_by: Mapped[str | None] = mapped_column(String(120))


# ---- Pacotes pré-pagos -----------------------------------------------------------------


class PackagePlan(IdMixin, TenantMixin, TimestampMixin, Base):
    """Ex.: 5 lavagens completas para carro Médio."""

    __tablename__ = "package_plans"
    __table_args__ = (
        tenant_unique(),
        tenant_fk("service_id", "services"),
        tenant_fk("vehicle_type_id", "vehicle_types"),
        CheckConstraint("quantity > 0 AND price_cents > 0", name="values"),
    )

    name: Mapped[str] = mapped_column(String(80))
    service_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    vehicle_type_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    quantity: Mapped[int] = mapped_column(Integer)
    price_cents: Mapped[int] = mapped_column(Integer)
    valid_days: Mapped[int | None] = mapped_column(Integer)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_by: Mapped[str | None] = mapped_column(String(120))


class CustomerPackage(IdMixin, TenantMixin, TimestampMixin, Base):
    """Pacote vendido. O saldo é a quantidade menos os usos (pagamentos com este pacote)."""

    __tablename__ = "customer_packages"
    __table_args__ = (
        tenant_unique(),
        tenant_fk("package_plan_id", "package_plans"),
        tenant_fk("customer_id", "customers"),
        tenant_fk("service_id", "services"),
        UniqueConstraint("tenant_id", "idempotency_key"),
        CheckConstraint("quantity > 0 AND price_cents > 0", name="values"),
    )

    package_plan_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    customer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    service_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    vehicle_type_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    name: Mapped[str] = mapped_column(String(80))
    quantity: Mapped[int] = mapped_column(Integer)
    price_cents: Mapped[int] = mapped_column(Integer)
    method: Mapped[PaymentMethod] = mapped_column(_enum(PaymentMethod, "payment_method"))
    idempotency_key: Mapped[str] = mapped_column(String(64))
    sold_by: Mapped[str] = mapped_column(String(120))
    expires_on: Mapped[date | None] = mapped_column(Date)
    voided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    voided_by: Mapped[str | None] = mapped_column(String(120))


# ---- Fidelidade e indicação ------------------------------------------------------------


class LoyaltySettings(TenantMixin, Base):
    __tablename__ = "loyalty_settings"
    __table_args__ = (tenant_fk("reward_service_id", "services"),)

    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenants.id"),
        primary_key=True,
        server_default=text("current_setting('app.tenant_id')::uuid"),
    )
    enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    # Desde quando as lavagens valem (a recontagem não volta antes disso). Vazio = desde o início.
    enabled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    washes_required: Mapped[int] = mapped_column(Integer, default=10)
    reward_service_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    valid_days: Mapped[int | None] = mapped_column(Integer)  # carimbo vence depois de N dias
    referral_discount_cents: Mapped[int] = mapped_column(Integer, default=0)
    # Liga/desliga separado do valor: desligar não apaga o valor configurado.
    referral_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")


class LoyaltyService(TenantMixin, Base):
    """Serviços que contam carimbo."""

    __tablename__ = "loyalty_services"
    __table_args__ = (tenant_fk("service_id", "services", ondelete="CASCADE"),)

    service_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)


class LoyaltyEntry(IdMixin, TenantMixin, TimestampMixin, Base):
    """Histórico da cartela: cada lavagem paga vira um carimbo; o prêmio consome N carimbos.

    Nunca só um saldo: o saldo é calculado a partir daqui."""

    __tablename__ = "loyalty_entries"
    __table_args__ = (
        tenant_fk("customer_id", "customers"),
        tenant_fk("order_id", "service_orders"),
        tenant_fk("used_order_id", "service_orders"),
    )

    customer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    kind: Mapped[str] = mapped_column(String(10))  # stamp | reward
    order_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    used_order_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))  # carimbo trocado
    voided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ReferralCode(TenantMixin, Base):
    __tablename__ = "referral_codes"
    __table_args__ = (
        tenant_fk("customer_id", "customers"),
        UniqueConstraint("tenant_id", "code"),
    )

    customer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    code: Mapped[str] = mapped_column(String(8))


class ReferralReward(IdMixin, TenantMixin, TimestampMixin, Base):
    """Desconto ganho por indicação (quem indicou e quem foi indicado), usado numa próxima OS."""

    __tablename__ = "referral_rewards"
    __table_args__ = (
        tenant_fk("customer_id", "customers"),
        tenant_fk("referred_customer_id", "customers"),
        tenant_fk("used_order_id", "service_orders"),
        UniqueConstraint("customer_id", "referred_customer_id"),
        CheckConstraint("amount_cents > 0", name="amount"),
    )

    customer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    referred_customer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    amount_cents: Mapped[int] = mapped_column(Integer)
    source_order_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    used_order_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


# ---- Promoções -------------------------------------------------------------------------


class Promotion(IdMixin, TenantMixin, TimestampMixin, Base):
    """Desconto automático por dia da semana e faixa de horário (só sobre serviços)."""

    __tablename__ = "promotions"
    __table_args__ = (
        CheckConstraint("percent BETWEEN 1 AND 100", name="percent"),
        CheckConstraint("starts < ends", name="period"),
    )

    name: Mapped[str] = mapped_column(String(80))
    weekdays: Mapped[int] = mapped_column(SmallInteger)  # bit 0 = segunda
    starts: Mapped[time] = mapped_column(Time)
    ends: Mapped[time] = mapped_column(Time)
    percent: Mapped[int] = mapped_column(SmallInteger)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Público: vazio = todos. Sexo do cliente (F/M) e tipos de veículo.
    gender: Mapped[str | None] = mapped_column(String(1))
    vehicle_type_ids: Mapped[list[uuid.UUID]] = mapped_column(
        ARRAY(UUID(as_uuid=True)), default=list, server_default="{}"
    )
