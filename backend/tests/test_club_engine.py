"""Clube como motor de recorrência: gasto total completo, clube de cada cliente, mensagens
prontas (cobrança, lembretes, ofertas) e campanhas pelo clube."""

import uuid
from typing import Any
from urllib.parse import unquote

from fastapi.testclient import TestClient

from tests.conftest import Shop, login
from tests.test_recurring import _again, _order, _pay, _plan, _subscribe, _today


def _package(owner: TestClient, shop: Shop, quantity: int = 3) -> dict[str, Any]:
    res = owner.post(
        "/api/package-plans",
        json={
            "name": "Combo 3 lavagens",
            "service_id": str(shop.service_wash),
            "vehicle_type_id": str(shop.type_small),
            "quantity": quantity,
            "price_cents": 12000,
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def _sell(client: TestClient, plan: dict[str, Any], customer_id: str) -> dict[str, Any]:
    res = client.post(
        "/api/customer-packages",
        json={
            "idempotency_key": uuid.uuid4().hex,
            "package_plan_id": plan["id"],
            "customer_id": customer_id,
            "method": "pix",
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def _row(owner: TestClient, customer_id: str) -> dict[str, Any]:
    rows = owner.get("/api/customers", params={"limit": 1000}).json()
    return next(r for r in rows if r["id"] == customer_id)


def test_total_spent_counts_washes_fees_and_packages_once(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    first = _order(tablet, shop)
    assert _pay(tablet, first).status_code == 200  # lavagem paga: 4.000
    cid = first["customer_id"]
    plan = _plan(owner, shop)
    sub = _subscribe(owner, plan, first["vehicle_id"], _today())
    owner.post(
        f"/api/subscription-charges/{sub['charges'][0]['id']}/pay",
        json={"idempotency_key": uuid.uuid4().hex, "method": "pix"},
    )  # mensalidade: 10.000
    pkg = _sell(owner, _package(owner, shop), cid)  # pacote: 12.000
    used = _pay(tablet, _again(tablet, shop, first["vehicle_id"]), "package", pkg["id"])
    assert used.status_code == 200  # lavagem do pacote: zero

    wash = first["total_cents"]
    total = wash + 10000 + 12000
    assert owner.get(f"/api/customers/{cid}").json()["stats"]["total_spent_cents"] == total
    assert _row(owner, cid)["stats"]["total_spent_cents"] == total

    spending = owner.get(f"/api/customers/{cid}/spending").json()
    assert spending["total_cents"] == total
    assert spending["washes_cents"] == wash
    assert spending["subscriptions_cents"] == 10000
    assert spending["packages_cents"] == 12000
    kinds = sorted(i["kind"] for i in spending["items"])
    assert kinds == ["package", "subscription", "wash", "wash"]
    covered = [i for i in spending["items"] if i["kind"] == "wash" and i["amount_cents"] == 0]
    assert covered and "Usou o pacote" in covered[0]["detail"]


def test_customer_list_shows_club_of_each_customer(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    first = _order(tablet, shop)
    cid = first["customer_id"]
    plain = _row(owner, cid)["club"]
    assert plain["subscriptions"] == [] and plain["packages"] == []
    assert plain["loyalty_missing"] is None  # fidelidade desligada

    plan = _plan(owner, shop)
    _subscribe(owner, plan, first["vehicle_id"], _today())  # 1ª mensalidade fica em aberto
    pkg_plan = _package(owner, shop)
    _sell(owner, pkg_plan, cid)
    owner.put(
        "/api/loyalty/settings",
        json={
            "enabled": True,
            "washes_required": 5,
            "reward_service_id": str(shop.service_wash),
            "counted_service_ids": [str(shop.service_wash)],
            "referral_discount_cents": 0,
        },
    )
    assert _pay(tablet, first).status_code == 200  # 1 carimbo
    club = _row(owner, cid)["club"]
    assert [s["plan_id"] for s in club["subscriptions"]] == [plan["id"]]
    assert [p["package_plan_id"] for p in club["packages"]] == [pkg_plan["id"]]
    assert club["packages"][0]["balance"] == 3
    assert club["stamps"] == 1 and club["loyalty_missing"] == 4


def test_ready_messages_for_one_customer(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    first = _order(tablet, shop)
    cid = first["customer_id"]
    _plan(owner, shop)
    pkg_plan = _package(owner, shop)
    owner.put(
        "/api/loyalty/settings",
        json={
            "enabled": True,
            "washes_required": 5,
            "reward_service_id": str(shop.service_wash),
            "counted_service_ids": [str(shop.service_wash)],
            "referral_discount_cents": 0,
        },
    )
    assert _pay(tablet, first).status_code == 200

    # Sem assinatura e sem pacote: fidelidade e as duas ofertas (aceita promoções).
    msgs = {m["key"]: m for m in owner.get(f"/api/customers/{cid}/club-messages").json()}
    assert set(msgs) == {"loyalty_progress", "offer_subscriptions", "offer_packages"}
    assert "Faltam 4 lavagens" in msgs["loyalty_progress"]["text"]
    assert "Plano Mensal: R$ 100,00/mês" in msgs["offer_subscriptions"]["text"]
    assert "R$ 120,00" in unquote(msgs["offer_packages"]["whatsapp_url"])

    _sell(owner, pkg_plan, cid)
    msgs = {m["key"]: m for m in owner.get(f"/api/customers/{cid}/club-messages").json()}
    assert "package_use" in msgs and "offer_packages" not in msgs
    assert "3 lavagens no pacote Combo 3 lavagens" in msgs["package_use"]["text"]


def test_debt_message_and_service_campaign_reaches_non_marketing(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    first = _order(tablet, shop)
    cid = first["customer_id"]
    # Cliente não aceita promoções e ficou devendo a lavagem.
    cust = owner.get(f"/api/customers/{cid}").json()["customer"]
    cust.update({"accepts_marketing": False, "whatsapp": "43991234501"})
    assert owner.put(f"/api/customers/{cid}", json=cust).status_code == 200
    ready = tablet.post(f"/api/orders/{first['id']}/ready", json={"version": first["version"]})
    later = tablet.post(
        f"/api/orders/{first['id']}/pay",
        json={
            "version": ready.json()["order"]["version"],
            "idempotency_key": uuid.uuid4().hex,
            "method": "later",
        },
    )
    assert later.status_code == 200, later.text
    msgs = {m["key"] for m in owner.get(f"/api/customers/{cid}/club-messages").json()}
    assert "debt" in msgs and "offer_subscriptions" not in msgs

    # Oferta não chega a quem não aceitou; cobrança chega.
    offer = owner.post("/api/campaigns/preview", json={"club": "debtor"}).json()
    assert offer["count"] == 0
    charge = owner.post(
        "/api/campaigns/preview", json={"club": "debtor", "service_message": True}
    ).json()
    assert charge["count"] == 1
    # Aviso de serviço para quem não é do clube nem deve: recusado.
    bad = owner.post("/api/campaigns/preview", json={"club": "none", "service_message": True})
    assert bad.status_code == 400

    created = owner.post(
        "/api/campaigns",
        json={
            "name": "Cobrança",
            "message": "Olá, {nome}! Consta {devendo} em aberto no {lava-rápido}.",
            "filters": {"customer_ids": [cid], "service_message": True},
        },
    )
    assert created.status_code == 201, created.text
    url = unquote(created.json()["people"][0]["whatsapp_url"])
    assert "Consta R$ " in url and "{devendo}" not in url


def test_campaign_club_filters(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    first = _order(tablet, shop)
    plan = _plan(owner, shop)
    count = lambda body: owner.post("/api/campaigns/preview", json=body).json()["count"]  # noqa: E731
    assert count({"club": "none"}) == 1
    assert count({"club": "subscriber"}) == 0
    _subscribe(owner, plan, first["vehicle_id"], _today())
    assert count({"club": "none"}) == 0
    assert count({"club": "no_package"}) == 1
    assert count({"subscription_plan_id": plan["id"]}) == 1
    assert count({"club": "no_subscription"}) == 0


def test_club_endpoints_permissions_and_isolation(shop: Shop, other_shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    attendant = login(shop.attendant_email)
    first = _order(tablet, shop)
    cid = first["customer_id"]
    assert attendant.get(f"/api/customers/{cid}/spending").status_code == 200
    # Cobrança e lembretes são gestão: só o dono.
    assert attendant.get(f"/api/customers/{cid}/club-messages").status_code == 403
    assert attendant.get("/api/subscription-charges/overdue").status_code == 403
    assert tablet.get(f"/api/customers/{cid}/spending").status_code == 403
    assert tablet.get(f"/api/customers/{cid}/club-messages").status_code == 403
    assert attendant.post("/api/campaigns/preview", json={"club": "none"}).status_code == 403
    assert owner.get("/api/message-templates/club-fields").status_code == 200

    other = login(other_shop.owner_email)
    assert other.get(f"/api/customers/{cid}/spending").status_code == 404
    assert other.get(f"/api/customers/{cid}/club-messages").status_code == 404
    leaked = other.post("/api/campaigns/preview", json={"customer_ids": [cid]}).json()
    assert leaked["count"] == 0


def test_delete_plan_and_package(shop: Shop, other_shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    attendant = login(shop.attendant_email)
    other = login(other_shop.owner_email)
    first = _order(tablet, shop)
    plan = _plan(owner, shop)
    sub = _subscribe(owner, plan, first["vehicle_id"], _today())

    # Só o dono exclui, e nunca de outro lava-rápido.
    assert attendant.delete(f"/api/subscription-plans/{plan['id']}").status_code == 403
    assert other.delete(f"/api/subscription-plans/{plan['id']}").status_code == 404

    # Com alguém assinando não dá: cancela antes ou pausa.
    blocked = owner.delete(f"/api/subscription-plans/{plan['id']}")
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "plan_in_use"
    owner.post(f"/api/subscriptions/{sub['id']}/cancel")
    assert owner.delete(f"/api/subscription-plans/{plan['id']}").status_code == 200
    assert all(p["id"] != plan["id"] for p in owner.get("/api/subscription-plans").json())
    assert owner.delete(f"/api/subscription-plans/{plan['id']}").status_code == 409
    # A assinatura cancelada continua no histórico.
    assert owner.get(f"/api/subscriptions/{sub['id']}").status_code == 200

    # Pacote: sai da venda, quem comprou continua com as lavagens.
    pkg = _package(owner, shop)
    bought = _sell(owner, pkg, first["customer_id"])
    assert attendant.delete(f"/api/package-plans/{pkg['id']}").status_code == 403
    assert other.delete(f"/api/package-plans/{pkg['id']}").status_code == 404
    assert owner.delete(f"/api/package-plans/{pkg['id']}").status_code == 200
    assert all(p["id"] != pkg["id"] for p in owner.get("/api/package-plans").json())
    holders = owner.get("/api/customer-packages").json()
    assert any(h["id"] == bought["id"] and h["balance"] == 3 for h in holders)
    again = owner.post(
        "/api/customer-packages",
        json={
            "idempotency_key": uuid.uuid4().hex,
            "package_plan_id": pkg["id"],
            "customer_id": first["customer_id"],
            "method": "pix",
        },
    )
    assert again.status_code == 400
    assert (
        owner.put(
            f"/api/package-plans/{pkg['id']}",
            json={
                "name": "Combo novo",
                "service_id": pkg["service_id"],
                "vehicle_type_id": pkg["vehicle_type_id"],
                "quantity": 3,
                "price_cents": 12000,
            },
        ).status_code
        == 404
    )
