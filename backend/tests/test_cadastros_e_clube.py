"""Excluir serviços, tipos, produtos e funcionários; público das promoções e campanhas;
assinatura vendida pela ficha do cliente com a 1ª mensalidade recebida na hora."""

import uuid
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient

from tests.conftest import CUSTOMER, Shop, login, new_order_payload

SP = ZoneInfo("America/Sao_Paulo")


def _order(client: TestClient, shop: Shop, plate: str = "ABC1234", **kw: Any) -> dict[str, Any]:
    res = client.post("/api/orders", json=new_order_payload(shop, plate=plate, **kw))
    assert res.status_code == 201, res.text
    return res.json()


def _catalog(client: TestClient) -> dict[str, Any]:
    return client.get("/api/catalog").json()


# ---- Excluir do catálogo e funcionários ------------------------------------------------


def test_owner_creates_and_deletes_service_old_orders_keep_it(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    created = owner.post(
        "/api/services",
        json={
            "name": "Lavagem a seco",
            "prices": [{"vehicle_type_id": str(shop.type_small), "price_cents": 5000}],
        },
    )
    assert created.status_code == 201, created.text
    sid = created.json()["id"]
    order = _order(tablet, shop, items=[{"kind": "service", "service_id": sid}], customer=CUSTOMER)
    plan = owner.post(
        "/api/subscription-plans",
        json={
            "name": "Plano",
            "service_ids": [sid, str(shop.service_wash)],
            "prices": [{"vehicle_type_id": str(shop.type_small), "price_cents": 9000}],
        },
    ).json()

    assert owner.delete(f"/api/services/{sid}").status_code == 200
    assert sid not in [s["id"] for s in _catalog(owner)["services"]]
    # Não dá para lançar o serviço excluído, nem editar, nem excluir de novo.
    again = tablet.post(
        "/api/orders",
        json=new_order_payload(
            shop, plate="XYZ9876", items=[{"kind": "service", "service_id": sid}]
        ),
    )
    assert again.status_code in (400, 409, 422)
    assert owner.put(f"/api/services/{sid}", json={"name": "Volta"}).status_code == 404
    assert owner.delete(f"/api/services/{sid}").status_code == 404
    # A OS antiga continua com o serviço; o plano perde só ele.
    shown = owner.get(f"/api/orders/{order['id']}").json()
    assert shown["items"][0]["description"] == "Lavagem a seco"
    plans = {p["id"]: p for p in owner.get("/api/subscription-plans").json()}
    assert plans[plan["id"]]["service_ids"] == [str(shop.service_wash)]


def test_service_that_is_the_loyalty_reward_needs_a_new_reward_first(shop: Shop) -> None:
    owner = login(shop.owner_email)
    res = owner.put(
        "/api/loyalty/settings",
        json={
            "enabled": True,
            "washes_required": 10,
            "reward_service_id": str(shop.service_wash),
            "counted_service_ids": [str(shop.service_wash)],
        },
    )
    assert res.status_code == 200, res.text
    blocked = owner.delete(f"/api/services/{shop.service_wash}")
    assert blocked.status_code in (400, 422)
    assert "fidelidade" in blocked.json()["error"]["message"]


def test_delete_vehicle_type_and_product(shop: Shop) -> None:
    owner = login(shop.owner_email)
    vtype = owner.post("/api/vehicle-types", json={"name": "Van"}).json()
    owner.put(
        f"/api/services/{shop.service_wash}",
        json={
            "name": "Lavagem completa",
            "prices": [
                {"vehicle_type_id": str(shop.type_small), "price_cents": 7000},
                {"vehicle_type_id": vtype["id"], "price_cents": 12000},
            ],
        },
    )
    assert owner.delete(f"/api/vehicle-types/{vtype['id']}").status_code == 200
    catalog = _catalog(owner)
    assert vtype["id"] not in [t["id"] for t in catalog["vehicle_types"]]
    wash = next(s for s in catalog["services"] if s["id"] == str(shop.service_wash))
    assert vtype["id"] not in wash["prices"]
    assert owner.delete(f"/api/products/{shop.product_id}").status_code == 200
    assert _catalog(owner)["products"] == []


def test_cannot_delete_the_last_vehicle_type(shop: Shop) -> None:
    owner = login(shop.owner_email)
    types = _catalog(owner)["vehicle_types"]
    for t in types[:-1]:
        assert owner.delete(f"/api/vehicle-types/{t['id']}").status_code == 200
    last = owner.delete(f"/api/vehicle-types/{types[-1]['id']}")
    assert last.status_code in (400, 422)


def test_delete_employee_keeps_name_on_old_orders(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    order = _order(tablet, shop)
    new = login(shop.attendant_email).post("/api/employees", json={"name": "Maria"}).json()
    assert login(shop.attendant_email).delete(f"/api/employees/{new['id']}").status_code == 200
    assert owner.delete(f"/api/employees/{shop.employee_id}").status_code == 200
    assert owner.get("/api/employees").json() == []
    assert tablet.get("/api/employees").json() == []
    assert owner.get(f"/api/orders/{order['id']}").json()["employee_name"] == "João"
    late = tablet.post("/api/orders", json=new_order_payload(shop, plate="XYZ9876"))
    assert late.status_code in (400, 404, 409, 422)


def test_delete_permissions_by_role(shop: Shop) -> None:
    for email in (shop.attendant_email, shop.tablet_email):
        client = login(email)
        assert client.delete(f"/api/services/{shop.service_wash}").status_code == 403
        assert client.delete(f"/api/vehicle-types/{shop.type_small}").status_code == 403
        assert client.delete(f"/api/products/{shop.product_id}").status_code == 403
    tablet = login(shop.tablet_email)
    assert tablet.delete(f"/api/employees/{shop.employee_id}").status_code == 403


def test_delete_never_crosses_tenants(shop: Shop, other_shop: Shop) -> None:
    other = login(other_shop.owner_email)
    assert other.delete(f"/api/services/{shop.service_wash}").status_code == 404
    assert other.delete(f"/api/vehicle-types/{shop.type_small}").status_code == 404
    assert other.delete(f"/api/products/{shop.product_id}").status_code == 404
    assert other.delete(f"/api/employees/{shop.employee_id}").status_code == 404
    catalog = _catalog(login(shop.owner_email))
    assert str(shop.service_wash) in [s["id"] for s in catalog["services"]]


# ---- Público das promoções e campanhas -------------------------------------------------


def _promo(owner: TestClient, **audience: Any) -> dict[str, Any]:
    res = owner.post(
        "/api/promotions",
        json={
            "name": "Dia delas",
            "weekdays": list(range(7)),
            "starts": "00:00",
            "ends": "23:59:59",
            "percent": 20,
            **audience,
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def test_promotion_only_for_women_and_vehicle_type(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    promo = _promo(owner, gender="F", vehicle_type_ids=[str(shop.type_small)])
    assert promo["gender"] == "F" and promo["vehicle_type_ids"] == [str(shop.type_small)]
    woman = _order(tablet, shop, customer={**CUSTOMER, "gender": "F"})
    assert woman["discount_cents"] == 1400 and woman["discount_by"] == "Promoção Dia delas"
    man = _order(
        tablet,
        shop,
        plate="XYZ9876",
        customer={**CUSTOMER, "cpf": "111.444.777-35", "gender": "M"},
    )
    assert man["discount_cents"] == 0
    # Moto (outro tipo) não entra, mesmo sendo mulher.
    moto = tablet.post(
        "/api/orders",
        json={
            **new_order_payload(shop, plate="MOT0A12"),
            "customer": {**CUSTOMER, "cpf": "390.533.447-05", "gender": "F"},
            "vehicle": {
                "plate": "MOT0A12",
                "model": "CG",
                "color": "Preta",
                "vehicle_type_id": str(shop.type_moto),
            },
        },
    )
    assert moto.status_code == 201, moto.text
    assert moto.json()["discount_cents"] == 0
    bad = owner.post(
        "/api/promotions",
        json={
            "name": "X",
            "weekdays": [1],
            "starts": "08:00",
            "ends": "12:00",
            "percent": 10,
            "vehicle_type_ids": [str(uuid.uuid4())],
        },
    )
    assert bad.status_code in (400, 422)


def test_campaign_audience_by_gender(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    _order(tablet, shop, customer={**CUSTOMER, "gender": "F"})
    _order(
        tablet,
        shop,
        plate="XYZ9876",
        customer={**CUSTOMER, "name": "Bruno", "cpf": "111.444.777-35", "gender": "M"},
    )
    women = owner.post("/api/campaigns/preview", json={"gender": "F"}).json()
    assert [p["name"] for p in women["sample"]] == ["Ana Souza"]
    moto = owner.post(
        "/api/campaigns/preview", json={"vehicle_type_ids": [str(shop.type_moto)]}
    ).json()
    assert moto["count"] == 0
    small = owner.post(
        "/api/campaigns/preview", json={"vehicle_type_ids": [str(shop.type_small)]}
    ).json()
    assert small["count"] == 2


# ---- Assinatura pela ficha do cliente --------------------------------------------------


def test_sell_subscription_and_receive_first_month_in_one_step(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    order = _order(tablet, shop)
    plan = owner.post(
        "/api/subscription-plans",
        json={
            "name": "Plano Mensal",
            "washes_per_cycle": 4,
            "service_ids": [str(shop.service_wash)],
            "prices": [{"vehicle_type_id": str(shop.type_small), "price_cents": 10000}],
        },
    ).json()
    before = owner.get("/api/dashboard").json()["revenue_today_cents"]
    today = datetime.now(SP).date()
    body = {
        "plan_id": plan["id"],
        "vehicle_id": order["vehicle_id"],
        "started_on": today.isoformat(),
        "due_day": min(today.day, 28),
        "pay_now_method": "pix",
        "idempotency_key": uuid.uuid4().hex,
    }
    res = login(shop.attendant_email).post("/api/subscriptions", json=body)
    assert res.status_code == 201, res.text
    sub = res.json()
    assert sub["state"] == "ok"
    assert sub["charges"][0]["paid_at"] is not None and sub["charges"][0]["method"] == "pix"
    assert owner.get("/api/dashboard").json()["revenue_today_cents"] == before + 10000
    # O mesmo toque reenviado não cobra de novo.
    again = login(shop.attendant_email).post("/api/subscriptions", json=body)
    assert again.status_code == 201 and again.json()["id"] == sub["id"]
    assert owner.get("/api/dashboard").json()["revenue_today_cents"] == before + 10000
    benefits = owner.get(f"/api/customers/{order['customer_id']}/benefits").json()
    assert [s["id"] for s in benefits["subscriptions"]] == [sub["id"]]
    # Na entrada do carro, o tablet já vê a assinatura e os serviços que ela cobre.
    entry = tablet.get(
        f"/api/customers/{order['customer_id']}/benefits",
        params={"vehicle_id": order["vehicle_id"]},
    ).json()
    assert entry["subscription"]["service_ids"] == [str(shop.service_wash)]
    # Sem a chave da operação, não recebe.
    no_key = owner.post(
        "/api/subscriptions",
        json={**body, "idempotency_key": None, "vehicle_id": str(uuid.uuid4())},
    )
    assert no_key.status_code in (400, 422)
    # O tablet não vende assinatura.
    assert tablet.post("/api/subscriptions", json=body).status_code == 403


# ---- Quem está em cada benefício -------------------------------------------------------


def _pay(client: TestClient, order: dict[str, Any]) -> None:
    ready = client.post(
        f"/api/orders/{order['id']}/ready", json={"version": order["version"]}
    ).json()
    res = client.post(
        f"/api/orders/{order['id']}/pay",
        json={
            "version": ready["order"]["version"],
            "idempotency_key": uuid.uuid4().hex,
            "method": "pix",
        },
    )
    assert res.status_code == 200, res.text


def test_club_lists_who_has_each_package_and_loyalty(shop: Shop, other_shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    owner.put(
        "/api/loyalty/settings",
        json={
            "enabled": True,
            "washes_required": 5,
            "reward_service_id": str(shop.service_wash),
            "counted_service_ids": [str(shop.service_wash)],
        },
    )
    order = _order(tablet, shop, customer={**CUSTOMER, "name": "ANA SOUZA"})
    _pay(tablet, order)
    plan = owner.post(
        "/api/package-plans",
        json={
            "name": "5 lavagens",
            "service_id": str(shop.service_wash),
            "vehicle_type_id": str(shop.type_small),
            "quantity": 5,
            "price_cents": 30000,
        },
    ).json()
    sold = owner.post(
        "/api/customer-packages",
        json={
            "idempotency_key": uuid.uuid4().hex,
            "package_plan_id": plan["id"],
            "customer_id": order["customer_id"],
            "method": "pix",
        },
    )
    assert sold.status_code == 201, sold.text

    attendant = login(shop.attendant_email)
    holders = attendant.get("/api/customer-packages").json()
    assert [(h["customer_name"], h["package_plan_id"], h["balance"]) for h in holders] == [
        ("Ana Souza", plan["id"], 5)
    ]
    members = attendant.get("/api/loyalty/members").json()
    assert members == [
        {
            "customer_id": order["customer_id"],
            "customer_name": "Ana Souza",
            "stamps": 1,
            "rewards_available": 0,
        }
    ]
    assert tablet.get("/api/customer-packages").status_code == 403
    assert tablet.get("/api/loyalty/members").status_code == 403
    other = login(other_shop.owner_email)
    assert other.get("/api/customer-packages").json() == []
    assert other.get("/api/loyalty/members").json() == []
