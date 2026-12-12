"""Incremento 2: link do cliente, serviço extra, agradecimento, avisos e e-mails."""

import io
import uuid
from typing import Any

from PIL import Image
from sqlalchemy import select

from app.core.db import SessionLocal, set_tenant
from app.modules.notifications.models import Job, JobKind, JobStatus, PushSubscription
from app.modules.notifications.senders import PushGone, PushTarget
from app.worker import run_once
from tests.conftest import CUSTOMER, Shop, link_token_in, login, new_order_payload


def _order(client: Any, shop: Shop, **kw: Any) -> dict[str, Any]:
    res = client.post("/api/orders", json=new_order_payload(shop, **kw))
    assert res.status_code == 201, res.text
    return res.json()


def _ready(client: Any, order: dict[str, Any]) -> dict[str, Any]:
    res = client.post(f"/api/orders/{order['id']}/ready", json={"version": order["version"]})
    assert res.status_code == 200, res.text
    return res.json()


def _pay(client: Any, order: dict[str, Any], method: str = "pix") -> dict[str, Any]:
    res = client.post(
        f"/api/orders/{order['id']}/pay",
        json={"version": order["version"], "idempotency_key": uuid.uuid4().hex, "method": method},
    )
    assert res.status_code == 200, res.text
    return res.json()


def _portal(shop: Shop, token: str) -> str:
    return f"/api/public/{shop.slug}/links/{token}"


def _jobs(shop: Shop, kind: JobKind) -> list[Job]:
    with SessionLocal.begin() as db:
        set_tenant(db, shop.tenant_id)
        jobs = list(db.scalars(select(Job).where(Job.kind == kind).order_by(Job.created_at)))
        db.expunge_all()
        return jobs


class FakePush:
    def __init__(self, gone: set[str] | None = None) -> None:
        self.sent: list[tuple[str, dict[str, Any]]] = []
        self.gone = gone or set()

    def __call__(self, target: PushTarget, data: dict[str, Any]) -> None:
        if target.endpoint in self.gone:
            raise PushGone
        self.sent.append((target.endpoint, data))


class FakeMailer:
    def __init__(self) -> None:
        self.sent: list[tuple[str, str, str]] = []

    def send(self, to: str, subject: str, text: str) -> None:
        self.sent.append((to, subject, text))


# ---- 2.4 Link pessoal ------------------------------------------------------------------


