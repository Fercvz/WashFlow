"""Indicadores do período (com comparação) e as sugestões das Ações do dia."""

import uuid
from collections import defaultdict
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.core.errors import NotFound
from app.modules.campaigns import repository as campaigns
from app.modules.campaigns.models import ContactLog
from app.modules.catalog import repository as catalog
from app.modules.customers import repository as customers
from app.modules.daily_wages import repository as daily_wages
from app.modules.insights import repository as repo
from app.modules.insights import rules
from app.modules.insights.schemas import (
    ActionItem,
    ActionsOut,
    CustomerRank,
    InsightsOut,
    Numbers,
    ServiceRank,
    StageRow,
    StageTimes,
    TypeTotal,
)
from app.modules.messaging import rules as msg
from app.modules.messaging import service as messaging
from app.modules.recurring import repository as recurring
from app.modules.scheduling import repository as scheduling
from app.modules.scheduling.rules import AppointmentStatus, shop_url
from app.modules.service_orders.models import ServiceOrder
from app.modules.tenants.models import Tenant

Visits = dict[uuid.UUID, list[datetime]]


def _bounds(p: rules.Period, tz: ZoneInfo) -> tuple[datetime, datetime]:
    start = datetime.combine(p.start, time.min, tzinfo=tz)
    end = datetime.combine(p.end + timedelta(days=1), time.min, tzinfo=tz)
    return start, end


def _visits(db: Session) -> Visits:
    by: Visits = defaultdict(list)
    for customer_id, when in repo.visits(db):
        by[customer_id].append(when)
    for v in by.values():
        v.sort()
    return by


def _stay(o: ServiceOrder) -> rules.Stay | None:
    return rules.stay(o.created_at, o.started_at, o.ready_at, o.delivered_at)


def _stage_row(name: str, stays: list[rules.Stay]) -> StageRow:
    avg = rules.average_stay(stays)
    return StageRow(
        name=name,
        cars=len(stays),
        queue=avg.queue if avg else None,
        washing=avg.washing if avg else None,
        waiting=avg.waiting if avg else None,
        total=avg.total if avg else None,
    )


def _stage_times(db: Session, orders: list[ServiceOrder]) -> StageTimes:
    by_type: dict[uuid.UUID, list[rules.Stay]] = defaultdict(list)
    for o in orders:
        if s := _stay(o):
            by_type[o.vehicle_type_id].append(s)
    counted = [s for stays in by_type.values() for s in stays]
    return StageTimes(
        rows=[
            _stage_row(t.name, by_type.get(t.id, []))
            for t in repo.vehicle_types(db)
            if t.id in by_type or (t.active and t.deleted_at is None)
        ],
        overall=_stage_row("Todos", counted),
        left_out=sum(1 for o in orders if o.delivered_at) - len(counted),
    )


def _numbers(db: Session, p: rules.Period, tz: ZoneInfo, visits: Visits, now: datetime) -> Numbers:
    start, end = _bounds(p, tz)
    paid, paid_count = repo.paid_revenue(db, start, end)
    other = recurring.other_revenue(db, start, end)
    orders = repo.orders_between(db, start, end)
    people = {o.customer_id for o in orders if o.customer_id in visits}  # sem os avulsos
    new = sum(1 for c in people if visits[c] and visits[c][0] >= start)
    stay = rules.average_stay([s for o in orders if (s := _stay(o))])
    extras_count, extras_cents = repo.approved_extras(db, start, end)
    appts = repo.appointments_by_status(db, start, end)
    zero = repo.zero_payments(db, start, end)
    sent = campaigns.sent_between(db, start, end)
    return Numbers(
        revenue_cents=paid + other,
        order_revenue_cents=paid,
        recurring_revenue_cents=other,
        daily_wages_cents=daily_wages.total(db, p.start, p.end),
        washes=len(orders),
        average_ticket_cents=paid // paid_count if paid_count else 0,
        new_customers=new,
        returning_customers=len(people) - new,
        return_rate_pct=rules.return_rate([visits[c] for c in people], p, tz, now),
        average_interval_days=rules.average_interval_days(
            [[v for v in visits[c] if v < end] for c in people]
        ),
        average_service_minutes=stay.washing if stay else None,
        discounts_cents=sum(o.discount_cents for o in orders),
        extras_count=extras_count,
        extras_cents=extras_cents,
        appointments=sum(
            n
            for s, n in appts.items()
            if s not in (AppointmentStatus.REJECTED, AppointmentStatus.EXPIRED)
        ),
        no_shows=appts.get(AppointmentStatus.NO_SHOW, 0),
        subscription_washes=zero.get("subscription", 0),
        package_washes=zero.get("package", 0),
        loyalty_rewards=zero.get("loyalty", 0),
        campaign_messages=len(sent),
        campaign_returns=sum(
            1
            for r in sent
            if r.sent_at and rules.returned_after(r.sent_at, visits.get(r.customer_id, []))
        ),
    )


