"""Serviço marcado depois na fidelidade: as lavagens já pagas entram nas cartelas."""

import importlib.util
import uuid
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from tests.conftest import TEST_OWNER_URL, Shop, login, make_shop
from tests.test_recurring import _again, _order, _pay, _pay_charge, _plan, _subscribe, _today

MIGRATION = (
    Path(__file__).parent.parent
    / "migrations/versions/20261229_b5d3f7a1c926_recontar_fidelidade.py"
)


def _save(owner: TestClient, shop: Shop, counted: list[uuid.UUID], **kw: Any) -> int:
    body = {
        "enabled": True,
        "washes_required": 5,
        "reward_service_id": str(shop.service_wash),
        "counted_service_ids": [str(s) for s in counted],
        **kw,
    }
    res = owner.put("/api/loyalty/settings", json=body)
    assert res.status_code == 200, res.text
    return int(res.json()["stamps_added"])


def _stamps(client: TestClient, customer_id: str) -> int:
    res = client.get(f"/api/customers/{customer_id}/benefits")
    return int(res.json()["loyalty"]["stamps"])


def _sql(shop: Shop, sql: str) -> None:
    engine = create_engine(TEST_OWNER_URL)
    with engine.begin() as conn:
        conn.execute(
            text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(shop.tenant_id)}
        )
        conn.execute(text(sql))
    engine.dispose()


def test_service_added_later_counts_paid_washes_once(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    assert _save(owner, shop, [shop.service_polish]) == 0
    first = _order(tablet, shop)
    paid = _pay(tablet, first).json()
    customer, vehicle = first["customer_id"], first["vehicle_id"]
    _pay(tablet, _again(tablet, shop, vehicle, [str(shop.service_polish)]))
    _again(tablet, shop, vehicle)  # ainda não paga
    assert _stamps(tablet, customer) == 1  # só o polimento contava

    both = [shop.service_polish, shop.service_wash]
    assert _save(owner, shop, both) == 1
    assert _stamps(tablet, customer) == 2
    assert _save(owner, shop, both) == 0  # salvar de novo não repete
    assert _save(owner, shop, [shop.service_polish]) == 0  # desmarcar não tira o que já ganhou
    assert _stamps(tablet, customer) == 2

    # Desfazer o pagamento tira o carimbo lançado depois, e salvar não o traz de volta.
    owner.post(f"/api/orders/{first['id']}/pay/undo", json={"version": paid["version"]})
    assert _save(owner, shop, both) == 0
    assert _stamps(tablet, customer) == 1


def test_subscription_and_free_washes_stay_out(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    _save(owner, shop, [shop.service_polish], washes_required=2)
    first = _order(
        tablet, shop, items=[{"kind": "service", "service_id": str(shop.service_polish)}]
    )
    _pay(tablet, first)
    _pay(tablet, _again(tablet, shop, first["vehicle_id"], [str(shop.service_polish)]))
    free = _pay(tablet, _again(tablet, shop, first["vehicle_id"]), "loyalty")
    assert free.status_code == 200, free.text
    sub = _subscribe(owner, _plan(owner, shop, None), first["vehicle_id"], _today())
    _pay_charge(owner, sub["charges"][0]["id"])
    covered = _pay(tablet, _again(tablet, shop, first["vehicle_id"]), "subscription")
    assert covered.status_code == 200, covered.text
    both = [shop.service_polish, shop.service_wash]
    assert _save(owner, shop, both, washes_required=2) == 0
    assert _stamps(tablet, first["customer_id"]) == 0


def test_turning_on_ignores_washes_from_before(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    first = _order(tablet, shop)
    _pay(tablet, first)
    assert _save(owner, shop, [shop.service_wash]) == 0
    assert _save(owner, shop, [shop.service_wash, shop.service_polish]) == 0
    assert _stamps(tablet, first["customer_id"]) == 0


def test_expired_washes_stay_out(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    _save(owner, shop, [shop.service_polish], valid_days=30)
    _pay(tablet, _order(tablet, shop))
    _sql(shop, "UPDATE service_orders SET paid_at = now() - interval '31 days'")
    _sql(shop, "UPDATE loyalty_settings SET enabled_at = NULL")
    both = [shop.service_polish, shop.service_wash]
    assert _save(owner, shop, both, valid_days=30) == 0
    assert _save(owner, shop, both, valid_days=60) == 1


def test_recount_is_owner_only_and_never_crosses_tenants(shop: Shop, other_shop: Shop) -> None:
    owner, other_owner = login(shop.owner_email), login(other_shop.owner_email)
    _save(owner, shop, [shop.service_polish])
    _save(other_owner, other_shop, [other_shop.service_polish])
    theirs = _order(login(other_shop.tablet_email), other_shop)
    _pay(login(other_shop.tablet_email), theirs)
    both = {"enabled": True, "counted_service_ids": [str(shop.service_wash)]}
    for email in (shop.attendant_email, shop.tablet_email):
        assert login(email).put("/api/loyalty/settings", json=both).status_code == 403
    assert _save(owner, shop, [shop.service_polish, shop.service_wash]) == 0
    assert _stamps(other_owner, theirs["customer_id"]) == 0


def test_migration_fills_missing_stamps_only_for_gw() -> None:
    gw, other = make_shop("GW"), make_shop("Vizinho")
    customers = {}
    for s in (gw, other):
        owner, tablet = login(s.owner_email), login(s.tablet_email)
        _save(owner, s, [s.service_polish])
        order = _order(tablet, s)
        _pay(tablet, order)
        customers[s.slug] = order["customer_id"]
        # Como estava no ar: serviço marcado depois, sem recontar.
        _sql(s, f"INSERT INTO loyalty_services (service_id) VALUES ('{s.service_wash}')")
        _sql(s, "UPDATE loyalty_settings SET enabled_at = NULL")

    spec = importlib.util.spec_from_file_location("recontar", MIGRATION)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    engine = create_engine(TEST_OWNER_URL)
    for _ in range(2):  # rodar de novo não repete
        with engine.begin() as conn:
            module.recount(conn)
    engine.dispose()

    gw_owner, other_owner = login(gw.owner_email), login(other.owner_email)
    assert _stamps(gw_owner, customers[gw.slug]) == 1
    assert _stamps(other_owner, customers[other.slug]) == 0
    assert _save(gw_owner, gw, [gw.service_polish, gw.service_wash]) == 0
    assert _save(other_owner, other, [other.service_polish, other.service_wash]) == 0
