import enum
import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, IdMixin, TenantMixin, TimestampMixin, tenant_fk, tenant_unique


def _enum(cls: type[enum.Enum], name: str) -> Enum:
    return Enum(cls, name=name, values_callable=lambda e: [m.value for m in e])


class OrderStatus(enum.StrEnum):
    QUEUED = "queued"  # Na fila: entrou e ainda não começou a lavar
    IN_PROGRESS = "in_progress"  # Em andamento
    READY = "ready"  # Pronta
    DELIVERED = "delivered"  # Retirada
    CANCELLED = "cancelled"


class PaymentStatus(enum.StrEnum):
    PENDING = "pending"
    PAID = "paid"
    RECEIVABLE = "receivable"  # Pagar depois → A receber


class PaymentMethod(enum.StrEnum):
    CASH = "cash"
    PIX = "pix"
    DEBIT = "debit"
    CREDIT = "credit"
    # Formas com valor zero, usadas nos próximos incrementos:
    SUBSCRIPTION = "subscription"
    LOYALTY = "loyalty"
    PACKAGE = "package"


class ItemKind(enum.StrEnum):
    SERVICE = "service"
    PRODUCT = "product"


class ExtraStatus(enum.StrEnum):
    PENDING = "pending"  # aguardando o cliente
    APPROVED = "approved"
    DECLINED = "declined"
    WITHDRAWN = "withdrawn"  # o lava-rápido desistiu de oferecer


class CancelStatus(enum.StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class OrderCounter(TenantMixin, Base):
    """Numeração sequencial das OS por lava-rápido."""

    __tablename__ = "order_counters"

    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tenants.id"), primary_key=True
    )
    last_number: Mapped[int] = mapped_column(Integer, default=0)


class ServiceOrder(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "service_orders"
    __table_args__ = (
        tenant_unique(),
        UniqueConstraint("tenant_id", "number"),
        UniqueConstraint("tenant_id", "idempotency_key"),
        tenant_fk("customer_id", "customers"),
        tenant_fk("vehicle_id", "vehicles"),
        tenant_fk("vehicle_type_id", "vehicle_types"),
        tenant_fk("employee_id", "employees"),
        CheckConstraint(
            "discount_cents >= 0 AND discount_cents <= subtotal_cents", name="discount"
        ),
        CheckConstraint("total_cents = subtotal_cents - discount_cents", name="total"),
    )

    number: Mapped[int] = mapped_column(Integer)
    idempotency_key: Mapped[str] = mapped_column(String(64))
    customer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    vehicle_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    vehicle_type_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    employee_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))

    # Retrato do momento do atendimento: o histórico não muda se o carro trocar de dono.
    customer_name: Mapped[str] = mapped_column(String(120))
    customer_whatsapp: Mapped[str] = mapped_column(String(13))
    plate: Mapped[str | None] = mapped_column(String(60))  # placa ou identificação provisória
    vehicle_model: Mapped[str] = mapped_column(String(60))
    vehicle_color: Mapped[str] = mapped_column(String(30))
    employee_name: Mapped[str] = mapped_column(String(80))

    status: Mapped[OrderStatus] = mapped_column(
        _enum(OrderStatus, "order_status"), default=OrderStatus.QUEUED, index=True
    )
    payment_status: Mapped[PaymentStatus] = mapped_column(
        _enum(PaymentStatus, "payment_status"), default=PaymentStatus.PENDING, index=True
    )
    subtotal_cents: Mapped[int] = mapped_column(Integer, default=0)
    discount_cents: Mapped[int] = mapped_column(Integer, default=0)
    discount_by: Mapped[str | None] = mapped_column(String(80))
    total_cents: Mapped[int] = mapped_column(Integer, default=0)

    notes: Mapped[str | None] = mapped_column(Text)
    belongings: Mapped[str | None] = mapped_column(Text)
    key_tag: Mapped[str | None] = mapped_column(String(20))
    retain_media: Mapped[bool] = mapped_column(Boolean, default=False)

    # Hora combinada para o cliente retirar (opcional): ajuda a decidir qual carro lavar antes.
    pickup_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ready_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancel_reason: Mapped[str | None] = mapped_column(Text)
    # Excluída pelo dono: some das listas, mas o registro fica (com autor e hora).
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_by: Mapped[str | None] = mapped_column(String(80))
    created_by_user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))

    # Controle de concorrência: tablet e celular mexendo na mesma OS.
    version: Mapped[int] = mapped_column(Integer, default=1)
    __mapper_args__ = {"version_id_col": version}  # noqa: RUF012


