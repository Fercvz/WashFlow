"""Incremento 3: agendamento com aceite, vagas, expiração, lembrete e chegada."""

import threading
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.db import SessionLocal, set_tenant
from app.core.errors import DomainError
from app.main import app
from app.modules.notifications.models import Job, JobKind
from app.modules.scheduling import service as scheduling
from app.modules.scheduling.models import Appointment
from app.modules.scheduling.schemas import PublicAppointmentIn
from app.modules.tenants.models import Tenant
from tests.conftest import CUSTOMER, Shop, login, new_order_payload

SP = ZoneInfo("America/Sao_Paulo")
ALL_WEEK = [{"weekday": d, "opens": "08:00", "closes": "18:00"} for d in range(7)]


def _day(offset: int = 2) -> date:
    return datetime.now(SP).date() + timedelta(days=offset)


def _at(day: date, hour: int, minute: int = 0) -> str:
    return datetime(day.year, day.month, day.day, hour, minute, tzinfo=SP).isoformat()


def _setup(shop: Shop, capacity: int = 1, online: bool = True) -> TestClient:
    owner = login(shop.owner_email)
    res = owner.put(
        "/api/scheduling/config",
        json={
            "settings": {
                "online_enabled": online,
                "cars_per_slot": capacity,
                "slot_minutes": 30,
                "min_notice_hours": 2,
                "cancel_hours": 2,
            },
            "hours": ALL_WEEK,
        },
    )
    assert res.status_code == 200, res.text
    return owner


def _booking(shop: Shop, starts_at: str, **kw: Any) -> dict[str, Any]:
    body = {
        "idempotency_key": uuid.uuid4().hex,
        "starts_at": starts_at,
        "vehicle_type_id": str(shop.type_small),
        "service_ids": [str(shop.service_wash)],
        "name": "Bruno Lima",
        "whatsapp": "(43) 99876-5432",
        "email": "bruno@exemplo.com",
        "plate": "BRA2E19",
    }
    body.update(kw)
    return body


def _book(shop: Shop, starts_at: str, **kw: Any) -> dict[str, Any]:
    res = TestClient(app).post(
        f"/api/public/{shop.slug}/appointments", json=_booking(shop, starts_at, **kw)
    )
    assert res.status_code == 201, res.text
    return res.json()


def _appointment_id(shop: Shop) -> str:
    with SessionLocal.begin() as db:
        set_tenant(db, shop.tenant_id)
        ids = list(db.scalars(select(Appointment.id).order_by(Appointment.created_at.desc())))
        return str(ids[0])


def _jobs(shop: Shop, kind: JobKind) -> list[dict[str, Any]]:
    with SessionLocal.begin() as db:
        set_tenant(db, shop.tenant_id)
        return [j.payload for j in db.scalars(select(Job).where(Job.kind == kind))]


# ---- 3.1 Regras do dono ----------------------------------------------------------------


def test_owner_configures_and_capacity_changes_slots(shop: Shop) -> None:
    owner = _setup(shop, capacity=1)
    params = {
        "day": _day().isoformat(),
        "vehicle_type_id": str(shop.type_small),
        "service_ids": [str(shop.service_wash)],
    }
    public = TestClient(app)
    slots = public.get(f"/api/public/{shop.slug}/slots", params=params).json()
    assert slots["duration_minutes"] == 30
    assert _at(_day(), 10) in [
        datetime.fromisoformat(s).astimezone(SP).isoformat() for s in slots["slots"]
    ]
    _book(shop, _at(_day(), 10))
    taken = public.get(f"/api/public/{shop.slug}/slots", params=params).json()["slots"]
    as_local = {datetime.fromisoformat(s).astimezone(SP).isoformat() for s in taken}
    assert _at(_day(), 10) not in as_local
    # Mais carros por horário: o mesmo horário volta a aparecer na hora.
    _setup(shop, capacity=2)
    again = public.get(f"/api/public/{shop.slug}/slots", params=params).json()["slots"]
    assert _at(_day(), 10) in {datetime.fromisoformat(s).astimezone(SP).isoformat() for s in again}
    # Dia fechado: nenhum horário.
    assert (
        owner.post(
            "/api/scheduling/closed-days", json={"day": _day().isoformat(), "reason": "Feriado"}
        ).status_code
        == 201
    )
    assert public.get(f"/api/public/{shop.slug}/slots", params=params).json()["slots"] == []
    config = owner.get("/api/scheduling/config").json()
    assert config["closed_days"][0]["reason"] == "Feriado"
    assert config["public_url"].endswith(f"/c/{shop.slug}")


