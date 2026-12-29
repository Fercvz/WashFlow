"""Diárias dos funcionários: presença, valores, pago ou a pagar e histórico."""

import uuid
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from tests.conftest import TEST_APP_URL, Shop, login


def _today() -> date:
    return datetime.now(ZoneInfo("America/Sao_Paulo")).date()


def _url(day: date, employee: object) -> str:
    return f"/api/daily-wages/days/{day}/{employee}"


def _save(client: TestClient, day: date, employee: object, **body: Any) -> dict[str, Any]:
    res = client.put(_url(day, employee), json={"presence": "full", **body})
    assert res.status_code == 200, res.text
    return res.json()


def _report(client: TestClient, **params: Any) -> dict[str, Any]:
    res = client.get("/api/daily-wages/report", params=params)
    assert res.status_code == 200, res.text
    return res.json()


def test_record_correct_and_clear_a_day(shop: Shop) -> None:
    owner = login(shop.owner_email)
    today = _today()
    empty = owner.get(f"/api/daily-wages/days/{today}").json()
    assert [(r["name"], r["wage"]) for r in empty["rows"]] == [("João", None)]

    wage = _save(
        owner,
        today,
        shop.employee_id,
        presence="half",  # meio dia com valor cheio: o tempo não mexe no valor
        amount_cents=12000,
        extra_cents=2000,
        extra_note=" Gorjeta ",
        paid=True,
    )
    assert wage["total_cents"] == 14000 and wage["paid"] and wage["extra_note"] == "Gorjeta"

    # Corrigir não duplica.
    fixed = _save(owner, today, shop.employee_id, amount_cents=10000, extra_cents=-3000)
    assert fixed["id"] == wage["id"] and fixed["total_cents"] == 7000 and not fixed["paid"]
    day = owner.get(f"/api/daily-wages/days/{today}").json()
    assert day["total_cents"] == 7000 and day["due_cents"] == 7000

    # Limpar tira das contas, e dá para lançar de novo.
    assert owner.delete(_url(today, shop.employee_id)).status_code == 200
    assert owner.delete(_url(today, shop.employee_id)).status_code == 404
    assert owner.get(f"/api/daily-wages/days/{today}").json()["total_cents"] == 0
    again = _save(owner, today, shop.employee_id, presence="absent")
    assert again["id"] != wage["id"] and again["total_cents"] == 0

    engine = create_engine(TEST_APP_URL)
    with engine.begin() as conn:
        conn.execute(
            text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(shop.tenant_id)}
        )
        actions = conn.execute(
            text("SELECT action FROM audit_logs WHERE entity = 'daily_wage' ORDER BY created_at")
        ).scalars()
        assert list(actions) == [
            "daily_wage.save",
            "daily_wage.save",
            "daily_wage.void",
            "daily_wage.save",
        ]
    engine.dispose()


def test_invalid_entries_are_refused(shop: Shop) -> None:
    owner = login(shop.owner_email)
    today = _today()
    tomorrow = today + timedelta(days=1)
    body = {"presence": "full", "amount_cents": 1000}
    assert owner.put(_url(tomorrow, shop.employee_id), json=body).status_code == 400
    assert owner.get(f"/api/daily-wages/days/{tomorrow}").status_code == 400
    too_much = {**body, "extra_cents": -1001}
    assert owner.put(_url(today, shop.employee_id), json=too_much).status_code == 400
    negative = {**body, "amount_cents": -1}
    assert owner.put(_url(today, shop.employee_id), json=negative).status_code == 422
    assert owner.put(_url(today, uuid.uuid4()), json=body).status_code == 404


