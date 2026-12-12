import uuid
from datetime import date, datetime, time

from pydantic import EmailStr, Field

from app.core.schemas import Schema
from app.modules.scheduling.rules import AppointmentStatus


class DayHoursIO(Schema):
    weekday: int = Field(ge=0, le=6)
    opens: time
    closes: time
    break_start: time | None = None
    break_end: time | None = None


class SettingsIO(Schema):
    online_enabled: bool = False
    cars_per_slot: int = Field(default=1, ge=1, le=50)
    slot_minutes: int = Field(default=30, ge=10, le=240)
    min_notice_hours: int = Field(default=2, ge=0, le=72)
    cancel_hours: int = Field(default=2, ge=0, le=72)


class ClosedDayIn(Schema):
    day: date
    reason: str | None = Field(default=None, max_length=120)


class ClosedDayOut(ClosedDayIn):
    id: uuid.UUID


class SchedulingConfigIn(Schema):
    settings: SettingsIO
    hours: list[DayHoursIO] = Field(max_length=7)


class SchedulingConfigOut(Schema):
    settings: SettingsIO
    hours: list[DayHoursIO]
    closed_days: list[ClosedDayOut]
    public_url: str


class SlotsOut(Schema):
    day: date
    duration_minutes: int
    slots: list[datetime]


class AppointmentItemOut(Schema):
    service_id: uuid.UUID
    description: str
    price_cents: int
    minutes: int


class AppointmentOut(Schema):
    id: uuid.UUID
    status: AppointmentStatus
    source: str
    starts_at: datetime
    ends_at: datetime
    expires_at: datetime | None
    customer_id: uuid.UUID | None
    vehicle_id: uuid.UUID | None
    vehicle_type_id: uuid.UUID
    customer_name: str
    whatsapp: str
    email: str | None
    plate: str | None
    vehicle_model: str | None
    notes: str | None
    total_cents: int
    discount_cents: int
    discount_label: str | None
    items: list[AppointmentItemOut]
    created_at: datetime
    created_by: str
    decided_by: str | None
    reject_reason: str | None
    suggestion: str | None
    order_id: uuid.UUID | None


class _BookingBase(Schema):
    idempotency_key: str = Field(min_length=8, max_length=64)
    starts_at: datetime
    vehicle_type_id: uuid.UUID
    service_ids: list[uuid.UUID] = Field(min_length=1, max_length=10)
    name: str = Field(min_length=2, max_length=120)
    whatsapp: str = Field(min_length=10, max_length=20)
    vehicle_model: str | None = Field(default=None, max_length=60)
    notes: str | None = Field(default=None, max_length=500)


class AppointmentIn(_BookingBase):
    """Agendamento feito pelo atendente (por telefone ou no balcão): entra confirmado."""

    email: EmailStr | None = None
    plate: str | None = Field(default=None, max_length=8)


class PublicAppointmentIn(_BookingBase):
    """Pedido feito pelo cliente na página do lava-rápido. E-mail, placa e modelo são opcionais:
    o lava-rápido confirma pelo WhatsApp e a placa pode ser conferida na chegada."""

    email: EmailStr | None = None
    plate: str | None = Field(default=None, min_length=7, max_length=8)


class RejectIn(Schema):
    reason: str | None = Field(default=None, max_length=300)
    suggestion: str | None = Field(default=None, max_length=120)


class MessageActionOut(Schema):
    appointment: AppointmentOut
    message: str
    whatsapp_url: str


class PendingOut(Schema):
    """Para o aviso sonoro do tablet: quantos pedidos esperam resposta."""

    requested: int
    today: list[AppointmentOut]
    pending: list[AppointmentOut]


# ---- Página pública -------------------------------------------------------------------


class PublicService(Schema):
    id: uuid.UUID
    name: str
    description: str | None
    minutes: int
    prices: dict[str, int]


class PublicVehicleType(Schema):
    id: uuid.UUID
    name: str


class PublicShopOut(Schema):
    name: str
    slug: str
    address: str | None
    whatsapp: str | None
    online_enabled: bool
    hours: list[DayHoursIO]
    vehicle_types: list[PublicVehicleType]
    services: list[PublicService]


class PublicAppointmentOut(Schema):
    status: AppointmentStatus
    starts_at: datetime
    ends_at: datetime
    expires_at: datetime | None
    plate: str | None
    services: list[AppointmentItemOut]
    total_cents: int
    discount_cents: int
    discount_label: str | None
    reject_reason: str | None
    suggestion: str | None
    can_cancel: bool
    cancel_hours: int
    shop_name: str
    shop_whatsapp: str | None
    shop_address: str | None


class BookedOut(Schema):
    token: str
    appointment: PublicAppointmentOut
