"""Casos de uso da OS: entrada, pronto, pago, a receber, desconto e cancelamento."""

import uuid
from datetime import UTC, datetime, time
from zoneinfo import ZoneInfo

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.audit import record
from app.core.errors import Conflict, DomainError, NotFound
from app.modules.auth.deps import Ctx
from app.modules.auth.models import OPERATION_ROLES, STAFF_ROLES
from app.modules.catalog.models import Product, Service, ServicePrice
from app.modules.customer_portal import service as portal
from app.modules.customers import repository as customers_repo
from app.modules.customers import service as customers
from app.modules.customers.models import Customer, Vehicle
from app.modules.employees.models import Employee
from app.modules.messaging import service as messaging
from app.modules.messaging.rules import EXTRA, READY, THANKS, format_brl
from app.modules.notifications import service as notifications
from app.modules.recurring import service as recurring
from app.modules.scheduling import service as scheduling
from app.modules.service_orders import repository as repo
from app.modules.service_orders import rules
from app.modules.service_orders.models import (
    CancelRequest,
    CancelStatus,
    ExtraStatus,
    ItemKind,
    OrderExtra,
    OrderStatus,
    Payment,
    PaymentMethod,
    PaymentStatus,
    ServiceOrder,
    ServiceOrderItem,
)
from app.modules.service_orders.schemas import (
    BoardOut,
    CancelRequestOut,
    CardLine,
    DamageOut,
    ExtraIn,
    ExtraOut,
    ItemIn,
    ItemOut,
    MediaOut,
    OrderCard,
    OrderCreate,
    OrderOut,
    PaymentOut,
    ReadyOut,
)
from app.modules.tenants.models import Tenant
from app.modules.tenants.rules import instagram_text


def _now() -> datetime:
    return datetime.now(UTC)


def _start_of_today(db: Session, tenant_id: uuid.UUID) -> datetime:
    """Meia-noite de hoje no fuso do lava-rápido."""
    tz = ZoneInfo(_tenant(db, tenant_id).timezone)
    return datetime.combine(datetime.now(tz).date(), time.min, tzinfo=tz)


def actor_name(ctx: Ctx, acting_employee_id: uuid.UUID | None) -> str:
    """No tablet, quem age é o funcionário escolhido; nos demais, o dono do login."""
    if acting_employee_id:
        employee = ctx.db.get(Employee, acting_employee_id)
        if employee is not None:
            return employee.name if ctx.is_staff else f"{employee.name} (tablet)"
    return ctx.me.name


# ---- Montagem das respostas ------------------------------------------------------------


def _items_by_order(
    db: Session, order_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[ServiceOrderItem]]:
    out: dict[uuid.UUID, list[ServiceOrderItem]] = {}
    for item in repo.items_of(db, order_ids):
        out.setdefault(item.order_id, []).append(item)
    return out


def cards(db: Session, orders: list[ServiceOrder]) -> list[OrderCard]:
    ids = [o.id for o in orders]
    items = _items_by_order(db, ids)
    pending = repo.pending_cancel_order_ids(db, ids)
    extras = repo.latest_extra_status(db, ids)
    return [
        OrderCard(
            id=o.id,
            version=o.version,
            number=o.number,
            plate=o.plate,
            vehicle_model=o.vehicle_model,
            vehicle_color=o.vehicle_color,
            customer_name=o.customer_name,
            customer_whatsapp=o.customer_whatsapp,
            employee_name=o.employee_name,
            status=o.status,
            payment_status=o.payment_status,
            total_cents=o.total_cents,
            services=[i.description for i in items.get(o.id, []) if i.kind == ItemKind.SERVICE],
            lines=[
                CardLine(description=i.description, quantity=i.quantity, total_cents=i.total_cents)
                for i in items.get(o.id, [])
            ],
            discount_cents=o.discount_cents,
            notes=o.notes,
            created_at=o.created_at,
            pickup_at=o.pickup_at,
            started_at=o.started_at,
            ready_at=o.ready_at,
            delivered_at=o.delivered_at,
            cancel_pending=o.id in pending,
            extra_status=extras.get(o.id),
        )
        for o in orders
    ]