def test_report_filters_and_settles(shop: Shop) -> None:
    owner = login(shop.owner_email)
    today = _today()
    old = today - timedelta(days=50)
    pedro = owner.post("/api/employees", json={"name": "Pedro"}).json()["id"]
    first = _save(owner, today, shop.employee_id, amount_cents=12000)
    _save(owner, today, pedro, presence="half", amount_cents=6000, paid=True)
    late = _save(owner, old, shop.employee_id, amount_cents=9000)
    _save(owner, old, pedro, presence="absent")

    data = _report(owner)
    assert data["today_cents"] == 18000 and data["total_cents"] == 18000
    assert data["week_cents"] == 18000 and data["month_cents"] == 18000
    assert data["paid_cents"] == 6000
    # O que falta pagar aparece mesmo fora do período.
    assert [(d["name"], d["amount_cents"]) for d in data["due"]] == [("João", 21000)]
    assert owner.get("/api/insights").json()["current"]["daily_wages_cents"] == 18000

    only = _report(owner, employee_id=pedro, start=str(old), end=str(today))
    assert [w["presence"] for w in only["wages"]] == ["half", "absent"]
    assert only["people"][0]["half_days"] == 1 and only["people"][0]["absences"] == 1
    assert only["total_cents"] == 6000 and only["today_cents"] == 6000 and only["due"] == []

    # Pagar tudo de uma vez, repetir e desfazer.
    ids = data["due"][0]["ids"]
    assert sorted(ids) == sorted([first["id"], late["id"]])
    for _ in range(2):
        assert owner.post("/api/daily-wages/settle", json={"ids": ids}).status_code == 200
    assert _report(owner)["due"] == []
    undo = {"ids": ids, "paid": False}
    assert owner.post("/api/daily-wages/settle", json=undo).status_code == 200
    assert _report(owner)["due"][0]["amount_cents"] == 21000
    unknown = {"ids": [str(uuid.uuid4())]}
    assert owner.post("/api/daily-wages/settle", json=unknown).status_code == 404


def test_deleted_employee_keeps_history(shop: Shop) -> None:
    owner = login(shop.owner_email)
    today = _today()
    yesterday = today - timedelta(days=1)
    _save(owner, yesterday, shop.employee_id, amount_cents=12000)
    assert owner.delete(f"/api/employees/{shop.employee_id}").status_code == 200
    assert owner.get(f"/api/daily-wages/days/{today}").json()["rows"] == []
    assert owner.get(f"/api/daily-wages/days/{yesterday}").json()["rows"][0]["name"] == "João"
    assert _report(owner)["due"][0]["name"] == "João"
    body = {"presence": "full"}
    assert owner.put(_url(today, shop.employee_id), json=body).status_code == 404
    _save(owner, yesterday, shop.employee_id, amount_cents=11000, paid=True)  # corrigir ainda pode


def test_only_owner_reaches_daily_wages(shop: Shop) -> None:
    today = _today()
    for email in (shop.attendant_email, shop.tablet_email):
        client = login(email)
        url = _url(today, shop.employee_id)
        assert client.get(f"/api/daily-wages/days/{today}").status_code == 403
        assert client.put(url, json={"presence": "full"}).status_code == 403
        assert client.delete(url).status_code == 403
        assert client.get("/api/daily-wages/report").status_code == 403
        settle = client.post("/api/daily-wages/settle", json={"ids": [str(uuid.uuid4())]})
        assert settle.status_code == 403


def test_employee_phone_is_only_for_the_owner(shop: Shop) -> None:
    owner = login(shop.owner_email)
    url = f"/api/employees/{shop.employee_id}"
    saved = owner.put(url, json={"name": "João", "phone": "(43) 99123-4501"})
    assert saved.json()["phone"] == "5543991234501"
    bad = owner.put(url, json={"name": "João", "phone": "123"})
    assert bad.status_code == 400 and "Telefone" in bad.json()["error"]["message"]

    attendant = login(shop.attendant_email)
    for client in (attendant, login(shop.tablet_email)):
        assert client.get("/api/employees").json()[0]["phone"] is None
    # O atendente edita o nome sem apagar (nem ver) o telefone.
    renamed = attendant.put(url, json={"name": "João Silva", "phone": None})
    assert renamed.status_code == 200 and renamed.json()["phone"] is None
    assert owner.get("/api/employees").json()[0]["phone"] == "5543991234501"
    # Em branco, o dono apaga.
    assert owner.put(url, json={"name": "João", "phone": ""}).json()["phone"] is None