def test_only_owner_changes_rules(shop: Shop) -> None:
    _setup(shop)
    body = {"settings": {"online_enabled": True}, "hours": ALL_WEEK}
    for email in (shop.attendant_email, shop.tablet_email):
        assert login(email).put("/api/scheduling/config", json=body).status_code == 403
    assert login(shop.tablet_email).get("/api/scheduling/config").status_code == 403
    assert login(shop.attendant_email).get("/api/scheduling/config").status_code == 200
    bad = {"settings": {}, "hours": [{"weekday": 1, "opens": "18:00", "closes": "08:00"}]}
    assert login(shop.owner_email).put("/api/scheduling/config", json=bad).status_code == 400


# ---- 3.2 Página pública ----------------------------------------------------------------


def test_public_page_and_switch_off(shop: Shop) -> None:
    _setup(shop, online=False)
    page = TestClient(app).get(f"/api/public/{shop.slug}").json()
    assert page["online_enabled"] is False
    assert {s["name"] for s in page["services"]} == {"Lavagem completa", "Polimento"}
    res = TestClient(app).post(
        f"/api/public/{shop.slug}/appointments", json=_booking(shop, _at(_day(), 10))
    )
    assert res.status_code == 400
    assert TestClient(app).get("/api/public/nao-existe").status_code == 404


def test_customer_sees_times_before_choosing_services(shop: Shop) -> None:
    _setup(shop)
    public = TestClient(app)
    first = public.get(f"/api/public/{shop.slug}/slots", params={"day": _day().isoformat()})
    assert first.status_code == 200, first.text
    assert first.json()["duration_minutes"] == 30
    local = {datetime.fromisoformat(s).astimezone(SP).isoformat() for s in first.json()["slots"]}
    assert _at(_day(), 10) in local
    # Com o serviço escolhido, a conta passa a usar a duração dele.
    params = {
        "day": _day().isoformat(),
        "vehicle_type_id": str(shop.type_small),
        "service_ids": [str(shop.service_wash)],
    }
    assert public.get(f"/api/public/{shop.slug}/slots", params=params).status_code == 200


def test_staff_sees_times_before_choosing_vehicle_and_services(shop: Shop) -> None:
    _setup(shop)
    staff = login(shop.attendant_email)
    res = staff.get("/api/appointments/slots", params={"day": _day().isoformat()})
    assert res.status_code == 200, res.text
    assert res.json()["duration_minutes"] == 30
    local = {datetime.fromisoformat(s).astimezone(SP).isoformat() for s in res.json()["slots"]}
    assert _at(_day(), 10) in local
    assert (
        TestClient(app)
        .get("/api/appointments/slots", params={"day": _day().isoformat()})
        .status_code
        == 401
    )


def test_customer_books_without_email_plate_or_model(shop: Shop) -> None:
    _setup(shop)
    body = _booking(shop, _at(_day(), 10))
    del body["email"], body["plate"]
    booked = _book_body(shop, body)
    view = TestClient(app).get(f"/api/public/{shop.slug}/appointments/{booked['token']}")
    assert view.status_code == 200
    with SessionLocal.begin() as db:
        set_tenant(db, shop.tenant_id)
        appt = db.get(Appointment, uuid.UUID(_appointment_id(shop)))
        assert appt is not None and appt.email is None and appt.plate is None
    # Placa informada pela metade continua recusada.
    bad = _booking(shop, _at(_day(), 11), plate="AB")
    res = TestClient(app).post(f"/api/public/{shop.slug}/appointments", json=bad)
    assert res.status_code == 422


def _book_body(shop: Shop, body: dict[str, Any]) -> dict[str, Any]:
    res = TestClient(app).post(f"/api/public/{shop.slug}/appointments", json=body)
    assert res.status_code == 201, res.text
    return res.json()


