"""Comandos de administração usados na instalação do servidor."""

from sqlalchemy import func, select

from app import cli
from app.core.db import SessionLocal, set_tenant
from app.modules.catalog.models import Service, ServicePrice, VehicleType
from app.modules.scheduling.models import BusinessHours, SchedulingSettings
from app.modules.tenants.models import Tenant
from app.modules.tenants.service import create_tenant


def _counts(slug: str) -> tuple[int, int, int]:
    with SessionLocal.begin() as db:
        tenant_id = db.scalar(select(Tenant.id).where(Tenant.slug == slug))
        assert tenant_id is not None
        set_tenant(db, tenant_id)
        return (
            db.scalar(select(func.count()).select_from(Service)) or 0,
            db.scalar(select(func.count()).select_from(BusinessHours)) or 0,
            db.scalar(select(func.count()).select_from(SchedulingSettings)) or 0,
        )


def test_create_tenant_comes_with_services_and_hours() -> None:
    cli._create(["Lava CLI", "Dono CLI", "dono-cli@x.com", "senha-forte-123"])
    services, hours, settings = _counts("lava-cli")
    assert services > 0 and hours == 6 and settings == 1


def test_add_starter_fills_a_bare_tenant_once() -> None:
    with SessionLocal.begin() as db:
        create_tenant(
            db,
            name="Lava Vazio",
            owner_name="Dono",
            owner_email="dono-vazio@x.com",
            owner_password="senha-forte-123",
        )
    assert _counts("lava-vazio") == (0, 0, 0)

    cli._add_starter("Dono-Vazio@x.com")
    first = _counts("lava-vazio")
    assert first[0] > 0 and first[1] == 6 and first[2] == 1

    cli._add_starter("dono-vazio@x.com")  # rodar de novo não duplica
    assert _counts("lava-vazio") == first


def test_add_starter_keeps_existing_schedule_rules() -> None:
    with SessionLocal.begin() as db:
        tenant = create_tenant(
            db,
            name="Lava Regras",
            owner_name="Dono",
            owner_email="dono-regras@x.com",
            owner_password="senha-forte-123",
        )
        db.add(
            SchedulingSettings(
                tenant_id=tenant.id,
                online_enabled=True,
                cars_per_slot=5,
                slot_minutes=30,
                min_notice_hours=2,
                cancel_hours=2,
            )
        )
    cli._add_starter("dono-regras@x.com")
    assert _counts("lava-regras")[1:] == (6, 1)


def test_update_services_creates_and_updates_by_name() -> None:
    with SessionLocal.begin() as db:
        create_tenant(
            db,
            name="Lava Servicos",
            owner_name="Dono",
            owner_email="dono-servicos@x.com",
            owner_password="senha-forte-123",
        )
    with SessionLocal.begin() as db:
        tenant_id = db.scalar(select(Tenant.id).where(Tenant.slug == "lava-servicos"))
        assert tenant_id is not None
        set_tenant(db, tenant_id)
        db.add(Service(name="Lavagem simples", category="Outros", estimated_minutes=10))
        db.add(Service(name="Ducha", category="Lavagem"))

    cli._update_services("dono-servicos@x.com")
    cli._update_services("dono-servicos@x.com")  # rodar de novo não duplica

    with SessionLocal.begin() as db:
        set_tenant(db, tenant_id)
        services = {s.name: s for s in db.scalars(select(Service))}
        assert len(services) == 11  # 10 da lista + a Ducha, que ficou como estava
        simples = services["Lavagem simples"]
        assert simples.category == "Lavagem" and simples.description
        prices = {
            t.name: p.price_cents
            for p, t in db.execute(
                select(ServicePrice, VehicleType)
                .join(VehicleType, VehicleType.id == ServicePrice.vehicle_type_id)
                .where(ServicePrice.service_id == simples.id)
            ).all()
        }
        assert set(prices.values()) == {3000} and "Moto" in prices
        vidros = services["Cristalização de vidros"]
        n_vidros = db.scalar(select(func.count()).where(ServicePrice.service_id == vidros.id))
        assert n_vidros == 4  # moto fica de fora
        assert services["Ducha"].category == "Lavagem"
