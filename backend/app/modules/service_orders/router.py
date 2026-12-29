import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, Query

from app.core.schemas import Ok, Schema
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import OPERATION_ROLES, STAFF_ROLES, Role
from app.modules.service_orders import repository as repo
from app.modules.service_orders import rules, service
from app.modules.service_orders.models import CancelStatus, OrderStatus, PaymentStatus
from app.modules.service_orders.schemas import (
    ActorIn,
    BoardOut,
    CancelIn,
    CancelRequestIn,
    CancelRequestOut,
    DecideIn,
    DetailsUpdate,
    DiscountUpdate,
    ExtraDecideIn,
    ExtraIn,
    ExtraOut,
    ExtraProposedOut,
    ItemsUpdate,
    MessageOut,
    OrderCard,
    OrderCreate,
    OrderOut,
    PayIn,
    PickupUpdate,
    ReadyOut,
    SettleIn,
    Versioned,
)

router = APIRouter(prefix="/api", tags=["orders"])
op = require(*OPERATION_ROLES)
staff = require(*STAFF_ROLES)
owner = require(Role.OWNER)


class RetainIn(Schema):
    retain: bool


@router.get("/orders/board", response_model=BoardOut)
def board(ctx: Ctx = Depends(op)) -> BoardOut:
    """Tela inicial do tablet: carros em andamento e prontos."""
    return service.board(ctx.db, ctx.tenant_id)


@router.get("/orders", response_model=list[OrderCard])
def list_orders(
    status: OrderStatus | None = None,
    payment_status: PaymentStatus | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    plate: str | None = Query(default=None, max_length=10),
    q: str | None = Query(default=None, max_length=60),
    limit: int = Query(default=50, le=500),
    offset: int = Query(default=0, ge=0),
    ctx: Ctx = Depends(staff),
) -> list[OrderCard]:
    orders = repo.search(
        ctx.db,
        status=status,
        payment_status=payment_status,
        date_from=date_from,
        date_to=date_to,
        plate=plate,
        q=q,
        limit=limit,
        offset=offset,
    )
    return service.cards(ctx.db, orders)


@router.post("/orders", response_model=OrderOut, status_code=201)
def create_order(body: OrderCreate, ctx: Ctx = Depends(op)) -> OrderOut:
    return service.to_out(ctx.db, service.create(ctx, body))


@router.get("/orders/{order_id}", response_model=OrderOut)
def get_order(order_id: uuid.UUID, ctx: Ctx = Depends(op)) -> OrderOut:
    return service.to_out(ctx.db, service.get_order(ctx.db, order_id))


@router.put("/orders/{order_id}/items", response_model=OrderOut)
def update_items(order_id: uuid.UUID, body: ItemsUpdate, ctx: Ctx = Depends(op)) -> OrderOut:
    return service.to_out(ctx.db, service.update_items(ctx, order_id, body.version, body.items))


@router.put("/orders/{order_id}/discount", response_model=OrderOut)
def set_discount(order_id: uuid.UUID, body: DiscountUpdate, ctx: Ctx = Depends(op)) -> OrderOut:
    actor = service.actor_name(ctx, body.acting_employee_id)
    order = service.set_discount(ctx, order_id, body.version, body.discount_cents, actor)
    return service.to_out(ctx.db, order)


@router.put("/orders/{order_id}/details", response_model=OrderOut)
def update_details(order_id: uuid.UUID, body: DetailsUpdate, ctx: Ctx = Depends(op)) -> OrderOut:
    order = service.get_order(ctx.db, order_id, lock=True)
    rules.check_version(order.version, body.version)
    rules.check_editable(order.status)
    order.notes, order.belongings, order.key_tag = body.notes, body.belongings, body.key_tag
    ctx.db.flush()
    return service.to_out(ctx.db, order)


@router.put("/orders/{order_id}/pickup", response_model=OrderOut)
def set_pickup(order_id: uuid.UUID, body: PickupUpdate, ctx: Ctx = Depends(op)) -> OrderOut:
    return service.to_out(ctx.db, service.set_pickup(ctx, order_id, body.version, body.pickup_at))


@router.post("/orders/{order_id}/start", response_model=OrderOut)
def start(order_id: uuid.UUID, body: Versioned, ctx: Ctx = Depends(op)) -> OrderOut:
    return service.to_out(ctx.db, service.start(ctx, order_id, body.version))


@router.post("/orders/{order_id}/start/undo", response_model=OrderOut)
def undo_start(order_id: uuid.UUID, body: Versioned, ctx: Ctx = Depends(op)) -> OrderOut:
    return service.to_out(ctx.db, service.undo_start(ctx, order_id, body.version))


@router.post("/orders/{order_id}/ready", response_model=ReadyOut)
def mark_ready(order_id: uuid.UUID, body: Versioned, ctx: Ctx = Depends(op)) -> ReadyOut:
    return service.mark_ready(ctx, order_id, body.version)


@router.get("/orders/{order_id}/ready-message", response_model=ReadyOut)
def ready_message(order_id: uuid.UUID, ctx: Ctx = Depends(op)) -> ReadyOut:
    """Reabrir o WhatsApp com a mensagem de pronto (ex.: o envio não foi concluído)."""
    order = service.get_order(ctx.db, order_id)
    text, url = service.ready_message(ctx.db, order, ctx.base_url)
    return ReadyOut(order=service.to_out(ctx.db, order), whatsapp_url=url, message=text)