def to_out(db: Session, order: ServiceOrder) -> OrderOut:
    card = cards(db, [order])[0]
    payment = repo.active_payment(db, order.id)
    return OrderOut(
        **card.model_dump(),
        customer_id=order.customer_id,
        vehicle_id=order.vehicle_id,
        vehicle_type_id=order.vehicle_type_id,
        subtotal_cents=order.subtotal_cents,
        discount_by=order.discount_by,
        belongings=order.belongings,
        key_tag=order.key_tag,
        retain_media=order.retain_media,
        paid_at=order.paid_at,
        cancelled_at=order.cancelled_at,
        cancel_reason=order.cancel_reason,
        deleted_at=order.deleted_at,
        items=[ItemOut.model_validate(i) for i in repo.items_of(db, [order.id])],
        payment=PaymentOut.model_validate(payment) if payment else None,
        media=[MediaOut.model_validate(m) for m in repo.media_of(db, order.id)],
        damage_points=[DamageOut.model_validate(d) for d in repo.damage_of(db, order.id)],
        extras=[ExtraOut.model_validate(e) for e in repo.extras_of(db, order.id)],
    )


def get_order(db: Session, order_id: uuid.UUID, *, lock: bool = False) -> ServiceOrder:
    order = repo.get_for_update(db, order_id) if lock else db.get(ServiceOrder, order_id)
    if order is None:
        raise NotFound("OS")
    return order


# ---- Itens e valores -------------------------------------------------------------------


def _build_items(
    db: Session, vehicle_type_id: uuid.UUID, items: list[ItemIn]
) -> list[ServiceOrderItem]:
    built: list[ServiceOrderItem] = []
    fees: list[bool] = []
    for item in items:
        if item.kind == ItemKind.SERVICE and item.service_id is None:
            # "Outros": sem serviço do catálogo, então não conta para clube nem fidelidade.
            assert item.description is not None and item.price_cents is not None
            fees.append(False)
            built.append(
                ServiceOrderItem(
                    kind=ItemKind.SERVICE,
                    description=item.description,
                    unit_price_cents=item.price_cents,
                    quantity=1,
                    total_cents=item.price_cents,
                )
            )
        elif item.kind == ItemKind.SERVICE:
            assert item.service_id is not None
            service = db.get(Service, item.service_id)
            if service is None or not service.active:
                raise DomainError("invalid_service", "Serviço indisponível.")
            price = db.scalar(
                select(ServicePrice.price_cents).where(
                    ServicePrice.service_id == service.id,
                    ServicePrice.vehicle_type_id == vehicle_type_id,
                )
            )
            if price is None:
                raise DomainError(
                    "service_not_offered",
                    f"{service.name} não é oferecido para este tipo de veículo.",
                )
            fees.append(service.is_fee)
            built.append(
                ServiceOrderItem(
                    kind=ItemKind.SERVICE,
                    service_id=service.id,
                    description=service.name,
                    unit_price_cents=price,
                    quantity=1,
                    total_cents=price,
                )
            )
        else:
            assert item.product_id is not None
            product = db.get(Product, item.product_id)
            if product is None or not product.active:
                raise DomainError("invalid_product", "Produto indisponível.")
            built.append(
                ServiceOrderItem(
                    kind=ItemKind.PRODUCT,
                    product_id=product.id,
                    description=product.name,
                    unit_price_cents=product.price_cents,
                    quantity=item.quantity,
                    total_cents=product.price_cents * item.quantity,
                )
            )
    rules.check_fee_has_service(fees)
    return built


def _apply_promotion(
    db: Session,
    tenant_id: uuid.UUID,
    order: ServiceOrder,
    items: list[ServiceOrderItem],
    when: datetime,
) -> None:
    """Desconto automático da promoção do horário (só sobre os serviços)."""
    services = sum(i.total_cents for i in items if i.kind == ItemKind.SERVICE)
    promo = recurring.promotion_discount(
        db, tenant_id, when, services, order.customer_id, order.vehicle_type_id
    )
    if promo is None:
        if order.discount_by and order.discount_by.startswith(recurring.PROMO_PREFIX):
            order.discount_cents, order.discount_by = 0, None
            order.total_cents = order.subtotal_cents
        return
    order.discount_by, order.discount_cents = promo
    order.total_cents = order.subtotal_cents - order.discount_cents


def _apply_totals(order: ServiceOrder, items: list[ServiceOrderItem]) -> None:
    order.subtotal_cents = rules.subtotal(
        [rules.Line(i.unit_price_cents, i.quantity) for i in items]
    )
    if order.discount_cents > order.subtotal_cents:
        order.discount_cents = order.subtotal_cents
    order.total_cents = order.subtotal_cents - order.discount_cents


