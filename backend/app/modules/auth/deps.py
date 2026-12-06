"""Dependências de login e permissão usadas por todas as rotas."""

import uuid
from collections.abc import Callable
from dataclasses import dataclass

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_session, set_tenant
from app.core.errors import Forbidden
from app.core.web import public_base
from app.modules.auth.models import Role
from app.modules.auth.service import Identity, resolve


@dataclass(frozen=True)
class Ctx:
    """Quem está agindo e a transação já presa ao lava-rápido dessa pessoa."""

    db: Session
    me: Identity
    base_url: str = ""  # endereço público do sistema, para montar links nas mensagens

    @property
    def tenant_id(self) -> uuid.UUID:
        return self.me.tenant_id

    @property
    def is_staff(self) -> bool:
        return self.me.role in (Role.OWNER, Role.ATTENDANT)


def require(*roles: Role) -> Callable[..., Ctx]:
    def dependency(request: Request, db: Session = Depends(get_session)) -> Ctx:
        token = request.cookies.get(get_settings().session_cookie)
        me = resolve(db, token)
        if roles and me.role not in roles:
            raise Forbidden()
        set_tenant(db, me.tenant_id)
        return Ctx(db=db, me=me, base_url=public_base(request))

    return dependency
