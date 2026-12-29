"""Horário de retirada: informado na entrada, visto na fila do pátio e alterado na OS."""

from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from app.main import app
from tests.conftest import Shop, login, new_order_payload


def _in(hours: float) -> str:
    return (datetime.now(UTC) + timedelta(hours=hours)).replace(microsecond=0).isoformat()


def _same(a: str, b: str) -> bool:
    return datetime.fromisoformat(a) == datetime.fromisoformat(b)


def test_pickup_goes_from_entry_to_the_queue(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    at = _in(3)
    res = tablet.post("/api/orders", json=new_order_payload(shop, pickup_at=at))
    assert res.status_code == 201, res.text
    assert _same(res.json()["pickup_at"], at)
    # Sem horário a entrada segue igual, e a fila continua por ordem de chegada.
    late = tablet.post("/api/orders", json=new_order_payload(shop, plate="BRA2E19"))
    assert late.status_code == 201, late.text
    first, second = tablet.get("/api/orders/board").json()["queued"]
    assert _same(first["pickup_at"], at)
    assert second["pickup_at"] is None


def test_pickup_in_the_past_or_without_zone_is_refused(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    past = tablet.post("/api/orders", json=new_order_payload(shop, pickup_at=_in(-2)))
    assert past.status_code == 400
    assert past.json()["error"]["code"] == "pickup_past"
    naive = new_order_payload(shop, pickup_at="2026-12-29T18:00:00")
    assert tablet.post("/api/orders", json=naive).status_code == 422
    assert tablet.get("/api/orders/board").json()["queued"] == []


def test_change_and_clear_pickup(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = tablet.post("/api/orders", json=new_order_payload(shop, pickup_at=_in(3))).json()
    url = f"/api/orders/{order['id']}/pickup"
    sooner = _in(1)
    changed = tablet.put(url, json={"version": order["version"], "pickup_at": sooner})
    assert changed.status_code == 200, changed.text
    assert _same(changed.json()["pickup_at"], sooner)
    # Outro aparelho com a versão antiga não passa por cima.
    stale = tablet.put(url, json={"version": order["version"], "pickup_at": None})
    assert stale.status_code == 409
    cleared = tablet.put(url, json={"version": changed.json()["version"], "pickup_at": None})
    assert cleared.json()["pickup_at"] is None


def test_pickup_of_closed_order_does_not_change(shop: Shop) -> None:
    owner = login(shop.owner_email)
    order = owner.post("/api/orders", json=new_order_payload(shop)).json()
    done = owner.post(f"/api/orders/{order['id']}/cancel", json={"reason": "Desistiu"}).json()
    res = owner.put(
        f"/api/orders/{order['id']}/pickup",
        json={"version": done["version"], "pickup_at": _in(1)},
    )
    assert res.status_code == 409


def test_who_can_change_pickup(shop: Shop) -> None:
    order = login(shop.tablet_email).post("/api/orders", json=new_order_payload(shop)).json()
    url, version = f"/api/orders/{order['id']}/pickup", order["version"]
    assert TestClient(app).put(url, json={"version": version, "pickup_at": None}).status_code == 401
    for email in (shop.tablet_email, shop.attendant_email, shop.owner_email):
        res = login(email).put(url, json={"version": version, "pickup_at": _in(2)})
        assert res.status_code == 200, res.text
        version = res.json()["version"]
