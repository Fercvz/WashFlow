"""Presença e pagamento das diárias: lançar, corrigir, limpar, pagar e resumir."""

import uuid
from collections import defaultdict
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy.orm import Session

from app.core.audit import record
from app.core.errors import NotFound
from app.modules.auth.service import Identity
from app.modules.daily_wages import repository as repo
from app.modules.daily_wages import rules
from app.modules.daily_wages.models import DailyWage, Presence
from app.modules.daily_wages.schemas import (
    DuePerson,
    PersonOption,
    PersonTotal,
    WageDayOut,
    WageDayRow,
    WageIn,
    WageOut,
    WagesReportOut,
)
from app.modules.insights.rules import Period


def _out(w: DailyWage, name: str) -> WageOut:
    return WageOut(
        id=w.id,
        employee_id=w.employee_id,
        employee_name=name,
        work_date=w.work_date,
        presence=w.presence,
        amount_cents=w.amount_cents,
        extra_cents=w.extra_cents,
        extra_note=w.extra_note,
        total_cents=w.total_cents,
        paid=w.paid_at is not None,
    )


def _due(wages: list[DailyWage]) -> int:
    return sum(w.total_cents for w in wages if w.paid_at is None)


def _snapshot(w: DailyWage) -> dict[str, Any]:
    """Retrato para o histórico de correções (sem o texto livre, que pode citar a pessoa)."""
    return {
        "presence": w.presence.value,
        "amount_cents": w.amount_cents,
        "extra_cents": w.extra_cents,
        "paid": w.paid_at is not None,
    }


def day(db: Session, when: date, today: date) -> WageDayOut:
    rules.check_day(when, today)
    wages = {w.employee_id: w for w in repo.between(db, when, when)}
    # Quem saiu ou está inativo continua aparecendo nos dias em que já tem lançamento.
    rows = [
        WageDayRow(
            employee_id=e.id,
            name=e.name,
            wage=_out(wages[e.id], e.name) if e.id in wages else None,
        )
        for e in repo.people(db)
        if e.id in wages or (e.active and e.deleted_at is None)
    ]
    found = list(wages.values())
    return WageDayOut(
        day=when, rows=rows, total_cents=sum(w.total_cents for w in found), due_cents=_due(found)
    )


def save(
    db: Session, me: Identity, employee_id: uuid.UUID, when: date, data: WageIn, today: date
) -> WageOut:
    """Lança ou corrige o dia. Repetir o mesmo envio não duplica: há um só por pessoa e dia."""
    rules.check_day(when, today)
    rules.check_total(data.amount_cents, data.extra_cents)
    employee = repo.employee_for_update(db, employee_id)
    if employee is None:
        raise NotFound("Funcionário")
    wage = repo.wage_of(db, employee_id, when)
    if wage is None and employee.deleted_at is not None:
        raise NotFound("Funcionário")
    before = _snapshot(wage) if wage else None
    if wage is None:
        wage = DailyWage(id=uuid.uuid4(), employee_id=employee_id, work_date=when)
        db.add(wage)
    wage.presence = data.presence
    wage.amount_cents = data.amount_cents
    wage.extra_cents = data.extra_cents
    wage.extra_note = data.extra_note.strip() if data.extra_note and data.extra_cents else None
    wage.recorded_by = me.name
    if not data.paid:
        wage.paid_at = None
    elif wage.paid_at is None:
        wage.paid_at = datetime.now(UTC)
    db.flush()
    after = _snapshot(wage)
    if before != after:
        _record(db, me, "daily_wage.save", wage, before=before, after=after)
    return _out(wage, employee.name)


def clear(db: Session, me: Identity, employee_id: uuid.UUID, when: date) -> None:
    """Lançado por engano: anula (com autor e hora) e o dia volta a ficar sem lançamento."""
    if repo.employee_for_update(db, employee_id) is None:
        raise NotFound("Funcionário")
    wage = repo.wage_of(db, employee_id, when)
    if wage is None:
        raise NotFound("Lançamento")
    wage.voided_at = datetime.now(UTC)
    wage.voided_by = me.name
    _record(db, me, "daily_wage.void", wage, before=_snapshot(wage))


def settle(db: Session, me: Identity, ids: list[uuid.UUID], paid: bool) -> None:
    """Marca várias diárias como pagas (ou desfaz). Repetir não muda nada."""
    wages = repo.by_ids_for_update(db, ids)
    if len(wages) != len(set(ids)):
        raise NotFound("Lançamento")
    now = datetime.now(UTC)
    for wage in wages:
        if (wage.paid_at is not None) == paid:
            continue
        wage.paid_at = now if paid else None
        _record(db, me, "daily_wage.pay" if paid else "daily_wage.unpay", wage)


def report(
    db: Session, period: Period, today: date, employee_id: uuid.UUID | None = None
) -> WagesReportOut:
    people = repo.people(db)
    names = {e.id: e.name for e in people}
    if employee_id is not None and employee_id not in names:
        raise NotFound("Funcionário")
    wages = repo.between(db, period.start, period.end, employee_id)

    by_person: dict[uuid.UUID, list[DailyWage]] = defaultdict(list)
    for w in wages:
        by_person[w.employee_id].append(w)
    open_by: dict[uuid.UUID, list[DailyWage]] = defaultdict(list)
    for w in repo.unpaid(db, employee_id):
        open_by[w.employee_id].append(w)

    def days(rows: list[DailyWage], presence: Presence) -> int:
        return sum(1 for w in rows if w.presence == presence)

    total = sum(w.total_cents for w in wages)
    return WagesReportOut(
        start=period.start,
        end=period.end,
        today_cents=repo.total(db, today, today, employee_id),
        week_cents=repo.total(db, rules.week_start(today), today, employee_id),
        month_cents=repo.total(db, rules.month_start(today), today, employee_id),
        due=sorted(
            (
                DuePerson(
                    employee_id=e, name=names[e], amount_cents=_due(rows), ids=[w.id for w in rows]
                )
                for e, rows in open_by.items()
            ),
            key=lambda d: d.name,
        ),
        total_cents=total,
        paid_cents=total - _due(wages),
        people=sorted(
            (
                PersonTotal(
                    employee_id=e,
                    name=names[e],
                    full_days=days(rows, Presence.FULL),
                    half_days=days(rows, Presence.HALF),
                    absences=days(rows, Presence.ABSENT),
                    total_cents=sum(w.total_cents for w in rows),
                )
                for e, rows in by_person.items()
            ),
            key=lambda p: (-p.total_cents, p.name),
        ),
        wages=[_out(w, names[w.employee_id]) for w in wages],
        options=[
            PersonOption(id=e.id, name=e.name)
            for e in people
            if e.deleted_at is None or e.id in by_person or e.id in open_by
        ],
    )


def _record(db: Session, me: Identity, action: str, wage: DailyWage, **data: Any) -> None:
    record(
        db,
        actor=me.name,
        user_id=me.user_id,
        action=action,
        entity="daily_wage",
        entity_id=wage.id,
        **data,
    )
