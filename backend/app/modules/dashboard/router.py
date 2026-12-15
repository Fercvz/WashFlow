"""Painel do dono: os números do dia e o que precisa de atenção."""

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.schemas import Schema
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import STAFF_ROLES
from app.modules.catalog.models import VehicleType
from app.modules.recurring import repository as recurring
from app.modules.service_orders import repository as orders
from app.modules.service_orders.models import (
    CancelRequest,
    CancelStatus,
    OrderStatus,
    Payment,
    PaymentStatus,
    ServiceOrder,
)
from app.modules.service_orders.rules import OPEN_STATUSES
from app.modules.tenants.models import Tenant

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


class MethodTotal(Schema):
    method: str
    amount_cents: int
    count: int


class DayTotal(Schema):
    day: date
    revenue_cents: int
    washes: int


class ServiceTotal(Schema):
    name: str
    count: int
    amount_cents: int


class TypeCount(Schema):
    name: str
    count: int


class DashboardOut(Schema):
    today: date
    revenue_today_cents: int
    revenue_month_cents: int
    washes_today: int
    average_ticket_cents: int
    receivable_cents: int
    receivable_count: int
    queued: int
    in_progress: int
    ready: int
    pending_cancel_requests: int
    by_method_today: list[MethodTotal]
    last_7_days: list[DayTotal]
    services_today: list[ServiceTotal]
    vehicle_types_today: list[TypeCount]


def _bounds(day: date, tz: ZoneInfo) -> tuple[datetime, datetime]:
    start = datetime.combine(day, time.min, tzinfo=tz)
    return start, start + timedelta(days=1)


def _revenue(db: Session, start: datetime, end: datetime) -> tuple[int, int]:
    row = db.execute(
        select(func.coalesce(func.sum(Payment.amount_cents), 0), func.count(Payment.id)).where(
            Payment.voided_at.is_(None),
            Payment.created_at >= start,
            Payment.created_at < end,
            Payment.amount_cents > 0,
        )
    ).one()
    return int(row[0]), int(row[1])


def _washes(db: Session, start: datetime, end: datetime) -> int:
    return int(
        db.scalar(
            select(func.count(ServiceOrder.id)).where(
                ServiceOrder.created_at >= start,
                ServiceOrder.created_at < end,
                ServiceOrder.status != OrderStatus.CANCELLED,
            )
        )
        or 0
    )


def _merge_methods(rows: list[tuple[str, int, int]]) -> list[MethodTotal]:
    merged: dict[str, MethodTotal] = {}
    for method, amount, count in rows:
        m = merged.setdefault(method, MethodTotal(method=method, amount_cents=0, count=0))
        m.amount_cents += amount
        m.count += count
    return list(merged.values())


@router.get("", response_model=DashboardOut)
def dashboard(ctx: Ctx = Depends(require(*STAFF_ROLES))) -> DashboardOut:
    db = ctx.db
    tenant = db.get(Tenant, ctx.tenant_id)
    assert tenant is not None
    tz = ZoneInfo(tenant.timezone)
    today = datetime.now(tz).date()
    start, end = _bounds(today, tz)
    month_start = datetime.combine(today.replace(day=1), time.min, tzinfo=tz)

    revenue_today, paid_count = _revenue(db, start, end)
    revenue_month, _ = _revenue(db, month_start, end)
    # Mensalidades e pacotes vendidos também são faturamento (cada real uma vez só).
    washes_revenue_today = revenue_today
    revenue_today += recurring.other_revenue(db, start, end)
    revenue_month += recurring.other_revenue(db, month_start, end)
    receivable = db.execute(
        select(
            func.coalesce(func.sum(ServiceOrder.total_cents), 0), func.count(ServiceOrder.id)
        ).where(
            ServiceOrder.payment_status == PaymentStatus.RECEIVABLE,
            ServiceOrder.status != OrderStatus.CANCELLED,
        )
    ).one()
    open_counts = dict(
        db.execute(
            select(ServiceOrder.status, func.count(ServiceOrder.id))
            .where(ServiceOrder.status.in_(OPEN_STATUSES))
            .group_by(ServiceOrder.status)
        ).all()
    )
    methods = db.execute(
        select(Payment.method, func.sum(Payment.amount_cents), func.count(Payment.id))
        .where(Payment.voided_at.is_(None), Payment.created_at >= start, Payment.created_at < end)
        .group_by(Payment.method)
    ).all()
    days = []
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        s, e = _bounds(d, tz)
        revenue = _revenue(db, s, e)[0] + recurring.other_revenue(db, s, e)
        days.append(DayTotal(day=d, revenue_cents=revenue, washes=_washes(db, s, e)))

    type_names = {t.id: t.name for t in db.scalars(select(VehicleType))}
    by_type = sorted(orders.type_totals(db, start, end), key=lambda r: -r[1])

    return DashboardOut(
        today=today,
        revenue_today_cents=revenue_today,
        revenue_month_cents=revenue_month,
        washes_today=_washes(db, start, end),
        average_ticket_cents=washes_revenue_today // paid_count if paid_count else 0,
        receivable_cents=int(receivable[0]),
        receivable_count=int(receivable[1]),
        queued=int(open_counts.get(OrderStatus.QUEUED, 0)),
        in_progress=int(open_counts.get(OrderStatus.IN_PROGRESS, 0)),
        ready=int(open_counts.get(OrderStatus.READY, 0)),
        pending_cancel_requests=int(
            db.scalar(
                select(func.count(CancelRequest.id)).where(
                    CancelRequest.status == CancelStatus.PENDING
                )
            )
            or 0
        ),
        by_method_today=_merge_methods(
            [(m.value, int(a or 0), int(c)) for m, a, c in methods]
            + recurring.other_revenue_by_method(db, start, end)
        ),
        last_7_days=days,
        services_today=[
            ServiceTotal(name=n, count=c, amount_cents=a)
            for n, c, a in orders.service_totals(db, start, end)
        ],
        vehicle_types_today=[
            TypeCount(name=type_names.get(t, "Outro"), count=n) for t, n in by_type
        ],
    )
