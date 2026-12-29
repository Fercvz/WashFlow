"""Serviço "Outros": nome e valor digitados na entrada, fora do catálogo."""

from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.main import app
from tests.conftest import Shop, link_token_in, login, new_order_payload

OTHER = {"kind": "service", "description": " Lavar tapete ", "price_cents": 3550}
EXTRA = {"description": " Tirar adesivo ", "price_cents": 2500}


def _wash(shop: Shop) -> dict[str, Any]:
    return {"kind": "service", "service_id": str(shop.service_wash)}


def _pay(client: TestClient, order: dict[str, Any]) -> None:
    url = f"/api/orders/{order['id']}"
    ready = client.post(f"{url}/ready", json={"version": order["version"]}).json()["order"]
    paid = client.post(
        f"{url}/pay",
        json={"version": ready["version"], "idempotency_key": "pay-outros", "method": "pix"},
    )
    assert paid.status_code == 200, paid.text


@pytest.mark.parametrize("profile", ["tablet_email", "attendant_email", "owner_email"])
def test_entry_ready_paid_with_typed_service(shop: Shop, profile: str) -> None:
    client = login(getattr(shop, profile))
    payload = new_order_payload(shop, items=[_wash(shop), OTHER])
    res = client.post("/api/orders", json=payload)
    assert res.status_code == 201, res.text
    order = res.json()
    assert order["total_cents"] == 10550
    assert sorted(order["services"]) == ["Lavagem completa", "Lavar tapete"]
    assert client.post("/api/orders", json=payload).json()["id"] == order["id"]
    _pay(client, order)


def test_typed_service_alone_and_edited_later(shop: Shop) -> None:
    client = login(shop.tablet_email)
    order = client.post("/api/orders", json=new_order_payload(shop, items=[OTHER])).json()
    assert order["total_cents"] == 3550
    res = client.put(
        f"/api/orders/{order['id']}/items",
        json={"version": order["version"], "items": [_wash(shop), {**OTHER, "price_cents": 4000}]},
    )
    assert res.status_code == 200 and res.json()["total_cents"] == 11000, res.text


@pytest.mark.parametrize(
    "bad",
    [
        {"kind": "service"},
        {"kind": "service", "description": "Tapete"},
        {"kind": "service", "description": "  ", "price_cents": 100},
        {"kind": "service", "description": "Tapete", "price_cents": 0},
        {"kind": "service", "description": "Tapete", "price_cents": -100},
    ],
)
def test_typed_service_needs_name_and_price(shop: Shop, bad: dict[str, Any]) -> None:
    res = login(shop.tablet_email).post("/api/orders", json=new_order_payload(shop, items=[bad]))
    assert res.status_code == 422


def test_catalog_price_cannot_be_overridden_and_two_others_fit(shop: Shop) -> None:
    client = login(shop.tablet_email)
    cheap = {**_wash(shop), "price_cents": 100}
    res = client.post("/api/orders", json=new_order_payload(shop, items=[cheap]))
    assert res.status_code == 422
    two = client.post("/api/orders", json=new_order_payload(shop, items=[OTHER, OTHER]))
    assert two.status_code == 201 and two.json()["total_cents"] == 7100


def test_other_shop_cannot_see_or_change_it(shop: Shop, other_shop: Shop) -> None:
    client = login(shop.tablet_email)
    order = client.post("/api/orders", json=new_order_payload(shop, items=[OTHER])).json()
    neighbor = login(other_shop.owner_email)
    url = f"/api/orders/{order['id']}"
    assert neighbor.get(url).status_code == 404
    body = {"version": order["version"], "items": [OTHER]}
    assert neighbor.put(f"{url}/items", json=body).status_code == 404


def test_indicators_group_typed_services(shop: Shop) -> None:
    client = login(shop.owner_email)
    for plate, name in (("ABC1234", "Lavar tapete"), ("XYZ9099", "Tirar adesivo")):
        item = {**OTHER, "description": name}
        res = client.post("/api/orders", json=new_order_payload(shop, plate, items=[item]))
        assert res.status_code == 201, res.text
    top = client.get("/api/insights").json()["top_services"]
    assert top == [{"service_id": None, "name": "Outros", "count": 2, "amount_cents": 7100}]


def test_erasing_customer_clears_typed_text_and_keeps_value(shop: Shop) -> None:
    owner = login(shop.owner_email)
    order = owner.post(
        "/api/orders", json=new_order_payload(shop, items=[_wash(shop), OTHER])
    ).json()
    extra = owner.post(f"/api/orders/{order['id']}/extras", json=EXTRA).json()["extra"]
    order = owner.post(f"/api/extras/{extra['id']}/decide", json={"approve": False}).json()
    _pay(owner, order)
    res = owner.post(
        f"/api/customers/{order['customer_id']}/erase", json={"confirm_name": "Ana Souza"}
    )
    assert res.status_code == 200, res.text
    after = owner.get(f"/api/orders/{order['id']}").json()
    assert sorted(after["services"]) == ["Lavagem completa", "Outros"]
    assert after["total_cents"] == 10550
    assert [e["description"] for e in after["extras"]] == ["Outros"]


@pytest.mark.parametrize("profile", ["tablet_email", "attendant_email", "owner_email"])
def test_typed_extra_enters_the_order_when_approved(shop: Shop, profile: str) -> None:
    client = login(getattr(shop, profile))
    # A OS já tem um serviço digitado: o extra digitado soma, sem trocar o que havia.
    order = client.post("/api/orders", json=new_order_payload(shop, items=[OTHER])).json()
    client.post(f"/api/orders/{order['id']}/start", json={"version": order["version"]})
    res = client.post(f"/api/orders/{order['id']}/extras", json=EXTRA)
    assert res.status_code == 201, res.text
    extra = res.json()["extra"]
    assert (extra["service_id"], extra["description"]) == (None, "Tirar adesivo")
    assert "Tirar adesivo" in res.json()["message"] and "25,00" in res.json()["message"]
    after = client.post(f"/api/extras/{extra['id']}/decide", json={"approve": True}).json()
    assert after["total_cents"] == 6050
    assert sorted(after["services"]) == ["Lavar tapete", "Tirar adesivo"]


def test_customer_sees_and_approves_typed_extra(shop: Shop) -> None:
    client = login(shop.tablet_email)
    order = client.post("/api/orders", json=new_order_payload(shop)).json()
    res = client.post(f"/api/orders/{order['id']}/extras", json=EXTRA).json()
    path = f"/api/public/{shop.slug}/links/{link_token_in(res['message'])}"
    page = TestClient(app).get(path).json()
    assert [e["description"] for e in page["pending_extras"]] == ["Tirar adesivo"]
    url = f"{path}/extras/{res['extra']['id']}/decide"
    assert TestClient(app).post(url, json={"approve": True}).status_code == 200
    assert client.get(f"/api/orders/{order['id']}").json()["total_cents"] == 9500


def test_typed_extra_needs_name_and_price_and_own_shop(shop: Shop, other_shop: Shop) -> None:
    client = login(shop.tablet_email)
    order = client.post("/api/orders", json=new_order_payload(shop)).json()
    url = f"/api/orders/{order['id']}/extras"
    for bad in (
        {},
        {"description": "Tapete"},
        {"price_cents": 100},
        {"service_id": str(shop.service_polish), "price_cents": 100},
    ):
        assert client.post(url, json=bad).status_code == 422
    assert login(other_shop.tablet_email).post(url, json=EXTRA).status_code == 404
