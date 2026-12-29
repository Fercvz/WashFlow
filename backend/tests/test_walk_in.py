"""Cliente avulso: lavagem única sem informar os dados da pessoa."""

from datetime import date
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.conftest import CUSTOMER, Shop, login, new_order_payload


def _payload(shop: Shop, plate: str = "ABC1234", **kw: Any) -> dict[str, Any]:
    return new_order_payload(shop, plate=plate, customer=None, walk_in=True, **kw)


def _enter(client: TestClient, shop: Shop, plate: str = "ABC1234", **kw: Any) -> dict[str, Any]:
    res = client.post("/api/orders", json=_payload(shop, plate, **kw))
    assert res.status_code == 201, res.text
    return res.json()


def _again(shop: Shop, card: dict[str, Any], **kw: Any) -> dict[str, Any]:
    """Nova entrada do carro que a busca pela placa encontrou."""
    return {
        **new_order_payload(shop),
        "customer": None,
        "vehicle": None,
        "vehicle_id": card["vehicle"]["id"],
        **kw,
    }


def _finish(client: TestClient, order: dict[str, Any], method: str = "pix") -> dict[str, Any]:
    url = f"/api/orders/{order['id']}"
    ready = client.post(f"{url}/ready", json={"version": order["version"]}).json()["order"]
    res = client.post(
        f"{url}/pay",
        json={
            "version": ready["version"],
            "idempotency_key": f"pay-{order['id']}",
            "method": method,
        },
    )
    assert res.status_code == 200, res.text
    return res.json()


def _card(client: TestClient, plate: str = "ABC1234") -> dict[str, Any]:
    return client.get("/api/vehicles/lookup", params={"plate": plate}).json()[0]


@pytest.mark.parametrize("profile", ["tablet_email", "attendant_email", "owner_email"])
def test_entry_ready_paid_without_customer_data(shop: Shop, profile: str) -> None:
    client = login(getattr(shop, profile))
    order = _enter(client, shop)
    assert order["customer_name"] == "Cliente avulso"
    assert order["customer_whatsapp"] == ""

    ready = client.post(
        f"/api/orders/{order['id']}/ready", json={"version": order["version"]}
    ).json()
    # Sem telefone não há WhatsApp para abrir, nem link pessoal na mensagem.
    assert ready["whatsapp_url"] == ""
    assert "/c/" not in ready["message"]
    paid = client.post(
        f"/api/orders/{order['id']}/pay",
        json={
            "version": ready["order"]["version"],
            "idempotency_key": "pagamento-1",
            "method": "pix",
        },
    ).json()
    assert (paid["status"], paid["payment_status"]) == ("delivered", "paid")