# ---- Entrada ---------------------------------------------------------------------------


def create(ctx: Ctx, data: OrderCreate) -> ServiceOrder:
    db = ctx.db
    existing = repo.by_idempotency_key(db, data.idempotency_key)
    if existing is not None:
        return existing  # toque duplo ou reenvio: a mesma OS, nunca duas

    employee = db.get(Employee, data.employee_id)
    if employee is None or not employee.active:
        raise DomainError("invalid_employee", "Escolha quem vai atender.")
    rules.check_pickup(data.pickup_at, _now())
    new_customer_id: uuid.UUID | None = None

    if data.vehicle_id:
        vehicle = db.get(Vehicle, data.vehicle_id)
        if vehicle is None:
            raise NotFound("Veículo")
        if data.customer is not None and customers.is_walk_in(db, vehicle.customer_id):
            owner, is_new = customers.identify_walk_in(db, vehicle, data.customer)
            new_customer_id = owner.id if is_new else None
    else:
        assert data.vehicle is not None
        if data.walk_in:
            customer_id = customers.create_walk_in(db).id
        elif data.customer_id:
            if db.get(Customer, data.customer_id) is None:
                raise NotFound("Cliente")
            customer_id = data.customer_id
        else:
            assert data.customer is not None
            person, is_new = customers.find_or_create_customer(db, data.customer)
            customer_id = person.id
            new_customer_id = person.id if is_new else None
        vehicle = customers.create_vehicle(db, customer_id, data.vehicle)

    if customers_repo.open_order_for_vehicle(db, vehicle.id) is not None:
        raise Conflict("order_open", "Este carro já tem uma OS aberta.")

    customer = db.get(Customer, vehicle.customer_id)
    assert customer is not None
    items = _build_items(db, vehicle.vehicle_type_id, data.items)

    order = ServiceOrder(
        number=repo.next_number(db),
        idempotency_key=data.idempotency_key,
        customer_id=customer.id,
        vehicle_id=vehicle.id,
        vehicle_type_id=vehicle.vehicle_type_id,
        employee_id=employee.id,
        customer_name=customer.name,
        customer_whatsapp=customer.whatsapp,
        plate=vehicle.plate_display or vehicle.provisional_label,
        vehicle_model=vehicle.model,
        vehicle_color=vehicle.color,
        employee_name=employee.name,
        status=OrderStatus.QUEUED,
        payment_status=PaymentStatus.PENDING,
        discount_cents=0,
        notes=data.notes,
        belongings=data.belongings,
        key_tag=data.key_tag,
        pickup_at=data.pickup_at,
        created_by_user_id=ctx.me.user_id,
    )
    _apply_totals(order, items)
    # Promoção por horário: vale a hora do agendamento, ou a da entrada.
    when = scheduling.get(db, data.appointment_id).starts_at if data.appointment_id else _now()
    _apply_promotion(db, ctx.tenant_id, order, items, when)
    db.add(order)
    try:
        with db.begin_nested():
            db.flush()
    except IntegrityError:
        # Duas requisições com a mesma chave ao mesmo tempo: devolve a que entrou.
        found = repo.by_idempotency_key(db, data.idempotency_key)
        if found is None:
            raise
        return found
    for item in items:
        item.order_id = order.id
        db.add(item)
    db.flush()
    if data.appointment_id is not None:
        scheduling.arrive(db, data.appointment_id, order.id, employee.name)
    if data.referral_code and data.referral_code.strip():
        if new_customer_id is None:
            raise DomainError(
                "referral_first_visit", "O código de indicação vale só na primeira visita."
            )
        recurring.apply_referral(db, new_customer_id, data.referral_code, order.id)
    if new_customer_id is not None:
        _welcome_email(ctx, customer)
    return order


def _tenant(db: Session, tenant_id: uuid.UUID) -> Tenant:
    tenant = db.get(Tenant, tenant_id)
    assert tenant is not None
    return tenant


