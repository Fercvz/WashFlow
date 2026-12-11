"""Dados iniciais opcionais de um lava-rápido novo: serviços comuns com preço por tipo de
veículo e horário de funcionamento. O dono ajusta tudo depois em Ajustes."""

from datetime import time

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.catalog.models import Product, Service, ServicePrice, VehicleType
from app.modules.scheduling.models import BusinessHours, SchedulingSettings

# (nome, categoria, minutos, preços em reais por tipo: moto, pequeno, médio, grande, extra)
STARTER_SERVICES: list[tuple[str, str, int, list[int | None]]] = [
    ("Lavagem simples", "Lavagem", 30, [25, 40, 45, 55, 70]),
    ("Lavagem completa", "Lavagem", 60, [40, 70, 80, 95, 120]),
    ("Higienização interna", "Interno", 180, [None, 180, 200, 240, 300]),
    ("Enceramento", "Acabamento", 60, [30, 60, 70, 85, 110]),
    ("Polimento", "Acabamento", 240, [None, 350, 400, 480, 600]),
    ("Lavagem de motor", "Lavagem", 30, [None, 50, 55, 65, 80]),
]
STARTER_PRODUCTS = [("Aromatizante", 1500), ("Pretinho para pneu", 1000), ("Água mineral", 400)]


def add_starter_catalog(db: Session) -> list[tuple[Service, list[int | None]]]:
    """Precisa do lava-rápido já gravado na transação (set_tenant)."""
    types = list(db.scalars(select(VehicleType).order_by(VehicleType.sort_order)))
    out = []
    for i, (name, cat, minutes, prices) in enumerate(STARTER_SERVICES):
        s = Service(name=name, category=cat, estimated_minutes=minutes, sort_order=i)
        db.add(s)
        db.flush()
        out.append((s, prices))
        for vtype, price in zip(types, prices, strict=True):
            if price is not None:
                db.add(
                    ServicePrice(service_id=s.id, vehicle_type_id=vtype.id, price_cents=price * 100)
                )
    db.add_all([Product(name=n, price_cents=p) for n, p in STARTER_PRODUCTS])
    db.flush()
    return out


def add_starter_hours(db: Session, online: bool) -> None:
    """Segunda a sexta 8h às 18h com almoço; sábado 8h às 13h. Mantém as regras de agenda que
    já existirem."""
    if db.scalar(select(SchedulingSettings.tenant_id).limit(1)) is None:
        db.add(
            SchedulingSettings(
                online_enabled=online,
                cars_per_slot=2,
                slot_minutes=30,
                min_notice_hours=2,
                cancel_hours=2,
            )
        )
    for weekday in range(6):
        db.add(
            BusinessHours(
                weekday=weekday,
                opens=time(8),
                closes=time(18) if weekday < 5 else time(13),
                break_start=time(12) if weekday < 5 else None,
                break_end=time(13) if weekday < 5 else None,
            )
        )
    db.flush()
