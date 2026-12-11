"""Único lugar do agendamento que consulta o banco."""

import uuid
from collections.abc import Sequence
from datetime import date, datetime

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.modules.scheduling.models import (
    Appointment,
    AppointmentItem,
    BusinessHours,
    ClosedDay,
    SchedulingSettings,
)
from app.modules.scheduling.rules import HOLDING, AppointmentStatus


def lock_agenda(db: Session, tenant_id: uuid.UUID) -> None:
    """Trava a agenda do lava-rápido até o fim da transação.

    Dois pedidos ao mesmo tempo para a última vaga: o segundo espera o primeiro gravar
    e então enxerga a vaga ocupada."""
    db.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:k, 0))"),
        {"k": f"agenda:{tenant_id}"},
    )


def settings(db: Session) -> SchedulingSettings | None:
    return db.scalar(select(SchedulingSettings))


def hours(db: Session) -> list[BusinessHours]:
    return list(db.scalars(select(BusinessHours).order_by(BusinessHours.weekday)))


def closed_days(db: Session, start: date | None = None, end: date | None = None) -> list[ClosedDay]:
    q = select(ClosedDay).order_by(ClosedDay.day)
    if start is not None:
        q = q.where(ClosedDay.day >= start)
    if end is not None:
        q = q.where(ClosedDay.day <= end)
    return list(db.scalars(q))


def closed_day(db: Session, day: date) -> ClosedDay | None:
    return db.scalar(select(ClosedDay).where(ClosedDay.day == day))


def holding_between(db: Session, start: datetime, end: datetime) -> list[tuple[datetime, datetime]]:
    rows = db.execute(
        select(Appointment.starts_at, Appointment.ends_at).where(
            Appointment.status.in_(HOLDING),
            Appointment.starts_at < end,
            Appointment.ends_at > start,
        )
    ).all()
    return [(s, e) for s, e in rows]


def by_key(db: Session, key: str) -> Appointment | None:
    return db.scalar(select(Appointment).where(Appointment.idempotency_key == key))


def by_token_hash(db: Session, digest: str) -> Appointment | None:
    return db.scalar(select(Appointment).where(Appointment.token_hash == digest))


def get_for_update(db: Session, appointment_id: uuid.UUID) -> Appointment | None:
    return db.scalar(select(Appointment).where(Appointment.id == appointment_id).with_for_update())


def items_of(db: Session, ids: Sequence[uuid.UUID]) -> list[AppointmentItem]:
    if not ids:
        return []
    return list(db.scalars(select(AppointmentItem).where(AppointmentItem.appointment_id.in_(ids))))


def search(
    db: Session,
    start: datetime | None,
    end: datetime | None,
    statuses: Sequence[AppointmentStatus] | None,
    limit: int = 200,
) -> list[Appointment]:
    q = select(Appointment).order_by(Appointment.starts_at)
    if start is not None:
        q = q.where(Appointment.starts_at >= start)
    if end is not None:
        q = q.where(Appointment.starts_at < end)
    if statuses:
        q = q.where(Appointment.status.in_(statuses))
    return list(db.scalars(q.limit(limit)))


def count_requested(db: Session) -> int:
    return int(
        db.scalar(
            select(func.count(Appointment.id)).where(
                Appointment.status == AppointmentStatus.REQUESTED
            )
        )
        or 0
    )


def expired_requests(db: Session, now: datetime) -> list[Appointment]:
    return list(
        db.scalars(
            select(Appointment)
            .where(
                Appointment.status == AppointmentStatus.REQUESTED,
                Appointment.expires_at <= now,
            )
            .with_for_update(skip_locked=True)
        )
    )


def reminder_candidates(db: Session, now: datetime, until: datetime) -> list[Appointment]:
    return list(
        db.scalars(
            select(Appointment)
            .where(
                Appointment.status == AppointmentStatus.CONFIRMED,
                Appointment.reminder_sent_at.is_(None),
                Appointment.email.is_not(None),
                Appointment.starts_at > now,
                Appointment.starts_at <= until,
            )
            .with_for_update(skip_locked=True)
        )
    )


def no_shows_of_customer(db: Session, customer_id: uuid.UUID) -> int:
    return int(
        db.scalar(
            select(func.count(Appointment.id)).where(
                Appointment.customer_id == customer_id,
                Appointment.status == AppointmentStatus.NO_SHOW,
            )
        )
        or 0
    )