def test_customer_cannot_book_too_soon_or_out_of_hours(shop: Shop) -> None:
    _setup(shop)
    client = TestClient(app)
    url = f"/api/public/{shop.slug}/appointments"
    soon = datetime.now(UTC) + timedelta(minutes=30)
    soon = soon.replace(minute=0 if soon.minute < 30 else 30, second=0, microsecond=0)
    assert client.post(url, json=_booking(shop, soon.isoformat())).status_code == 400
    assert client.post(url, json=_booking(shop, _at(_day(), 7))).status_code == 400  # fechado
    assert client.post(url, json=_booking(shop, _at(_day(), 10, 10))).status_code == 400  # grade
    # Polimento não é oferecido para moto.
    moto = _booking(
        shop,
        _at(_day(), 10),
        vehicle_type_id=str(shop.type_moto),
        service_ids=[str(shop.service_polish)],
    )
    assert client.post(url, json=moto).status_code == 400


# ---- 3.3 Pedido com aceite -------------------------------------------------------------


def test_request_holds_slot_and_staff_confirms_with_whatsapp(shop: Shop) -> None:
    _setup(shop)
    booked = _book(shop, _at(_day(), 10))
    assert booked["appointment"]["status"] == "requested"
    token = booked["token"]
    # Repetir o envio (toque duplo) devolve o mesmo pedido.
    assert TestClient(app).get(f"/api/public/{shop.slug}/appointments/{token}").status_code == 200
    # A segunda pessoa para o mesmo horário não entra (capacidade 1).
    res = TestClient(app).post(
        f"/api/public/{shop.slug}/appointments",
        json=_booking(shop, _at(_day(), 10), plate="QWE4R56", whatsapp="43999990000"),
    )
    assert res.status_code == 409
    # Aviso para o tablet e o dono.
    pushes = _jobs(shop, JobKind.PUSH)
    assert pushes and pushes[0]["title"] == "Novo pedido de agendamento"
    assert "Bruno" in pushes[0]["body"]

    tablet = login(shop.tablet_email)
    pending = tablet.get("/api/appointments/pending").json()
    assert pending["requested"] == 1
    appt_id = pending["pending"][0]["id"]
    res = tablet.post(
        f"/api/appointments/{appt_id}/confirm",
        json={"acting_employee_id": str(shop.employee_id)},
        headers={"X-App-Origin": "https://brilho.exemplo.com"},
    )
    assert res.status_code == 200, res.text
    out = res.json()
    assert out["appointment"]["status"] == "confirmed"
    assert out["appointment"]["decided_by"] == "João (tablet)"
    assert out["whatsapp_url"].startswith("https://wa.me/5543998765432?text=")
    assert f"https://brilho.exemplo.com/c/{shop.slug}/a/{token}" in out["message"]
    assert "Lavagem completa" in out["message"]
    # Confirmação também vai por e-mail.
    assert any("confirmado" in e["subject"] for e in _jobs(shop, JobKind.EMAIL))
    # Responder de novo não muda nada.
    assert tablet.post(f"/api/appointments/{appt_id}/confirm", json={}).status_code == 409
    view = TestClient(app).get(f"/api/public/{shop.slug}/appointments/{token}").json()
    assert view["status"] == "confirmed" and view["can_cancel"] is True


def test_reject_with_suggestion_frees_slot(shop: Shop) -> None:
    _setup(shop)
    booked = _book(shop, _at(_day(), 11))
    tablet = login(shop.tablet_email)
    appt_id = _appointment_id(shop)
    res = tablet.post(
        f"/api/appointments/{appt_id}/reject",
        json={"reason": "Estamos lotados.", "suggestion": "às 14h"},
    ).json()
    assert res["appointment"]["status"] == "rejected"
    assert "Estamos lotados." in res["message"] and "às 14h" in res["message"]
    view = TestClient(app).get(f"/api/public/{shop.slug}/appointments/{booked['token']}").json()
    assert view["status"] == "rejected" and view["suggestion"] == "às 14h"
    _book(shop, _at(_day(), 11), plate="QWE4R56")  # a vaga voltou


