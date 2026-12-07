"""Página do cliente (pública, pelo link) e o link visto pelo lava-rápido."""

import uuid

from fastapi import APIRouter, Depends, Response

from app.core.errors import NotFound
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import STAFF_ROLES
from app.modules.customer_portal import service
from app.modules.customer_portal.deps import PortalCtx, portal
from app.modules.customer_portal.schemas import (
    CustomerLinkOut,
    DecideExtraIn,
    PortalOut,
    PortalProfileIn,
)
from app.modules.customers.models import Customer
from app.modules.inspections.rules import MEDIA_HEADERS
from app.modules.inspections.storage import get_storage
from app.modules.service_orders import service as orders
from app.modules.tenants.models import Tenant

router = APIRouter(tags=["customer-portal"])
staff = require(*STAFF_ROLES)

# Páginas do cliente não aparecem em buscadores nem ficam em cache compartilhado.
_PRIVATE = {"X-Robots-Tag": "noindex, nofollow", "Cache-Control": "private, no-store"}

PUBLIC = "/api/public/{slug}/links/{token}"


@router.get(PUBLIC, response_model=PortalOut)
def portal_view(response: Response, p: PortalCtx = Depends(portal)) -> PortalOut:
    response.headers.update(_PRIVATE)
    return service.view(p.db, p.tenant, p.customer)


@router.put(f"{PUBLIC}/profile", response_model=PortalOut)
def portal_profile(body: PortalProfileIn, p: PortalCtx = Depends(portal)) -> PortalOut:
    service.update_profile(p.db, p.customer, body)
    return service.view(p.db, p.tenant, p.customer)


@router.post(f"{PUBLIC}/extras/{{extra_id}}/decide", response_model=PortalOut)
def portal_decide_extra(
    extra_id: uuid.UUID, body: DecideExtraIn, p: PortalCtx = Depends(portal)
) -> PortalOut:
    orders.decide_extra(
        p.db, extra_id, body.approve, "Cliente (link pessoal)", customer_id=p.customer.id
    )
    return service.view(p.db, p.tenant, p.customer)


@router.get(f"{PUBLIC}/media/{{media_id}}")
def portal_media(media_id: uuid.UUID, p: PortalCtx = Depends(portal)) -> Response:
    key, content_type = service.media_of_customer(p.db, p.customer, media_id)
    return Response(
        get_storage().get(key),
        media_type=content_type,
        headers={**_PRIVATE, **MEDIA_HEADERS, "Cache-Control": "private, max-age=86400"},
    )


def _customer(ctx: Ctx, customer_id: uuid.UUID) -> tuple[Tenant, Customer]:
    customer = ctx.db.get(Customer, customer_id)
    tenant = ctx.db.get(Tenant, ctx.tenant_id)
    if customer is None or tenant is None:
        raise NotFound("Cliente")
    return tenant, customer


@router.get("/api/customers/{customer_id}/link", response_model=CustomerLinkOut)
def customer_link(customer_id: uuid.UUID, ctx: Ctx = Depends(staff)) -> CustomerLinkOut:
    """Link pessoal do cliente, para copiar ou mandar pelo WhatsApp."""
    tenant, customer = _customer(ctx, customer_id)
    link = service.ensure_link(ctx.db, customer.id)
    return CustomerLinkOut(
        url=service.link_url(ctx.db, tenant, customer.id, ctx.base_url), created_at=link.created_at
    )


@router.post("/api/customers/{customer_id}/link/renew", response_model=CustomerLinkOut)
def renew_customer_link(customer_id: uuid.UUID, ctx: Ctx = Depends(staff)) -> CustomerLinkOut:
    """Gera um link novo; o anterior para de funcionar na hora."""
    tenant, customer = _customer(ctx, customer_id)
    link = service.renew_link(ctx.db, customer.id, ctx.me.name, ctx.me.user_id)
    return CustomerLinkOut(
        url=service.link_url(ctx.db, tenant, customer.id, ctx.base_url), created_at=link.created_at
    )
