"""Observação da entrada: aparece no card do pátio, sem abrir a OS."""

from fastapi.testclient import TestClient

from app.main import app
from tests.conftest import Shop, login, new_order_payload

NOTE = "Atenção ao banco traseiro"


def test_note_goes_from_entry_to_the_card(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    res = tablet.post("/api/orders", json=new_order_payload(shop, notes=NOTE))
    assert res.status_code == 201, res.text
    order = res.json()
    assert order["notes"] == NOTE
    plain = tablet.post("/api/orders", json=new_order_payload(shop, plate="BRA2E19"))
    assert plain.status_code == 201, plain.text
    first, second = tablet.get("/api/orders/board").json()["queued"]
    assert first["notes"] == NOTE
    assert second["notes"] is None
    # Continua no card nas etapas seguintes.
    started = tablet.post(f"/api/orders/{order['id']}/start", json={"version": order["version"]})
    assert started.status_code == 200, started.text
    assert tablet.get("/api/orders/board").json()["in_progress"][0]["notes"] == NOTE


def test_who_sees_the_note(shop: Shop, other_shop: Shop) -> None:
    created = login(shop.tablet_email).post("/api/orders", json=new_order_payload(shop, notes=NOTE))
    assert created.status_code == 201, created.text
    assert TestClient(app).get("/api/orders/board").status_code == 401
    for email in (shop.tablet_email, shop.attendant_email, shop.owner_email):
        assert login(email).get("/api/orders/board").json()["queued"][0]["notes"] == NOTE
    # Outro lava-rápido não vê o carro nem a observação.
    assert NOTE not in login(other_shop.tablet_email).get("/api/orders/board").text
