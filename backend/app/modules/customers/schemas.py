import uuid
from datetime import date, datetime
from typing import Annotated

from pydantic import EmailStr, Field, model_validator

from app.core.schemas import BlankAsNone, Schema
from app.modules.recurring.schemas import ClubFlags


class CustomerIn(Schema):
    """Nome e WhatsApp são obrigatórios. E-mail, CPF e aniversário podem ficar para depois."""

    name: str = Field(min_length=2, max_length=120)
    whatsapp: str = Field(min_length=10, max_length=20)
    email: Annotated[EmailStr | None, BlankAsNone] = None
    cpf: Annotated[str | None, Field(min_length=11, max_length=14), BlankAsNone] = None
    birth_date: Annotated[date | None, BlankAsNone] = None
    accepts_marketing: bool = False
    gender: str | None = Field(default=None, pattern="^[FM]$")  # F, M ou não informado


class VehicleIn(Schema):
    plate: str | None = Field(default=None, max_length=8)
    no_plate: bool = False
    model: str = Field(min_length=1, max_length=60)
    color: str = Field(min_length=1, max_length=30)
    vehicle_type_id: uuid.UUID

    @model_validator(mode="after")
    def _plate_or_flag(self) -> "VehicleIn":
        if not self.no_plate and not (self.plate and self.plate.strip()):
            raise ValueError("Informe a placa ou marque 'sem placa'.")
        return self


class VehicleUpdate(Schema):
    plate: str | None = Field(default=None, max_length=8)
    model: str = Field(min_length=1, max_length=60)
    color: str = Field(min_length=1, max_length=30)
    vehicle_type_id: uuid.UUID
    customer_id: uuid.UUID | None = None  # troca de dono


class VehicleOut(Schema):
    id: uuid.UUID
    plate_display: str | None
    provisional_label: str | None
    model: str
    color: str
    vehicle_type_id: uuid.UUID
    customer_id: uuid.UUID


class CustomerOut(Schema):
    id: uuid.UUID
    name: str
    whatsapp: str
    email: str  # vazio = não informado
    cpf: str  # vazio = não informado
    birth_date: date | None
    accepts_marketing: bool
    created_at: datetime
    erased_at: datetime | None = None  # LGPD: dados pessoais apagados
    gender: str | None = None
    is_deleted_bucket: bool = False  # "Cliente excluído": histórico anônimo dos excluídos


class CustomerStats(Schema):
    washes: int
    total_spent_cents: int  # lavagens pagas + mensalidades pagas + pacotes comprados
    last_visit: datetime | None
    receivable_cents: int  # lavagens a receber
    overdue_cents: int = 0  # mensalidades vencidas


class SpendingItem(Schema):
    when: datetime
    kind: str  # wash | subscription | package
    title: str
    detail: str | None
    amount_cents: int
    order_id: uuid.UUID | None = None


class SpendingOut(Schema):
    """Em que o cliente gastou: cada real aparece uma vez só."""

    total_cents: int
    washes_cents: int
    subscriptions_cents: int
    packages_cents: int
    items: list[SpendingItem]


class CustomerListItem(Schema):
    id: uuid.UUID
    name: str
    whatsapp: str
    vehicles: list[str]
    stats: CustomerStats
    created_at: datetime  # cliente desde
    accepts_marketing: bool = False
    gender: str | None = None
    club: ClubFlags = Field(default_factory=ClubFlags)


class Suggestion(Schema):
    service_id: uuid.UUID
    service_name: str
    days_since: int


class OrderSummary(Schema):
    id: uuid.UUID
    number: int
    created_at: datetime
    plate: str | None
    vehicle_model: str
    total_cents: int
    status: str
    payment_status: str


class CustomerDetail(Schema):
    customer: CustomerOut
    vehicles: list[VehicleOut]
    stats: CustomerStats
    orders: list[OrderSummary]


class VehicleCard(Schema):
    """O que o tablet mostra ao digitar uma placa conhecida."""

    vehicle: VehicleOut
    customer_id: uuid.UUID
    customer_name: str
    walk_in: bool  # lavagem única: os dados do cliente não foram informados
    whatsapp_end: str  # só os 4 últimos dígitos: o tablet não expõe a base
    last_visit: datetime | None
    washes: int
    open_order_number: int | None
    suggestions: list[Suggestion]
