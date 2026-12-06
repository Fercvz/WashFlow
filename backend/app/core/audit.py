import uuid
from typing import Any

from sqlalchemy.orm import Session

from app.modules.audit.models import AuditLog


def record(
    db: Session,
    *,
    actor: str,
    action: str,
    entity: str,
    entity_id: uuid.UUID | None = None,
    user_id: uuid.UUID | None = None,
    **data: Any,
) -> None:
    db.add(
        AuditLog(
            user_id=user_id,
            actor_name=actor,
            action=action,
            entity=entity,
            entity_id=entity_id,
            data=data,
        )
    )
