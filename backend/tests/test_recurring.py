"""Incremento 4: assinaturas, pacotes, fidelidade, indicação e promoções.

O foco é o dinheiro: nenhum valor contado em dobro."""

import uuid
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient

from tests.conftest import CUSTOMER, Shop, login, new_order_payload

SP = ZoneInfo("America/Sao_Paulo")


def _cpf(seed: int) -> str:
    base = [int(c) for c in f"{seed:09d}"]
    for size in (9, 10):
        total = sum(d * (size + 1 - i) for i, d in enumerate(base))
        base.append((total * 10) % 11 % 10)
    return "".join(map(str, base))


def _today() -> date:
    return datetime.now(SP).date()


def _order(client: TestClient, shop: Shop, plate: str = "ABC1234", **kw: Any) -> dict[str, Any]:
    res = client.post("/api/orders", json=new_order_payload(shop, plate=plate, **kw))
    assert res.status_code == 201, res.text
    return res.json()


def _again(
    client: TestClient, shop: Shop, vehicle_id: str, services: list[str] | None = None
) -> dict[str, Any]:
    res = client.post(
        "/api/orders",
        json={
            "idempotency_key": uuid.uuid4().hex,
            "vehicle_id": vehicle_id,
            "items": [
                {"kind": "service", "service_id": s} for s in (services or [str(shop.service_wash)])
            ],
            "employee_id": str(shop.employee_id),
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def _pay(
    client: TestClient, order: dict[str, Any], method: str = "pix", benefit: str | None = None
) -> Any:
    ready = client.post(
        f"/api/orders/{order['id']}/ready", json={"version": order["version"]}
    ).json()
    return client.post(
        f"/api/orders/{order['id']}/pay",
        json={
            "version": ready["order"]["version"],
            "idempotency_key": uuid.uuid4().hex,
            "method": method,
            "benefit_id": benefit,
        },
    )


def _revenue(owner: TestClient) -> int:
    return int(owner.get("/api/dashboard").json()["revenue_today_cents"])


def _plan(owner: TestClient, shop: Shop, limit: int | None = 2) -> dict[str, Any]:
    res = owner.post(
        "/api/subscription-plans",
        json={
            "name": "Plano Mensal",
            "washes_per_cycle": limit,
            "service_ids": [str(shop.service_wash)],
            "prices": [{"vehicle_type_id": str(shop.type_small), "price_cents": 10000}],
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def _subscribe(
    owner: TestClient, plan: dict[str, Any], vehicle_id: str, start: date
) -> dict[str, Any]:
    res = owner.post(
        "/api/subscriptions",
        json={
            "plan_id": plan["id"],
            "vehicle_id": vehicle_id,
            "started_on": start.isoformat(),
            "due_day": min(start.day, 28),
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def _pay_charge(owner: TestClient, charge_id: str) -> None:
    res = owner.post(
        f"/api/subscription-charges/{charge_id}/pay",
        json={"idempotency_key": uuid.uuid4().hex, "method": "pix"},
    )
    assert res.status_code == 200, res.text


# ---- 4.1 Assinaturas -------------------------------------------------------------------


def test_subscription_revenue_is_the_monthly_fee_only(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    first = _order(tablet, shop)
    assert _pay(tablet, first).status_code == 200
    base = _revenue(owner)  # 7000 da primeira lavagem
    sub = _subscribe(owner, _plan(owner, shop), first["vehicle_id"], _today())
    assert sub["state"] == "ok" and len(sub["charges"]) == 1
    # A ficha do cliente (sem carro escolhido) mostra a assinatura recém-criada.
    card = owner.get(f"/api/customers/{first['customer_id']}/benefits").json()
    assert card["subscription"]["id"] == sub["id"]
    _pay_charge(owner, sub["charges"][0]["id"])
    assert _revenue(owner) == base + 10000

    # Lavagem do assinante: valor zero, não soma de novo.
    wash = _again(tablet, shop, first["vehicle_id"])
    paid = _pay(tablet, wash, "subscription")
    assert paid.status_code == 200, paid.text
    assert paid.json()["payment"]["amount_cents"] == 0
    assert _revenue(owner) == base + 10000
    benefits = tablet.get(f"/api/orders/{wash['id']}/benefits").json()
    assert benefits["subscription"]["used_in_cycle"] == 1

    # Item fora do plano: cobra normalmente.
    mixed = _again(
        tablet, shop, first["vehicle_id"], [str(shop.service_wash), str(shop.service_polish)]
    )
    assert _pay(tablet, mixed, "subscription").status_code == 400
    tablet.post(f"/api/orders/{mixed['id']}/cancel-request", json={"reason": "teste"})
    owner.post(f"/api/orders/{mixed['id']}/cancel", json={"reason": "teste"})

    # Limite de 2 por ciclo.
    assert (
        _pay(tablet, _again(tablet, shop, first["vehicle_id"]), "subscription").status_code == 200
    )
    over = _again(tablet, shop, first["vehicle_id"])
    res = _pay(tablet, over, "subscription")
    assert res.status_code == 409 and res.json()["error"]["code"] == "subscription_limit"
    # Gasto total = lavagens pagas + mensalidade; as lavagens cobertas entram com zero.
    customer = owner.get(f"/api/customers/{first['customer_id']}").json()
    assert customer["stats"]["total_spent_cents"] == 7000 + 10000


def test_overdue_subscription_blocks_use_until_paid(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    first = _order(tablet, shop)
    _pay(tablet, first)
    sub = _subscribe(
        owner, _plan(owner, shop, None), first["vehicle_id"], _today() - timedelta(days=40)
    )
    assert sub["state"] == "overdue"
    assert len(sub["charges"]) >= 2
    late = owner.get("/api/subscription-charges/overdue").json()
    assert late and late[0]["days_late"] >= 1
    msg = owner.get(f"/api/subscription-charges/{late[0]['charge']['id']}/message").json()
    assert "mensalidade" in msg["message"] and msg["whatsapp_url"].startswith("https://wa.me/55")

    wash = _again(tablet, shop, first["vehicle_id"])
    res = _pay(tablet, wash, "subscription")
    assert res.status_code == 409 and res.json()["error"]["code"] == "subscription_overdue"
    for c in sub["charges"]:
        if c["due_date"] < _today().isoformat():
            _pay_charge(owner, c["id"])
    again = tablet.get(f"/api/orders/{wash['id']}").json()
    res = tablet.post(
        f"/api/orders/{wash['id']}/pay",
        json={
            "version": again["version"],
            "idempotency_key": uuid.uuid4().hex,
            "method": "subscription",
        },
    )
    assert res.status_code == 200, res.text


def test_one_active_subscription_per_car_and_cancel(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    first = _order(tablet, shop)
    plan = _plan(owner, shop)
    sub = _subscribe(owner, plan, first["vehicle_id"], _today())
    res = owner.post(
        "/api/subscriptions",
        json={
            "plan_id": plan["id"],
            "vehicle_id": first["vehicle_id"],
            "started_on": _today().isoformat(),
            "due_day": 5,
        },
    )
    assert res.status_code == 409
    cancelled = owner.post(f"/api/subscriptions/{sub['id']}/cancel").json()
    assert cancelled["state"] == "cancelled"
    assert owner.get("/api/subscription-charges/overdue").json() == []


# ---- 4.2 Pacotes -----------------------------------------------------------------------


def test_package_sale_is_revenue_and_use_is_zero(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    attendant = login(shop.attendant_email)
    first = _order(tablet, shop)
    _pay(tablet, first)
    plan = owner.post(
        "/api/package-plans",
        json={
            "name": "5 lavagens",
            "service_id": str(shop.service_wash),
            "vehicle_type_id": str(shop.type_small),
            "quantity": 2,
            "price_cents": 12000,
        },
    ).json()
    base = _revenue(owner)
    key = uuid.uuid4().hex
    sale = {
        "idempotency_key": key,
        "package_plan_id": plan["id"],
        "customer_id": first["customer_id"],
        "method": "pix",
    }
    sold = attendant.post("/api/customer-packages", json=sale).json()
    assert (
        attendant.post("/api/customer-packages", json=sale).json()["id"] == sold["id"]
    )  # toque duplo
    assert _revenue(owner) == base + 12000
    for _ in range(2):
        wash = _again(tablet, shop, first["vehicle_id"])
        res = _pay(tablet, wash, "package", sold["id"])
        assert res.status_code == 200, res.text
    assert _revenue(owner) == base + 12000
    empty = _pay(tablet, _again(tablet, shop, first["vehicle_id"]), "package", sold["id"])
    assert empty.status_code == 409 and empty.json()["error"]["code"] == "package_empty"
    assert tablet.get(f"/api/customers/{first['customer_id']}/benefits").json()["packages"] == []


# ---- 4.3 Fidelidade --------------------------------------------------------------------


def _loyalty(owner: TestClient, shop: Shop, **kw: Any) -> None:
    body = {
        "enabled": True,
        "washes_required": 2,
        "reward_service_id": str(shop.service_wash),
        "counted_service_ids": [str(shop.service_wash)],
        "referral_discount_cents": 0,
    }
    body.update(kw)
    res = owner.put("/api/loyalty/settings", json=body)
    assert res.status_code == 200, res.text


def test_loyalty_card_free_wash_and_undo(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    _loyalty(owner, shop)
    first = _order(tablet, shop)
    _pay(tablet, first)
    vehicle = first["vehicle_id"]
    early = _pay(tablet, _again(tablet, shop, vehicle), "loyalty")
    assert early.status_code == 409  # 1 carimbo de 2
    order2 = tablet.get(f"/api/orders/{early.request.url.path.split('/')[3]}").json()
    tablet.post(
        f"/api/orders/{order2['id']}/pay",
        json={"version": order2["version"], "idempotency_key": uuid.uuid4().hex, "method": "pix"},
    )
    card = tablet.get(f"/api/customers/{first['customer_id']}/benefits").json()["loyalty"]
    assert card["stamps"] == 2 and card["rewards_available"] == 1
    base = _revenue(owner)
    free = _again(tablet, shop, vehicle)
    paid = _pay(tablet, free, "loyalty")
    assert paid.status_code == 200, paid.text
    assert _revenue(owner) == base
    card = tablet.get(f"/api/customers/{first['customer_id']}/benefits").json()["loyalty"]
    assert card["stamps"] == 0  # a grátis não gera carimbo
    # Desfazer a lavagem grátis devolve os carimbos.
    tablet.post(f"/api/orders/{free['id']}/pay/undo", json={"version": paid.json()["version"]})
    card = tablet.get(f"/api/customers/{first['customer_id']}/benefits").json()["loyalty"]
    assert card["stamps"] == 2
    # Cartela no link do cliente.
    link = owner.get(f"/api/customers/{first['customer_id']}/link").json()["url"]
    token = link.rsplit("/", 1)[1]
    portal = (
        TestClient(login(shop.owner_email).app).get(f"/api/public/{shop.slug}/links/{token}").json()
    )
    assert portal["loyalty"]["stamps"] == 2 and portal["loyalty"]["required"] == 2


def test_subscription_wash_does_not_stamp(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    _loyalty(owner, shop, washes_required=5)
    first = _order(tablet, shop)
    _pay(tablet, first)
    sub = _subscribe(owner, _plan(owner, shop, None), first["vehicle_id"], _today())
    _pay_charge(owner, sub["charges"][0]["id"])
    _pay(tablet, _again(tablet, shop, first["vehicle_id"]), "subscription")
    card = tablet.get(f"/api/customers/{first['customer_id']}/benefits").json()["loyalty"]
    assert card["stamps"] == 1


def test_only_owner_changes_loyalty(shop: Shop) -> None:
    body = {"enabled": False}
    assert login(shop.attendant_email).put("/api/loyalty/settings", json=body).status_code == 403
    assert login(shop.tablet_email).post("/api/subscription-plans", json={}).status_code == 403
    assert login(shop.tablet_email).get("/api/subscriptions").status_code == 403
    bad = {"enabled": True, "washes_required": 5, "counted_service_ids": []}
    assert login(shop.owner_email).put("/api/loyalty/settings", json=bad).status_code == 400


# ---- 4.4 Indicação ---------------------------------------------------------------------


def test_referral_gives_discount_to_both_on_next_wash(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    _loyalty(owner, shop, enabled=False, referral_discount_cents=1000)
    ana = _order(tablet, shop)
    _pay(tablet, ana)
    code = tablet.get(f"/api/customers/{ana['customer_id']}/benefits").json()["referral_code"]
    assert code and len(code) == 6
    bruno_customer = {**CUSTOMER, "name": "Bruno Lima", "cpf": _cpf(123456789), "email": "b@x.com"}
    bruno = _order(
        tablet, shop, plate="QWE4R56", customer=bruno_customer, referral_code=code.lower()
    )
    rewards = tablet.get(f"/api/orders/{bruno['id']}/benefits").json()["referral_rewards"]
    assert len(rewards) == 1
    # Na primeira visita do indicado o desconto ainda não vale.
    res = tablet.post(
        f"/api/orders/{bruno['id']}/referral-reward",
        json={"version": bruno["version"], "reward_id": rewards[0]["id"]},
    )
    assert res.status_code == 400
    # Quem indicou usa na próxima lavagem.
    next_wash = _again(tablet, shop, ana["vehicle_id"])
    ana_reward = tablet.get(f"/api/orders/{next_wash['id']}/benefits").json()["referral_rewards"][0]
    with_discount = tablet.post(
        f"/api/orders/{next_wash['id']}/referral-reward",
        json={"version": next_wash["version"], "reward_id": ana_reward["id"]},
    ).json()
    assert with_discount["total_cents"] == 6000 and with_discount["discount_by"] == "Indicação"
    base = _revenue(owner)
    assert _pay(tablet, with_discount).json()["payment"]["amount_cents"] == 6000
    assert _revenue(owner) == base + 6000
    # Código só na primeira visita; código inválido recusado.
    assert (
        tablet.post(
            "/api/orders", json=new_order_payload(shop, plate="ZZZ1A23", referral_code=code)
        ).status_code
        == 400
    )
    other = {**CUSTOMER, "cpf": _cpf(987654321), "email": "c@x.com"}
    bad = new_order_payload(shop, plate="ZZZ1A24", customer=other, referral_code="XXXXXX")
    assert tablet.post("/api/orders", json=bad).status_code == 400


def test_referral_switch_off_keeps_coupon_value(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    _loyalty(owner, shop, enabled=False, referral_discount_cents=1500, referral_enabled=False)
    settings = owner.get("/api/loyalty/settings").json()
    assert settings["referral_enabled"] is False and settings["referral_discount_cents"] == 1500
    ana = _order(tablet, shop)
    _pay(tablet, ana)
    benefits = tablet.get(f"/api/customers/{ana['customer_id']}/benefits").json()
    assert benefits["referral_code"] is None
    # Religar volta a valer com o mesmo valor.
    _loyalty(owner, shop, enabled=False, referral_discount_cents=1500, referral_enabled=True)
    code = tablet.get(f"/api/customers/{ana['customer_id']}/benefits").json()["referral_code"]
    assert code
    # Desligada de novo: código informado na entrada é recusado.
    _loyalty(owner, shop, enabled=False, referral_discount_cents=1500, referral_enabled=False)
    other = {**CUSTOMER, "cpf": _cpf(555666777), "email": "d@x.com"}
    res = tablet.post(
        "/api/orders",
        json=new_order_payload(shop, plate="ABC9D88", customer=other, referral_code=code),
    )
    assert res.status_code == 400 and res.json()["error"]["code"] == "referral_off"


# ---- 4.5 Promoções ---------------------------------------------------------------------


def test_promotion_applies_on_entry_and_appointment(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    promo = owner.post(
        "/api/promotions",
        json={
            "name": "Dia todo",
            "weekdays": [0, 1, 2, 3, 4, 5, 6],
            "starts": "00:00",
            "ends": "23:59:59",
            "percent": 20,
        },
    )
    assert promo.status_code == 201, promo.text
    order = _order(tablet, shop)
    assert order["discount_cents"] == 1400 and order["total_cents"] == 5600
    assert order["discount_by"] == "Promoção Dia todo"
    # Produto não entra no desconto da promoção.
    items = [
        {"kind": "service", "service_id": str(shop.service_wash)},
        {"kind": "product", "product_id": str(shop.product_id), "quantity": 1},
    ]
    updated = tablet.put(
        f"/api/orders/{order['id']}/items", json={"version": order["version"], "items": items}
    ).json()
    assert updated["discount_cents"] == 1400 and updated["total_cents"] == 7100
    base = _revenue(owner)
    assert _pay(tablet, updated).json()["payment"]["amount_cents"] == 7100
    assert _revenue(owner) == base + 7100
    # Agendamento no horário da promoção já mostra o preço com desconto.
    owner.put(
        "/api/scheduling/config",
        json={
            "settings": {"online_enabled": True},
            "hours": [{"weekday": d, "opens": "08:00", "closes": "18:00"} for d in range(7)],
        },
    )
    day = _today() + timedelta(days=2)
    starts = datetime(day.year, day.month, day.day, 10, tzinfo=SP).isoformat()
    appt = tablet.post(
        "/api/appointments",
        json={
            "idempotency_key": uuid.uuid4().hex,
            "starts_at": starts,
            "vehicle_type_id": str(shop.type_small),
            "service_ids": [str(shop.service_wash)],
            "name": "Carlos",
            "whatsapp": "43991234509",
        },
    ).json()
    assert appt["total_cents"] == 5600 and appt["discount_cents"] == 1400
    bad = {"name": "X", "weekdays": [1], "starts": "12:00", "ends": "08:00", "percent": 10}
    assert owner.post("/api/promotions", json=bad).status_code in (400, 422)
    assert login(shop.attendant_email).post("/api/promotions", json=bad).status_code == 403


# ---- Isolamento ------------------------------------------------------------------------


def test_recurring_never_crosses_tenants(shop: Shop, other_shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    first = _order(tablet, shop)
    plan = _plan(owner, shop)
    sub = _subscribe(owner, plan, first["vehicle_id"], _today())
    pkg_plan = owner.post(
        "/api/package-plans",
        json={
            "name": "Pacote",
            "service_id": str(shop.service_wash),
            "vehicle_type_id": str(shop.type_small),
            "quantity": 2,
            "price_cents": 100,
        },
    ).json()
    sold = owner.post(
        "/api/customer-packages",
        json={
            "idempotency_key": uuid.uuid4().hex,
            "package_plan_id": pkg_plan["id"],
            "customer_id": first["customer_id"],
            "method": "pix",
        },
    ).json()

    other_owner, other_tablet = login(other_shop.owner_email), login(other_shop.tablet_email)
    assert other_owner.get("/api/subscriptions").json() == []
    assert other_owner.get("/api/subscription-plans").json() == []
    assert other_owner.get(f"/api/subscriptions/{sub['id']}").status_code == 404
    assert (
        other_owner.post(
            f"/api/subscription-charges/{sub['charges'][0]['id']}/pay",
            json={"idempotency_key": uuid.uuid4().hex, "method": "pix"},
        ).status_code
        == 404
    )
    assert other_owner.get(f"/api/customers/{first['customer_id']}/benefits").status_code == 404
    # Assinar o carro de outro lava-rápido, ou usar o plano dele, não dá.
    theirs = _order(other_tablet, other_shop)
    res = other_owner.post(
        "/api/subscriptions",
        json={
            "plan_id": plan["id"],
            "vehicle_id": theirs["vehicle_id"],
            "started_on": _today().isoformat(),
            "due_day": 5,
        },
    )
    assert res.status_code == 400
    # Pacote de outro lava-rápido como forma de pagamento: não encontrado.
    assert _pay(other_tablet, theirs, "package", sold["id"]).status_code == 404
    # A mensalidade de um não entra no faturamento do outro.
    _pay_charge(owner, sub["charges"][0]["id"])
    assert _revenue(other_owner) == 0


# ---- Excluir OS (só o dono) ------------------------------------------------------------


def test_owner_deletes_paid_order_and_benefits_come_back(shop: Shop) -> None:
    owner, tablet = login(shop.owner_email), login(shop.tablet_email)
    _loyalty(owner, shop, washes_required=5)
    first = _order(tablet, shop)
    paid = _pay(tablet, first).json()
    customer = first["customer_id"]
    assert tablet.get(f"/api/customers/{customer}/benefits").json()["loyalty"]["stamps"] == 1
    base = _revenue(owner)

    # Só o dono exclui; atendente e tablet não.
    body = {"version": paid["version"]}
    for who in (tablet, login(shop.attendant_email)):
        assert who.post(f"/api/orders/{first['id']}/delete", json=body).status_code == 403
    stale = owner.post(f"/api/orders/{first['id']}/delete", json={"version": 1})
    assert stale.status_code == 409

    gone = owner.post(f"/api/orders/{first['id']}/delete", json=body)
    assert gone.status_code == 200, gone.text
    out = gone.json()
    assert out["status"] == "cancelled" and out["deleted_at"] and out["payment"] is None
    assert _revenue(owner) == base - 7000  # o pix anulado sai do faturamento
    assert tablet.get(f"/api/customers/{customer}/benefits").json()["loyalty"]["stamps"] == 0
    assert all(x["id"] != first["id"] for x in owner.get("/api/orders").json())
    again = owner.post(f"/api/orders/{first['id']}/delete", json={"version": out["version"]})
    assert again.status_code == 409 and again.json()["error"]["code"] == "already_deleted"

    # Lavagem de pacote excluída volta para o saldo do pacote.
    plan = owner.post(
        "/api/package-plans",
        json={
            "name": "2 lavagens",
            "service_id": str(shop.service_wash),
            "vehicle_type_id": str(shop.type_small),
            "quantity": 2,
            "price_cents": 12000,
        },
    ).json()
    sold = owner.post(
        "/api/customer-packages",
        json={
            "idempotency_key": uuid.uuid4().hex,
            "package_plan_id": plan["id"],
            "customer_id": customer,
            "method": "pix",
        },
    ).json()
    wash = _again(tablet, shop, first["vehicle_id"])
    used = _pay(tablet, wash, "package", sold["id"]).json()
    packages = tablet.get(f"/api/customers/{customer}/benefits").json()["packages"]
    assert packages[0]["balance"] == 1
    res = owner.post(f"/api/orders/{wash['id']}/delete", json={"version": used["version"]})
    assert res.status_code == 200, res.text
    packages = tablet.get(f"/api/customers/{customer}/benefits").json()["packages"]
    assert packages[0]["balance"] == 2


def test_delete_order_never_crosses_tenants(shop: Shop, other_shop: Shop) -> None:
    order = _order(login(shop.tablet_email), shop)
    other_owner = login(other_shop.owner_email)
    res = other_owner.post(f"/api/orders/{order['id']}/delete", json={"version": order["version"]})
    assert res.status_code == 404
    mine = login(shop.owner_email).get(f"/api/orders/{order['id']}").json()
    assert mine["deleted_at"] is None and mine["status"] == "in_progress"