class ServiceOrderItem(IdMixin, TenantMixin, Base):
    __tablename__ = "service_order_items"
    __table_args__ = (
        tenant_fk("order_id", "service_orders", ondelete="CASCADE"),
        tenant_fk("service_id", "services"),
        tenant_fk("product_id", "products"),
        CheckConstraint("quantity > 0", name="quantity"),
        CheckConstraint("total_cents = unit_price_cents * quantity", name="total"),
    )

    order_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    kind: Mapped[ItemKind] = mapped_column(_enum(ItemKind, "item_kind"))
    service_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    product_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    description: Mapped[str] = mapped_column(String(120))
    unit_price_cents: Mapped[int] = mapped_column(Integer)
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    total_cents: Mapped[int] = mapped_column(Integer)


class Payment(IdMixin, TenantMixin, TimestampMixin, Base):
    """Liquidação de uma OS. Correções anulam o pagamento e criam outro (nunca apagam)."""

    __tablename__ = "payments"
    __table_args__ = (
        tenant_fk("order_id", "service_orders"),
        tenant_fk("subscription_id", "subscriptions"),
        tenant_fk("customer_package_id", "customer_packages"),
        UniqueConstraint("tenant_id", "idempotency_key"),
        CheckConstraint("amount_cents >= 0", name="amount"),
    )

    order_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    idempotency_key: Mapped[str] = mapped_column(String(64))
    method: Mapped[PaymentMethod] = mapped_column(_enum(PaymentMethod, "payment_method"))
    amount_cents: Mapped[int] = mapped_column(Integer)
    recorded_by: Mapped[str] = mapped_column(String(120))
    voided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    voided_by: Mapped[str | None] = mapped_column(String(120))
    # Lavagem coberta (valor zero): de qual assinatura ou pacote saiu.
    subscription_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), index=True)
    customer_package_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), index=True)


class CancelRequest(IdMixin, TenantMixin, TimestampMixin, Base):
    """Pedido de cancelamento feito no tablet, aprovado ou recusado pelo dono."""

    __tablename__ = "cancel_requests"
    __table_args__ = (tenant_fk("order_id", "service_orders"),)

    order_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    reason: Mapped[str] = mapped_column(Text)
    requested_by: Mapped[str] = mapped_column(String(120))
    status: Mapped[CancelStatus] = mapped_column(
        _enum(CancelStatus, "cancel_status"), default=CancelStatus.PENDING
    )
    decided_by: Mapped[str | None] = mapped_column(String(120))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class OrderExtra(IdMixin, TenantMixin, TimestampMixin, Base):
    """Serviço a mais sugerido durante a lavagem, que o cliente aprova pelo link."""

    __tablename__ = "order_extras"
    __table_args__ = (
        tenant_fk("order_id", "service_orders"),
        tenant_fk("service_id", "services"),
        tenant_fk("media_id", "inspection_media"),
        CheckConstraint("price_cents >= 0", name="price"),
    )

    order_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    # Vazio = "Outros": nome e valor digitados na hora.
    service_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    description: Mapped[str] = mapped_column(String(120))
    price_cents: Mapped[int] = mapped_column(Integer)
    note: Mapped[str | None] = mapped_column(Text)
    media_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    status: Mapped[ExtraStatus] = mapped_column(
        _enum(ExtraStatus, "extra_status"), default=ExtraStatus.PENDING
    )
    proposed_by: Mapped[str] = mapped_column(String(120))
    decided_by: Mapped[str | None] = mapped_column(String(120))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