def _welcome_email(ctx: Ctx, customer: Customer) -> None:
    """Cliente novo recebe por e-mail o link pessoal (se o dono deixou ligado)."""
    if not customer.email:
        return
    tenant = _tenant(ctx.db, ctx.tenant_id)
    if not tenant.send_welcome_email:
        return
    url = portal.link_url(ctx.db, tenant, customer.id, ctx.base_url)
    notifications.email(
        ctx.db,
        customer.email,
        f"Bem-vindo ao {tenant.name}",
        f"Olá, {customer.name.split()[0]}!\n\n"
        f"Obrigado por escolher o {tenant.name}. Neste link você acompanha suas lavagens, "
        f"vê as fotos da inspeção do seu carro e atualiza seus dados quando quiser:\n\n"
        f"{url}\n\n"
        "Guarde este e-mail. O link é pessoal: não compartilhe.\n",
    )


def update_items(
    ctx: Ctx, order_id: uuid.UUID, version: int, items_in: list[ItemIn]
) -> ServiceOrder:
    order = get_order(ctx.db, order_id, lock=True)
    rules.check_version(order.version, version)
    rules.check_editable(order.status)
    items = _build_items(ctx.db, order.vehicle_type_id, items_in)
    ctx.db.execute(delete(ServiceOrderItem).where(ServiceOrderItem.order_id == order.id))
    for item in items:
        item.order_id = order.id
        ctx.db.add(item)
    _apply_totals(order, items)
    if order.discount_by and order.discount_by.startswith(recurring.PROMO_PREFIX):
        _apply_promotion(ctx.db, ctx.tenant_id, order, items, order.created_at)
    ctx.db.flush()
    return order


def set_pickup(
    ctx: Ctx, order_id: uuid.UUID, version: int, pickup_at: datetime | None
) -> ServiceOrder:
    """O cliente mudou a hora de vir buscar (ou não combinou mais nenhuma)."""
    order = get_order(ctx.db, order_id, lock=True)
    rules.check_version(order.version, version)
    rules.check_editable(order.status)
    rules.check_pickup(pickup_at, _now())
    order.pickup_at = pickup_at
    ctx.db.flush()
    return order


def use_referral_reward(
    ctx: Ctx, order_id: uuid.UUID, version: int, reward_id: uuid.UUID
) -> ServiceOrder:
    """Desconto de indicação entra somado ao desconto que a OS já tem."""
    order = get_order(ctx.db, order_id, lock=True)
    rules.check_version(order.version, version)
    rules.check_editable(order.status)
    amount = recurring.use_reward(ctx.db, order, reward_id)
    order.discount_cents += amount
    order.discount_by = f"{order.discount_by} + Indicação" if order.discount_by else "Indicação"
    order.total_cents = order.subtotal_cents - order.discount_cents
    record(
        ctx.db,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
        action="order.referral_reward",
        entity="service_order",
        entity_id=order.id,
        number=order.number,
        amount_cents=amount,
    )
    ctx.db.flush()
    return order


def set_discount(
    ctx: Ctx, order_id: uuid.UUID, version: int, discount: int, actor: str
) -> ServiceOrder:
    order = get_order(ctx.db, order_id, lock=True)
    rules.check_version(order.version, version)
    rules.check_editable(order.status)
    rules.check_discount(discount, order.subtotal_cents)
    previous = order.discount_cents
    order.discount_cents = discount
    order.discount_by = actor if discount else None
    order.total_cents = order.subtotal_cents - discount
    record(
        ctx.db,
        actor=actor,
        user_id=ctx.me.user_id,
        action="order.discount",
        entity="service_order",
        entity_id=order.id,
        number=order.number,
        before_cents=previous,
        after_cents=discount,
    )
    ctx.db.flush()
    return order


# ---- Pronto ----------------------------------------------------------------------------


def _first_name(order: ServiceOrder) -> str:
    return order.customer_name.split()[0]


def _personal_link(db: Session, order: ServiceOrder, tenant: Tenant, base: str) -> str | None:
    """Cliente avulso não tem link pessoal: a linha do link sai da mensagem."""
    if customers.is_walk_in(db, order.customer_id):
        return None
    return portal.link_url(db, tenant, order.customer_id, base)


def ready_message(db: Session, order: ServiceOrder, base: str) -> tuple[str, str]:
    tenant = _tenant(db, order.tenant_id)
    return messaging.whatsapp_message(
        db,
        READY,
        order.customer_whatsapp,
        {
            "nome": _first_name(order),
            "modelo": order.vehicle_model,
            "placa": order.plate,
            "lava-rápido": tenant.name,
            "valor": format_brl(order.total_cents) if order.total_cents else None,
            "link": _personal_link(db, order, tenant, base),
        },
    )


