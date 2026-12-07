"""Administração do WashFlow: login com verificação em duas etapas e criação de lava-rápidos."""

import secrets
import time
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import totp
from app.core.audit import record
from app.core.db import set_tenant
from app.core.errors import Conflict, DomainError, Unauthorized
from app.core.security import (
    check_password,
    decrypt,
    encrypt,
    hash_password,
    new_token,
    token_digest,
)
from app.modules.auth.models import Role, User, UserSession
from app.modules.customers.rules import normalize_whatsapp
from app.modules.tenants.models import Tenant
from app.modules.tenants.service import create_tenant
from app.modules.tenants.starter import add_starter_catalog, add_starter_hours

ADMIN_SESSION_HOURS = 12


@dataclass(frozen=True)
class Admin:
    user_id: uuid.UUID
    name: str
    email: str


def create_admin(db: Session, email: str, name: str, password: str) -> tuple[User, str]:
    """Cria o administrador e devolve o segredo para o aplicativo autenticador."""
    if len(password) < 12:
        raise DomainError(
            "weak_password", "A senha do administrador precisa de 12 caracteres ou mais."
        )
    if db.scalar(select(User.id).where(User.email == email.strip().lower())):
        raise Conflict("email_taken", "Este e-mail já tem um login.")
    secret = totp.new_secret()
    user = User(
        tenant_id=None,
        name=name,
        email=email.strip().lower(),
        password_hash=hash_password(password),
        role=Role.ADMIN,
        totp_secret=encrypt(secret),
    )
    db.add(user)
    db.flush()
    return user, secret


def reset_2fa(db: Session, email: str) -> str:
    user = db.scalar(
        select(User).where(User.email == email.strip().lower(), User.role == Role.ADMIN)
    )
    if user is None:
        raise DomainError("not_found", "Administrador não encontrado.", 404)
    secret = totp.new_secret()
    user.totp_secret = encrypt(secret)
    user.totp_last_step = None
    db.flush()
    return secret


def login(db: Session, email: str, password: str, code: str, user_agent: str | None) -> str:
    """Senha e código do autenticador. A mensagem de erro é a mesma para qualquer falha."""
    fail = DomainError("invalid_login", "E-mail, senha ou código incorretos.", 401)
    user = db.scalar(select(User).where(User.email == email.strip().lower()).with_for_update())
    valid = check_password(user.password_hash if user else None, password)
    if (
        user is None
        or user.role != Role.ADMIN
        or user.tenant_id is not None
        or not user.active
        or not user.totp_secret
        or not valid
    ):
        raise fail
    step = totp.verify(decrypt(user.totp_secret), code, time.time(), user.totp_last_step)
    if step is None:
        raise fail
    user.totp_last_step = step
    token = new_token()
    db.add(
        UserSession(
            user_id=user.id,
            token_digest=token_digest(token),
            expires_at=datetime.now(UTC) + timedelta(hours=ADMIN_SESSION_HOURS),
            user_agent=(user_agent or "")[:300],
        )
    )
    db.flush()
    return token


def resolve(db: Session, token: str | None) -> Admin:
    if not token:
        raise Unauthorized()
    row = db.execute(
        select(UserSession, User)
        .join(User, User.id == UserSession.user_id)
        .where(UserSession.token_digest == token_digest(token))
    ).first()
    if row is None:
        raise Unauthorized()
    sess, user = row
    if (
        sess.revoked_at is not None
        or sess.expires_at < datetime.now(UTC)
        or not user.active
        or user.role != Role.ADMIN
        or user.tenant_id is not None
    ):
        raise Unauthorized()
    return Admin(user.id, user.name, user.email)


def logout(db: Session, token: str) -> None:
    sess = db.scalar(select(UserSession).where(UserSession.token_digest == token_digest(token)))
    if sess is not None and sess.revoked_at is None:
        sess.revoked_at = datetime.now(UTC)


def tenants(db: Session) -> list[tuple[Tenant, str | None]]:
    """Lava-rápidos e o e-mail do dono (só tabelas fora do RLS: nada operacional)."""
    rows = list(db.scalars(select(Tenant).order_by(Tenant.created_at.desc())))
    owners = dict(
        db.execute(
            select(User.tenant_id, User.email)
            .where(User.role == Role.OWNER)
            .order_by(User.created_at)
        ).all()
    )
    return [(t, owners.get(t.id)) for t in rows]


def new_password() -> str:
    """Senha inicial do dono, fácil de ditar: 3 grupos de 4 letras e números."""
    alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
    return "-".join("".join(secrets.choice(alphabet) for _ in range(4)) for _ in range(3))


def create_shop(
    db: Session,
    admin: Admin,
    *,
    name: str,
    owner_name: str,
    owner_email: str,
    whatsapp: str | None,
    address: str | None,
    timezone: str,
    starter_catalog: bool,
    starter_hours: bool,
) -> tuple[Tenant, str]:
    if db.scalar(select(User.id).where(User.email == owner_email.strip().lower())):
        raise Conflict("email_taken", "Este e-mail já tem um login.")
    password = new_password()
    tenant = create_tenant(
        db,
        name=name.strip(),
        owner_name=owner_name.strip(),
        owner_email=owner_email.strip(),
        owner_password=password,
    )
    tenant.whatsapp = normalize_whatsapp(whatsapp) if whatsapp else None
    tenant.address = (address or "").strip() or None
    tenant.timezone = timezone
    set_tenant(db, tenant.id)
    if starter_catalog:
        add_starter_catalog(db)
    if starter_hours:
        add_starter_hours(db, online=False)
    record(
        db,
        actor=f"WashFlow ({admin.name})",
        action="tenant.created",
        entity="tenant",
        entity_id=tenant.id,
    )
    db.flush()
    return tenant, password
