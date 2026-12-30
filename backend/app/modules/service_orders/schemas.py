import uuid
from datetime import datetime
from typing import Literal

from pydantic import AwareDatetime, Field, model_validator

from app.core.schemas import Schema
from app.modules.customers.schemas import CustomerIn, VehicleIn
from app.modules.service_orders.models import (
    CancelStatus,
    ExtraStatus,
    ItemKind,
    OrderStatus,
    PaymentMethod,
    PaymentStatus,
)


def _typed_name(description: str | None, price_cents: int | None) -> str:
    """Serviço em "Outros": precisa do nome e do valor."""
    name = (description or "").strip()
    if len(name) < 2 or price_cents is None:
        raise ValueError("Informe o serviço e o valor.")
    return name


class ItemIn(Schema):
    kind: ItemKind
    service_id: uuid.UUID | None = None
    product_id: uuid.UUID | None = None
    quantity: int = Field(default=1, ge=1, le=99)
    # "Outros": serviço fora do catálogo, com o nome e o valor digitados na entrada.
    description: str | None = Field(default=None, max_length=80)
    price_cents: int | None = Field(default=None, ge=1, le=9_999_999)

    @model_validator(mode="after")
    def _ref(self) -> "ItemIn":
        typed = self.description is not None or self.price_cents is not None
        if typed and (self.kind != ItemKind.SERVICE or self.service_id):
            raise ValueError("Nome e valor digitados valem só para o serviço em Outros.")
        if self.kind == ItemKind.SERVICE and not self.service_id:
            self.description = _typed_name(self.description, self.price_cents)
        if self.kind == ItemKind.PRODUCT and not self.product_id:
            raise ValueError("Informe o produto.")
        return self


class OrderCreate(Schema):
    """Entrada do carro. Ou um veículo já cadastrado, ou um novo (com cliente novo ou existente).

    Lavagem única: `walk_in` abre a OS sem os dados do cliente. Se o carro avulso voltar e a
    pessoa quiser se cadastrar, vão `vehicle_id` e `customer` juntos."""

    idempotency_key: str = Field(min_length=8, max_length=64)
    vehicle_id: uuid.UUID | None = None
    customer_id: uuid.UUID | None = None
    customer: CustomerIn | None = None
    vehicle: VehicleIn | None = None
    walk_in: bool = False
    items: list[ItemIn] = Field(min_length=1)
    employee_id: uuid.UUID
    notes: str | None = Field(default=None, max_length=1000)
    belongings: str | None = Field(default=None, max_length=500)
    key_tag: str | None = Field(default=None, max_length=20)
    pickup_at: AwareDatetime | None = None  # quando o cliente vem retirar
    appointment_id: uuid.UUID | None = None  # entrada aberta pelo "Chegou" do agendamento
    referral_code: str | None = Field(default=None, max_length=12)  # cliente novo indicado

    @model_validator(mode="after")
    def _who(self) -> "OrderCreate":
        if self.vehicle_id:
            return self
        if not self.vehicle:
            raise ValueError("Informe o veículo.")
        identified = bool(self.customer_id or self.customer)
        if self.walk_in and identified:
            raise ValueError("Informe o cliente ou marque 'não informar', não os dois.")
        if not (self.walk_in or identified):
            raise ValueError("Informe o cliente.")
        return self


class Versioned(Schema):
    version: int
    acting_employee_id: uuid.UUID | None = None  # quem está no tablet


class ItemsUpdate(Versioned):
    items: list[ItemIn] = Field(min_length=1)


class DiscountUpdate(Versioned):
    discount_cents: int = Field(ge=0)


class DetailsUpdate(Versioned):
    notes: str | None = Field(default=None, max_length=1000)
    belongings: str | None = Field(default=None, max_length=500)
    key_tag: str | None = Field(default=None, max_length=20)


class PickupUpdate(Versioned):
    pickup_at: AwareDatetime | None  # vazio = sem horário combinado


class PayIn(Versioned):
    idempotency_key: str = Field(min_length=8, max_length=64)
    method: PaymentMethod | Literal["later"]
    benefit_id: uuid.UUID | None = None  # assinatura ou pacote usado (formas sem cobrança)


class SettleIn(Schema):
    idempotency_key: str = Field(min_length=8, max_length=64)
    method: PaymentMethod


class CancelRequestIn(Schema):
    reason: str = Field(min_length=3, max_length=500)
    acting_employee_id: uuid.UUID | None = None