def thanks_message(db: Session, order: ServiceOrder, base: str) -> tuple[str, str]:
    """Agradecimento depois do pagamento, com o link de avaliação do Google."""
    if order.status != OrderStatus.DELIVERED:
        raise Conflict("invalid_transition", "O agradecimento é enviado depois da retirada.")
    tenant = _tenant(db, order.tenant_id)
    return messaging.whatsapp_message(
        db,
        THANKS,
        order.customer_whatsapp,
        {
            "nome": _first_name(order),
            "modelo": order.vehicle_model,
            "lava-rápido": tenant.name,
            "avaliação": tenant.google_review_url,
            "instagram": instagram_text(tenant.instagram),
            "link": _personal_link(db, order, tenant, base),
        },
    )


def start(ctx: Ctx, order_id: uuid.UUID, version: int) -> ServiceOrder:
    """Tira o carro da fila: começou a lavar."""
    order = get_order(ctx.db, order_id, lock=True)
    rules.check_version(order.version, version)
    rules.check_can_start(order.status)
    order.status = OrderStatus.IN_PROGRESS
    order.started_at = _now()
    ctx.db.flush()
    return order


def undo_start(ctx: Ctx, order_id: uuid.UUID, version: int) -> ServiceOrder:
    order = get_order(ctx.db, order_id, lock=True)
    rules.check_version(order.version, version)
    rules.check_can_undo_start(order.status)
    order.status = OrderStatus.QUEUED
    order.started_at = None
    ctx.db.flush()
    return order


def mark_ready(ctx: Ctx, order_id: uuid.UUID, version: int) -> ReadyOut:
    order = get_order(ctx.db, order_id, lock=True)
    rules.check_version(order.version, version)
    rules.check_can_mark_ready(order.status)
    now = _now()
    order.status = OrderStatus.READY
    order.started_at = order.started_at or now
    order.ready_at = now
    ctx.db.flush()
    text, url = ready_message(ctx.db, order, ctx.base_url)
    return ReadyOut(order=to_out(ctx.db, order), whatsapp_url=url, message=text)


def undo_ready(ctx: Ctx, order_id: uuid.UUID, version: int) -> ServiceOrder:
    order = get_order(ctx.db, order_id, lock=True)
    rules.check_version(order.version, version)
    rules.check_can_undo_ready(order.status)
    order.status = OrderStatus.IN_PROGRESS
    order.ready_at = None
    ctx.db.flush()
    return order


# ---- Pago, a receber e correções -------------------------------------------------------


def pay(
    ctx: Ctx,
    order_id: uuid.UUID,
    version: int,
    key: str,
    method: str,
    actor: str,
    benefit_id: uuid.UUID | None = None,
) -> ServiceOrder:
    db = ctx.db
    if repo.payment_by_key(db, key) is not None:
        return get_order(db, order_id)  # mesmo toque reenviado
    order = get_order(db, order_id, lock=True)
    rules.check_version(order.version, version)
    rules.check_can_pay(order.status, order.payment_status)
    now = _now()
    order.status = OrderStatus.DELIVERED
    order.delivered_at = now
    if method == "later":
        order.payment_status = PaymentStatus.RECEIVABLE
        record(
            db,
            actor=actor,
            user_id=ctx.me.user_id,
            action="order.pay_later",
            entity="service_order",
            entity_id=order.id,
            number=order.number,
            total_cents=order.total_cents,
            idempotency_key=key,
        )
    else:
        pm = PaymentMethod(method)
        rules.check_payment_method(pm, order.total_cents)
        zero = pm in rules.ZERO_METHODS
        # Lavagem coberta (assinatura, pacote, fidelidade): entra com valor zero.
        links = recurring.cover(db, order, pm, benefit_id) if zero else {}
        db.add(
            Payment(
                order_id=order.id,
                idempotency_key=key,
                method=pm,
                amount_cents=0 if zero else order.total_cents,
                recorded_by=actor,
                **links,
            )
        )
        order.payment_status = PaymentStatus.PAID
        order.paid_at = now
        db.flush()
        recurring.on_paid(db, order, pm.value if zero else None)
    db.flush()
    return order


