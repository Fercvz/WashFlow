import uuid
from datetime import date
from typing import Annotated

from pydantic import Field

from app.core.schemas import BlankAsNone, Schema
from app.modules.daily_wages.models import Presence

MAX_CENTS = 10_000_000


class WageIn(Schema):
    presence: Presence
    amount_cents: int = Field(default=0, ge=0, le=MAX_CENTS)
    extra_cents: int = Field(default=0, ge=-MAX_CENTS, le=MAX_CENTS)  # negativo = desconto
    extra_note: Annotated[str | None, BlankAsNone] = Field(default=None, max_length=120)
    paid: bool = False


class WageOut(Schema):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    work_date: date
    presence: Presence
    amount_cents: int
    extra_cents: int
    extra_note: str | None
    total_cents: int
    paid: bool


class WageDayRow(Schema):
    employee_id: uuid.UUID
    name: str
    wage: WageOut | None  # vazio = ainda não lançado


class WageDayOut(Schema):
    day: date
    rows: list[WageDayRow]
    total_cents: int
    due_cents: int


class WageSettleIn(Schema):
    ids: list[uuid.UUID] = Field(min_length=1, max_length=1000)
    paid: bool = True


class DuePerson(Schema):
    employee_id: uuid.UUID
    name: str
    amount_cents: int
    ids: list[uuid.UUID]  # as diárias em aberto, para marcar todas como pagas


class PersonTotal(Schema):
    employee_id: uuid.UUID
    name: str
    full_days: int
    half_days: int
    absences: int
    total_cents: int


class PersonOption(Schema):
    id: uuid.UUID
    name: str


class WagesReportOut(Schema):
    start: date
    end: date
    today_cents: int
    week_cents: int
    month_cents: int
    due: list[DuePerson]  # tudo o que está em aberto, de qualquer data
    total_cents: int
    paid_cents: int
    people: list[PersonTotal]
    wages: list[WageOut]  # do dia mais novo para o mais antigo
    options: list[PersonOption]  # quem pode ser escolhido no filtro
