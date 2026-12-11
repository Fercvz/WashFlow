"""Acesso público pelo link pessoal: sem login, com limite por IP.

Equivale ao `require(...)` das rotas internas: resolve quem é (o cliente do link)
e grava o lava-rápido na transação, para o RLS valer também aqui."""

from dataclasses import dataclass

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_session, set_tenant
from app.core.errors import DomainError, NotFound
from app.core.ratelimit import RateLimiter
from app.core.web import client_ip
from app.modules.customer_portal import service
from app.modules.customer_portal.models import CustomerLink
from app.modules.customers.models import Customer
from app.modules.tenants import service as tenants
from app.modules.tenants.models import Tenant

_limiter = RateLimiter(get_settings().public_rate_per_minute, 60)
# Links errados: poucos por IP a cada 10 minutos. Quem tenta adivinhar esbarra logo.
_failures = RateLimiter(10, 600)
# Pedidos de agendamento: cada um segura um horário até o lava-rápido responder.
# Poucos por IP a cada hora, para ninguém lotar a agenda com pedidos falsos.
_bookings = RateLimiter(10, 3600)


@dataclass(frozen=True)
class PortalCtx:
    db: Session
    tenant: Tenant
    customer: Customer
    link: CustomerLink


def portal(
    slug: str, token: str, request: Request, db: Session = Depends(get_session)
) -> PortalCtx:
    ip = client_ip(request)
    if _failures.blocked(ip) or not _limiter.allow(ip):
        raise DomainError("too_many_requests", "Muitas tentativas. Aguarde alguns minutos.", 429)
    tenant = tenants.by_slug(db, slug)
    try:
        if tenant is None:
            raise NotFound("Link")
        set_tenant(db, tenant.id)
        customer, link = service.open_link(db, tenant, token)
    except NotFound:
        _failures.hit(ip)
        raise
    return PortalCtx(db=db, tenant=tenant, customer=customer, link=link)


@dataclass(frozen=True)
class ShopCtx:
    """Página pública do lava-rápido (agendamento): sem login, com o mesmo limite por IP."""

    db: Session
    tenant: Tenant
    ip: str


def public_shop(slug: str, request: Request, db: Session = Depends(get_session)) -> ShopCtx:
    ip = client_ip(request)
    if _failures.blocked(ip) or not _limiter.allow(ip):
        raise DomainError("too_many_requests", "Muitas tentativas. Aguarde alguns minutos.", 429)
    tenant = tenants.by_slug(db, slug)
    if tenant is None:
        _failures.hit(ip)
        raise NotFound("Lava-rápido")
    set_tenant(db, tenant.id)
    return ShopCtx(db=db, tenant=tenant, ip=ip)


def count_booking(ip: str) -> None:
    """Conta um pedido de agendamento do IP; passa do limite, recusa."""
    if not _bookings.allow(ip):
        raise DomainError(
            "too_many_requests", "Muitos pedidos seguidos. Chame o lava-rápido no WhatsApp.", 429
        )


def bad_token(ip: str) -> None:
    """Código errado numa página pública conta como tentativa de adivinhar."""
    _failures.hit(ip)


def reset_limits() -> None:
    """Usado pelos testes: cada teste começa sem acessos contados."""
    _limiter._hits.clear()
    _failures._hits.clear()
    _bookings._hits.clear()
