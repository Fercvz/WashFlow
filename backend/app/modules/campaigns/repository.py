"""Único lugar do módulo de campanhas que fala com o banco."""

import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.campaigns.models import Campaign, CampaignRecipient, ContactLog


def campaigns(db: Session) -> list[Campaign]:
    return list(db.scalars(select(Campaign).order_by(Campaign.created_at.desc())))


def recipients_of(db: Session, campaign_ids: list[uuid.UUID]) -> list[CampaignRecipient]:
    if not campaign_ids:
        return []
    return list(
        db.scalars(select(CampaignRecipient).where(CampaignRecipient.campaign_id.in_(campaign_ids)))
    )


def recipient_for_update(
    db: Session, campaign_id: uuid.UUID, recipient_id: uuid.UUID
) -> CampaignRecipient | None:
    return db.scalar(
        select(CampaignRecipient)
        .where(CampaignRecipient.id == recipient_id, CampaignRecipient.campaign_id == campaign_id)
        .with_for_update()
    )


def sent_between(db: Session, start: datetime, end: datetime) -> list[CampaignRecipient]:
    return list(
        db.scalars(
            select(CampaignRecipient).where(
                CampaignRecipient.sent_at >= start, CampaignRecipient.sent_at < end
            )
        )
    )


def recent_contacts(db: Session, since: datetime) -> set[tuple[uuid.UUID, str]]:
    rows = db.execute(
        select(ContactLog.customer_id, ContactLog.kind)
        .where(ContactLog.created_at >= since)
        .group_by(ContactLog.customer_id, ContactLog.kind)
    ).all()
    return {(r[0], r[1]) for r in rows}
