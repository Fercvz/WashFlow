"""Link pessoal do cliente: criar, renovar, abrir e montar a página dele."""

import uuid
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core.audit import record
from app.core.config import get_settings
from app.core.errors import NotFound
from app.modules.customer_portal import repository as repo
from app.modules.customer_portal import rules
from app.modules.customer_portal.models import CustomerLink
from app.modules.customer_portal.schemas import (
    PortalExtra,
    PortalMedia,
    PortalOrder,
    PortalOut,
    PortalProfile,
    PortalProfileIn,
    PortalShop,
    PortalVehicle,
)
from app.modules.customers import repository as customers_repo
from app.modules.customers import rules as customer_rules
from app.modules.customers.models import Customer
from app.modules.recurring import service as recurring
from app.modules.recurring.rules import referral_value
from app.modules.service_orders import repository as orders_repo
from app.modules.service_orders.models import ItemKind, OrderStatus, PaymentStatus
from app.modules.service_orders.schemas import DamageOut
from app.modules.tenants.models import Tenant


def _token(link: CustomerLink) -> str:
    return rules.link_token(get_settings().secret_key, link.id)


def ensure_link(db: Session, customer_id: uuid.UUID) -> CustomerLink:
    link = repo.active_link(db, customer_id)
    if link is None:
        customer = db.get(Customer, customer_id)
        if customer is not None and (customer.is_deleted_bucket or customer.is_walk_in):
            raise NotFound("Link do cliente")
        link = CustomerLink(id=uuid.uuid4(), customer_id=customer_id)
        link.token_hash = rules.token_hash(_token(link))
        db.add(link)
        db.flush()
    return link


def link_url(db: Session, tenant: Tenant, customer_id: uuid.UUID, base: str) -> str:
    """Endereço da página do cliente (cria o link na primeira vez)."""
    return rules.link_url(base, tenant.slug, _token(ensure_link(db, customer_id)))


def renew_link(db: Session, customer_id: uuid.UUID, actor: str, user_id: uuid.UUID) -> CustomerLink:
    """O link antigo para de funcionar na hora (ex.: o cliente encaminhou para outra pessoa)."""
    old = repo.active_link(db, customer_id)
    if old is not None:
        old.revoked_at = datetime.now(UTC)
        old.revoked_by = actor
        db.flush()
    record(
        db,
        actor=actor,
        user_id=user_id,
        action="customer_link.renew",
        entity="customer",
        entity_id=customer_id,
    )
    return ensure_link(db, customer_id)


def open_link(db: Session, tenant: Tenant, token: str) -> tuple[Customer, CustomerLink]:
    """Abre o link do cliente. Quem chama já gravou o lava-rápido na transação."""
    if not rules.looks_like_token(token):
        raise NotFound("Link")
    link = repo.link_by_hash(db, rules.token_hash(token))
    if link is None or link.revoked_at is not None:
        raise NotFound("Link")
    customer = db.get(Customer, link.customer_id)
    if customer is None:
        raise NotFound("Link")
    return customer, link


def view(db: Session, tenant: Tenant, customer: Customer) -> PortalOut:
    orders = [
        o for o in customers_repo.orders_of(db, customer.id) if o.status != OrderStatus.CANCELLED
    ]
    items = orders_repo.items_of(db, [o.id for o in orders])
    services: dict[uuid.UUID, list[str]] = {}
    for item in items:
        if item.kind == ItemKind.SERVICE:
            services.setdefault(item.order_id, []).append(item.description)
    portal_orders = [
        PortalOrder(
            id=o.id,
            number=o.number,
            created_at=o.created_at,
            delivered_at=o.delivered_at,
            status=o.status,
            payment_status=o.payment_status,
            plate=o.plate,
            vehicle_model=o.vehicle_model,
            services=services.get(o.id, []),
            total_cents=o.total_cents,
            media=[
                PortalMedia(id=m.id, kind=m.kind.value, angle=m.angle)
                for m in orders_repo.media_of(db, o.id)
            ],
            damage_points=[DamageOut.model_validate(d) for d in orders_repo.damage_of(db, o.id)],
        )
        for o in orders
    ]
    delivered = [o for o in orders if o.status == OrderStatus.DELIVERED]
    card = recurring.loyalty_card(db, customer.id)
    settings = recurring.loyalty_of(db)
    referral = referral_value(settings.referral_enabled, settings.referral_discount_cents)
    return PortalOut(
        shop=PortalShop(
            name=tenant.name,
            whatsapp=tenant.whatsapp,
            address=tenant.address,
            google_review_url=tenant.google_review_url,
            instagram=tenant.instagram,
        ),
        profile=PortalProfile(
            name=customer.name,
            whatsapp=customer.whatsapp,
            email=customer.email,
            birth_date=customer.birth_date,
            accepts_marketing=customer.accepts_marketing,
            cpf_masked=rules.mask_cpf(customer.cpf),
        ),
        vehicles=[
            PortalVehicle(
                plate=v.plate_display or v.provisional_label, model=v.model, color=v.color
            )
            for v in customers_repo.vehicles_of(db, [customer.id])
        ],
        pending_extras=[
            PortalExtra(
                id=e.id,
                order_number=o.number,
                plate=o.plate,
                vehicle_model=o.vehicle_model,
                description=e.description,
                price_cents=e.price_cents,
                note=e.note,
                media_id=e.media_id,
                status=e.status,
                created_at=e.created_at,
            )
            for e, o in orders_repo.pending_extras_of_customer(db, customer.id)
        ],
        orders=portal_orders,
        washes=len(delivered),
        spent_cents=sum(o.total_cents for o in delivered if o.payment_status == PaymentStatus.PAID),
        loyalty=card if card.enabled else None,
        referral_code=recurring.referral_code(db, customer.id) if referral > 0 else None,
        referral_discount_cents=referral,
    )


def update_profile(db: Session, customer: Customer, data: PortalProfileIn) -> None:
    """O cliente corrige os próprios dados (o CPF só o lava-rápido muda)."""
    customer.name = customer_rules.normalize_name(data.name)
    customer.whatsapp = customer_rules.normalize_whatsapp(data.whatsapp)
    customer.email = (data.email or "").lower()
    customer.birth_date = data.birth_date
    customer.accepts_marketing = data.accepts_marketing
    record(
        db,
        actor="Cliente (link pessoal)",
        action="customer.self_update",
        entity="customer",
        entity_id=customer.id,
    )
    db.flush()


def media_of_customer(db: Session, customer: Customer, media_id: uuid.UUID) -> tuple[str, str]:
    """Arquivo de uma OS do próprio cliente: (chave no armazenamento, tipo)."""
    media = orders_repo.media_by_id(db, media_id)
    if media is None or media.deleted_at is not None:
        raise NotFound("Arquivo")
    order = orders_repo.order_by_id(db, media.order_id)
    if order is None or order.customer_id != customer.id:
        raise NotFound("Arquivo")
    return media.storage_key, media.content_type
