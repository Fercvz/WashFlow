"""Consultas das diárias (sempre dentro do lava-rápido)."""

import uuid
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.daily_wages.models import DailyWage
from app.modules.employees.models import Employee

_VALID = DailyWage.voided_at.is_(None)
_TOTAL = DailyWage.amount_cents + DailyWage.extra_cents


def employee_for_update(db: Session, employee_id: uuid.UUID) -> Employee | None:
    """Trava o funcionário: dois lançamentos do mesmo dia nunca correm juntos."""
    return db.scalar(select(Employee).where(Employee.id == employee_id).with_for_update())


def people(db: Session) -> list[Employee]:
    return list(db.scalars(select(Employee).order_by(Employee.name)))


def wage_of(db: Session, employee_id: uuid.UUID, day: date) -> DailyWage | None:
    return db.scalar(
        select(DailyWage).where(
            _VALID, DailyWage.employee_id == employee_id, DailyWage.work_date == day
        )
    )


def by_ids_for_update(db: Session, ids: list[uuid.UUID]) -> list[DailyWage]:
    return list(
        db.scalars(
            select(DailyWage)
            .where(_VALID, DailyWage.id.in_(ids))
            .order_by(DailyWage.id)
            .with_for_update()
        )
    )


def between(
    db: Session, start: date, end: date, employee_id: uuid.UUID | None = None
) -> list[DailyWage]:
    stmt = (
        select(DailyWage)
        .join(Employee, Employee.id == DailyWage.employee_id)
        .where(_VALID, DailyWage.work_date >= start, DailyWage.work_date <= end)
        .order_by(DailyWage.work_date.desc(), Employee.name)
    )
    if employee_id is not None:
        stmt = stmt.where(DailyWage.employee_id == employee_id)
    return list(db.scalars(stmt))


def unpaid(db: Session, employee_id: uuid.UUID | None = None) -> list[DailyWage]:
    stmt = (
        select(DailyWage)
        .where(_VALID, DailyWage.paid_at.is_(None), _TOTAL > 0)
        .order_by(DailyWage.work_date)
    )
    if employee_id is not None:
        stmt = stmt.where(DailyWage.employee_id == employee_id)
    return list(db.scalars(stmt))


def total(db: Session, start: date, end: date, employee_id: uuid.UUID | None = None) -> int:
    """Gasto com diárias no período (datas do trabalho, inclusive), pagas ou a pagar."""
    stmt = select(func.coalesce(func.sum(_TOTAL), 0)).where(
        _VALID, DailyWage.work_date >= start, DailyWage.work_date <= end
    )
    if employee_id is not None:
        stmt = stmt.where(DailyWage.employee_id == employee_id)
    return int(db.scalar(stmt) or 0)