@router.get("/orders/{order_id}/thanks-message", response_model=MessageOut)
def thanks_message(order_id: uuid.UUID, ctx: Ctx = Depends(op)) -> MessageOut:
    """Agradecimento com o link de avaliação do Google, depois do pagamento."""
    text, url = service.thanks_message(ctx.db, service.get_order(ctx.db, order_id), ctx.base_url)
    return MessageOut(message=text, whatsapp_url=url)


@router.post("/orders/{order_id}/ready/undo", response_model=OrderOut)
def undo_ready(order_id: uuid.UUID, body: Versioned, ctx: Ctx = Depends(op)) -> OrderOut:
    return service.to_out(ctx.db, service.undo_ready(ctx, order_id, body.version))


@router.post("/orders/{order_id}/pay", response_model=OrderOut)
def pay(order_id: uuid.UUID, body: PayIn, ctx: Ctx = Depends(op)) -> OrderOut:
    actor = service.actor_name(ctx, body.acting_employee_id)
    method = body.method if isinstance(body.method, str) else body.method.value
    order = service.pay(
        ctx, order_id, body.version, body.idempotency_key, str(method), actor, body.benefit_id
    )
    return service.to_out(ctx.db, order)


@router.post("/orders/{order_id}/pay/undo", response_model=OrderOut)
def undo_pay(order_id: uuid.UUID, body: Versioned, ctx: Ctx = Depends(op)) -> OrderOut:
    actor = service.actor_name(ctx, body.acting_employee_id)
    return service.to_out(ctx.db, service.undo_pay(ctx, order_id, body.version, actor))


@router.post("/orders/{order_id}/settle", response_model=OrderOut)
def settle(order_id: uuid.UUID, body: SettleIn, ctx: Ctx = Depends(staff)) -> OrderOut:
    order = service.settle(ctx, order_id, body.idempotency_key, body.method.value)
    return service.to_out(ctx.db, order)


@router.post("/orders/{order_id}/cancel-request", response_model=Ok, status_code=201)
def request_cancel(order_id: uuid.UUID, body: CancelRequestIn, ctx: Ctx = Depends(op)) -> Ok:
    service.request_cancel(
        ctx, order_id, body.reason, service.actor_name(ctx, body.acting_employee_id)
    )
    return Ok()


@router.post("/orders/{order_id}/cancel", response_model=OrderOut)
def cancel(order_id: uuid.UUID, body: CancelIn, ctx: Ctx = Depends(staff)) -> OrderOut:
    return service.to_out(ctx.db, service.cancel(ctx, order_id, body.reason))


@router.post("/orders/{order_id}/delete", response_model=OrderOut)
def delete(order_id: uuid.UUID, body: Versioned, ctx: Ctx = Depends(owner)) -> OrderOut:
    return service.to_out(ctx.db, service.delete_order(ctx, order_id, body.version))


@router.put("/orders/{order_id}/retain-media", response_model=OrderOut)
def retain_media(order_id: uuid.UUID, body: RetainIn, ctx: Ctx = Depends(staff)) -> OrderOut:
    """Segura fotos e vídeos além dos 60 dias enquanto houver reclamação de dano."""
    order = service.get_order(ctx.db, order_id)
    order.retain_media = body.retain
    ctx.db.flush()
    return service.to_out(ctx.db, order)


@router.get("/cancel-requests", response_model=list[CancelRequestOut])
def cancel_requests(
    status: CancelStatus | None = CancelStatus.PENDING, ctx: Ctx = Depends(staff)
) -> list[CancelRequestOut]:
    return [service.cancel_request_out(r, o) for r, o in repo.cancel_requests(ctx.db, status)]


@router.post("/cancel-requests/{request_id}/decide", response_model=Ok)
def decide(request_id: uuid.UUID, body: DecideIn, ctx: Ctx = Depends(staff)) -> Ok:
    service.decide_cancel(ctx, request_id, body.approve)
    return Ok()


@router.post("/orders/{order_id}/extras", response_model=ExtraProposedOut, status_code=201)
def propose_extra(order_id: uuid.UUID, body: ExtraIn, ctx: Ctx = Depends(op)) -> ExtraProposedOut:
    """Sugere um serviço a mais; o WhatsApp abre com o pedido de aprovação para o cliente."""
    order, extra, text, url = service.propose_extra(ctx, order_id, body)
    return ExtraProposedOut(
        order=service.to_out(ctx.db, order),
        extra=ExtraOut.model_validate(extra),
        whatsapp_url=url,
        message=text,
    )


@router.get("/extras/{extra_id}/message", response_model=MessageOut)
def extra_message(extra_id: uuid.UUID, ctx: Ctx = Depends(op)) -> MessageOut:
    text, url = service.extra_message(ctx, extra_id)
    return MessageOut(message=text, whatsapp_url=url)


@router.post("/extras/{extra_id}/decide", response_model=OrderOut)
def decide_extra(extra_id: uuid.UUID, body: ExtraDecideIn, ctx: Ctx = Depends(op)) -> OrderOut:
    """O cliente respondeu na hora ou por telefone: o lava-rápido registra."""
    actor = f"{service.actor_name(ctx, body.acting_employee_id)} (pelo cliente)"
    order = service.decide_extra(ctx.db, extra_id, body.approve, actor, user_id=ctx.me.user_id)
    return service.to_out(ctx.db, order)


@router.post("/extras/{extra_id}/withdraw", response_model=OrderOut)
def withdraw_extra(extra_id: uuid.UUID, body: ActorIn, ctx: Ctx = Depends(op)) -> OrderOut:
    actor = service.actor_name(ctx, body.acting_employee_id)
    return service.to_out(ctx.db, service.withdraw_extra(ctx, extra_id, actor))
