"""Dados iniciais opcionais de um lava-rápido novo: serviços comuns com preço por tipo de
veículo e horário de funcionamento. O dono ajusta tudo depois em Ajustes."""

from datetime import time

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.catalog.models import Product, Service, ServicePrice, VehicleType
from app.modules.scheduling.models import BusinessHours, SchedulingSettings

# (nome, categoria, minutos, preço em reais, serve para moto, descrição para o cliente).
# O mesmo preço vale para todos os tipos de veículo; o dono ajusta por tipo em Ajustes.
_SERVICES: list[tuple[str, str, int, int, bool, str]] = [
    (
        "Lavagem simples",
        "Lavagem",
        30,
        30,
        True,
        "Limpeza externa da carroceria, enxágue, shampoo automotivo e secagem.",
    ),
    (
        "Lavagem completa",
        "Lavagem",
        60,
        60,
        True,
        "Lavagem externa, aspiração interna, limpeza do painel, portas e vidros.",
    ),
    (
        "Lavagem premium",
        "Lavagem",
        90,
        90,
        True,
        "Lavagem completa com acabamento detalhado: rodas, caixas de roda, pretinho nos pneus "
        "e cera rápida para brilho.",
    ),
    (
        "Lavagem de motor",
        "Lavagem",
        30,
        50,
        False,
        "Limpeza externa do compartimento do motor, com produtos e técnicas apropriadas.",
    ),
    (
        "Higienização de bancos",
        "Higienização",
        120,
        150,
        False,
        "Limpeza profunda dos bancos de tecido ou couro.",
    ),
    (
        "Higienização interna completa",
        "Higienização",
        180,
        250,
        False,
        "Tratamento detalhado de bancos, carpetes, painéis e demais superfícies.",
    ),
    (
        "Enceramento",
        "Estética automotiva",
        60,
        50,
        True,
        "Aplicação de cera para brilho e proteção superficial.",
    ),
    (
        "Polimento",
        "Estética automotiva",
        240,
        300,
        True,
        "Correção de imperfeições superficiais e recuperação do brilho da pintura.",
    ),
    (
        "Cristalização de vidros",
        "Estética automotiva",
        60,
        100,
        False,
        "Aplicação de repelente de água nos vidros.",
    ),
    (
        "Vitrificação",
        "Estética automotiva",
        480,
        500,
        True,
        "Camada de proteção de longa duração sobre a pintura: mais brilho, mais facilidade "
        "para limpar e proteção contra sol e sujeira.",
    ),
]

# (nome, categoria, minutos, preços em reais por tipo: moto, pequeno, médio, grande, extra)
STARTER_SERVICES: list[tuple[str, str, int, list[int | None]]] = [
    (name, cat, minutes, [price if moto else None, price, price, price, price])
    for name, cat, minutes, price, moto, _ in _SERVICES
]
DESCRIPTIONS: dict[str, str] = {name: desc for name, *_, desc in _SERVICES}
STARTER_PRODUCTS = [("Aromatizante", 1500), ("Pretinho para pneu", 1000), ("Água mineral", 400)]


def add_starter_catalog(db: Session) -> list[tuple[Service, list[int | None]]]:
    """Precisa do lava-rápido já gravado na transação (set_tenant)."""
    types = list(db.scalars(select(VehicleType).order_by(VehicleType.sort_order)))
    out = []
    for i, (name, cat, minutes, prices) in enumerate(STARTER_SERVICES):
        s = Service(
            name=name,
            description=DESCRIPTIONS.get(name),
            category=cat,
            estimated_minutes=minutes,
            sort_order=i,
        )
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


def update_services(db: Session) -> tuple[int, int]:
    """Cadastra a lista de serviços acima num lava-rápido que já existe (set_tenant antes).
    Serviço com o mesmo nome é atualizado (categoria, descrição, tempo e preços); os outros
    serviços do lava-rápido ficam como estão. Devolve (criados, atualizados)."""
    types = list(db.scalars(select(VehicleType).order_by(VehicleType.sort_order)))
    existing = {s.name.strip().lower(): s for s in db.scalars(select(Service))}
    created = updated = 0
    next_order = max((s.sort_order for s in existing.values()), default=-1) + 1
    for i, (name, cat, minutes, price, moto, desc) in enumerate(_SERVICES):
        service = existing.get(name.lower())
        if service is None:
            service = Service(name=name, sort_order=next_order + i)
            db.add(service)
            created += 1
        else:
            service.active = True
            updated += 1
        service.category = cat
        service.description = desc
        service.estimated_minutes = minutes
        db.flush()
        current = {
            p.vehicle_type_id: p
            for p in db.scalars(select(ServicePrice).where(ServicePrice.service_id == service.id))
        }
        for vtype in types:
            # A moto fica de fora dos serviços que não servem para ela (só pelo nome do tipo).
            if not moto and vtype.name.strip().lower().startswith("moto"):
                continue
            row = current.get(vtype.id)
            if row is None:
                db.add(
                    ServicePrice(
                        service_id=service.id, vehicle_type_id=vtype.id, price_cents=price * 100
                    )
                )
            else:
                row.price_cents = price * 100
    db.flush()
    return created, updated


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
