"""Diárias dos funcionários: presença, valores e histórico. Tudo só para o dono."""

import uuid
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query

from app.core.schemas import Ok
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import Role
from app.modules.daily_wages import service
from app.modules.daily_wages.schemas import (
    WageDayOut,
    WageIn,
    WageOut,
    WageSettleIn,
    WagesReportOut,
)
from app.modules.insights.rules import check_period
from app.modules.tenants.models import Tenant

router = APIRouter(prefix="/api/daily-wages", tags=["daily-wages"])


def _today(ctx: Ctx) -> date:
    shop = ctx.db.get(Tenant, ctx.tenant_id)
    assert shop is not None
    return datetime.now(UTC).astimezone(ZoneInfo(shop.timezone)).date()


@router.get("/days/{day}", response_model=WageDayOut)
def get_day(day: date, ctx: Ctx = Depends(require(Role.OWNER))) -> WageDayOut:
    return service.day(ctx.db, day, _today(ctx))


@router.put("/days/{day}/{employee_id}", response_model=WageOut)
def save_wage(
    day: date, employee_id: uuid.UUID, body: WageIn, ctx: Ctx = Depends(require(Role.OWNER))
) -> WageOut:
    return service.save(ctx.db, ctx.me, employee_id, day, body, _today(ctx))


@router.delete("/days/{day}/{employee_id}", response_model=Ok)
def clear_wage(day: date, employee_id: uuid.UUID, ctx: Ctx = Depends(require(Role.OWNER))) -> Ok:
    service.clear(ctx.db, ctx.me, employee_id, day)
    return Ok()


@router.post("/settle", response_model=Ok)
def settle(body: WageSettleIn, ctx: Ctx = Depends(require(Role.OWNER))) -> Ok:
    """Marca como pagas (ou desfaz) as diárias escolhidas."""
    service.settle(ctx.db, ctx.me, body.ids, body.paid)
    return Ok()


@router.get("/report", response_model=WagesReportOut)
def report(
    start: date | None = Query(default=None),
    end: date | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    ctx: Ctx = Depends(require(Role.OWNER)),
) -> WagesReportOut:
    """Gasto com diárias no período e histórico, com filtro por funcionário."""
    today = _today(ctx)
    end = end or today
    start = start or end - timedelta(days=29)
    return service.report(ctx.db, check_period(start, end), today, employee_id)
