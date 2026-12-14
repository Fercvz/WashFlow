"""Campanhas: público, criação, envio um a um e retorno."""

import uuid
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends

from app.core.schemas import Ok
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import STAFF_ROLES, Role
from app.modules.campaigns import service
from app.modules.campaigns.schemas import (
    AudienceOut,
    CampaignDetail,
    CampaignFilterIO,
    CampaignIn,
    CampaignOut,
)
from app.modules.tenants.models import Tenant

router = APIRouter(prefix="/api/campaigns", tags=["campaigns"])
owner = require(Role.OWNER)
staff = require(*STAFF_ROLES)


def _shop(ctx: Ctx) -> Tenant:
    shop = ctx.db.get(Tenant, ctx.tenant_id)
    assert shop is not None
    return shop


@router.post("/preview", response_model=AudienceOut)
def preview(body: CampaignFilterIO, ctx: Ctx = Depends(owner)) -> AudienceOut:
    shop = _shop(ctx)
    today = datetime.now(ZoneInfo(shop.timezone)).date()
    return service.preview(ctx.db, body, today, shop)


@router.post("", response_model=CampaignDetail, status_code=201)
def create(body: CampaignIn, ctx: Ctx = Depends(owner)) -> CampaignDetail:
    shop = _shop(ctx)
    today = datetime.now(ZoneInfo(shop.timezone)).date()
    c = service.create(ctx.db, body, today, shop, ctx.me.name, ctx.me.user_id)
    return service.detail(ctx.db, c.id, shop, ctx.base_url)


@router.get("", response_model=list[CampaignOut])
def list_campaigns(ctx: Ctx = Depends(staff)) -> list[CampaignOut]:
    return service.list_out(ctx.db)


@router.get("/{campaign_id}", response_model=CampaignDetail)
def get_campaign(campaign_id: uuid.UUID, ctx: Ctx = Depends(staff)) -> CampaignDetail:
    return service.detail(ctx.db, campaign_id, _shop(ctx), ctx.base_url)


@router.post("/{campaign_id}/recipients/{recipient_id}/sent", response_model=Ok)
def mark_sent(campaign_id: uuid.UUID, recipient_id: uuid.UUID, ctx: Ctx = Depends(staff)) -> Ok:
    service.mark_sent(ctx.db, campaign_id, recipient_id, ctx.me.name, datetime.now(UTC))
    return Ok()
