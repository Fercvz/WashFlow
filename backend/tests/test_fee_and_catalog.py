"""Taxa opcional (barro) e a troca de serviços, tipos e clientes do GW."""

import importlib.util
import uuid
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from app.main import app
from tests.conftest import (
    TEST_APP_URL,
    TEST_OWNER_URL,
    Shop,
    login,
    make_shop,
    new_order_payload,
)

MIGRATION = (
    Path(__file__).parent.parent
    / "migrations/versions/20261229_d2b8f6c1e453_servicos_e_clientes_gw.py"
)


def _fee(owner: TestClient, shop: Shop) -> str:
    res = owner.post(
        "/api/services",
        json={
            "name": "Taxa de barro",
            "category": "Taxa",
            "is_fee": True,
            "prices": [{"vehicle_type_id": str(shop.type_small), "price_cents": 2000}],
        },
    )
    assert res.status_code == 201, res.text
    assert res.json()["is_fee"] is True
    return str(res.json()["id"])


def test_fee_adds_to_the_wash_and_never_goes_alone(shop: Shop) -> None:
    fee = _fee(login(shop.owner_email), shop)
    tablet = login(shop.tablet_email)
    wash = {"kind": "service", "service_id": str(shop.service_wash)}
    mud = {"kind": "service", "service_id": fee}

    alone = tablet.post("/api/orders", json=new_order_payload(shop, items=[mud]))
    assert alone.status_code == 400 and alone.json()["error"]["code"] == "fee_alone", alone.text

    order = tablet.post("/api/orders", json=new_order_payload(shop, items=[wash, mud]))
    assert order.status_code == 201, order.text
    assert order.json()["total_cents"] == 9000

    # Desmarcar depois da entrada tira do total; deixar só a taxa não pode.
    oid, version = order.json()["id"], order.json()["version"]
    bad = tablet.put(f"/api/orders/{oid}/items", json={"version": version, "items": [mud]})
    assert bad.status_code == 400
    ok = tablet.put(f"/api/orders/{oid}/items", json={"version": version, "items": [wash]})
    assert ok.status_code == 200 and ok.json()["total_cents"] == 7000


def test_fee_not_offered_for_other_types(shop: Shop) -> None:
    fee = _fee(login(shop.owner_email), shop)
    payload = new_order_payload(
        shop,
        items=[
            {"kind": "service", "service_id": str(shop.service_wash)},
            {"kind": "service", "service_id": fee},
        ],
    )
    payload["vehicle"]["vehicle_type_id"] = str(shop.type_moto)
    res = login(shop.tablet_email).post("/api/orders", json=payload)
    assert res.status_code == 400 and res.json()["error"]["code"] == "service_not_offered"


def test_fee_hidden_from_online_booking_and_owner_only(shop: Shop, other_shop: Shop) -> None:
    fee = _fee(login(shop.owner_email), shop)
    page = TestClient(app).get(f"/api/public/{shop.slug}").json()
    assert fee not in [s["id"] for s in page["services"]]
    assert str(shop.service_wash) in [s["id"] for s in page["services"]]
    # Só o dono cadastra; o outro lava-rápido não enxerga.
    body = {"name": "Taxa", "is_fee": True}
    assert login(shop.tablet_email).post("/api/services", json=body).status_code == 403
    other = login(other_shop.owner_email).get("/api/catalog").json()
    assert fee not in [s["id"] for s in other["services"]]


def _run_migration() -> None:
    spec = importlib.util.spec_from_file_location("gw", MIGRATION)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    engine = create_engine(TEST_OWNER_URL)
    with engine.begin() as conn, Operations.context(MigrationContext.configure(conn)):
        module.upgrade()
    engine.dispose()


def _count(shop: Shop, table: str) -> int:
    engine = create_engine(TEST_APP_URL)
    with engine.begin() as conn:
        conn.execute(
            text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(shop.tenant_id)}
        )
        n = conn.scalar(text(f"SELECT count(*) FROM {table}"))
    engine.dispose()
    return int(n or 0)


def test_gw_migration_replaces_catalog_and_clears_customers_only() -> None:
    gw, other = make_shop("GW"), make_shop("Vizinho")
    for s in (gw, other):
        order = login(s.tablet_email).post("/api/orders", json=new_order_payload(s))
        assert order.status_code == 201
    owner = login(gw.owner_email)
    plan = owner.post(
        "/api/subscription-plans",
        json={
            "name": "Plano",
            "washes_per_cycle": 4,
            "service_ids": [str(gw.service_wash), str(gw.service_polish)],
            "prices": [{"vehicle_type_id": str(gw.type_small), "price_cents": 10000}],
        },
    )
    assert plan.status_code == 201, plan.text

    _run_migration()

    cat = owner.get("/api/catalog").json()  # o login continua valendo
    names = {t["id"]: t["name"] for t in cat["vehicle_types"]}
    assert list(names.values()) == [
        "Carro",
        "Caminhonete",
        "Moto até 300cc",
        "Moto bigtrail",
        "Bicicleta",
    ]
    assert [
        (s["name"], s["is_fee"], {names[t]: p // 100 for t, p in s["prices"].items()})
        for s in cat["services"]
    ] == [
        ("Ducha", False, {"Carro": 50, "Caminhonete": 70}),
        ("Lavagem interna", False, {"Carro": 50, "Caminhonete": 50}),
        ("Interno e externo", False, {"Carro": 80, "Caminhonete": 100}),
        ("Interno e externo com cera", False, {"Carro": 100, "Caminhonete": 120}),
        ("Lavagem moto até 300cc", False, {"Moto até 300cc": 40}),
        ("Lavagem moto bigtrail", False, {"Moto bigtrail": 80}),
        ("Lavagem bicicleta", False, {"Bicicleta": 25}),
        ("Taxa de barro", True, {"Carro": 20, "Caminhonete": 20}),
    ]
    assert [p["name"] for p in cat["products"]] == ["Aromatizante"]
    # O plano segue com o serviço equivalente e perde só o que foi excluído.
    kept = owner.get("/api/subscription-plans").json()[0]
    assert kept["service_ids"] == [str(gw.service_wash)]
    for table in ("customers", "vehicles", "service_orders"):
        assert _count(gw, table) == 0, table
        assert _count(other, table) == 1, table
    assert _count(gw, "employees") == 1
    # O vizinho fica com os cadastros dele, e a entrada do GW volta a contar da OS 1.
    assert len(login(other.owner_email).get("/api/catalog").json()["services"]) == 2
    first = login(gw.tablet_email).post("/api/orders", json=new_order_payload(gw))
    assert first.status_code == 201 and first.json()["number"] == 1
    assert first.json()["total_cents"] == 8000
    assert uuid.UUID(first.json()["id"])
