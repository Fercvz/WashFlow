"""Indicadores do dono e as sugestões das Ações do dia."""

from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query

from app.core.schemas import Ok
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import Role
from app.modules.campaigns.schemas import ContactIn
from app.modules.insights import rules, service
from app.modules.insights.schemas import ActionsOut, InsightsOut
from app.modules.tenants.models import Tenant

router = APIRouter(prefix="/api/insights", tags=["insights"])


def _shop(ctx: Ctx) -> Tenant:
    shop = ctx.db.get(Tenant, ctx.tenant_id)
    assert shop is not None
    return shop


@router.get("", response_model=InsightsOut)
def indicators(
    start: date | None = Query(default=None),
    end: date | None = Query(default=None),
    ctx: Ctx = Depends(require(Role.OWNER)),
) -> InsightsOut:
    """Padrão: os últimos 30 dias, comparados com os 30 dias anteriores."""
    shop = _shop(ctx)
    now = datetime.now(UTC)
    today = now.astimezone(ZoneInfo(shop.timezone)).date()
    end = end or today
    start = start or end - timedelta(days=29)
    return service.indicators(ctx.db, shop, rules.check_period(start, end), now)


@router.get("/actions", response_model=ActionsOut)
def actions(ctx: Ctx = Depends(require(Role.OWNER))) -> ActionsOut:
    """Sugestões de contato (retorno, prêmio, oferta): gestão do clube, só o dono."""
    return service.actions(ctx.db, _shop(ctx), datetime.now(UTC), ctx.base_url)


@router.post("/actions/contacted", response_model=Ok)
def contacted(body: ContactIn, ctx: Ctx = Depends(require(Role.OWNER))) -> Ok:
    """O dono mandou a mensagem: a sugestão some por 14 dias."""
    service.log_contact(ctx.db, body.customer_id, body.kind, ctx.me.name)
    return Ok()
