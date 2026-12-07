import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import Conflict, DomainError, NotFound, Unauthorized
from app.core.security import check_password, hash_password, new_token, token_digest
from app.modules.auth.models import Role, User, UserSession

MIN_PASSWORD = 8


@dataclass(frozen=True)
class Identity:
    user_id: uuid.UUID
    tenant_id: uuid.UUID
    role: Role
    name: str


def _session_days(role: Role) -> int:
    settings = get_settings()
    return settings.session_days_tablet if role == Role.TABLET else settings.session_days_staff


def login(db: Session, email: str, password: str, user_agent: str | None) -> tuple[str, User]:
    user = db.scalar(select(User).where(User.email == email.strip().lower()))
    valid = check_password(user.password_hash if user else None, password)
    if user is None or not user.active or not valid:
        raise DomainError("invalid_login", "E-mail ou senha incorretos.", 401)
    if user.tenant_id is None:
        raise DomainError("no_tenant", "Este login não pertence a um lava-rápido.", 403)
    token = new_token()
    db.add(
        UserSession(
            user_id=user.id,
            token_digest=token_digest(token),
            expires_at=datetime.now(UTC) + timedelta(days=_session_days(user.role)),
            user_agent=(user_agent or "")[:300],
        )
    )
    return token, user


def logout(db: Session, token: str) -> None:
    sess = db.scalar(select(UserSession).where(UserSession.token_digest == token_digest(token)))
    if sess is not None and sess.revoked_at is None:
        sess.revoked_at = datetime.now(UTC)


def resolve(db: Session, token: str | None) -> Identity:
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
    if sess.revoked_at is not None or sess.expires_at < datetime.now(UTC) or not user.active:
        raise Unauthorized()
    if user.tenant_id is None:
        raise Unauthorized("Este login não pertence a um lava-rápido.")
    return Identity(user_id=user.id, tenant_id=user.tenant_id, role=user.role, name=user.name)


# ---- Logins do estabelecimento (gerenciados pelo dono) -------------------------------


def list_users(db: Session, tenant_id: uuid.UUID) -> list[User]:
    return list(db.scalars(select(User).where(User.tenant_id == tenant_id).order_by(User.name)))


def create_user(
    db: Session, tenant_id: uuid.UUID, *, name: str, email: str, password: str, role: Role
) -> User:
    if role not in (Role.ATTENDANT, Role.TABLET, Role.OWNER):
        raise DomainError("invalid_role", "Tipo de acesso inválido.")
    if len(password) < MIN_PASSWORD:
        raise DomainError(
            "weak_password", f"A senha precisa ter pelo menos {MIN_PASSWORD} caracteres."
        )
    email = email.strip().lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise Conflict("email_taken", "Já existe um login com este e-mail.")
    user = User(
        tenant_id=tenant_id,
        name=name.strip(),
        email=email,
        password_hash=hash_password(password),
        role=role,
    )
    db.add(user)
    db.flush()
    return user


def set_user_active(
    db: Session, tenant_id: uuid.UUID, user_id: uuid.UUID, active: bool, me: uuid.UUID
) -> User:
    user = db.scalar(select(User).where(User.id == user_id, User.tenant_id == tenant_id))
    if user is None:
        raise NotFound("Login")
    if user.id == me and not active:
        raise DomainError("self_disable", "Você não pode desativar o próprio login.")
    user.active = active
    if not active:
        # Desativar desconecta na hora (ex.: tablet perdido).
        revoke_sessions(db, user.id)
    return user


def revoke_sessions(db: Session, user_id: uuid.UUID) -> None:
    for sess in db.scalars(
        select(UserSession).where(UserSession.user_id == user_id, UserSession.revoked_at.is_(None))
    ):
        sess.revoked_at = datetime.now(UTC)


def reset_password(db: Session, tenant_id: uuid.UUID, user_id: uuid.UUID, password: str) -> None:
    if len(password) < MIN_PASSWORD:
        raise DomainError(
            "weak_password", f"A senha precisa ter pelo menos {MIN_PASSWORD} caracteres."
        )
    user = db.scalar(select(User).where(User.id == user_id, User.tenant_id == tenant_id))
    if user is None:
        raise NotFound("Login")
    user.password_hash = hash_password(password)
    # Senha trocada (ex.: alguém descobriu a antiga): quem estava conectado sai na hora.
    revoke_sessions(db, user.id)
