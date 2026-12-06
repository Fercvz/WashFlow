from fastapi import APIRouter, Depends
from pydantic import Field

from app.core.config import get_settings
from app.core.schemas import Ok, Schema
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import OPERATION_ROLES
from app.modules.notifications import repository as repo
from app.modules.notifications.models import PushSubscription

router = APIRouter(prefix="/api/push", tags=["notifications"])
op = require(*OPERATION_ROLES)


class PushConfigOut(Schema):
    enabled: bool
    public_key: str | None


class PushKeys(Schema):
    p256dh: str = Field(max_length=200)
    auth: str = Field(max_length=100)


class SubscriptionIn(Schema):
    endpoint: str = Field(min_length=10, max_length=1000, pattern=r"^https://")
    keys: PushKeys


class UnsubscribeIn(Schema):
    endpoint: str = Field(max_length=1000)


@router.get("/config", response_model=PushConfigOut)
def push_config(_: Ctx = Depends(op)) -> PushConfigOut:
    s = get_settings()
    return PushConfigOut(enabled=s.push_enabled, public_key=s.vapid_public_key)


@router.post("/subscriptions", response_model=Ok, status_code=201)
def subscribe(body: SubscriptionIn, ctx: Ctx = Depends(op)) -> Ok:
    """Este aparelho passa a receber avisos deste login (refazer é inofensivo)."""
    sub = repo.subscription_by_endpoint(ctx.db, body.endpoint)
    if sub is None:
        sub = PushSubscription(endpoint=body.endpoint)
        ctx.db.add(sub)
    sub.user_id = ctx.me.user_id
    sub.p256dh = body.keys.p256dh
    sub.auth = body.keys.auth
    return Ok()


@router.post("/subscriptions/remove", response_model=Ok)
def unsubscribe(body: UnsubscribeIn, ctx: Ctx = Depends(op)) -> Ok:
    sub = repo.subscription_by_endpoint(ctx.db, body.endpoint)
    if sub is not None and sub.user_id == ctx.me.user_id:
        ctx.db.delete(sub)
    return Ok()
