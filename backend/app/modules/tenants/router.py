import uuid

from fastapi import APIRouter, Depends
from pydantic import Field

from app.core.audit import record
from app.core.schemas import Schema
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import Role
from app.modules.customers.rules import normalize_whatsapp
from app.modules.tenants.models import Tenant
from app.modules.tenants.rules import instagram_handle

router = APIRouter(prefix="/api/establishment", tags=["establishment"])


class EstablishmentOut(Schema):
    id: uuid.UUID
    name: str
    slug: str
    whatsapp: str | None
    cnpj: str | None
    address: str | None
    google_review_url: str | None
    instagram: str | None
    send_welcome_email: bool


class EstablishmentIn(Schema):
    name: str = Field(min_length=2, max_length=120)
    whatsapp: str | None = Field(default=None, max_length=20)
    cnpj: str | None = Field(default=None, max_length=18)
    address: str | None = Field(default=None, max_length=200)
    google_review_url: str | None = Field(default=None, max_length=300, pattern=r"^(https://.*)?$")
    instagram: str | None = Field(default=None, max_length=100)
    send_welcome_email: bool = True


@router.get("", response_model=EstablishmentOut)
def get_establishment(ctx: Ctx = Depends(require(Role.OWNER, Role.ATTENDANT))) -> Tenant:
    tenant = ctx.db.get(Tenant, ctx.tenant_id)
    assert tenant is not None
    return tenant


@router.put("", response_model=EstablishmentOut)
def update_establishment(body: EstablishmentIn, ctx: Ctx = Depends(require(Role.OWNER))) -> Tenant:
    tenant = ctx.db.get(Tenant, ctx.tenant_id)
    assert tenant is not None
    tenant.name = body.name.strip()
    tenant.whatsapp = normalize_whatsapp(body.whatsapp) if body.whatsapp else None
    tenant.cnpj = (body.cnpj or "").strip().upper() or None
    tenant.address = body.address
    tenant.google_review_url = body.google_review_url or None
    tenant.instagram = instagram_handle(body.instagram)
    tenant.send_welcome_email = body.send_welcome_email
    record(
        ctx.db,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
        action="establishment.update",
        entity="tenant",
        entity_id=tenant.id,
    )
    return tenant
