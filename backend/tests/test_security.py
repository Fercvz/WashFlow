"""Rodada de segurança: IP de quem acessa, tentativas de login, senha trocada,
arquivos enviados e pedidos de agendamento em massa."""

import io
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from starlette.requests import Request

from app.core.ratelimit import RateLimiter
from app.core.web import client_ip
from app.main import app
from app.modules.customer_portal import deps as portal_deps
from tests.conftest import PASSWORD, Shop, login, new_order_payload
from tests.test_scheduling import _at, _booking, _day, _setup


def _request(peer: str, headers: dict[str, str]) -> Request:
    return Request(
        {
            "type": "http",
            "method": "GET",
            "path": "/",
            "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()],
            "client": (peer, 1234),
        }
    )


def test_client_ip_ignores_headers_anyone_can_invent() -> None:
    spoof = {"X-Forwarded-For": "1.2.3.4", "CF-Connecting-IP": "5.6.7.8", "X-Real-IP": "9.9.9.9"}
    # Vindo direto da internet: vale o IP da conexão, nunca o que o cabeçalho diz.
    assert client_ip(_request("200.10.20.30", spoof)) == "200.10.20.30"
    # Vindo do Caddy (rede interna): vale o X-Real-IP, que ele regrava sempre.
    assert client_ip(_request("172.18.0.5", spoof)) == "9.9.9.9"
    assert client_ip(_request("172.18.0.5", {"X-Forwarded-For": "1.2.3.4"})) == "172.18.0.5"


def test_spoofed_ip_headers_do_not_reset_login_attempts(shop: Shop) -> None:
    client = TestClient(app)
    for i in range(20):
        client.post(
            "/api/auth/login",
            json={"email": f"tentativa{i}@t.com", "password": "errada-123"},
            headers={"X-Forwarded-For": f"10.0.0.{i}", "CF-Connecting-IP": f"8.8.8.{i}"},
        )
    res = client.post(
        "/api/auth/login",
        json={"email": shop.attendant_email, "password": PASSWORD},
        headers={"X-Forwarded-For": "10.9.9.9", "CF-Connecting-IP": "8.8.9.9"},
    )
    assert res.status_code == 429


def test_account_is_locked_after_many_wrong_passwords_even_from_other_ips(shop: Shop) -> None:
    client = TestClient(app)
    for _ in range(10):
        res = client.post("/api/auth/login", json={"email": shop.owner_email, "password": "x" * 9})
        assert res.status_code == 401
    blocked = client.post("/api/auth/login", json={"email": shop.owner_email, "password": PASSWORD})
    assert blocked.status_code == 429
    # Outra conta segue entrando normalmente.
    assert login(shop.attendant_email).get("/api/auth/me").status_code == 200


def test_unknown_email_gets_the_same_answer(shop: Shop) -> None:
    client = TestClient(app)
    wrong = client.post("/api/auth/login", json={"email": shop.owner_email, "password": "x" * 9})
    unknown = client.post("/api/auth/login", json={"email": "ninguem@t.com", "password": "x" * 9})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_password_reset_logs_out_open_sessions(shop: Shop) -> None:
    attendant = login(shop.attendant_email)
    owner = login(shop.owner_email)
    user = next(u for u in owner.get("/api/users").json() if u["role"] == "attendant")
    res = owner.put(f"/api/users/{user['id']}/password", json={"password": "nova-senha-123"})
    assert res.status_code == 200
    assert attendant.get("/api/auth/me").status_code == 401
    assert owner.get("/api/auth/me").status_code == 200


def _jpeg() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (32, 24), (30, 120, 220)).save(buf, "JPEG")
    return buf.getvalue()


@pytest.mark.parametrize(
    ("name", "data", "kind"),
    [
        ("x.png", b"<html><script>alert(1)</script></html>", "image/png"),
        ("x.jpg", b"<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>", "image/jpeg"),
        ("x.mp4", b"MZ\x90\x00" + b"\x00" * 60, "video/mp4"),
    ],
)
def test_upload_rejects_files_that_are_not_what_they_claim(
    shop: Shop, name: str, data: bytes, kind: str
) -> None:
    tablet = login(shop.tablet_email)
    order = tablet.post("/api/orders", json=new_order_payload(shop)).json()
    res = tablet.post(f"/api/orders/{order['id']}/media", files={"file": (name, data, kind)})
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "invalid_file"


def test_media_is_served_so_the_browser_never_runs_it(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = tablet.post("/api/orders", json=new_order_payload(shop)).json()
    media = tablet.post(
        f"/api/orders/{order['id']}/media", files={"file": ("f.jpg", _jpeg(), "image/jpeg")}
    ).json()
    res = tablet.get(f"/api/media/{media['id']}")
    assert res.headers["x-content-type-options"] == "nosniff"
    assert "sandbox" in res.headers["content-security-policy"]


def test_public_booking_requests_are_limited_per_ip(
    shop: Shop, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(portal_deps, "_bookings", RateLimiter(2, 3600))
    _setup(shop, capacity=5)
    client = TestClient(app)
    url = f"/api/public/{shop.slug}/appointments"
    day = _day()
    for hour in (9, 10):
        assert client.post(url, json=_booking(shop, _at(day, hour))).status_code == 201
    res = client.post(url, json=_booking(shop, _at(day, 11)))
    assert res.status_code == 429


def test_admin_account_locks_after_wrong_codes_from_any_ip() -> None:
    from app.core import totp
    from app.core.db import SessionLocal
    from app.modules.admin import service as admin

    with SessionLocal.begin() as db:
        _, secret = admin.create_admin(db, "adm@t.com", "Adm", "senha-admin-forte-1")
    client = TestClient(app)
    for i in range(5):
        res = client.post(
            "/api/admin/login",
            json={"email": "adm@t.com", "password": "senha-admin-forte-1", "code": "000000"},
            headers={"X-Forwarded-For": f"10.1.1.{i}"},
        )
        assert res.status_code in (401, 429)
    code = totp.code_at(secret, totp.step_of(datetime.now(UTC).timestamp()))
    res = client.post(
        "/api/admin/login",
        json={"email": "adm@t.com", "password": "senha-admin-forte-1", "code": code},
    )
    assert res.status_code == 429
