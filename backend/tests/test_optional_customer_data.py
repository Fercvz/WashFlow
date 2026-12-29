"""E-mail, CPF e aniversário opcionais: a ficha pode ser completada depois."""

from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.db import SessionLocal, set_tenant
from app.modules.notifications.models import Job, JobKind
from tests.conftest import CUSTOMER, Shop, login, new_order_payload

BASIC = {"name": "Ana Souza", "whatsapp": "(43) 99123-4501"}
BLANK = {**BASIC, "email": "", "cpf": "", "birth_date": ""}
BRUNO = {"name": "Bruno Lima", "whatsapp": "(43) 98888-1111"}


def _enter(client: TestClient, shop: Shop, plate: str, customer: dict[str, Any]) -> dict[str, Any]:
    res = client.post("/api/orders", json=new_order_payload(shop, plate=plate, customer=customer))
    assert res.status_code == 201, res.text
    return res.json()


def _customer(client: TestClient, customer_id: str) -> dict[str, Any]:
    return client.get(f"/api/customers/{customer_id}").json()["customer"]


@pytest.mark.parametrize("profile", ["tablet_email", "attendant_email", "owner_email"])
@pytest.mark.parametrize("data", [BASIC, BLANK])
def test_entry_with_only_name_and_whatsapp(shop: Shop, profile: str, data: dict[str, Any]) -> None:
    order = _enter(login(getattr(shop, profile)), shop, "ABC1234", data)
    saved = _customer(login(shop.owner_email), order["customer_id"])
    assert (saved["email"], saved["cpf"], saved["birth_date"]) == ("", "", None)
    # Sem e-mail não há para quem mandar as boas-vindas.
    with SessionLocal() as db:
        set_tenant(db, shop.tenant_id)
        assert db.scalars(select(Job).where(Job.kind == JobKind.EMAIL)).all() == []


def test_customers_without_cpf_are_not_mixed_up(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    walk_in = tablet.post(
        "/api/orders", json=new_order_payload(shop, plate="AAA1A11", customer=None, walk_in=True)
    ).json()
    ana = _enter(tablet, shop, "ABC1234", BASIC)
    bruno = _enter(tablet, shop, "BRA2E19", BRUNO)
    family = _enter(tablet, shop, "CCC1C11", {**BASIC, "name": "Carlos Souza"})
    ids = {o["customer_id"] for o in (walk_in, ana, bruno, family)}
    assert len(ids) == 4


def test_second_car_goes_to_same_customer_and_completes_data(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    first = _enter(tablet, shop, "ABC1234", BASIC)
    second = _enter(tablet, shop, "BRA2E19", {**BASIC, "name": "ana souza"})
    third = _enter(tablet, shop, "CCC1C11", CUSTOMER)
    assert first["customer_id"] == second["customer_id"] == third["customer_id"]
    saved = _customer(login(shop.owner_email), first["customer_id"])
    assert saved["cpf"] == "52998224725"
    assert saved["email"] == "ana@exemplo.com"
    assert saved["birth_date"] == "1990-05-10"


def test_register_then_edit_later(shop: Shop) -> None:
    owner = login(shop.owner_email)
    res = owner.post("/api/customers", json=BLANK)
    assert res.status_code == 201, res.text
    path = f"/api/customers/{res.json()['id']}"
    assert owner.post("/api/customers", json=BASIC).json()["error"]["code"] == "customer_exists"
    assert owner.put(path, json={**BASIC, "cpf": "111.111.111-11"}).status_code == 400
    assert owner.put(path, json={**BASIC, "email": "ana@"}).status_code == 422

    assert owner.put(path, json=CUSTOMER).status_code == 200
    assert _customer(owner, res.json()["id"])["birth_date"] == "1990-05-10"
    assert owner.put(path, json=CUSTOMER).status_code == 200  # o próprio CPF não conflita

    # O CPF de outra pessoa não entra em uma segunda ficha.
    bruno = owner.post("/api/customers", json=BRUNO).json()
    clash = owner.put(f"/api/customers/{bruno['id']}", json={**BRUNO, "cpf": CUSTOMER["cpf"]})
    assert clash.status_code == 409 and clash.json()["error"]["code"] == "cpf_exists"


def test_permissions_and_isolation(shop: Shop, other_shop: Shop) -> None:
    assert login(shop.tablet_email).post("/api/customers", json=BASIC).status_code == 403
    mine = login(shop.owner_email).post("/api/customers", json=BASIC).json()
    # Mesmo nome e WhatsApp em outro lava-rápido: outra ficha, sem enxergar esta.
    other = login(other_shop.owner_email)
    theirs = other.post("/api/customers", json=BASIC)
    assert theirs.status_code == 201 and theirs.json()["id"] != mine["id"]
    assert other.put(f"/api/customers/{mine['id']}", json=CUSTOMER).status_code == 404


def test_portal_and_export_without_data(shop: Shop) -> None:
    owner = login(shop.owner_email)
    order = _enter(owner, shop, "ABC1234", {**BASIC, "accepts_marketing": True})
    url = owner.get(f"/api/customers/{order['customer_id']}/link").json()["url"]
    path = f"/api/public/{shop.slug}/links/{url.rstrip('/').split('/')[-1]}"
    page = owner.get(path)
    assert page.status_code == 200, page.text
    profile = page.json()["profile"]
    assert (profile["email"], profile["birth_date"], profile["cpf_masked"]) == ("", None, "")
    saved = owner.put(
        f"{path}/profile",
        json={**BASIC, "email": "", "birth_date": None, "accepts_marketing": True},
    )
    assert saved.status_code == 200, saved.text
    assert owner.get(f"/api/customers/{order['customer_id']}/export").status_code == 200


@pytest.mark.parametrize("profile", ["tablet_email", "attendant_email", "owner_email"])
def test_yard_card_shows_phone_only_when_informed(shop: Shop, profile: str) -> None:
    client = login(getattr(shop, profile))
    _enter(client, shop, "ABC1234", BASIC)
    walk_in = new_order_payload(shop, plate="BRA2E19", customer=None, walk_in=True)
    assert client.post("/api/orders", json=walk_in).status_code == 201
    first, second = client.get("/api/orders/board").json()["queued"]
    assert first["customer_whatsapp"] == "5543991234501"
    assert second["customer_whatsapp"] == ""