def indicators(db: Session, shop: Tenant, period: rules.Period, now: datetime) -> InsightsOut:
    tz = ZoneInfo(shop.timezone)
    prev = rules.previous_period(period)
    visits = _visits(db)
    start, end = _bounds(period, tz)
    orders = repo.orders_between(db, start, end)

    washes_by: dict[uuid.UUID, int] = defaultdict(int)
    for o in orders:
        if o.customer_id in visits:  # sem os avulsos
            washes_by[o.customer_id] += 1
    top = sorted(washes_by.items(), key=lambda kv: -kv[1])[:5]
    names = repo.customers_by_id(db, [c for c, _ in top])
    stats = customers.stats_for(db, [c for c, _ in top])

    limit = min(end, now) - timedelta(days=rules.INACTIVE_DAYS)
    inactive = sum(1 for v in visits.values() if v and v[-1] < limit)

    return InsightsOut(
        start=period.start,
        end=period.end,
        previous_start=prev.start,
        previous_end=prev.end,
        current=_numbers(db, period, tz, visits, now),
        previous=_numbers(db, prev, tz, visits, now),
        top_services=[
            ServiceRank(service_id=i, name=n, count=c, amount_cents=a)
            for i, n, c, a in repo.service_ranking(db, start, end)
        ],
        by_vehicle_type=[
            TypeTotal(name=n, amount_cents=a, count=c)
            for n, a, c in repo.revenue_by_vehicle_type(db, start, end)
        ],
        heatmap=rules.heatmap((o.created_at for o in orders), tz),
        stage_times=_stage_times(db, orders),
        top_customers=[
            CustomerRank(
                customer_id=c,
                name=names[c].name,
                washes=n,
                spent_cents=stats.get(c, (0, 0, None, 0))[1],
            )
            for c, n in top
        ],
        inactive_customers=inactive,
        active_subscriptions=len(repo.active_subscriptions(db)),
    )


# ---- Ações do dia ---------------------------------------------------------------------

MAX_PER_LIST = 10


def actions(db: Session, shop: Tenant, now: datetime, base_url: str) -> ActionsOut:
    tz = ZoneInfo(shop.timezone)
    today = now.astimezone(tz).date()
    visits = _visits(db)
    contacted = campaigns.recent_contacts(db, now - timedelta(days=rules.CONTACT_PAUSE_DAYS))
    subscribers = {s.customer_id for s in repo.active_subscriptions(db)}

    # Lembrete de retorno: passou do intervalo de costume (só quem aceita promoções).
    due: list[tuple[uuid.UUID, int]] = []
    for cid, v in visits.items():
        if (cid, "return") in contacted or cid in subscribers:
            continue
        interval = rules.average_interval_days([v])
        days = rules.return_due(v[-1].astimezone(tz).date(), interval, today)
        if days is not None:
            due.append((cid, days))
    # Prêmio perto: falta uma lavagem.
    loyalty = recurring.loyalty_settings(db)
    near: list[tuple[uuid.UUID, int]] = []
    if loyalty and loyalty.enabled:
        for cid, n in repo.stamp_counts(db, now).items():
            if (cid, "reward") not in contacted and rules.near_reward(n, loyalty.washes_required):
                near.append((cid, n))
    # Candidato a plano: lava muito e não assina (só se existe plano ativo).
    plans = [p.name for p in recurring.plans(db) if p.active]
    since = now - timedelta(days=60)
    candidates: list[tuple[uuid.UUID, int]] = []
    if plans:
        for cid, v in visits.items():
            recent = sum(1 for x in v if x >= since)
            if (cid, "subscription") not in contacted and rules.subscription_candidate(
                recent, cid in subscribers
            ):
                candidates.append((cid, recent))

    ids = [c for c, _ in due + near + candidates]
    people = repo.customers_by_id(db, ids)
    models = repo.last_vehicle_models(db, ids)
    settings = scheduling.settings(db)
    book = shop_url(base_url, shop.slug) if settings and settings.online_enabled else None
    reward_name = None
    if loyalty and loyalty.reward_service_id:
        svc = catalog.get_service(db, loyalty.reward_service_id)
        reward_name = svc.name if svc else None

    def item(
        cid: uuid.UUID, kind: str, detail: str, key: str, values: dict[str, str | None]
    ) -> ActionItem:
        c = people[cid]
        base = {"nome": c.name.split()[0], "lava-rápido": shop.name}
        _, url = messaging.whatsapp_message(db, key, c.whatsapp, {**base, **values})
        return ActionItem(customer_id=cid, name=c.name, kind=kind, detail=detail, whatsapp_url=url)

    return ActionsOut(
        return_reminders=[
            item(
                cid,
                "return",
                f"Última lavagem há {days} dias",
                msg.RETURN_REMINDER,
                {"dias": str(days), "modelo": models.get(cid, "carro"), "agendar": book},
            )
            for cid, days in sorted(due, key=lambda x: x[1])
            if people[cid].accepts_marketing
        ][:MAX_PER_LIST],
        near_reward=[
            item(
                cid,
                "reward",
                "Falta 1 lavagem para o prêmio",
                msg.REWARD_NEAR,
                {"prêmio": reward_name or "uma lavagem grátis"},
            )
            for cid, _ in near
            if people[cid].erased_at is None
        ][:MAX_PER_LIST],
        subscription_candidates=[
            item(
                cid,
                "subscription",
                f"{n} lavagens nos últimos 60 dias",
                msg.SUBSCRIPTION_OFFER,
                {"lavagens": str(n), "planos": ", ".join(plans)},
            )
            for cid, n in sorted(candidates, key=lambda x: -x[1])
            if people[cid].accepts_marketing
        ][:MAX_PER_LIST],
    )


def log_contact(db: Session, customer_id: uuid.UUID, kind: str, actor: str) -> None:
    if not repo.customers_by_id(db, [customer_id]):
        raise NotFound("Cliente")
    db.add(ContactLog(customer_id=customer_id, kind=kind, contacted_by=actor))
    db.flush()
