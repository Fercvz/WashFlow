"""Campanhas pelo WhatsApp: público pelos filtros, envio um a um e retorno medido."""

import uuid
from collections import defaultdict
from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.core.audit import record
from app.core.errors import NotFound
from app.modules.campaigns import repository as repo
from app.modules.campaigns.models import Campaign, CampaignRecipient
from app.modules.campaigns.schemas import (
    AudienceMember,
    AudienceOut,
    CampaignDetail,
    CampaignFilterIO,
    CampaignIn,
    CampaignOut,
    RecipientOut,
)
from app.modules.customers import repository as customers
from app.modules.customers.models import Customer
from app.modules.insights import repository as insights
from app.modules.insights import rules
from app.modules.messaging.rules import render, whatsapp_link
from app.modules.recurring import repository as recurring_repo
from app.modules.recurring import service as recurring
from app.modules.tenants.models import Tenant


def _filter(f: CampaignFilterIO) -> rules.CampaignFilter:
    data = f.model_dump()
    data["vehicle_type_ids"] = tuple(str(t) for t in f.vehicle_type_ids)
    data["customer_ids"] = tuple(str(t) for t in f.customer_ids)
    for key in ("subscription_plan_id", "package_plan_id"):
        data[key] = str(data[key]) if data[key] else None
    out = rules.CampaignFilter(**data)
    rules.check_filter(out)
    return out


def audience(db: Session, f: CampaignFilterIO, today: date, shop: Tenant) -> list[AudienceMember]:
    """Clientes que passam em todos os filtros. Oferta: só quem aceitou promoções.
    Cobrança e lembrete de uso (aviso de serviço): todos do clube ou que devem."""
    tz = ZoneInfo(shop.timezone)
    flt = _filter(f)
    stats = customers.all_stats(db)
    out: list[AudienceMember] = []
    people = (
        customers.contactable_customers(db)
        if flt.service_message
        else customers.marketing_customers(db)
    )
    types: dict[uuid.UUID, set[str]] = defaultdict(set)
    if flt.vehicle_type_ids:
        for v in customers.vehicles_of(db, [c.id for c in people]):
            types[v.customer_id].add(str(v.vehicle_type_id))
    club = recurring.club_summary(db, shop.id, {c.id for c in people})
    club_spent = recurring_repo.club_spent(db)
    for c in people:
        washes, spent, last, receivable = stats.get(c.id, (0, 0, None, 0))
        spent += club_spent.get(c.id, 0)
        last_day = last.astimezone(tz).date() if last else None
        flags = club.get(c.id)
        facts = rules.CustomerFacts(
            washes,
            spent,
            last_day,
            c.birth_date,
            c.gender,
            frozenset(types[c.id]),
            customer_id=str(c.id),
            subscription_plans=frozenset(str(x.plan_id) for x in flags.subscriptions),
            package_plans=frozenset(str(x.package_plan_id) for x in flags.packages),
            loyalty_stamps=flags.stamps + flags.rewards_available,
            loyalty_missing=flags.loyalty_missing,
            debt=flags.overdue_cents + receivable > 0,
        )
        if rules.matches(flt, facts, today):
            out.append(
                AudienceMember(
                    customer_id=c.id,
                    name=c.name,
                    washes=washes,
                    spent_cents=spent,
                    last_visit=last_day,
                )
            )
    return out


def preview(db: Session, f: CampaignFilterIO, today: date, shop: Tenant) -> AudienceOut:
    people = audience(db, f, today, shop)
    return AudienceOut(count=len(people), sample=people[:50])


def create(
    db: Session, data: CampaignIn, today: date, shop: Tenant, actor: str, user_id: uuid.UUID
) -> Campaign:
    people = audience(db, data.filters, today, shop)
    campaign = Campaign(
        name=data.name.strip(),
        message=data.message.strip(),
        filters=data.filters.model_dump(mode="json"),
        created_by=actor,
        recipients_count=len(people),
    )
    db.add(campaign)
    db.flush()
    db.add_all(
        CampaignRecipient(campaign_id=campaign.id, customer_id=p.customer_id) for p in people
    )
    record(
        db,
        actor=actor,
        user_id=user_id,
        action="campaign.created",
        entity="campaign",
        entity_id=campaign.id,
        recipients=len(people),
    )
    db.flush()
    return campaign


def _visits_by_customer(db: Session) -> dict[uuid.UUID, list[datetime]]:
    by: dict[uuid.UUID, list[datetime]] = defaultdict(list)
    for customer_id, when in insights.visits(db):
        by[customer_id].append(when)
    return by


def _returned(r: CampaignRecipient, visits: dict[uuid.UUID, list[datetime]]) -> bool:
    return r.sent_at is not None and rules.returned_after(r.sent_at, visits.get(r.customer_id, []))


def _out(
    c: Campaign, recipients: list[CampaignRecipient], visits: dict[uuid.UUID, list[datetime]]
) -> CampaignOut:
    return CampaignOut(
        id=c.id,
        name=c.name,
        message=c.message,
        filters=CampaignFilterIO.model_validate(c.filters),
        created_by=c.created_by,
        created_at=c.created_at,
        recipients=len(recipients),
        sent=sum(1 for r in recipients if r.sent_at),
        returned=sum(1 for r in recipients if _returned(r, visits)),
    )


def list_out(db: Session) -> list[CampaignOut]:
    rows = repo.campaigns(db)
    by_campaign: dict[uuid.UUID, list[CampaignRecipient]] = defaultdict(list)
    for r in repo.recipients_of(db, [c.id for c in rows]):
        by_campaign[r.campaign_id].append(r)
    visits = _visits_by_customer(db)
    return [_out(c, by_campaign[c.id], visits) for c in rows]


def message_for(body: str, customer: Customer, values: dict[str, str | None]) -> tuple[str, str]:
    text = render(body, values)
    return text, whatsapp_link(customer.whatsapp, text)


def detail(db: Session, campaign_id: uuid.UUID, shop: Tenant, base_url: str) -> CampaignDetail:
    c = db.get(Campaign, campaign_id)
    if c is None:
        raise NotFound("Campanha")
    recipients = repo.recipients_of(db, [c.id])
    people = insights.customers_by_id(db, [r.customer_id for r in recipients])
    visits = _visits_by_customer(db)
    stats = customers.stats_for(db, list(people))
    values = recurring.club_values(
        db, shop, base_url, list(people.values()), {k: v[3] for k, v in stats.items()}
    )
    items = []
    for r in recipients:
        customer = people[r.customer_id]
        items.append(
            RecipientOut(
                id=r.id,
                customer_id=r.customer_id,
                name=customer.name,
                sent_at=r.sent_at,
                sent_by=r.sent_by,
                returned=_returned(r, visits),
                whatsapp_url=message_for(c.message, customer, values[customer.id])[1],
            )
        )
    items.sort(key=lambda x: (x.sent_at is not None, x.name))
    return CampaignDetail(**_out(c, recipients, visits).model_dump(), people=items)


def mark_sent(
    db: Session, campaign_id: uuid.UUID, recipient_id: uuid.UUID, actor: str, now: datetime
) -> None:
    r = repo.recipient_for_update(db, campaign_id, recipient_id)
    if r is None:
        raise NotFound("Cliente da campanha")
    if r.sent_at is None:  # tocar de novo não muda a hora do primeiro envio
        r.sent_at = now
        r.sent_by = actor
        db.flush()