def test_ready_message_brings_personal_link_that_opens_without_login(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _order(tablet, shop)
    ready = tablet.post(
        f"/api/orders/{order['id']}/ready",
        json={"version": order["version"]},
        headers={"X-App-Origin": "https://brilho.exemplo.com"},
    ).json()
    assert f"https://brilho.exemplo.com/c/{shop.slug}/m/" in ready["message"]
    token = link_token_in(ready["message"])

    from fastapi.testclient import TestClient

    from app.main import app

    anonymous = TestClient(app)
    res = anonymous.get(_portal(shop, token))
    assert res.status_code == 200, res.text
    assert res.headers["x-robots-tag"].startswith("noindex")
    page = res.json()
    assert page["profile"]["name"] == "Ana Souza"
    assert page["profile"]["cpf_masked"] == "***.982.247-**"
    assert "52998224725" not in res.text  # o CPF inteiro nunca sai
    assert [o["number"] for o in page["orders"]] == [1]
    assert page["vehicles"][0]["plate"] == "ABC-1234"
    # O mesmo cliente recebe sempre o mesmo link (o WhatsApp antigo continua valendo).
    again = tablet.get(f"/api/orders/{order['id']}/ready-message").json()
    assert link_token_in(again["message"]) == token


def test_portal_shows_only_that_customer_and_stops_when_renewed(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    ana = _order(tablet, shop)
    bruno_customer = {**CUSTOMER, "name": "Bruno Lima", "cpf": "111.444.777-35"}
    bruno = _order(tablet, shop, plate="BRA2E19", customer=bruno_customer)
    owner = login(shop.owner_email)
    ana_url = owner.get(f"/api/customers/{ana['customer_id']}/link").json()["url"]
    bruno_url = owner.get(f"/api/customers/{bruno['customer_id']}/link").json()["url"]
    assert ana_url != bruno_url

    anon = login(shop.tablet_email)  # qualquer cliente HTTP serve; o login não importa
    ana_page = anon.get(_portal(shop, link_token_in(ana_url))).json()
    assert [o["plate"] for o in ana_page["orders"]] == ["ABC-1234"]

    renewed = owner.post(f"/api/customers/{ana['customer_id']}/link/renew").json()["url"]
    assert renewed != ana_url
    assert anon.get(_portal(shop, link_token_in(ana_url))).status_code == 404
    assert anon.get(_portal(shop, link_token_in(renewed))).status_code == 200


def test_customer_updates_own_data_but_not_cpf(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _order(tablet, shop)
    url = login(shop.owner_email).get(f"/api/customers/{order['customer_id']}/link").json()["url"]
    path = _portal(shop, link_token_in(url))
    res = tablet.put(
        f"{path}/profile",
        json={
            "name": "Ana Souza Lima",
            "whatsapp": "(43) 98888-7777",
            "email": "ANA.NOVA@exemplo.com",
            "birth_date": "1990-05-11",
            "accepts_marketing": False,
        },
    )
    assert res.status_code == 200, res.text
    customer = login(shop.owner_email).get(f"/api/customers/{order['customer_id']}").json()
    assert customer["customer"]["name"] == "Ana Souza Lima"
    assert customer["customer"]["whatsapp"] == "5543988887777"
    assert customer["customer"]["email"] == "ana.nova@exemplo.com"
    assert customer["customer"]["cpf"] == "52998224725"


def test_portal_media_only_from_own_orders(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    ana = _order(tablet, shop)
    bruno = _order(tablet, shop, plate="BRA2E19", customer={**CUSTOMER, "cpf": "111.444.777-35"})
    buf = io.BytesIO()
    Image.new("RGB", (40, 30), "red").save(buf, "JPEG")
    photo = tablet.post(
        f"/api/orders/{bruno['id']}/media",
        files={"file": ("f.jpg", buf.getvalue(), "image/jpeg")},
    ).json()
    owner = login(shop.owner_email)
    ana_path = _portal(
        shop, link_token_in(owner.get(f"/api/customers/{ana['customer_id']}/link").json()["url"])
    )
    bruno_path = _portal(
        shop, link_token_in(owner.get(f"/api/customers/{bruno['customer_id']}/link").json()["url"])
    )
    assert tablet.get(f"{ana_path}/media/{photo['id']}").status_code == 404
    ok = tablet.get(f"{bruno_path}/media/{photo['id']}")
    assert ok.status_code == 200 and ok.headers["content-type"] == "image/jpeg"


def test_guessing_links_is_blocked(shop: Shop) -> None:
    client = login(shop.tablet_email)
    for _ in range(10):
        assert client.get(_portal(shop, "x" * 43)).status_code == 404
    assert client.get(_portal(shop, "y" * 43)).status_code == 429


def test_only_staff_sees_customer_link(shop: Shop) -> None:
    order = _order(login(shop.tablet_email), shop)
    assert (
        login(shop.tablet_email).get(f"/api/customers/{order['customer_id']}/link").status_code
        == 403
    )
    assert (
        login(shop.attendant_email).get(f"/api/customers/{order['customer_id']}/link").status_code
        == 200
    )
    assert (
        login(shop.tablet_email)
        .post(f"/api/customers/{order['customer_id']}/link/renew")
        .status_code
        == 403
    )


# ---- 2.5 Serviço extra -----------------------------------------------------------------


def test_extra_approved_by_customer_updates_total(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _order(tablet, shop)
    res = tablet.post(
        f"/api/orders/{order['id']}/extras",
        json={
            "service_id": str(shop.service_polish),
            "note": "A pintura está opaca no capô.",
            "acting_employee_id": str(shop.employee_id),
        },
    )
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["extra"]["status"] == "pending"
    assert body["extra"]["price_cents"] == 35000
    assert body["extra"]["proposed_by"] == "João (tablet)"
    assert "Polimento por R$ 350,00" in body["message"]
    assert "opaca no capô" in body["message"]
    assert body["whatsapp_url"].startswith("https://wa.me/5543991234501?text=")
    assert body["order"]["extra_status"] == "pending"
    assert body["order"]["total_cents"] == 7000  # ainda não entra no total

    # Mandar de novo o mesmo serviço não duplica o pedido.
    dup = tablet.post(
        f"/api/orders/{order['id']}/extras", json={"service_id": str(shop.service_polish)}
    )
    assert dup.status_code == 409
    # Serviço que já está na OS não pode ser extra.
    on_order = tablet.post(
        f"/api/orders/{order['id']}/extras", json={"service_id": str(shop.service_wash)}
    )
    assert on_order.status_code == 400

    path = _portal(shop, link_token_in(body["message"]))
    page = tablet.get(path).json()
    assert [e["description"] for e in page["pending_extras"]] == ["Polimento"]
    decided = tablet.post(f"{path}/extras/{body['extra']['id']}/decide", json={"approve": True})
    assert decided.status_code == 200, decided.text
    assert decided.json()["pending_extras"] == []

    after = tablet.get(f"/api/orders/{order['id']}").json()
    assert after["total_cents"] == 42000
    assert [i["description"] for i in after["items"]] == ["Lavagem completa", "Polimento"]
    assert after["extras"][0]["status"] == "approved"
    assert after["extras"][0]["decided_by"] == "Cliente (link pessoal)"
    assert after["extra_status"] == "approved"
    assert after["version"] > order["version"]  # o tablet percebe que a OS mudou

    # Responder de novo não muda nada.
    again = tablet.post(f"{path}/extras/{body['extra']['id']}/decide", json={"approve": False})
    assert again.status_code == 409
    # O tablet e o dono recebem aviso.
    push = _jobs(shop, JobKind.PUSH)
    assert push[-1].payload["title"] == "Cliente aprovou o serviço extra"
    assert push[-1].payload["url"] == f"/os/{order['id']}"


def test_extra_declined_withdrawn_and_registered_by_tablet(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _order(tablet, shop)
    first = tablet.post(
        f"/api/orders/{order['id']}/extras", json={"service_id": str(shop.service_polish)}
    ).json()
    path = _portal(shop, link_token_in(first["message"]))
    tablet.post(f"{path}/extras/{first['extra']['id']}/decide", json={"approve": False})
    assert tablet.get(f"/api/orders/{order['id']}").json()["total_cents"] == 7000

    second = tablet.post(
        f"/api/orders/{order['id']}/extras", json={"service_id": str(shop.service_polish)}
    ).json()
    withdrawn = tablet.post(f"/api/extras/{second['extra']['id']}/withdraw", json={})
    assert withdrawn.status_code == 200
    assert withdrawn.json()["extras"][-1]["status"] == "withdrawn"
    assert tablet.get(f"/api/extras/{second['extra']['id']}/message").status_code == 409

    third = tablet.post(
        f"/api/orders/{order['id']}/extras", json={"service_id": str(shop.service_polish)}
    ).json()
    resend = tablet.get(f"/api/extras/{third['extra']['id']}/message")
    assert resend.status_code == 200 and "Polimento" in resend.json()["message"]
    by_phone = tablet.post(
        f"/api/extras/{third['extra']['id']}/decide",
        json={"approve": True, "acting_employee_id": str(shop.employee_id)},
    )
    assert by_phone.status_code == 200, by_phone.text
    assert by_phone.json()["total_cents"] == 42000
    assert by_phone.json()["extras"][-1]["decided_by"] == "João (tablet) (pelo cliente)"


def test_extra_rules_on_closed_orders_and_vehicle_type(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _order(tablet, shop)
    extra = tablet.post(
        f"/api/orders/{order['id']}/extras", json={"service_id": str(shop.service_polish)}
    ).json()
    order = _ready(tablet, extra["order"])["order"]
    _pay(tablet, order)
    path = _portal(shop, link_token_in(extra["message"]))
    late = tablet.post(f"{path}/extras/{extra['extra']['id']}/decide", json={"approve": True})
    assert late.status_code == 409
    assert "encerrado" in late.json()["error"]["message"]
    assert (
        tablet.post(
            f"/api/orders/{order['id']}/extras", json={"service_id": str(shop.service_polish)}
        ).status_code
        == 409
    )

    moto = _order(
        tablet,
        shop,
        plate="MOT0A12",
        vehicle={
            "plate": "MOT0A12",
            "model": "CG",
            "color": "Azul",
            "vehicle_type_id": str(shop.type_moto),
        },
    )
    res = tablet.post(
        f"/api/orders/{moto['id']}/extras", json={"service_id": str(shop.service_polish)}
    )
    assert res.status_code == 400  # polimento não é oferecido para moto


def test_extra_photo_must_belong_to_the_order(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _order(tablet, shop)
    other = _order(tablet, shop, plate="BRA2E19")
    buf = io.BytesIO()
    Image.new("RGB", (40, 30), "blue").save(buf, "JPEG")
    photo = tablet.post(
        f"/api/orders/{other['id']}/media",
        files={"file": ("f.jpg", buf.getvalue(), "image/jpeg")},
        data={"angle": "Extra"},
    ).json()
    res = tablet.post(
        f"/api/orders/{order['id']}/extras",
        json={"service_id": str(shop.service_polish), "media_id": photo["id"]},
    )
    assert res.status_code == 404


# ---- 2.6 Agradecimento -----------------------------------------------------------------


def test_thanks_message_after_payment_with_google_review(shop: Shop) -> None:
    owner = login(shop.owner_email)
    est = owner.get("/api/establishment").json()
    owner.put(
        "/api/establishment",
        json={**est, "google_review_url": "https://g.page/r/brilho/review"},
    )
    tablet = login(shop.tablet_email)
    order = _order(tablet, shop)
    assert tablet.get(f"/api/orders/{order['id']}/thanks-message").status_code == 409
    paid = _pay(tablet, _ready(tablet, order)["order"])
    res = tablet.get(f"/api/orders/{paid['id']}/thanks-message")
    assert res.status_code == 200, res.text
    msg = res.json()["message"]
    assert "Obrigado pela preferência, Ana!" in msg
    assert "https://g.page/r/brilho/review" in msg
    assert f"/c/{shop.slug}/m/" in msg

    # Sem link de avaliação cadastrado, a linha some inteira.
    owner.put("/api/establishment", json={**est, "google_review_url": ""})
    msg = tablet.get(f"/api/orders/{paid['id']}/thanks-message").json()["message"]
    assert "Google" not in msg
    assert "Instagram" not in msg  # sem Instagram cadastrado, a linha também some


def test_thanks_message_with_instagram(shop: Shop) -> None:
    owner = login(shop.owner_email)
    est = owner.get("/api/establishment").json()
    res = owner.put(
        "/api/establishment",
        json={**est, "instagram": "https://www.instagram.com/GWlavacar.londrina/"},
    )
    assert res.status_code == 200, res.text
    assert res.json()["instagram"] == "gwlavacar.londrina"
    bad = owner.put("/api/establishment", json={**est, "instagram": "nome com espaço"})
    assert bad.status_code == 400
    tablet = login(shop.tablet_email)
    paid = _pay(tablet, _ready(tablet, _order(tablet, shop))["order"])
    msg = tablet.get(f"/api/orders/{paid['id']}/thanks-message").json()["message"]
    assert "Siga no Instagram: @gwlavacar.londrina (instagram.com/gwlavacar.londrina)" in msg


def test_new_templates_are_listed_and_editable(shop: Shop) -> None:
    owner = login(shop.owner_email)
    keys = [t["key"] for t in owner.get("/api/message-templates").json()]
    assert keys[:3] == ["ready", "extra", "thanks"]
    assert "appointment_confirmed" in keys  # incremento 3
    res = owner.put("/api/message-templates/thanks", json={"body": "Valeu, {nome}! {link}"})
    assert res.status_code == 200
    tablet = login(shop.tablet_email)
    paid = _pay(tablet, _ready(tablet, _order(tablet, shop))["order"])
    msg = tablet.get(f"/api/orders/{paid['id']}/thanks-message").json()["message"]
    assert msg.startswith("Valeu, Ana! http")
    assert (
        owner.put("/api/message-templates/nao-existe", json={"body": "abcdef"}).status_code == 404
    )


# ---- 2.7 Notificações ------------------------------------------------------------------


def test_push_subscription_and_delivery_by_role(shop: Shop, other_shop: Shop) -> None:
    owner = login(shop.owner_email)
    sub = {"endpoint": "https://push.exemplo/dono", "keys": {"p256dh": "k", "auth": "a"}}
    assert owner.post("/api/push/subscriptions", json=sub).status_code == 201
    assert (
        owner.post("/api/push/subscriptions", json=sub).status_code == 201
    )  # refazer é inofensivo
    tablet = login(shop.tablet_email)
    tablet_sub = {"endpoint": "https://push.exemplo/tablet", "keys": {"p256dh": "k", "auth": "a"}}
    tablet.post("/api/push/subscriptions", json=tablet_sub)
    stale = {"endpoint": "https://push.exemplo/velho", "keys": {"p256dh": "k", "auth": "a"}}
    login(shop.attendant_email).post("/api/push/subscriptions", json=stale)
    login(other_shop.owner_email).post(
        "/api/push/subscriptions",
        json={"endpoint": "https://push.exemplo/outro", "keys": {"p256dh": "k", "auth": "a"}},
    )

    order = _order(tablet, shop)
    tablet.post(f"/api/orders/{order['id']}/cancel-request", json={"reason": "Entrada duplicada"})
    fake = FakePush(gone={"https://push.exemplo/velho"})
    assert run_once(push_sender=fake, mailer=FakeMailer()) >= 1

    # Pedido de cancelamento avisa dono e atendente, não o tablet nem outro lava-rápido.
    assert [endpoint for endpoint, _ in fake.sent] == ["https://push.exemplo/dono"]
    assert fake.sent[0][1]["title"] == "Pedido de cancelamento"
    with SessionLocal.begin() as db:
        set_tenant(db, shop.tenant_id)
        endpoints = set(db.scalars(select(PushSubscription.endpoint)))
    assert endpoints == {"https://push.exemplo/dono", "https://push.exemplo/tablet"}  # o velho saiu
    assert _jobs(shop, JobKind.PUSH)[-1].status == JobStatus.DONE

    removed = owner.post("/api/push/subscriptions/remove", json={"endpoint": sub["endpoint"]})
    assert removed.status_code == 200


def test_push_config_reports_disabled_without_keys(shop: Shop) -> None:
    res = login(shop.tablet_email).get("/api/push/config").json()
    assert res == {"enabled": False, "public_key": None}


# ---- 2.8 E-mail ------------------------------------------------------------------------


def test_welcome_email_for_new_customer_only(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    first = _order(tablet, shop)
    # Segundo carro do mesmo cliente (mesmo CPF): sem novo e-mail.
    _order(tablet, shop, plate="BRA2E19")
    jobs = _jobs(shop, JobKind.EMAIL)
    assert len(jobs) == 1
    mailer = FakeMailer()
    run_once(push_sender=FakePush(), mailer=mailer)
    assert len(mailer.sent) == 1
    to, subject, text = mailer.sent[0]
    assert to == "ana@exemplo.com"
    assert subject.startswith("Bem-vindo ao Brilho")
    url = login(shop.owner_email).get(f"/api/customers/{first['customer_id']}/link").json()["url"]
    assert link_token_in(url) in text
    assert _jobs(shop, JobKind.EMAIL)[0].status == JobStatus.DONE


def test_email_skipped_without_server_and_switch_off(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    _order(tablet, shop)
    run_once(push_sender=FakePush(), mailer=None, use_default_mailer=False)
    assert _jobs(shop, JobKind.EMAIL)[0].status == JobStatus.SKIPPED

    owner = login(shop.owner_email)
    est = owner.get("/api/establishment").json()
    assert est["send_welcome_email"] is True
    owner.put("/api/establishment", json={**est, "send_welcome_email": False})
    _order(tablet, shop, plate="BRA2E19", customer={**CUSTOMER, "cpf": "111.444.777-35"})
    assert len(_jobs(shop, JobKind.EMAIL)) == 1


def test_failed_email_is_retried_without_leaking_address(shop: Shop) -> None:
    class Broken:
        def send(self, to: str, subject: str, text: str) -> None:
            raise ConnectionError(f"não entregou para {to}")

    _order(login(shop.tablet_email), shop)
    run_once(push_sender=FakePush(), mailer=Broken())
    job = _jobs(shop, JobKind.EMAIL)[0]
    assert job.status == JobStatus.PENDING
    assert job.attempts == 1
    assert job.last_error == "ConnectionError"  # sem o e-mail do cliente
    assert job.run_after > job.created_at


def test_health_reports_disk(shop: Shop) -> None:
    res = login(shop.tablet_email).get("/api/health")
    assert res.status_code == 200
    assert 0 <= res.json()["disk_used_percent"] <= 100