def undo_pay(ctx: Ctx, order_id: uuid.UUID, version: int, actor: str) -> ServiceOrder:
    """Desfazer logo após marcar pago (tablet: até 2 minutos; dono e atendente: correção)."""
    db = ctx.db
    order = get_order(db, order_id, lock=True)
    rules.check_version(order.version, version)
    if order.status != OrderStatus.DELIVERED:
        raise Conflict("invalid_transition", "Esta OS não foi finalizada.")
    assert order.delivered_at is not None
    if (
        not ctx.is_staff
        and (_now() - order.delivered_at).total_seconds() > rules.UNDO_WINDOW_SECONDS
    ):
        raise Conflict(
            "undo_expired", "O tempo para desfazer acabou. Peça ao dono ou ao atendente."
        )
    payment = repo.active_payment(db, order.id)
    if payment is not None:
        payment.voided_at = _now()
        payment.voided_by = actor
    recurring.on_payment_voided(db, order)
    record(
        db,
        actor=actor,
        user_id=ctx.me.user_id,
        action="order.undo_payment",
        entity="service_order",
        entity_id=order.id,
        number=order.number,
        previous=order.payment_status.value,
        method=payment.method.value if payment else None,
    )
    order.status = OrderStatus.READY
    order.payment_status = PaymentStatus.PENDING
    order.delivered_at = None
    order.paid_at = None
    db.flush()
    return order


def settle(ctx: Ctx, order_id: uuid.UUID, key: str, method: str) -> ServiceOrder:
    """Recebe uma OS que estava em A receber."""
    db = ctx.db
    if repo.payment_by_key(db, key) is not None:
        return get_order(db, order_id)
    order = get_order(db, order_id, lock=True)
    rules.check_can_settle(order.status, order.payment_status)
    pm = PaymentMethod(method)
    if pm in rules.ZERO_METHODS:
        raise DomainError("invalid_method", "Receba com dinheiro, Pix ou cartão.")
    rules.check_payment_method(pm, order.total_cents)
    db.add(
        Payment(
            order_id=order.id,
            idempotency_key=key,
            method=pm,
            amount_cents=order.total_cents,
            recorded_by=ctx.me.name,
        )
    )
    order.payment_status = PaymentStatus.PAID
    order.paid_at = _now()
    db.flush()
    recurring.on_paid(db, order, None)
    record(
        db,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
        action="order.settle",
        entity="service_order",
        entity_id=order.id,
        number=order.number,
        method=pm.value,
    )
    db.flush()
    return order


# ---- Cancelamento ----------------------------------------------------------------------


def request_cancel(ctx: Ctx, order_id: uuid.UUID, reason: str, actor: str) -> CancelRequest:
    order = get_order(ctx.db, order_id, lock=True)
    rules.check_can_cancel(order.status)
    if repo.pending_cancel_for(ctx.db, order.id) is not None:
        raise Conflict("cancel_pending", "Já existe um pedido de cancelamento para esta OS.")
    req = CancelRequest(order_id=order.id, reason=reason.strip(), requested_by=actor)
    ctx.db.add(req)
    record(
        ctx.db,
        actor=actor,
        user_id=ctx.me.user_id,
        action="order.cancel_request",
        entity="service_order",
        entity_id=order.id,
        number=order.number,
        reason=reason,
    )
    notifications.notify(
        ctx.db,
        STAFF_ROLES,
        "Pedido de cancelamento",
        f"OS {order.number} · {order.plate or order.vehicle_model}: {reason.strip()}",
        "/painel",
    )
    ctx.db.flush()
    return req


def cancel(ctx: Ctx, order_id: uuid.UUID, reason: str) -> ServiceOrder:
    order = get_order(ctx.db, order_id, lock=True)
    rules.check_can_cancel(order.status)
    order.status = OrderStatus.CANCELLED
    order.cancelled_at = _now()
    order.cancel_reason = reason.strip()
    recurring.release_rewards(ctx.db, order.id)
    pending = repo.pending_cancel_for(ctx.db, order.id)
    if pending is not None:
        pending.status = CancelStatus.APPROVED
        pending.decided_by = ctx.me.name
        pending.decided_at = _now()
    record(
        ctx.db,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
        action="order.cancel",
        entity="service_order",
        entity_id=order.id,
        number=order.number,
        reason=reason,
        total_cents=order.total_cents,
    )
    ctx.db.flush()
    return order


