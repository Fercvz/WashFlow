import uuid

from fastapi import APIRouter, Depends, Request, Response
from pydantic import EmailStr, Field
from sqlalchemy.orm import Session

from app.core.audit import record
from app.core.config import get_settings
from app.core.db import get_session
from app.core.errors import DomainError
from app.core.ratelimit import RateLimiter
from app.core.schemas import Ok, Schema
from app.core.web import client_ip
from app.modules.auth import service
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import Role
from app.modules.tenants.models import Tenant

router = APIRouter(prefix="/api", tags=["auth"])


class LoginIn(Schema):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class TenantOut(Schema):
    id: uuid.UUID
    name: str
    slug: str
    whatsapp: str | None
    timezone: str


class MeOut(Schema):
    id: uuid.UUID
    name: str
    role: Role
    tenant: TenantOut


class UserOut(Schema):
    id: uuid.UUID
    name: str
    email: str
    role: Role
    active: bool


class UserIn(Schema):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)
    role: Role


class ActiveIn(Schema):
    active: bool


class PasswordIn(Schema):
    password: str = Field(min_length=8, max_length=200)


def _me(ctx: Ctx) -> MeOut:
    tenant = ctx.db.get(Tenant, ctx.tenant_id)
    assert tenant is not None
    return MeOut(
        id=ctx.me.user_id,
        name=ctx.me.name,
        role=ctx.me.role,
        tenant=TenantOut.model_validate(tenant),
    )


# Senhas erradas: 20 por IP a cada 10 minutos (uma equipe inteira errando ainda passa).
_failed_logins = RateLimiter(20, 600)
# E por login: quem troca de IP para tentar senhas no mesmo e-mail também para.
_failed_accounts = RateLimiter(10, 900)


def reset_login_limits() -> None:
    _failed_logins._hits.clear()
    _failed_accounts._hits.clear()


@router.post("/auth/login", response_model=MeOut)
def login(
    body: LoginIn, request: Request, response: Response, db: Session = Depends(get_session)
) -> MeOut:
    ip = client_ip(request)
    account = str(body.email).strip().lower()
    if _failed_logins.blocked(ip) or _failed_accounts.blocked(account):
        raise DomainError("too_many_requests", "Muitas tentativas. Aguarde alguns minutos.", 429)
    try:
        token, user = service.login(
            db, body.email, body.password, request.headers.get("user-agent")
        )
    except DomainError as exc:
        if exc.code == "invalid_login":
            _failed_logins.hit(ip)
            _failed_accounts.hit(account)
        raise
    settings = get_settings()
    days = settings.session_days_tablet if user.role == Role.TABLET else settings.session_days_staff
    response.set_cookie(
        settings.session_cookie,
        token,
        max_age=days * 86400,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )
    assert user.tenant_id is not None
    identity = service.Identity(user.id, user.tenant_id, user.role, user.name)
    return _me(Ctx(db=db, me=identity))


@router.post("/auth/logout", response_model=Ok)
def logout(request: Request, response: Response, db: Session = Depends(get_session)) -> Ok:
    settings = get_settings()
    token = request.cookies.get(settings.session_cookie)
    if token:
        service.logout(db, token)
    response.delete_cookie(settings.session_cookie, path="/")
    return Ok()


@router.get("/auth/me", response_model=MeOut)
def me(ctx: Ctx = Depends(require())) -> MeOut:
    return _me(ctx)


@router.get("/users", response_model=list[UserOut])
def list_users(ctx: Ctx = Depends(require(Role.OWNER))) -> list[UserOut]:
    return [UserOut.model_validate(u) for u in service.list_users(ctx.db, ctx.tenant_id)]


@router.post("/users", response_model=UserOut, status_code=201)
def create_user(body: UserIn, ctx: Ctx = Depends(require(Role.OWNER))) -> UserOut:
    user = service.create_user(
        ctx.db,
        ctx.tenant_id,
        name=body.name,
        email=body.email,
        password=body.password,
        role=body.role,
    )
    record(
        ctx.db,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
        action="user.create",
        entity="user",
        entity_id=user.id,
        role=user.role.value,
    )
    return UserOut.model_validate(user)


@router.put("/users/{user_id}/active", response_model=UserOut)
def set_active(
    user_id: uuid.UUID, body: ActiveIn, ctx: Ctx = Depends(require(Role.OWNER))
) -> UserOut:
    user = service.set_user_active(ctx.db, ctx.tenant_id, user_id, body.active, ctx.me.user_id)
    record(
        ctx.db,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
        action="user.active",
        entity="user",
        entity_id=user.id,
        active=body.active,
    )
    return UserOut.model_validate(user)


@router.put("/users/{user_id}/password", response_model=Ok)
def set_password(
    user_id: uuid.UUID, body: PasswordIn, ctx: Ctx = Depends(require(Role.OWNER))
) -> Ok:
    service.reset_password(ctx.db, ctx.tenant_id, user_id, body.password)
    record(
        ctx.db,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
        action="user.password",
        entity="user",
        entity_id=user_id,
    )
    return Ok()
