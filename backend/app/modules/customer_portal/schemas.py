import uuid
from datetime import date, datetime
from typing import Annotated

from pydantic import EmailStr, Field

from app.core.schemas import BlankAsNone, Schema
from app.modules.recurring.schemas import LoyaltyCard
from app.modules.service_orders.models import ExtraStatus, OrderStatus, PaymentStatus
from app.modules.service_orders.schemas import DamageOut


class CustomerLinkOut(Schema):
    url: str
    created_at: datetime


class PortalShop(Schema):
    name: str
    whatsapp: str | None
    address: str | None
    google_review_url: str | None
    instagram: str | None


class PortalProfile(Schema):
    name: str
    whatsapp: str
    email: str
    birth_date: date | None
    accepts_marketing: bool
    cpf_masked: str


class PortalProfileIn(Schema):
    name: str = Field(min_length=2, max_length=120)
    whatsapp: str = Field(min_length=10, max_length=20)
    email: Annotated[EmailStr | None, BlankAsNone] = None
    birth_date: Annotated[date | None, BlankAsNone] = None
    accepts_marketing: bool


class PortalVehicle(Schema):
    plate: str | None
    model: str
    color: str


class PortalMedia(Schema):
    id: uuid.UUID
    kind: str
    angle: str | None


class PortalOrder(Schema):
    id: uuid.UUID
    number: int
    created_at: datetime
    delivered_at: datetime | None
    status: OrderStatus
    payment_status: PaymentStatus
    plate: str | None
    vehicle_model: str
    services: list[str]
    total_cents: int
    media: list[PortalMedia]
    damage_points: list[DamageOut]


class PortalExtra(Schema):
    id: uuid.UUID
    order_number: int
    plate: str | None
    vehicle_model: str
    description: str
    price_cents: int
    note: str | None
    media_id: uuid.UUID | None
    status: ExtraStatus
    created_at: datetime


class PortalOut(Schema):
    shop: PortalShop
    profile: PortalProfile
    vehicles: list[PortalVehicle]
    pending_extras: list[PortalExtra]
    orders: list[PortalOrder]
    washes: int
    spent_cents: int
    loyalty: LoyaltyCard | None  # cartela de carimbos (quando a fidelidade está ligada)
    referral_code: str | None
    referral_discount_cents: int


class DecideExtraIn(Schema):
    approve: bool
