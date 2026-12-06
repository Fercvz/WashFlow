"""Regras puras de agendamento: horário de funcionamento, vagas, antecedência e prazos.

Tudo aqui é sem banco. Horários de funcionamento são locais (fuso do lava-rápido); os
instantes que entram e saem são sempre `datetime` com fuso."""

import base64
import enum
import hashlib
import hmac
import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.core.errors import Conflict, DomainError

MAX_SEARCH_DAYS = 60  # procura de horário útil nunca anda mais que isso


class AppointmentStatus(enum.StrEnum):
    REQUESTED = "requested"  # pedido do cliente, segurando a vaga
    CONFIRMED = "confirmed"
    REJECTED = "rejected"
    EXPIRED = "expired"  # ninguém respondeu a tempo
    CANCELLED = "cancelled"
    ARRIVED = "arrived"  # virou OS
    NO_SHOW = "no_show"


# Situações que ocupam vaga na agenda.
HOLDING = (AppointmentStatus.REQUESTED, AppointmentStatus.CONFIRMED, AppointmentStatus.ARRIVED)


@dataclass(frozen=True)
class DayHours:
    opens: time
    closes: time
    break_start: time | None = None
    break_end: time | None = None


Week = dict[int, DayHours]  # 0 = segunda ... 6 = domingo (date.weekday())


def check_hours(h: DayHours) -> None:
    if h.opens >= h.closes:
        raise DomainError("invalid_hours", "O horário de abertura precisa ser antes do fechamento.")
    if (h.break_start is None) != (h.break_end is None):
        raise DomainError("invalid_hours", "Informe o início e o fim da pausa.")
    if (
        h.break_start is not None
        and h.break_end is not None
        and not (h.opens < h.break_start < h.break_end < h.closes)
    ):
        raise DomainError("invalid_hours", "A pausa precisa ficar dentro do expediente.")


def open_intervals(
    day: date, week: Week, closed: set[date], tz: ZoneInfo
) -> list[tuple[datetime, datetime]]:
    """Trechos em que o lava-rápido está aberto num dia (já com o fuso)."""
    hours = week.get(day.weekday())
    if hours is None or day in closed:
        return []

    def at(t: time) -> datetime:
        return datetime.combine(day, t, tzinfo=tz)

    if hours.break_start is None or hours.break_end is None:
        return [(at(hours.opens), at(hours.closes))]
    return [(at(hours.opens), at(hours.break_start)), (at(hours.break_end), at(hours.closes))]


def add_business_minutes(
    start: datetime, minutes: int, week: Week, closed: set[date], tz: ZoneInfo
) -> datetime:
    """Soma minutos contando só o tempo em que o lava-rápido está aberto.

    Pedido às 22h com 60 minutos: vence 1 hora depois da abertura do dia seguinte.
    Sem horário de funcionamento cadastrado, conta o relógio normal."""
    if not week:
        return start + timedelta(minutes=minutes)
    remaining = timedelta(minutes=minutes)
    day = start.astimezone(tz).date()
    for _ in range(MAX_SEARCH_DAYS):
        for begin, end in open_intervals(day, week, closed, tz):
            if end <= start:
                continue
            begin = max(begin, start)
            available = end - begin
            if remaining <= available:
                return begin + remaining
            remaining -= available
        day += timedelta(days=1)
    return start + timedelta(minutes=minutes)


def slot_starts(
    day: date, week: Week, closed: set[date], tz: ZoneInfo, step_minutes: int, duration: int
) -> list[datetime]:
    """Horários de início no dia em que o serviço inteiro cabe num trecho aberto."""
    out: list[datetime] = []
    step = timedelta(minutes=step_minutes)
    need = timedelta(minutes=duration)
    for begin, end in open_intervals(day, week, closed, tz):
        t = begin
        while t + need <= end:
            out.append(t)
            t += step
    return out