def delete_order(ctx: Ctx, order_id: uuid.UUID, version: int) -> ServiceOrder:
    """Dono exclui a OS em qualquer situação. Nada some do banco: o pagamento é anulado, a
    lavagem volta para a assinatura ou o pacote, o carimbo ganho sai, os carimbos e o desconto
    de indicação usados voltam para o cliente, e a OS sai das listas e dos números."""
    db = ctx.db
    order = get_order(db, order_id, lock=True)
    rules.check_version(order.version, version)
    rules.check_can_delete(order.deleted_at)
    now = _now()
    payment = repo.active_payment(db, order.id)
    if payment is not None:
        payment.voided_at = now
        payment.voided_by = ctx.me.name
    recurring.on_payment_voided(db, order)
    recurring.release_rewards(db, order.id)
    pending = repo.pending_cancel_for(db, order.id)
    if pending is not None:
        pending.status = CancelStatus.APPROVED
        pending.decided_by = ctx.me.name
        pending.decided_at = now
    record(
        db,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
        action="order.delete",
        entity="service_order",
        entity_id=order.id,
        number=order.number,
        previous_status=order.status.value,
        previous_payment=order.payment_status.value,
        method=payment.method.value if payment else None,
        total_cents=order.total_cents,
    )
    if order.status != OrderStatus.CANCELLED:
        order.status = OrderStatus.CANCELLED
        order.cancelled_at = now
        order.cancel_reason = "Excluída pelo dono"
    order.deleted_at = now
    order.deleted_by = ctx.me.name
    db.flush()
    return order


def decide_cancel(ctx: Ctx, request_id: uuid.UUID, approve: bool) -> CancelRequest:
    req = ctx.db.get(CancelRequest, request_id)
    if req is None:
        raise NotFound("Pedido de cancelamento")
    if req.status != CancelStatus.PENDING:
        raise Conflict("already_decided", "Este pedido já foi respondido.")
    if approve:
        cancel(ctx, req.order_id, f"{req.reason} (pedido por {req.requested_by})")
    else:
        req.status = CancelStatus.REJECTED
        req.decided_by = ctx.me.name
        req.decided_at = _now()
        record(
            ctx.db,
            actor=ctx.me.name,
            user_id=ctx.me.user_id,
            action="order.cancel_rejected",
            entity="service_order",
            entity_id=req.order_id,
        )
    ctx.db.flush()
    return req


def cancel_request_out(req: CancelRequest, order: ServiceOrder) -> CancelRequestOut:
    return CancelRequestOut(
        id=req.id,
        order_id=order.id,
        order_number=order.number,
        plate=order.plate,
        vehicle_model=order.vehicle_model,
        total_cents=order.total_cents,
        reason=req.reason,
        requested_by=req.requested_by,
        status=req.status,
        created_at=req.created_at,
    )


def board(db: Session, tenant_id: uuid.UUID) -> BoardOut:
    orders = repo.open_orders(db)
    all_cards = cards(db, orders)
    return BoardOut(
        queued=[c for c in all_cards if c.status == OrderStatus.QUEUED],
        in_progress=[c for c in all_cards if c.status == OrderStatus.IN_PROGRESS],
        ready=[c for c in all_cards if c.status == OrderStatus.READY],
        delivered=cards(db, repo.delivered_since(db, _start_of_today(db, tenant_id))),
    )


# ---- Serviço extra ---------------------------------------------------------------------


def _extra_message(
    db: Session, order: ServiceOrder, extra: OrderExtra, base: str
) -> tuple[str, str]:
    tenant = _tenant(db, order.tenant_id)
    return messaging.whatsapp_message(
        db,
        EXTRA,
        order.customer_whatsapp,
        {
            "nome": _first_name(order),
            "modelo": order.vehicle_model,
            "placa": order.plate,
            "serviço": extra.description,
            "valor": format_brl(extra.price_cents),
            "observação": extra.note,
            "link": _personal_link(db, order, tenant, base),
        },
    )


def _audit_name(extra: OrderExtra) -> str:
    """O texto digitado em "Outros" pode citar a pessoa: não vai para a auditoria."""
    return extra.description if extra.service_id else "Outros"


