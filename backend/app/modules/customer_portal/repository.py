import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.customer_portal.models import CustomerLink


def active_link(db: Session, customer_id: uuid.UUID) -> CustomerLink | None:
    return db.scalar(
        select(CustomerLink).where(
            CustomerLink.customer_id == customer_id, CustomerLink.revoked_at.is_(None)
        )
    )


def link_by_hash(db: Session, digest: str) -> CustomerLink | None:
    return db.scalar(select(CustomerLink).where(CustomerLink.token_hash == digest))
