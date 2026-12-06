import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.auth.models import Role, User
from app.modules.notifications.models import Job, JobStatus, PushSubscription


def claim_next_job(db: Session, now: datetime) -> Job | None:
    """Pega a próxima tarefa vencida, travando a linha (dois workers não pegam a mesma)."""
    return db.scalar(
        select(Job)
        .where(Job.status == JobStatus.PENDING, Job.run_after <= now)
        .order_by(Job.run_after)
        .limit(1)
        .with_for_update(skip_locked=True)
    )


def subscriptions_for_roles(
    db: Session, tenant_id: uuid.UUID, roles: Sequence[Role]
) -> list[PushSubscription]:
    users = select(User.id).where(
        User.tenant_id == tenant_id, User.role.in_(roles), User.active.is_(True)
    )
    return list(db.scalars(select(PushSubscription).where(PushSubscription.user_id.in_(users))))


def subscription_by_endpoint(db: Session, endpoint: str) -> PushSubscription | None:
    return db.scalar(select(PushSubscription).where(PushSubscription.endpoint == endpoint))