class CancelIn(Schema):
    reason: str = Field(min_length=3, max_length=500)


class DecideIn(Schema):
    approve: bool


class ItemOut(Schema):
    id: uuid.UUID
    kind: ItemKind
    service_id: uuid.UUID | None
    product_id: uuid.UUID | None
    description: str
    unit_price_cents: int
    quantity: int
    total_cents: int


class PaymentOut(Schema):
    id: uuid.UUID
    method: PaymentMethod
    amount_cents: int
    recorded_by: str
    created_at: datetime


class MediaOut(Schema):
    id: uuid.UUID
    kind: str
    content_type: str
    size_bytes: int
    sha256: str
    angle: str | None
    uploaded_by: str
    created_at: datetime


class DamageOut(Schema):
    id: uuid.UUID
    x: float
    y: float
    description: str
    created_by: str


class CancelRequestOut(Schema):
    id: uuid.UUID
    order_id: uuid.UUID
    order_number: int
    plate: str | None
    vehicle_model: str
    total_cents: int
    reason: str
    requested_by: str
    status: CancelStatus
    created_at: datetime


class ExtraOut(Schema):
    id: uuid.UUID
    service_id: uuid.UUID | None  # vazio = "Outros"
    description: str
    price_cents: int
    note: str | None
    media_id: uuid.UUID | None
    status: ExtraStatus
    proposed_by: str
    decided_by: str | None
    decided_at: datetime | None
    created_at: datetime


class ExtraIn(Schema):
    """Serviço do catálogo, ou "Outros" com o nome e o valor digitados."""

    service_id: uuid.UUID | None = None
    description: str | None = Field(default=None, max_length=80)
    price_cents: int | None = Field(default=None, ge=1, le=9_999_999)
    note: str | None = Field(default=None, max_length=300)
    media_id: uuid.UUID | None = None  # foto mostrando o motivo (enviada antes, como as outras)
    acting_employee_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def _ref(self) -> "ExtraIn":
        if self.service_id is None:
            self.description = _typed_name(self.description, self.price_cents)
        elif self.description is not None or self.price_cents is not None:
            raise ValueError("Nome e valor digitados valem só para o serviço em Outros.")
        return self


class ExtraDecideIn(Schema):
    """O cliente respondeu pessoalmente ou por telefone; o tablet registra."""

    approve: bool
    acting_employee_id: uuid.UUID | None = None


class ActorIn(Schema):
    acting_employee_id: uuid.UUID | None = None


class MessageOut(Schema):
    message: str
    whatsapp_url: str


class CardLine(Schema):
    description: str
    quantity: int
    total_cents: int


class OrderCard(Schema):
    id: uuid.UUID
    version: int
    number: int
    plate: str | None
    vehicle_model: str
    vehicle_color: str
    customer_name: str
    customer_whatsapp: str  # vazio quando não foi informado
    employee_name: str
    status: OrderStatus
    payment_status: PaymentStatus
    total_cents: int
    services: list[str]
    lines: list[CardLine]  # serviços e produtos com o valor cobrado (card do pátio)
    discount_cents: int
    notes: str | None  # observação da entrada, lida direto no card do pátio
    created_at: datetime
    pickup_at: datetime | None  # hora combinada para a retirada
    started_at: datetime | None
    ready_at: datetime | None
    delivered_at: datetime | None
    cancel_pending: bool
    extra_status: ExtraStatus | None  # o serviço extra mais recente, se houver


class OrderOut(OrderCard):
    customer_id: uuid.UUID
    vehicle_id: uuid.UUID
    vehicle_type_id: uuid.UUID
    subtotal_cents: int
    discount_by: str | None
    belongings: str | None
    key_tag: str | None
    retain_media: bool
    paid_at: datetime | None
    cancelled_at: datetime | None
    cancel_reason: str | None
    deleted_at: datetime | None
    items: list[ItemOut]
    payment: PaymentOut | None
    media: list[MediaOut]
    damage_points: list[DamageOut]
    extras: list[ExtraOut]


class ReadyOut(Schema):
    order: OrderOut
    whatsapp_url: str
    message: str


class ExtraProposedOut(Schema):
    order: OrderOut
    extra: ExtraOut
    whatsapp_url: str
    message: str


class BoardOut(Schema):
    queued: list[OrderCard]  # entraram e ainda não começaram
    in_progress: list[OrderCard]
    ready: list[OrderCard]
    delivered: list[OrderCard]  # retirados hoje (fuso do lava-rápido)
