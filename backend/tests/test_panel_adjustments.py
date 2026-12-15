"""Ajustes do teste com o dono: busca nas ordens, retirados no pátio, cadastro de cliente
e o resumo de serviços e tipos de carro do dia."""

import uuid

from tests.conftest import CUSTOMER, Shop, login, new_order_payload


def _order(client, shop: Shop, **kw):  # type: ignore[no-untyped-def]
    res = client.post("/api/orders", json=new_order_payload(shop, **kw))
    assert res.status_code == 201, res.text
    return res.json()


def _deliver(client, order: dict) -> dict:  # type: ignore[type-arg]
    ready = client.post(f"/api/orders/{order['id']}/ready", json={"version": order["version"]})
    assert ready.status_code == 200, ready.text
    paid = client.post(
        f"/api/orders/{order['id']}/pay",
        json={
            "version": ready.json()["order"]["version"],
            "idempotency_key": uuid.uuid4().hex,
            "method": "pix",
        },
    )
    assert paid.status_code == 200, paid.text
    return paid.json()  # type: ignore[no-any-return]


def test_board_card_has_lines_and_delivered_column(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _order(
        tablet,
        shop,
        items=[
            {"kind": "service", "service_id": str(shop.service_wash)},
            {"kind": "product", "product_id": str(shop.product_id), "quantity": 2},
        ],
    )
    board = tablet.get("/api/orders/board").json()
    card = board["queued"][0]
    assert [(line["description"], line["total_cents"]) for line in card["lines"]] == [
        ("Lavagem completa", 7000),
        ("Aromatizante", 3000),
    ]
    assert card["total_cents"] == 10000 and card["discount_cents"] == 0
    assert board["delivered"] == []

    _deliver(tablet, order)
    board = tablet.get("/api/orders/board").json()
    assert board["queued"] == [] and board["in_progress"] == [] and board["ready"] == []
    assert [c["id"] for c in board["delivered"]] == [order["id"]]


def test_orders_single_search_by_name_plate_or_model(shop: Shop) -> None:
    owner = login(shop.owner_email)
    _order(owner, shop)  # Ana Souza · ABC1234 · Onix
    other = new_order_payload(shop, plate="QWE4R56")
    other["customer"] = {**CUSTOMER, "name": "Bruno Lima", "cpf": "111.444.777-35"}
    other["vehicle"]["model"] = "Renault - Kwid"
    assert owner.post("/api/orders", json=other).status_code == 201

    def names(q: str) -> list[str]:
        return [o["customer_name"] for o in owner.get("/api/orders", params={"q": q}).json()]

    assert names("ana") == ["Ana Souza"]
    assert names("kwid") == ["Bruno Lima"]
    assert names("QWE-4R") == ["Bruno Lima"]
    assert names("qwe4r56") == ["Bruno Lima"]
    assert sorted(names("")) == ["Ana Souza", "Bruno Lima"]
    assert names("ninguém") == []


def test_dashboard_lists_services_and_vehicle_types_of_today(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    _order(tablet, shop)
    moto = new_order_payload(shop, plate="MOT0A12")
    moto["customer"] = {**CUSTOMER, "cpf": "111.444.777-35"}
    moto["vehicle"]["vehicle_type_id"] = str(shop.type_moto)
    assert tablet.post("/api/orders", json=moto).status_code == 201

    data = login(shop.owner_email).get("/api/dashboard").json()
    assert data["services_today"] == [
        {"name": "Lavagem completa", "count": 2, "amount_cents": 11000}
    ]
    assert sorted((t["name"], t["count"]) for t in data["vehicle_types_today"]) == [
        ("Moto", 1),
        ("Pequeno (hatch)", 1),
    ]


def test_register_customer_from_panel(shop: Shop) -> None:
    attendant = login(shop.attendant_email)
    res = attendant.post("/api/customers", json=CUSTOMER)
    assert res.status_code == 201, res.text
    customer = res.json()
    assert customer["name"] == "Ana Souza"
    # O carro entra depois, na ficha.
    car = attendant.post(
        f"/api/customers/{customer['id']}/vehicles",
        json={
            "plate": "ABC1234",
            "model": "Onix",
            "color": "Prata",
            "vehicle_type_id": str(shop.type_small),
        },
    )
    assert car.status_code == 201, car.text
    # Mesmo CPF não vira segunda ficha.
    again = attendant.post("/api/customers", json={**CUSTOMER, "name": "Ana S."})
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "cpf_exists"


def test_register_customer_permissions(shop: Shop) -> None:
    assert login(shop.tablet_email).post("/api/customers", json=CUSTOMER).status_code == 403
    assert login(shop.owner_email).post("/api/customers", json=CUSTOMER).status_code == 201


def test_register_customer_isolation(shop: Shop, other_shop: Shop) -> None:
    created = login(shop.owner_email).post("/api/customers", json=CUSTOMER).json()
    other = login(other_shop.owner_email)
    assert other.get(f"/api/customers/{created['id']}").status_code == 404
    assert other.get("/api/customers").json() == []
    # O mesmo CPF pode existir em outro lava-rápido: são cadastros separados.
    assert other.post("/api/customers", json=CUSTOMER).status_code == 201
    assert other.get("/api/orders", params={"q": "Ana"}).json() == []


def test_customer_table_has_since_date_and_large_pages(shop: Shop) -> None:
    owner = login(shop.owner_email)
    owner.post("/api/orders", json=new_order_payload(shop))
    rows = owner.get("/api/customers", params={"limit": 1000}).json()
    assert rows and rows[0]["created_at"]
    assert owner.get("/api/orders", params={"limit": 500}).status_code == 200
    assert owner.get("/api/customers", params={"limit": 1001}).status_code == 422