def test_customer_is_still_required_unless_marked(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    nobody = new_order_payload(shop, customer=None)
    assert tablet.post("/api/orders", json=nobody).status_code == 422
    both = new_order_payload(shop, walk_in=True)
    assert tablet.post("/api/orders", json=both).status_code == 422
    assert TestClient(tablet.app).post("/api/orders", json=_payload(shop)).status_code == 401


def test_walk_in_stays_out_of_customers_club_and_insights(shop: Shop) -> None:
    owner = login(shop.owner_email)
    settings = owner.get("/api/loyalty/settings").json()
    settings.update(
        enabled=True,
        washes_required=5,
        reward_service_id=str(shop.service_wash),
        counted_service_ids=[str(shop.service_wash)],
        referral_enabled=True,
        referral_discount_cents=1000,
    )
    assert owner.put("/api/loyalty/settings", json=settings).status_code == 200

    order = _enter(owner, shop)
    _finish(owner, order)
    cid = order["customer_id"]
    assert owner.get("/api/customers").json() == []
    assert owner.get(f"/api/customers/{cid}/link").status_code == 404
    assert owner.get(f"/api/customers/{cid}/club-messages").status_code == 404
    benefits = owner.get(f"/api/orders/{order['id']}/benefits").json()
    assert benefits["loyalty"]["stamps"] == 0
    assert benefits["referral_code"] is None

    plan = owner.post(
        "/api/subscription-plans",
        json={
            "name": "Plano",
            "service_ids": [str(shop.service_wash)],
            "prices": [{"vehicle_type_id": str(shop.type_small), "price_cents": 9000}],
        },
    ).json()
    sold = owner.post(
        "/api/subscriptions",
        json={
            "plan_id": plan["id"],
            "vehicle_id": order["vehicle_id"],
            "started_on": date.today().isoformat(),
            "due_day": 5,
        },
    )
    assert sold.json()["error"]["code"] == "walk_in", sold.text

    # O dinheiro e a lavagem contam; a pessoa não vira "cliente novo" nem entra no ranking.
    today = owner.get("/api/insights").json()
    assert today["current"]["washes"] == 1
    assert today["current"]["order_revenue_cents"] == 7000
    assert today["current"]["new_customers"] == 0
    assert today["current"]["returning_customers"] == 0
    assert today["top_customers"] == []


def test_same_car_comes_back_as_walk_in(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    _finish(tablet, _enter(tablet, shop))
    card = _card(tablet)
    assert card["walk_in"] is True
    assert card["washes"] == 1
    res = tablet.post("/api/orders", json=_again(shop, card, walk_in=True))
    assert res.status_code == 201, res.text
    assert res.json()["customer_name"] == "Cliente avulso"


def test_walk_in_registers_on_return_and_keeps_history(shop: Shop) -> None:
    owner = login(shop.owner_email)
    first = _finish(owner, _enter(owner, shop))
    res = owner.post("/api/orders", json=_again(shop, _card(owner), customer=CUSTOMER))
    assert res.status_code == 201, res.text
    order = res.json()
    assert order["customer_name"] == "Ana Souza"
    assert order["customer_id"] == first["customer_id"]
    assert [c["name"] for c in owner.get("/api/customers").json()] == ["Ana Souza"]
    detail = owner.get(f"/api/customers/{order['customer_id']}").json()
    assert detail["stats"]["washes"] == 2
    assert _card(owner)["walk_in"] is False


def test_walk_in_car_joins_customer_with_known_cpf(shop: Shop) -> None:
    owner = login(shop.owner_email)
    ana = owner.post("/api/orders", json=new_order_payload(shop, plate="XYZ9876")).json()
    _finish(owner, _enter(owner, shop))
    res = owner.post("/api/orders", json=_again(shop, _card(owner), customer=CUSTOMER))
    assert res.status_code == 201, res.text
    assert res.json()["customer_id"] == ana["customer_id"]
    assert len(owner.get("/api/customers").json()) == 1


def test_registered_owner_is_not_replaced_by_entry(shop: Shop) -> None:
    owner = login(shop.owner_email)
    ana = owner.post("/api/orders", json=new_order_payload(shop)).json()
    _finish(owner, ana)
    other = {**CUSTOMER, "name": "Outra Pessoa", "cpf": "111.444.777-35"}
    res = owner.post("/api/orders", json=_again(shop, _card(owner), customer=other))
    assert res.json()["customer_id"] == ana["customer_id"]
    # Placa de cliente cadastrado também não entra como avulsa por engano.
    assert owner.post("/api/orders", json=_payload(shop)).status_code == 409


def test_panel_adds_walk_in_car_to_a_customer(shop: Shop) -> None:
    owner = login(shop.owner_email)
    _finish(owner, _enter(owner, shop))
    ana = owner.post("/api/customers", json=CUSTOMER).json()
    car = {
        "plate": "ABC1234",
        "model": "Onix Plus",
        "color": "Preto",
        "vehicle_type_id": str(shop.type_small),
    }
    res = owner.post(f"/api/customers/{ana['id']}/vehicles", json=car)
    assert res.status_code == 201, res.text
    assert res.json()["model"] == "Onix Plus"
    assert _card(owner)["customer_name"] == "Ana Souza"


def test_extra_service_is_answered_in_person(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _enter(tablet, shop)
    res = tablet.post(
        f"/api/orders/{order['id']}/extras", json={"service_id": str(shop.service_polish)}
    )
    assert res.status_code == 201, res.text
    assert res.json()["whatsapp_url"] == ""
    extra = res.json()["extra"]["id"]
    done = tablet.post(f"/api/extras/{extra}/decide", json={"approve": True})
    assert done.json()["total_cents"] == 42000


def test_walk_in_never_crosses_tenants(shop: Shop, other_shop: Shop) -> None:
    tablet, other = login(shop.tablet_email), login(other_shop.tablet_email)
    order = _finish(tablet, _enter(tablet, shop))
    assert other.get("/api/vehicles/lookup", params={"plate": "ABC1234"}).json() == []
    steal = _again(other_shop, _card(tablet), customer=CUSTOMER)
    assert other.post("/api/orders", json=steal).status_code == 404
    # A mesma placa avulsa no outro lava-rápido é outro registro.
    assert _enter(other, other_shop)["customer_id"] != order["customer_id"]
