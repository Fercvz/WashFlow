"""Testes rodam contra um PostgreSQL de verdade (banco washflow_test), com RLS ligado."""

import os
import tempfile
import uuid
from collections.abc import Iterator
from dataclasses import dataclass

TEST_APP_URL = os.environ.get(
    "WASHFLOW_TEST_DATABASE_URL",
    "postgresql+psycopg://washflow_app:app_dev@localhost:5432/washflow_test",
)
TEST_OWNER_URL = os.environ.get(
    "WASHFLOW_TEST_DATABASE_OWNER_URL",
    "postgresql+psycopg://washflow_owner:owner_dev@localhost:5432/washflow_test",
)
os.environ["WASHFLOW_DATABASE_URL"] = TEST_APP_URL
os.environ["WASHFLOW_DATABASE_OWNER_URL"] = TEST_OWNER_URL
os.environ["WASHFLOW_STORAGE_DIR"] = tempfile.mkdtemp(prefix="washflow-test-")

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402

from app.core.db import SessionLocal, set_tenant  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Base  # noqa: E402
from app.modules.admin.router import reset_limits as reset_admin_limits  # noqa: E402
from app.modules.auth.models import Role, User  # noqa: E402
from app.modules.auth.router import reset_login_limits  # noqa: E402
from app.modules.catalog.models import Product, Service, ServicePrice, VehicleType  # noqa: E402
from app.modules.customer_portal.deps import reset_limits  # noqa: E402
from app.modules.employees.models import Employee  # noqa: E402
from app.modules.tenants.service import create_tenant  # noqa: E402

PASSWORD = "senha-forte-123"


@pytest.fixture(scope="session", autouse=True)
def _schema() -> Iterator[None]:
    owner = create_engine(TEST_OWNER_URL)
    with owner.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"))
        conn.execute(text("GRANT USAGE ON SCHEMA public TO washflow_app"))
    cfg = Config(os.path.join(os.path.dirname(__file__), "..", "alembic.ini"))
    cfg.set_main_option(
        "script_location", os.path.join(os.path.dirname(__file__), "..", "migrations")
    )
    cfg.attributes["url"] = TEST_OWNER_URL
    command.upgrade(cfg, "head")
    yield
    owner.dispose()


@pytest.fixture(autouse=True)
def _clean() -> Iterator[None]:
    reset_limits()
    reset_admin_limits()
    reset_login_limits()
    yield
    owner = create_engine(TEST_OWNER_URL)
    tables = ", ".join(t.name for t in Base.metadata.sorted_tables)
    with owner.begin() as conn:
        conn.execute(text(f"TRUNCATE {tables} CASCADE"))
    owner.dispose()


@dataclass
class Shop:
    tenant_id: uuid.UUID
    slug: str
    employee_id: uuid.UUID
    type_small: uuid.UUID
    type_moto: uuid.UUID
    service_wash: uuid.UUID
    service_polish: uuid.UUID  # sem preço para moto
    product_id: uuid.UUID
    owner_email: str
    attendant_email: str
    tablet_email: str


def make_shop(name: str) -> Shop:
    slug_part = uuid.uuid4().hex[:6]
    with SessionLocal.begin() as db:
        tenant = create_tenant(
            db,
            name=f"{name} {slug_part}",
            owner_name=f"Dono {name}",
            owner_email=f"dono-{slug_part}@t.com",
            owner_password=PASSWORD,
        )
        for role, prefix in ((Role.ATTENDANT, "atendente"), (Role.TABLET, "tablet")):
            db.add(
                User(
                    tenant_id=tenant.id,
                    name=f"{prefix} {name}",
                    email=f"{prefix}-{slug_part}@t.com",
                    password_hash=hash_password(PASSWORD),
                    role=role,
                )
            )
        set_tenant(db, tenant.id)
        types = {t.name: t for t in db.query(VehicleType).all()}
        small, moto = types["Pequeno (hatch)"], types["Moto"]
        emp = Employee(name="João")
        wash = Service(name="Lavagem completa", category="Lavagem")
        polish = Service(name="Polimento", category="Acabamento")
        product = Product(name="Aromatizante", price_cents=1500)
        db.add_all([emp, wash, polish, product])
        db.flush()
        db.add_all(
            [
                ServicePrice(service_id=wash.id, vehicle_type_id=small.id, price_cents=7000),
                ServicePrice(service_id=wash.id, vehicle_type_id=moto.id, price_cents=4000),
                ServicePrice(service_id=polish.id, vehicle_type_id=small.id, price_cents=35000),
            ]
        )
        return Shop(
            tenant.id,
            tenant.slug,
            emp.id,
            small.id,
            moto.id,
            wash.id,
            polish.id,
            product.id,
            f"dono-{slug_part}@t.com",
            f"atendente-{slug_part}@t.com",
            f"tablet-{slug_part}@t.com",
        )


def login(email: str) -> TestClient:
    client = TestClient(app)
    res = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    assert res.status_code == 200, res.text
    return client


@pytest.fixture
def shop() -> Shop:
    return make_shop("Brilho")


@pytest.fixture
def other_shop() -> Shop:
    return make_shop("Concorrente")


CUSTOMER = {
    "name": "Ana Souza",
    "whatsapp": "(43) 99123-4501",
    "email": "ana@exemplo.com",
    "cpf": "529.982.247-25",
    "birth_date": "1990-05-10",
    "accepts_marketing": True,
}


def new_order_payload(
    shop: Shop, plate: str = "ABC1234", key: str | None = None, **extra: object
) -> dict:
    payload = {
        "idempotency_key": key or uuid.uuid4().hex,
        "customer": CUSTOMER,
        "vehicle": {
            "plate": plate,
            "model": "Onix",
            "color": "Prata",
            "vehicle_type_id": str(shop.type_small),
        },
        "items": [{"kind": "service", "service_id": str(shop.service_wash)}],
        "employee_id": str(shop.employee_id),
    }
    payload.update(extra)
    return payload


def link_token_in(text: str) -> str:
    """Código do link pessoal dentro de uma mensagem ou endereço."""
    import re

    found = re.search(r"/c/[a-z0-9-]+/m/([A-Za-z0-9_-]{43})", text)
    assert found, text
    return found.group(1)
