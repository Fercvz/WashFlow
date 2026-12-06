"""Criação de um lava-rápido com tudo o que ele precisa para começar."""

import re
import unicodedata

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import set_tenant
from app.core.errors import Conflict
from app.core.security import hash_password
from app.modules.auth.models import Role, User
from app.modules.catalog.models import VehicleType
from app.modules.messaging.models import MessageTemplate
from app.modules.messaging.rules import DEFAULT_TEMPLATES
from app.modules.service_orders.models import OrderCounter
from app.modules.tenants.models import Tenant

DEFAULT_VEHICLE_TYPES = [
    "Moto",
    "Pequeno (hatch)",
    "Médio (sedã)",
    "Grande (SUV/caminhonete)",
    "Extra (van)",
]


def slugify(name: str) -> str:
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", ascii_name.lower()).strip("-")[:60]


def create_tenant(
    db: Session, *, name: str, owner_name: str, owner_email: str, owner_password: str
) -> Tenant:
    slug = slugify(name)
    if db.scalar(select(Tenant.id).where(Tenant.slug == slug)):
        raise Conflict("slug_taken", "Já existe um lava-rápido com este nome.")
    tenant = Tenant(name=name, slug=slug)
    db.add(tenant)
    db.flush()
    db.add(
        User(
            tenant_id=tenant.id,
            name=owner_name,
            email=owner_email.lower(),
            password_hash=hash_password(owner_password),
            role=Role.OWNER,
        )
    )
    set_tenant(db, tenant.id)
    db.add(OrderCounter(tenant_id=tenant.id, last_number=0))
    for i, type_name in enumerate(DEFAULT_VEHICLE_TYPES):
        db.add(VehicleType(name=type_name, sort_order=i))
    for key, body in DEFAULT_TEMPLATES.items():
        db.add(MessageTemplate(key=key, body=body))
    db.flush()
    return tenant


def by_slug(db: Session, slug: str) -> Tenant | None:
    return db.scalar(select(Tenant).where(Tenant.slug == slug))