def propose_extra(
    ctx: Ctx, order_id: uuid.UUID, data: ExtraIn
) -> tuple[ServiceOrder, OrderExtra, str, str]:
    db = ctx.db
    order = get_order(db, order_id, lock=True)
    rules.check_editable(order.status)
    wanted = ItemIn(
        kind=ItemKind.SERVICE,
        service_id=data.service_id,
        description=data.description,
        price_cents=data.price_cents,
    )
    item = _build_items(db, order.vehicle_type_id, [wanted])[0]
    if data.service_id is not None:
        on_order = {i.service_id for i in repo.items_of(db, [order.id])}
        rules.check_extra_service_new(data.service_id in on_order)
        if repo.pending_extra_for_service(db, order.id, data.service_id) is not None:
            raise Conflict("extra_pending", "Este serviço já foi enviado e aguarda o cliente.")
    if data.media_id is not None:
        media = repo.media_by_id(db, data.media_id)
        if media is None or media.order_id != order.id or media.deleted_at is not None:
            raise NotFound("Foto")
    actor = actor_name(ctx, data.acting_employee_id)
    extra = OrderExtra(
        order_id=order.id,
        service_id=data.service_id,
        description=item.description,
        price_cents=item.unit_price_cents,
        note=(data.note or "").strip() or None,
        media_id=data.media_id,
        status=ExtraStatus.PENDING,
        proposed_by=actor,
    )
    db.add(extra)
    db.flush()
    record(
        db,
        actor=actor,
        user_id=ctx.me.user_id,
        action="order.extra_proposed",
        entity="service_order",
        entity_id=order.id,
        number=order.number,
        service=_audit_name(extra),
        price_cents=extra.price_cents,
    )
    text, url = _extra_message(db, order, extra, ctx.base_url)
    return order, extra, text, url


def extra_message(ctx: Ctx, extra_id: uuid.UUID) -> tuple[str, str]:
    extra = _get_extra(ctx.db, extra_id)
    if extra.status != ExtraStatus.PENDING:
        raise Conflict("already_decided", "Este serviço já foi respondido.")
    return _extra_message(ctx.db, get_order(ctx.db, extra.order_id), extra, ctx.base_url)


def _get_extra(db: Session, extra_id: uuid.UUID) -> OrderExtra:
    extra = repo.extra_by_id(db, extra_id)
    if extra is None:
        raise NotFound("Serviço extra")
    return extra


def decide_extra(
    db: Session,
    extra_id: uuid.UUID,
    approve: bool,
    actor: str,
    *,
    user_id: uuid.UUID | None = None,
    customer_id: uuid.UUID | None = None,
) -> ServiceOrder:
    """Aprovação ou recusa. Pelo link (customer_id) ou registrada no tablet/painel."""
    extra = _get_extra(db, extra_id)
    order = get_order(db, extra.order_id, lock=True)
    if customer_id is not None and order.customer_id != customer_id:
        raise NotFound("Serviço extra")
    rules.check_extra_pending(extra.status)
    rules.check_extra_order_open(order.status)
    extra.status = ExtraStatus.APPROVED if approve else ExtraStatus.DECLINED
    extra.decided_by = actor
    extra.decided_at = _now()
    if approve:
        item = ServiceOrderItem(
            order_id=order.id,
            kind=ItemKind.SERVICE,
            service_id=extra.service_id,
            description=extra.description,
            unit_price_cents=extra.price_cents,
            quantity=1,
            total_cents=extra.price_cents,
        )
        db.add(item)
        db.flush()
        _apply_totals(order, repo.items_of(db, [order.id]))
    record(
        db,
        actor=actor,
        user_id=user_id,
        action="order.extra_approved" if approve else "order.extra_declined",
        entity="service_order",
        entity_id=order.id,
        number=order.number,
        service=_audit_name(extra),
        price_cents=extra.price_cents,
    )
    if customer_id is not None:
        notifications.notify(
            db,
            OPERATION_ROLES,
            "Cliente aprovou o serviço extra" if approve else "Cliente recusou o serviço extra",
            f"OS {order.number} · {order.plate or order.vehicle_model}: {extra.description}",
            f"/os/{order.id}",
        )
    db.flush()
    return order


def withdraw_extra(ctx: Ctx, extra_id: uuid.UUID, actor: str) -> ServiceOrder:
    extra = _get_extra(ctx.db, extra_id)
    rules.check_extra_pending(extra.status)
    extra.status = ExtraStatus.WITHDRAWN
    extra.decided_by = actor
    extra.decided_at = _now()
    ctx.db.flush()
    return get_order(ctx.db, extra.order_id)