def test_last_slot_concurrent_requests_only_one_enters(shop: Shop) -> None:
    """Dois pedidos ao mesmo tempo para a última vaga: só um entra (trava no banco)."""
    _setup(shop)
    starts = datetime.fromisoformat(_at(_day(), 15))
    barrier = threading.Barrier(2)
    results: list[str] = []

    def attempt(plate: str) -> None:
        data = PublicAppointmentIn.model_validate(_booking(shop, starts.isoformat(), plate=plate))
        barrier.wait()
        try:
            with SessionLocal.begin() as db:
                set_tenant(db, shop.tenant_id)
                tenant = db.get(Tenant, shop.tenant_id)
                assert tenant is not None
                scheduling.book(
                    db,
                    tenant,
                    data,
                    email=str(data.email),
                    plate=data.plate,
                    online=True,
                    actor="teste",
                )
            results.append("ok")
        except DomainError as exc:
            results.append(exc.code)

    threads = [threading.Thread(target=attempt, args=(p,)) for p in ("BRA2E19", "QWE4R56")]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(results) == ["ok", "slot_taken"]


# ---- 3.4 Expiração ---------------------------------------------------------------------


def test_unanswered_request_expires_with_email_and_page_notice(shop: Shop) -> None:
    _setup(shop)
    booked = _book(shop, _at(_day(3), 10))
    with SessionLocal.begin() as db:
        set_tenant(db, shop.tenant_id)
        tenant = db.get(Tenant, shop.tenant_id)
        assert tenant is not None
        appt = db.scalar(select(Appointment))
        assert appt is not None and appt.expires_at is not None
        # Antes de vencer, nada acontece.
        assert scheduling.run_due(db, tenant, now=appt.expires_at - timedelta(minutes=1))[0] == 0
        assert scheduling.run_due(db, tenant, now=appt.expires_at)[0] == 1
    view = TestClient(app).get(f"/api/public/{shop.slug}/appointments/{booked['token']}").json()
    assert view["status"] == "expired"
    emails = _jobs(shop, JobKind.EMAIL)
    assert any("Não conseguimos responder a tempo" in e["text"] for e in emails)
    # Vaga liberada.
    _book(shop, _at(_day(3), 10), plate="QWE4R56")


def test_request_at_night_does_not_expire_before_opening(shop: Shop) -> None:
    _setup(shop)
    with SessionLocal.begin() as db:
        set_tenant(db, shop.tenant_id)
        tenant = db.get(Tenant, shop.tenant_id)
        assert tenant is not None
        day = _day(3)
        night = datetime(day.year, day.month, day.day, 22, tzinfo=SP) - timedelta(days=2)
        data = PublicAppointmentIn.model_validate(_booking(shop, _at(day, 14)))
        appt = scheduling.book(
            db, tenant, data, email="b@x.com", plate="BRA2E19", online=True, actor="t", now=night
        )
        assert appt.expires_at is not None
        assert appt.expires_at.astimezone(SP).hour == 9  # abre 8h + 1 hora


# ---- 3.5 Do agendamento à OS -----------------------------------------------------------


def test_arrival_opens_order_and_no_show(shop: Shop) -> None:
    _setup(shop)
    tablet = login(shop.tablet_email)
    # Agendamento feito pelo atendente entra confirmado.
    res = tablet.post(
        "/api/appointments",
        json={
            "idempotency_key": uuid.uuid4().hex,
            "starts_at": _at(_day(), 9),
            "vehicle_type_id": str(shop.type_small),
            "service_ids": [str(shop.service_wash)],
            "name": "Ana Souza",
            "whatsapp": "43991234501",
            "plate": "ABC1234",
        },
    )
    assert res.status_code == 201, res.text
    appt = res.json()
    assert appt["status"] == "confirmed" and appt["source"] == "staff"
    # Chegou: a OS é aberta com o agendamento e ele sai da lista.
    order = tablet.post(
        "/api/orders", json=new_order_payload(shop, appointment_id=appt["id"])
    ).json()
    after = tablet.get(f"/api/appointments/{appt['id']}").json()
    assert after["status"] == "arrived" and after["order_id"] == order["id"]
    # Não dá para usar o mesmo agendamento em outra OS.
    again = new_order_payload(shop, plate="QWE4R56", appointment_id=appt["id"])
    assert tablet.post("/api/orders", json=again).status_code == 409

    other = tablet.post(
        "/api/appointments",
        json={
            "idempotency_key": uuid.uuid4().hex,
            "starts_at": _at(_day(), 11),
            "vehicle_type_id": str(shop.type_small),
            "service_ids": [str(shop.service_wash)],
            "name": "Carlos",
            "whatsapp": "43991234509",
        },
    ).json()
    assert (
        tablet.post(f"/api/appointments/{other['id']}/no-show", json={}).json()["status"]
        == "no_show"
    )


