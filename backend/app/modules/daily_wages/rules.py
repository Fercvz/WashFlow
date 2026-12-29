"""Regras puras das diárias (sem banco)."""

from datetime import date, timedelta

from app.core.errors import DomainError


def check_day(day: date, today: date) -> None:
    if day > today:
        raise DomainError("future_day", "Só dá para lançar até o dia de hoje.")


def check_total(amount_cents: int, extra_cents: int) -> None:
    if amount_cents + extra_cents < 0:
        raise DomainError("bad_discount", "O desconto não pode ser maior que a diária.")


def week_start(today: date) -> date:
    """A semana começa na segunda-feira."""
    return today - timedelta(days=today.weekday())


def month_start(today: date) -> date:
    return today.replace(day=1)
