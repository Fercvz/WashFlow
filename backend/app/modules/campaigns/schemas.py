import uuid
from datetime import date, datetime

from pydantic import Field

from app.core.schemas import Schema


class CampaignFilterIO(Schema):
    min_washes: int | None = Field(default=None, ge=0, le=1000)
    min_spent_cents: int | None = Field(default=None, ge=0)
    visited_from: date | None = None
    visited_to: date | None = None
    inactive_days: int | None = Field(default=None, ge=0, le=3650)
    birthday_within_days: int | None = Field(default=None, ge=0, le=366)
    gender: str | None = Field(default=None, pattern="^[FM]$")  # vazio = todos
    vehicle_type_ids: list[uuid.UUID] = Field(default_factory=list, max_length=50)
    # Clube: none | no_subscription | no_package | subscriber | package | loyalty | debtor
    club: str | None = Field(
        default=None,
        pattern="^(none|no_subscription|no_package|subscriber|package|loyalty|debtor)$",
    )
    subscription_plan_id: uuid.UUID | None = None
    package_plan_id: uuid.UUID | None = None
    loyalty_missing_max: int | None = Field(default=None, ge=0, le=100)
    customer_ids: list[uuid.UUID] = Field(default_factory=list, max_length=5000)
    # Cobrança ou lembrete de uso: vai também para quem não aceitou promoções.
    service_message: bool = False


class AudienceMember(Schema):
    customer_id: uuid.UUID
    name: str
    washes: int
    spent_cents: int
    last_visit: date | None


class AudienceOut(Schema):
    count: int
    sample: list[AudienceMember]


class CampaignIn(Schema):
    name: str = Field(min_length=2, max_length=80)
    message: str = Field(min_length=5, max_length=1000)
    filters: CampaignFilterIO


class CampaignOut(Schema):
    id: uuid.UUID
    name: str
    message: str
    filters: CampaignFilterIO
    created_by: str
    created_at: datetime
    recipients: int
    sent: int
    returned: int


class RecipientOut(Schema):
    id: uuid.UUID
    customer_id: uuid.UUID
    name: str
    sent_at: datetime | None
    sent_by: str | None
    returned: bool
    whatsapp_url: str


class CampaignDetail(CampaignOut):
    people: list[RecipientOut]


class ContactIn(Schema):
    customer_id: uuid.UUID
    kind: str = Field(pattern="^(return|reward|subscription)$")
