"""Incremento 5: indicadores, campanhas e Ações do dia."""

import uuid
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from tests.conftest import CUSTOMER, TEST_OWNER_URL, Shop, login, new_order_payload

SP = ZoneInfo("America/Sao_Paulo")


def _order(client: TestClient, shop: Shop, plate: str, customer: dict[str, Any]) -> dict[str, Any]:
    res = client.post("/api/orders", json=new_order_payload(shop, plate=plate, customer=customer))
    assert res.status_code == 201, res.text
    return res.json()


def _again(client: TestClient, shop: Shop, vehicle_id: str) -> dict[str, Any]:
    res = client.post(
        "/api/orders",
        json={
            "idempotency_key": uuid.uuid4().hex,
            "vehicle_id": vehicle_id,
            "items": [{"kind": "service", "service_id": str(shop.service_wash)}],
            "employee_id": str(shop.employee_id),
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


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


def _backdate(shop: Shop, order_ids: list[str], days: int) -> None:
    """Leva OS (e seus pagamentos) para o passado, como se fossem visitas antigas."""
    engine = create_engine(TEST_OWNER_URL)
    with engine.begin() as conn:
        conn.execute(
            text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(shop.tenant_id)}
        )
        for oid in order_ids:
            shift = {"id": oid, "d": timedelta(days=days)}
            conn.execute(
                text(
                    "UPDATE service_orders SET created_at = created_at - :d,"
                    " ready_at = ready_at - :d, paid_at = paid_at - :d WHERE id = :id"
                ),
                shift,
            )
            conn.execute(
                text("UPDATE payments SET created_at = created_at - :d WHERE order_id = :id"),
                shift,
            )
    engine.dispose()


def _person(n: int, marketing: bool = True, birth: str = "1990-05-10") -> dict[str, Any]:
    cpfs = ["52998224725", "11144477735", "39053344705", "71428793860"]
    return {
        **CUSTOMER,
        "name": f"Cliente {n} Teste",
        "whatsapp": f"(43) 99123-45{n:02d}",
        "email": f"c{n}@exemplo.com",
        "cpf": cpfs[n],
        "birth_date": birth,
        "accepts_marketing": marketing,
    }


def test_indicators_compare_with_previous_period(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    owner = login(shop.owner_email)
    # Período anterior: 1 lavagem paga de 70.
    old = _order(tablet, shop, "AAA1111", _person(0))
    _pay(tablet, old)
    _backdate(shop, [old["id"]], 40)
    # Período atual: o mesmo cliente volta e um cliente novo chega.
    back = _again(tablet, shop, old["vehicle_id"])
    _pay(tablet, back)
    new = _order(tablet, shop, "BBB2222", _person(1))
    _pay(tablet, new)

    res = owner.get("/api/insights")
    assert res.status_code == 200, res.text
    data = res.json()
    cur, prev = data["current"], data["previous"]
    assert cur["revenue_cents"] == 14000 and prev["revenue_cents"] == 7000
    assert cur["washes"] == 2 and prev["washes"] == 1
    assert cur["average_ticket_cents"] == 7000
    assert cur["new_customers"] == 1 and cur["returning_customers"] == 1
    assert prev["new_customers"] == 1
    assert prev["return_rate_pct"] == 100  # voltou 40 dias depois
    assert cur["average_interval_days"] == 40.0
    assert data["top_services"][0]["count"] == 2
    assert data["by_vehicle_type"][0]["amount_cents"] == 14000
    assert sum(map(sum, data["heatmap"])) == 2
    assert data["top_customers"][0]["washes"] == 1
    assert data["inactive_customers"] == 0

    # Período escolhido à mão e período inválido.
    today = datetime.now(SP).date()
    one_day = owner.get("/api/insights", params={"start": str(today), "end": str(today)}).json()
    assert one_day["current"]["washes"] == 2 and one_day["previous"]["washes"] == 0
    bad = owner.get("/api/insights", params={"start": str(today), "end": str(today - timedelta(1))})
    assert bad.status_code == 422 or bad.status_code == 400


def test_only_owner_sees_indicators_and_creates_campaigns(shop: Shop) -> None:
    for email in (shop.attendant_email, shop.tablet_email):
        client = login(email)
        assert client.get("/api/insights").status_code == 403
        assert client.post("/api/campaigns/preview", json={}).status_code == 403
    assert login(shop.tablet_email).get("/api/insights/actions").status_code == 403
    assert login(shop.attendant_email).get("/api/insights/actions").status_code == 403
    assert login(shop.attendant_email).get("/api/campaigns").status_code == 200


def test_campaign_only_marketing_customers_one_by_one_and_return(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    owner = login(shop.owner_email)
    away = _order(tablet, shop, "AAA1111", _person(0))
    _pay(tablet, away)
    no_marketing = _order(tablet, shop, "BBB2222", _person(1, marketing=False))
    _pay(tablet, no_marketing)
    _backdate(shop, [away["id"], no_marketing["id"]], 90)
    recent = _order(tablet, shop, "CCC3333", _person(2))
    _pay(tablet, recent)

    preview = owner.post("/api/campaigns/preview", json={"inactive_days": 60}).json()
    assert preview["count"] == 1
    assert preview["sample"][0]["name"] == "Cliente 0 Teste"  # quem não aceitou fica de fora

    res = owner.post(
        "/api/campaigns",
        json={
            "name": "Volta, sumido",
            "message": "Olá, {nome}! Saudade do seu carro no {lava-rápido}. 20% esta semana!",
            "filters": {"inactive_days": 60},
        },
    )
    assert res.status_code == 201, res.text
    campaign = res.json()
    assert campaign["recipients"] == 1 and campaign["sent"] == 0
    person = campaign["people"][0]
    assert person["whatsapp_url"].startswith(
        "https://wa.me/5543991234500?text=Ol%C3%A1%2C%20Cliente"
    )

    # Atendente marca como enviado; tocar de novo não muda a hora.
    attendant = login(shop.attendant_email)
    url = f"/api/campaigns/{campaign['id']}/recipients/{person['id']}/sent"
    assert attendant.post(url).status_code == 200
    first = attendant.get(f"/api/campaigns/{campaign['id']}").json()["people"][0]["sent_at"]
    assert attendant.post(url).status_code == 200
    again = attendant.get(f"/api/campaigns/{campaign['id']}").json()
    assert again["people"][0]["sent_at"] == first and again["sent"] == 1
    assert again["returned"] == 0

    # O cliente volta: a campanha conta o retorno, e os indicadores também.
    _pay(tablet, _again(tablet, shop, away["vehicle_id"]))
    listed = owner.get("/api/campaigns").json()[0]
    assert listed["returned"] == 1
    numbers = owner.get("/api/insights").json()["current"]
    assert numbers["campaign_messages"] == 1 and numbers["campaign_returns"] == 1


def test_daily_actions_return_reminder_and_pause_after_contact(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    owner = login(shop.owner_email)
    first = _order(tablet, shop, "AAA1111", _person(0))
    _pay(tablet, first)
    _backdate(shop, [first["id"]], 35)
    quiet = _order(tablet, shop, "BBB2222", _person(1, marketing=False))
    _pay(tablet, quiet)
    _backdate(shop, [quiet["id"]], 35)

    acts = owner.get("/api/insights/actions").json()
    reminders = acts["return_reminders"]
    assert [r["name"] for r in reminders] == ["Cliente 0 Teste"]
    assert "35 dias" in reminders[0]["detail"]
    assert "Onix" in reminders[0]["whatsapp_url"].replace("%20", " ")

    res = owner.post(
        "/api/insights/actions/contacted",
        json={"customer_id": reminders[0]["customer_id"], "kind": "return"},
    )
    assert res.status_code == 200
    assert owner.get("/api/insights/actions").json()["return_reminders"] == []


def test_daily_actions_near_reward_and_subscription_offer(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    owner = login(shop.owner_email)
    owner.put(
        "/api/loyalty/settings",
        json={
            "enabled": True,
            "washes_required": 3,
            "counted_service_ids": [str(shop.service_wash)],
            "reward_service_id": str(shop.service_wash),
            "valid_days": None,
            "referral_discount_cents": 0,
        },
    )
    owner.post(
        "/api/subscription-plans",
        json={
            "name": "Plano Mensal",
            "washes_per_cycle": None,
            "service_ids": [str(shop.service_wash)],
            "prices": [{"vehicle_type_id": str(shop.type_small), "price_cents": 12000}],
        },
    )
    order = _order(tablet, shop, "AAA1111", _person(0))
    _pay(tablet, order)
    _pay(tablet, _again(tablet, shop, order["vehicle_id"]))
    acts = owner.get("/api/insights/actions").json()
    assert [a["name"] for a in acts["near_reward"]] == ["Cliente 0 Teste"]
    assert "Lavagem%20completa" in acts["near_reward"][0]["whatsapp_url"]
    assert acts["subscription_candidates"] == []  # 2 lavagens ainda não

    _pay(tablet, _again(tablet, shop, order["vehicle_id"]))
    acts = owner.get("/api/insights/actions").json()
    assert acts["near_reward"] == []  # 3 carimbos = prêmio disponível, não "perto"
    offer = acts["subscription_candidates"]
    assert [a["name"] for a in offer] == ["Cliente 0 Teste"]
    assert "Plano%20Mensal" in offer[0]["whatsapp_url"]


def test_insights_and_campaigns_never_cross_tenants(shop: Shop, other_shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    owner = login(shop.owner_email)
    order = _order(tablet, shop, "AAA1111", _person(0))
    _pay(tablet, order)
    campaign = owner.post(
        "/api/campaigns",
        json={"name": "Todos", "message": "Olá, {nome}!", "filters": {}},
    ).json()
    person = campaign["people"][0]

    other = login(other_shop.owner_email)
    data = other.get("/api/insights").json()
    assert data["current"]["washes"] == 0 and data["current"]["revenue_cents"] == 0
    assert other.get("/api/campaigns").json() == []
    assert other.post("/api/campaigns/preview", json={}).json()["count"] == 0
    assert other.get(f"/api/campaigns/{campaign['id']}").status_code == 404
    url = f"/api/campaigns/{campaign['id']}/recipients/{person['id']}/sent"
    assert other.post(url).status_code == 404
    res = other.post(
        "/api/insights/actions/contacted",
        json={"customer_id": order["customer_id"], "kind": "return"},
    )
    assert res.status_code == 404


def _set_times(shop: Shop, order_id: str, queue: int, washing: int, waiting: int) -> None:
    """Entrou agora há pouco e passou estes minutos em cada etapa."""
    engine = create_engine(TEST_OWNER_URL)
    with engine.begin() as conn:
        conn.execute(
            text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(shop.tenant_id)}
        )
        conn.execute(
            text(
                "UPDATE service_orders SET started_at = created_at + :q,"
                " ready_at = created_at + :w, delivered_at = created_at + :d WHERE id = :id"
            ),
            {
                "id": order_id,
                "q": timedelta(minutes=queue),
                "w": timedelta(minutes=queue + washing),
                "d": timedelta(minutes=queue + washing + waiting),
            },
        )
    engine.dispose()


def test_stage_times_by_vehicle_type(shop: Shop, other_shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    owner = login(shop.owner_email)
    plates = ["AAA1111", "BBB2222", "CCC3333", "DDD4444"]
    orders = [_order(tablet, shop, p, _person(i)) for i, p in enumerate(plates)]
    for o in orders[:3]:
        _pay(tablet, o)
    _set_times(shop, orders[0]["id"], 10, 60, 20)
    _set_times(shop, orders[1]["id"], 20, 80, 40)
    _set_times(shop, orders[2]["id"], 10, 60, 600)  # passou de 10 horas
    # orders[3] continua na fila: não conta e não aparece como "fora".

    data = owner.get("/api/insights").json()
    times = data["stage_times"]
    small = next(r for r in times["rows"] if r["name"] == "Pequeno (hatch)")
    expected = {"cars": 2, "queue": 15, "washing": 70, "waiting": 30, "total": 115}
    assert small == {"name": "Pequeno (hatch)", **expected}
    assert times["overall"] == {"name": "Todos", **expected}
    assert times["left_out"] == 1
    moto = next(r for r in times["rows"] if r["name"] == "Moto")
    assert moto["cars"] == 0 and moto["total"] is None
    assert data["current"]["average_service_minutes"] == 70  # o mesmo número da matriz

    other = login(other_shop.owner_email).get("/api/insights").json()["stage_times"]
    assert other["overall"]["cars"] == 0 and other["left_out"] == 0