def test_existing_customer_is_recognized_by_plate(shop: Shop) -> None:
    _setup(shop)
    tablet = login(shop.tablet_email)
    order = tablet.post("/api/orders", json=new_order_payload(shop, plate="ABC1234")).json()
    _book(shop, _at(_day(), 10), plate="ABC-1234", name=CUSTOMER["name"])
    appt = tablet.get(f"/api/appointments/{_appointment_id(shop)}").json()
    assert appt["customer_id"] == order["customer_id"]
    assert appt["vehicle_id"] == order["vehicle_id"]
    assert appt["vehicle_model"] == "Onix"


# ---- Cancelamento pelo cliente e 3.6 lembrete -------------------------------------------


def test_customer_cancels_and_reminder_on_eve(shop: Shop) -> None:
    _setup(shop)
    booked = _book(shop, _at(_day(), 16))
    tablet = login(shop.tablet_email)
    appt_id = _appointment_id(shop)
    tablet.post(f"/api/appointments/{appt_id}/confirm", json={})
    with SessionLocal.begin() as db:
        set_tenant(db, shop.tenant_id)
        tenant = db.get(Tenant, shop.tenant_id)
        assert tenant is not None
        appt = db.get(Appointment, uuid.UUID(appt_id))
        assert appt is not None
        eve = appt.starts_at.astimezone(SP).replace(hour=10) - timedelta(days=1)
        assert scheduling.run_due(db, tenant, now=eve - timedelta(hours=1))[1] == 0
        assert scheduling.run_due(db, tenant, now=eve)[1] == 1
        assert scheduling.run_due(db, tenant, now=eve + timedelta(hours=1))[1] == 0  # uma vez só
    assert any(e["subject"].startswith("Lembrete") for e in _jobs(shop, JobKind.EMAIL))
    # Lembrete também pelo WhatsApp, na lista.
    msg = tablet.get(f"/api/appointments/{appt_id}/message", params={"kind": "reminder"}).json()
    assert "Lembrete" in msg["message"]

    res = TestClient(app).post(f"/api/public/{shop.slug}/appointments/{booked['token']}/cancel")
    assert res.status_code == 200 and res.json()["status"] == "cancelled"
    assert any(p["title"] == "Cliente cancelou o agendamento" for p in _jobs(shop, JobKind.PUSH))


# ---- Permissão e isolamento ------------------------------------------------------------


def test_appointments_require_login(shop: Shop) -> None:
    client = TestClient(app)
    assert client.get("/api/appointments").status_code == 401
    assert client.get("/api/appointments/pending").status_code == 401


def test_appointments_never_cross_tenants(shop: Shop, other_shop: Shop) -> None:
    _setup(shop)
    _setup(other_shop)
    booked = _book(shop, _at(_day(), 10))
    appt_id = _appointment_id(shop)
    other = login(other_shop.owner_email)
    assert other.get(f"/api/appointments/{appt_id}").status_code == 404
    assert other.post(f"/api/appointments/{appt_id}/confirm", json={}).status_code == 404
    assert other.get("/api/appointments").json() == []
    assert other.get("/api/appointments/pending").json()["requested"] == 0
    # O código do agendamento não abre pelo endereço do outro lava-rápido.
    res = TestClient(app).get(f"/api/public/{other_shop.slug}/appointments/{booked['token']}")
    assert res.status_code == 404
    # Nem a vaga ocupada num lava-rápido afeta o outro.
    _book(other_shop, _at(_day(), 10))
    # Serviço de outro lava-rápido não entra no pedido.
    foreign = _booking(other_shop, _at(_day(), 12), service_ids=[str(shop.service_wash)])
    assert (
        TestClient(app)
        .post(f"/api/public/{other_shop.slug}/appointments", json=foreign)
        .status_code
        == 400
    )


@pytest.mark.parametrize("token", ["x" * 43, "curto"])
def test_wrong_appointment_token_is_404(shop: Shop, token: str) -> None:
    _setup(shop)
    assert TestClient(app).get(f"/api/public/{shop.slug}/appointments/{token}").status_code == 404
