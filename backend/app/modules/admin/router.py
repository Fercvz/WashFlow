"""Área do administrador do WashFlow (/admin). Login separado, com código do autenticador."""

from dataclasses import dataclass
from datetime import datetime
from zoneinfo import available_timezones

from fastapi import APIRouter, Depends, Request, Response
from pydantic import EmailStr, Field, field_validator
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_session
from app.core.errors import DomainError
from app.core.ratelimit import RateLimiter
from app.core.schemas import Ok, Schema
from app.core.web import client_ip, public_base
from app.modules.admin import service

router = APIRouter(prefix="/api/admin", tags=["admin"])

# Poucas tentativas por IP: senha + código de 6 dígitos não se adivinham na força.
_attempts = RateLimiter(10, 600)
# E por e-mail: trocar de IP não dá mais tentativas na mesma conta.
_failed_accounts = RateLimiter(5, 900)


def _cookie() -> str:
    return f"{get_settings().session_cookie}_admin"


@dataclass(frozen=True)
class AdminCtx:
    db: Session
    admin: service.Admin
    base_url: str


def require_admin(request: Request, db: Session = Depends(get_session)) -> AdminCtx:
    admin = service.resolve(db, request.cookies.get(_cookie()))
    return AdminCtx(db=db, admin=admin, base_url=public_base(request))


class AdminLoginIn(Schema):
    email: str = Field(max_length=160)
    password: str = Field(max_length=200)
    code: str = Field(max_length=10)


class AdminOut(Schema):
    name: str
    email: str


class TenantRow(Schema):
    id: str
    name: str
    slug: str
    owner_email: str | None
    created_at: datetime


class ShopIn(Schema):
    name: str = Field(min_length=2, max_length=120)
    owner_name: str = Field(min_length=2, max_length=120)
    owner_email: EmailStr
    whatsapp: str | None = Field(default=None, max_length=20)
    address: str | None = Field(default=None, max_length=200)
    timezone: str = "America/Sao_Paulo"
    starter_catalog: bool = True
    starter_hours: bool = True

    @field_validator("timezone")
    @classmethod
    def _tz(cls, v: str) -> str:
        if v not in available_timezones():
            raise ValueError("Fuso horário desconhecido.")
        return v


class ShopCreated(Schema):
    id: str
    name: str
    slug: str
    owner_email: str
    owner_password: str  # mostrada uma vez só; o dono troca depois
    login_url: str
    booking_url: str


@router.post("/login", response_model=AdminOut)
def login(
    body: AdminLoginIn, request: Request, response: Response, db: Session = Depends(get_session)
) -> AdminOut:
    ip = client_ip(request)
    account = body.email.strip().lower()
    if _failed_accounts.blocked(account) or not _attempts.allow(ip):
        raise DomainError("too_many_requests", "Muitas tentativas. Aguarde alguns minutos.", 429)
    try:
        token = service.login(
            db, body.email, body.password, body.code, request.headers.get("user-agent")
        )
    except DomainError:
        _failed_accounts.hit(account)
        raise
    settings = get_settings()
    response.set_cookie(
        _cookie(),
        token,
        max_age=service.ADMIN_SESSION_HOURS * 3600,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="strict",
        path="/api/admin",
    )
    admin = service.resolve(db, token)
    return AdminOut(name=admin.name, email=admin.email)


@router.post("/logout", response_model=Ok)
def logout(request: Request, response: Response, db: Session = Depends(get_session)) -> Ok:
    token = request.cookies.get(_cookie())
    if token:
        service.logout(db, token)
    response.delete_cookie(_cookie(), path="/api/admin")
    return Ok()


@router.get("/me", response_model=AdminOut)
def me(ctx: AdminCtx = Depends(require_admin)) -> AdminOut:
    return AdminOut(name=ctx.admin.name, email=ctx.admin.email)


@router.get("/tenants", response_model=list[TenantRow])
def list_tenants(ctx: AdminCtx = Depends(require_admin)) -> list[TenantRow]:
    return [
        TenantRow(
            id=str(t.id), name=t.name, slug=t.slug, owner_email=email, created_at=t.created_at
        )
        for t, email in service.tenants(ctx.db)
    ]


@router.post("/tenants", response_model=ShopCreated, status_code=201)
def create_tenant(body: ShopIn, ctx: AdminCtx = Depends(require_admin)) -> ShopCreated:
    tenant, password = service.create_shop(
        ctx.db,
        ctx.admin,
        name=body.name,
        owner_name=body.owner_name,
        owner_email=str(body.owner_email),
        whatsapp=body.whatsapp,
        address=body.address,
        timezone=body.timezone,
        starter_catalog=body.starter_catalog,
        starter_hours=body.starter_hours,
    )
    return ShopCreated(
        id=str(tenant.id),
        name=tenant.name,
        slug=tenant.slug,
        owner_email=str(body.owner_email).lower(),
        owner_password=password,
        login_url=f"{ctx.base_url}/entrar",
        booking_url=f"{ctx.base_url}/c/{tenant.slug}",
    )


def reset_limits() -> None:
    _attempts._hits.clear()
    _failed_accounts._hits.clear()
