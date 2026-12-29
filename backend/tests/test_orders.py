"""Fluxo da OS de ponta a ponta, com banco real."""

import uuid
from datetime import timedelta

from app.core.db import SessionLocal, set_tenant
from app.modules.service_orders.models import ServiceOrder
from tests.conftest import CUSTOMER, Shop, login, new_order_payload


def _create(client, shop: Shop, **kw):  # type: ignore[no-untyped-def]
    res = client.post("/api/orders", json=new_order_payload(shop, **kw))
    assert res.status_code == 201, res.text
    return res.json()


def test_entry_ready_paid(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _create(tablet, shop)
    assert order["number"] == 1
    assert order["status"] == "queued"  # entrou: fica na fila até alguém iniciar
    assert order["total_cents"] == 7000
    assert order["plate"] == "ABC-1234"

    ready = tablet.post(f"/api/orders/{order['id']}/ready", json={"version": order["version"]})
    assert ready.status_code == 200, ready.text
    body = ready.json()
    assert body["order"]["status"] == "ready"
    assert body["whatsapp_url"].startswith("https://wa.me/5543991234501?text=")
    assert "Ana" in body["message"] and "R$ 70,00" in body["message"]
    assert "{link}" not in body["message"]
    assert f"/c/{shop.slug}/m/" in body["message"]  # link pessoal do cliente

    paid = tablet.post(
        f"/api/orders/{order['id']}/pay",
        json={
            "version": body["order"]["version"],
            "idempotency_key": uuid.uuid4().hex,
            "method": "pix",
            "acting_employee_id": str(shop.employee_id),
        },
    )
    assert paid.status_code == 200, paid.text
    assert paid.json()["status"] == "delivered"
    assert paid.json()["payment_status"] == "paid"
    assert paid.json()["payment"]["recorded_by"] == "João (tablet)"

    dash = login(shop.owner_email).get("/api/dashboard").json()
    assert dash["revenue_today_cents"] == 7000
    assert dash["washes_today"] == 1
    assert dash["average_ticket_cents"] == 7000


def test_double_tap_creates_one_order(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    key = uuid.uuid4().hex
    first = _create(tablet, shop, key=key)
    second = tablet.post("/api/orders", json=new_order_payload(shop, key=key))
    assert second.status_code == 201
    assert second.json()["id"] == first["id"]
    third = _create(tablet, shop, plate="BRA2E19")
    assert third["number"] == 2  # a numeração não pulou


def test_payment_is_idempotent(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _create(tablet, shop)
    ready = tablet.post(
        f"/api/orders/{order['id']}/ready", json={"version": order["version"]}
    ).json()["order"]
    pay = {"version": ready["version"], "idempotency_key": uuid.uuid4().hex, "method": "cash"}
    assert tablet.post(f"/api/orders/{order['id']}/pay", json=pay).status_code == 200
    again = tablet.post(f"/api/orders/{order['id']}/pay", json=pay)
    assert again.status_code == 200
    dash = login(shop.owner_email).get("/api/dashboard").json()
    assert dash["revenue_today_cents"] == 7000  # contado uma vez só


def test_stale_version_is_rejected(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _create(tablet, shop)
    assert (
        tablet.post(
            f"/api/orders/{order['id']}/ready", json={"version": order["version"]}
        ).status_code
        == 200
    )
    res = tablet.post(f"/api/orders/{order['id']}/ready/undo", json={"version": order["version"]})
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "stale_version"


def test_same_car_cannot_have_two_open_orders(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _create(tablet, shop)
    res = tablet.post(
        "/api/orders",
        json={
            "idempotency_key": uuid.uuid4().hex,
            "vehicle_id": order["vehicle_id"],
            "items": [{"kind": "service", "service_id": str(shop.service_wash)}],
            "employee_id": str(shop.employee_id),
        },
    )
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "order_open"


def test_old_plate_is_same_car_as_mercosul(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    _create(tablet, shop, plate="ABC1234")
    res = tablet.post("/api/orders", json=new_order_payload(shop, plate="ABC1C34"))
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "plate_exists"
    found = tablet.get("/api/vehicles/lookup", params={"plate": "ABC1C3"}).json()
    assert [v["vehicle"]["plate_display"] for v in found] == ["ABC-1234"]
    assert found[0]["whatsapp_end"] == "4501"  # o tablet não vê o número inteiro


def test_service_not_offered_for_vehicle_type(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    payload = new_order_payload(shop)
    payload["vehicle"]["vehicle_type_id"] = str(shop.type_moto)
    payload["items"] = [{"kind": "service", "service_id": str(shop.service_polish)}]
    res = tablet.post("/api/orders", json=payload)
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "service_not_offered"


def test_name_and_whatsapp_are_required_and_cpf_is_checked(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    payload = new_order_payload(shop)
    payload["customer"] = {k: v for k, v in CUSTOMER.items() if k != "whatsapp"}
    assert tablet.post("/api/orders", json=payload).status_code == 422
    payload["customer"] = {**CUSTOMER, "cpf": "111.111.111-11"}
    res = tablet.post("/api/orders", json=payload)
    assert res.status_code == 400 and res.json()["error"]["code"] == "invalid_cpf"


def test_second_car_of_same_customer_reuses_cpf(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    first = _create(tablet, shop, plate="ABC1234")
    second = _create(tablet, shop, plate="BRA2E19")
    assert second["customer_id"] == first["customer_id"]


def test_car_without_plate(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    payload = new_order_payload(shop)
    payload["vehicle"] = {
        "no_plate": True,
        "model": "T-Cross",
        "color": "Branco",
        "vehicle_type_id": str(shop.type_small),
    }
    res = tablet.post("/api/orders", json=payload)
    assert res.status_code == 201, res.text
    assert res.json()["plate"].startswith("Sem placa")


def test_discount_records_who_gave_it(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _create(
        tablet,
        shop,
        items=[
            {"kind": "service", "service_id": str(shop.service_wash)},
            {"kind": "product", "product_id": str(shop.product_id), "quantity": 2},
        ],
    )
    assert order["total_cents"] == 10000
    res = tablet.put(
        f"/api/orders/{order['id']}/discount",
        json={
            "version": order["version"],
            "discount_cents": 1000,
            "acting_employee_id": str(shop.employee_id),
        },
    )
    assert res.status_code == 200, res.text
    assert res.json()["total_cents"] == 9000
    assert res.json()["discount_by"] == "João (tablet)"
    too_big = tablet.put(
        f"/api/orders/{order['id']}/discount",
        json={"version": res.json()["version"], "discount_cents": 20000},
    )
    assert too_big.status_code == 400


def test_pay_later_then_settle(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _create(tablet, shop)
    ready = tablet.post(
        f"/api/orders/{order['id']}/ready", json={"version": order["version"]}
    ).json()["order"]
    later = tablet.post(
        f"/api/orders/{order['id']}/pay",
        json={"version": ready["version"], "idempotency_key": uuid.uuid4().hex, "method": "later"},
    ).json()
    assert later["payment_status"] == "receivable"
    owner = login(shop.owner_email)
    dash = owner.get("/api/dashboard").json()
    assert dash["receivable_cents"] == 7000 and dash["revenue_today_cents"] == 0
    assert (
        tablet.post(
            f"/api/orders/{order['id']}/settle",
            json={"idempotency_key": uuid.uuid4().hex, "method": "pix"},
        ).status_code
        == 403
    )
    settled = owner.post(
        f"/api/orders/{order['id']}/settle",
        json={"idempotency_key": uuid.uuid4().hex, "method": "pix"},
    ).json()
    assert settled["payment_status"] == "paid"
    dash = owner.get("/api/dashboard").json()
    assert dash["receivable_cents"] == 0 and dash["revenue_today_cents"] == 7000


def test_undo_payment_voids_it(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _create(tablet, shop)
    ready = tablet.post(
        f"/api/orders/{order['id']}/ready", json={"version": order["version"]}
    ).json()["order"]
    paid = tablet.post(
        f"/api/orders/{order['id']}/pay",
        json={"version": ready["version"], "idempotency_key": uuid.uuid4().hex, "method": "debit"},
    ).json()
    undone = tablet.post(f"/api/orders/{order['id']}/pay/undo", json={"version": paid["version"]})
    assert undone.status_code == 200, undone.text
    assert undone.json()["status"] == "ready" and undone.json()["payment"] is None
    assert login(shop.owner_email).get("/api/dashboard").json()["revenue_today_cents"] == 0


def test_tablet_steps_back_one_stage_at_a_time(shop: Shop) -> None:
    """Pronta → em andamento → na fila, no login do tablet."""
    tablet = login(shop.tablet_email)
    order = _create(tablet, shop)
    url = f"/api/orders/{order['id']}"
    started = tablet.post(f"{url}/start", json={"version": order["version"]}).json()
    ready = tablet.post(f"{url}/ready", json={"version": started["version"]}).json()["order"]

    working = tablet.post(f"{url}/ready/undo", json={"version": ready["version"]})
    assert working.status_code == 200, working.text
    assert working.json()["status"] == "in_progress" and working.json()["ready_at"] is None
    queued = tablet.post(f"{url}/start/undo", json={"version": working.json()["version"]})
    assert queued.status_code == 200, queued.text
    assert queued.json()["status"] == "queued" and queued.json()["started_at"] is None


def test_tablet_cannot_undo_payment_after_two_minutes(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _create(tablet, shop)
    url = f"/api/orders/{order['id']}"
    ready = tablet.post(f"{url}/ready", json={"version": order["version"]}).json()["order"]
    pay = {"version": ready["version"], "idempotency_key": uuid.uuid4().hex, "method": "cash"}
    assert tablet.post(f"{url}/pay", json=pay).status_code == 200
    with SessionLocal() as db, db.begin():
        set_tenant(db, shop.tenant_id)
        saved = db.get(ServiceOrder, uuid.UUID(order["id"]))
        assert saved is not None and saved.delivered_at is not None
        saved.delivered_at -= timedelta(minutes=3)

    paid = tablet.get(url).json()
    late = tablet.post(f"{url}/pay/undo", json={"version": paid["version"]})
    assert late.status_code == 409
    assert late.json()["error"]["code"] == "undo_expired"
    owner = login(shop.owner_email)
    fixed = owner.post(f"{url}/pay/undo", json={"version": paid["version"]})
    assert fixed.status_code == 200, fixed.text


def test_tablet_requests_cancel_and_owner_approves(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _create(tablet, shop)
    assert (
        tablet.post(f"/api/orders/{order['id']}/cancel", json={"reason": "erro"}).status_code == 403
    )
    req = tablet.post(
        f"/api/orders/{order['id']}/cancel-request",
        json={"reason": "Entrada duplicada", "acting_employee_id": str(shop.employee_id)},
    )
    assert req.status_code == 201
    board = tablet.get("/api/orders/board").json()
    assert board["queued"][0]["cancel_pending"] is True

    owner = login(shop.owner_email)
    pending = owner.get("/api/cancel-requests").json()
    assert len(pending) == 1 and pending[0]["requested_by"] == "João (tablet)"
    assert (
        owner.post(
            f"/api/cancel-requests/{pending[0]['id']}/decide", json={"approve": True}
        ).status_code
        == 200
    )
    final = owner.get(f"/api/orders/{order['id']}").json()
    assert final["status"] == "cancelled" and "Entrada duplicada" in final["cancel_reason"]
    assert owner.get("/api/dashboard").json()["washes_today"] == 0


def test_new_car_waits_in_queue_until_started(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _create(tablet, shop)
    board = tablet.get("/api/orders/board").json()
    assert [c["id"] for c in board["queued"]] == [order["id"]]
    assert board["in_progress"] == []

    started = tablet.post(f"/api/orders/{order['id']}/start", json={"version": order["version"]})
    assert started.status_code == 200, started.text
    assert started.json()["status"] == "in_progress"
    assert started.json()["started_at"] is not None
    board = tablet.get("/api/orders/board").json()
    assert board["queued"] == [] and [c["id"] for c in board["in_progress"]] == [order["id"]]

    # Iniciar duas vezes não passa; Desfazer volta para a fila.
    again = tablet.post(
        f"/api/orders/{order['id']}/start", json={"version": started.json()["version"]}
    )
    assert again.status_code == 409
    undo = tablet.post(
        f"/api/orders/{order['id']}/start/undo", json={"version": started.json()["version"]}
    )
    assert undo.status_code == 200, undo.text
    assert undo.json()["status"] == "queued" and undo.json()["started_at"] is None


def test_start_permissions_by_role(shop: Shop) -> None:
    from fastapi.testclient import TestClient

    from app.main import app

    emails = (shop.owner_email, shop.attendant_email, shop.tablet_email)
    for email, plate in zip(emails, ("QZA1B23", "QZB1C23", "QZC1D23"), strict=True):
        client = login(email)
        order = _create(client, shop, plate=plate)
        res = client.post(f"/api/orders/{order['id']}/start", json={"version": order["version"]})
        assert res.status_code == 200, (email, res.text)
    anon = TestClient(app).post(f"/api/orders/{order['id']}/start", json={"version": 1})
    assert anon.status_code == 401
