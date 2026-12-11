"""Consultas do catálogo usadas por outros módulos (agendamento, planos, promoções)."""

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.catalog.models import Service, ServicePrice, VehicleType


def active_vehicle_types(db: Session) -> list[VehicleType]:
    return list(
        db.scalars(
            select(VehicleType)
            .where(VehicleType.active.is_(True))
            .order_by(VehicleType.sort_order, VehicleType.name)
        )
    )


def active_services(db: Session) -> list[Service]:
    return list(
        db.scalars(
            select(Service)
            .where(Service.active.is_(True))
            .order_by(Service.sort_order, Service.name)
        )
    )


def prices_by_service(db: Session) -> dict[uuid.UUID, dict[uuid.UUID, int]]:
    out: dict[uuid.UUID, dict[uuid.UUID, int]] = {}
    for p in db.scalars(select(ServicePrice)):
        out.setdefault(p.service_id, {})[p.vehicle_type_id] = p.price_cents
    return out


def price_of(db: Session, service_id: uuid.UUID, vehicle_type_id: uuid.UUID) -> int | None:
    return db.scalar(
        select(ServicePrice.price_cents).where(
            ServicePrice.service_id == service_id, ServicePrice.vehicle_type_id == vehicle_type_id
        )
    )


def get_service(db: Session, service_id: uuid.UUID) -> Service | None:
    return db.get(Service, service_id)


def get_vehicle_type(db: Session, type_id: uuid.UUID) -> VehicleType | None:
    return db.get(VehicleType, type_id)