def has_capacity(
    start: datetime, end: datetime, taken: Iterable[tuple[datetime, datetime]], capacity: int
) -> bool:
    """Cabe mais um carro em [start, end)? `capacity` = carros ao mesmo tempo.

    A ocupação só aumenta quando um agendamento começa, então basta conferir o início
    pedido e o início de cada agendamento que começa dentro do trecho."""
    busy = [(s, e) for s, e in taken if s < end and e > start]
    points = {start} | {s for s, _ in busy if start < s < end}
    return all(sum(1 for s, e in busy if s <= p < e) < capacity for p in points)


def free_slots(
    candidates: list[datetime],
    duration: int,
    taken: list[tuple[datetime, datetime]],
    capacity: int,
    earliest: datetime | None = None,
) -> list[datetime]:
    need = timedelta(minutes=duration)
    return [
        s
        for s in candidates
        if (earliest is None or s >= earliest) and has_capacity(s, s + need, taken, capacity)
    ]


def duration_of(service_minutes: list[int], step_minutes: int) -> int:
    """Tempo reservado: a soma dos serviços, nunca menos que um intervalo da agenda."""
    return max(sum(service_minutes), step_minutes)


def check_slot_free(ok: bool) -> None:
    if not ok:
        raise Conflict("slot_taken", "Este horário acabou de ser ocupado. Escolha outro.")


def check_bookable(slot: datetime, valid_starts: list[datetime]) -> None:
    if slot not in valid_starts:
        raise DomainError("invalid_slot", "Horário indisponível. Escolha outro.")


def check_can_decide(status: AppointmentStatus) -> None:
    if status != AppointmentStatus.REQUESTED:
        raise Conflict("already_decided", "Este pedido já foi respondido.")


def check_can_arrive(status: AppointmentStatus) -> None:
    if status not in (AppointmentStatus.CONFIRMED, AppointmentStatus.REQUESTED):
        raise Conflict("invalid_transition", "Este agendamento não está mais ativo.")


def check_can_no_show(status: AppointmentStatus) -> None:
    if status != AppointmentStatus.CONFIRMED:
        raise Conflict("invalid_transition", "Só agendamentos confirmados podem ser marcados.")


def check_customer_can_cancel(
    status: AppointmentStatus, starts_at: datetime, now: datetime, cancel_hours: int
) -> None:
    if status not in (AppointmentStatus.REQUESTED, AppointmentStatus.CONFIRMED):
        raise Conflict("invalid_transition", "Este agendamento não pode mais ser cancelado.")
    if now > starts_at - timedelta(hours=cancel_hours):
        raise Conflict(
            "too_late",
            f"Cancelamento só até {cancel_hours} h antes. Fale com o lava-rápido pelo WhatsApp.",
        )


def reminder_due(starts_at: datetime, now: datetime, tz: ZoneInfo, send_from: time) -> bool:
    """Lembrete da véspera: a partir de `send_from` do dia anterior, até o horário marcado."""
    local_start = starts_at.astimezone(tz)
    eve = datetime.combine(local_start.date() - timedelta(days=1), send_from, tzinfo=tz)
    return eve <= now < starts_at


WEEKDAYS = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"]


def appointment_token(secret: str, appointment_id: uuid.UUID) -> str:
    """Código da página do agendamento: 256 bits, recalculável pelo servidor."""
    digest = hmac.new(
        secret.encode(), b"appointment:" + appointment_id.bytes, hashlib.sha256
    ).digest()
    return base64.urlsafe_b64encode(digest).decode().rstrip("=")


def appointment_url(base: str, slug: str, token: str) -> str:
    return f"{base.rstrip('/')}/c/{slug}/a/{token}"


def shop_url(base: str, slug: str) -> str:
    return f"{base.rstrip('/')}/c/{slug}"


def format_day(local: datetime) -> str:
    """Ex.: "sábado, 12/12"."""
    return f"{WEEKDAYS[local.weekday()]}, {local:%d/%m}"
