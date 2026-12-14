"""Incremento 6: LGPD (exportar e apagar dados do cliente) e área do administrador."""

import time
import uuid
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core import totp
from app.core.db import SessionLocal
from app.main import app
from app.modules.admin import service as admin_service
from app.modules.auth.models import User
from tests.conftest import CUSTOMER, PASSWORD, Shop, login, new_order_payload

ADMIN_PASSWORD = "senha-admin-muito-forte"


def _paid_order(tablet: TestClient, shop: Shop) -> dict[str, Any]:
    order = tablet.post("/api/orders", json=new_order_payload(shop)).json()
    ready = tablet.post(
        f"/api/orders/{order['id']}/ready", json={"version": order["version"]}
    ).json()
    res = tablet.post(
        f"/api/orders/{order['id']}/pay",
        json={
            "version": ready["order"]["version"],
            "idempotency_key": uuid.uuid4().hex,
            "method": "pix",
        },
    )
    assert res.status_code == 200, res.text
    return order


def test_export_has_all_customer_data(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = _paid_order(tablet, shop)
    owner = login(shop.owner_email)
    res = owner.get(f"/api/customers/{order['customer_id']}/export")
    assert res.status_code == 200
    assert "attachment" in res.headers["content-disposition"]
    data = res.json()
    assert data["cliente"]["cpf"] == "52998224725"
    assert data["cliente"]["email"] == CUSTOMER["email"]
    assert data["veiculos"][0]["placa"] == "ABC-1234"
    assert data["lavagens"][0]["pagamentos"][0]["valor_centavos"] == 7000
    assert data["lavagens"][0]["itens"][0]["descricao"] == "Lavagem completa"


def test_delete_moves_numbers_to_deleted_customer(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    owner = login(shop.owner_email)
    order = _paid_order(tablet, shop)
    cid = order["customer_id"]
    link = owner.get(f"/api/customers/{cid}/link").json()["url"]
    revenue = owner.get("/api/dashboard").json()["revenue_today_cents"]

    wrong = owner.post(f"/api/customers/{cid}/erase", json={"confirm_name": "Ana"})
    assert wrong.status_code == 422 or wrong.status_code == 400
    res = owner.post(f"/api/customers/{cid}/erase", json={"confirm_name": "ana souza"})
    assert res.status_code == 200, res.text

    # O cliente some: ficha, busca e histórico dele.
    assert owner.get(f"/api/customers/{cid}").status_code == 404
    listed = owner.get("/api/customers").json()
    assert [c["name"] for c in listed] == ["Cliente excluído"]
    bucket = listed[0]
    assert bucket["stats"]["washes"] == 1 and bucket["stats"]["total_spent_cents"] == 7000
    # Os números ficam: faturamento igual, OS anônima no "Cliente excluído".
    assert owner.get("/api/dashboard").json()["revenue_today_cents"] == revenue
    shown = owner.get(f"/api/orders/{order['id']}").json()
    assert shown["customer_name"] == "Cliente excluído" and shown["plate"] is None
    assert shown["customer_id"] == bucket["id"]
    # O link pessoal para de abrir e a placa não encontra mais o cadastro.
    path = link.split("/c/")[1]
    slug, _, token = path.split("/")
    assert TestClient(app).get(f"/api/public/{slug}/links/{token}").status_code == 404
    assert tablet.get("/api/vehicles/lookup", params={"plate": "ABC1234"}).json() == []
    # O carro volta: entra como cliente novo, sem misturar.
    again = _paid_order(tablet, shop)
    assert again["customer_id"] not in (cid, bucket["id"])
    # Um segundo cliente excluído vai para o mesmo registro.
    gone = owner.post(
        f"/api/customers/{again['customer_id']}/erase", json={"confirm_name": "Ana Souza"}
    )
    assert gone.status_code == 200, gone.text
    listed = owner.get("/api/customers").json()
    assert len(listed) == 1 and listed[0]["stats"]["washes"] == 2
    # O registro dos excluídos não se edita nem se exclui.
    twice = owner.post(
        f"/api/customers/{bucket['id']}/erase", json={"confirm_name": "Cliente excluído"}
    )
    assert twice.status_code in (400, 409, 422)
    edit = owner.put(f"/api/customers/{bucket['id']}", json=CUSTOMER)
    assert edit.status_code in (400, 409, 422)


def test_erase_blocked_while_car_in_yard(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = tablet.post("/api/orders", json=new_order_payload(shop)).json()
    owner = login(shop.owner_email)
    res = owner.post(
        f"/api/customers/{order['customer_id']}/erase", json={"confirm_name": "Ana Souza"}
    )
    assert res.status_code in (400, 422)
    assert "andamento" in res.json()["error"]["message"]


def test_only_owner_exports_or_erases(shop: Shop) -> None:
    order = _paid_order(login(shop.tablet_email), shop)
    for email in (shop.attendant_email, shop.tablet_email):
        client = login(email)
        assert client.get(f"/api/customers/{order['customer_id']}/export").status_code == 403
        res = client.post(
            f"/api/customers/{order['customer_id']}/erase", json={"confirm_name": "Ana Souza"}
        )
        assert res.status_code == 403


def test_privacy_never_crosses_tenants(shop: Shop, other_shop: Shop) -> None:
    order = _paid_order(login(shop.tablet_email), shop)
    other = login(other_shop.owner_email)
    assert other.get(f"/api/customers/{order['customer_id']}/export").status_code == 404
    res = other.post(
        f"/api/customers/{order['customer_id']}/erase", json={"confirm_name": "Ana Souza"}
    )
    assert res.status_code == 404
    still = login(shop.owner_email).get(f"/api/customers/{order['customer_id']}").json()
    assert still["customer"]["name"] == "Ana Souza"


# ---- Administração do WashFlow --------------------------------------------------------


def _admin() -> tuple[str, str]:
    email = f"admin-{uuid.uuid4().hex[:6]}@washflow.app"
    with SessionLocal.begin() as db:
        _, secret = admin_service.create_admin(db, email, "Admin", ADMIN_PASSWORD)
    return email, secret


def _admin_login(email: str, secret: str, code: str | None = None) -> tuple[TestClient, Any]:
    client = TestClient(app)
    res = client.post(
        "/api/admin/login",
        json={
            "email": email,
            "password": ADMIN_PASSWORD,
            "code": code or totp.code_at(secret, totp.step_of(time.time())),
        },
    )
    return client, res


def test_admin_login_needs_code_and_code_is_single_use() -> None:
    email, secret = _admin()
    _, bad = _admin_login(email, secret, code="000000")
    assert bad.status_code == 401
    code = totp.code_at(secret, totp.step_of(time.time()))
    client, ok = _admin_login(email, secret, code=code)
    assert ok.status_code == 200, ok.text
    assert client.get("/api/admin/me").json()["email"] == email
    _, replay = _admin_login(email, secret, code=code)
    assert replay.status_code == 401
    # O segredo fica cifrado no banco.
    with SessionLocal() as db:
        stored = db.scalar(select(User.totp_secret).where(User.email == email))
    assert stored and secret not in stored


def test_admin_creates_shop_and_owner_logs_in() -> None:
    email, secret = _admin()
    admin, res = _admin_login(email, secret)
    assert res.status_code == 200
    created = admin.post(
        "/api/admin/tenants",
        json={
            "name": "Lava Novo Teste",
            "owner_name": "Dona Maria",
            "owner_email": "maria-novo@t.com",
            "whatsapp": "(43) 99999-0000",
            "starter_catalog": True,
            "starter_hours": True,
        },
    )
    assert created.status_code == 201, created.text
    shop = created.json()
    assert shop["booking_url"].endswith(f"/c/{shop['slug']}")
    assert any(t["slug"] == shop["slug"] for t in admin.get("/api/admin/tenants").json())

    owner = TestClient(app)
    res = owner.post(
        "/api/auth/login", json={"email": "maria-novo@t.com", "password": shop["owner_password"]}
    )
    assert res.status_code == 200, res.text
    catalog = owner.get("/api/catalog").json()
    assert len(catalog["vehicle_types"]) == 5 and len(catalog["services"]) == 10
    assert owner.get("/api/scheduling/config").json()["hours"]


def test_admin_area_is_closed_to_shops_and_vice_versa(shop: Shop) -> None:
    owner = login(shop.owner_email)
    assert owner.get("/api/admin/tenants").status_code == 401
    assert owner.post("/api/admin/tenants", json={}).status_code in (401, 422)
    # Senha certa de dono não entra na área do administrador, nem com código.
    res = TestClient(app).post(
        "/api/admin/login", json={"email": shop.owner_email, "password": PASSWORD, "code": "123456"}
    )
    assert res.status_code == 401
    # O login do administrador não abre nada de lava-rápido.
    email, secret = _admin()
    admin, _ = _admin_login(email, secret)
    assert admin.get("/api/customers").status_code == 401
    assert (
        TestClient(app)
        .post("/api/auth/login", json={"email": email, "password": ADMIN_PASSWORD})
        .status_code
        == 403
    )


def test_admin_login_is_rate_limited() -> None:
    email, _ = _admin()
    client = TestClient(app)
    codes = [
        client.post(
            "/api/admin/login", json={"email": email, "password": "x", "code": "000000"}
        ).status_code
        for _ in range(6)
    ]
    # A conta trava depois de 5 erros; o limite por IP (10) segura quem troca de e-mail.
    assert codes[:5] == [401] * 5 and codes[5] == 429
    other = [
        client.post(
            "/api/admin/login", json={"email": f"x{i}@t.com", "password": "x", "code": "000000"}
        ).status_code
        for i in range(6)
    ]
    assert other[:5] == [401] * 5 and other[5] == 429


def test_shop_login_is_rate_limited_after_wrong_passwords(shop: Shop) -> None:
    client = TestClient(app)
    wrong = {"email": shop.owner_email, "password": "errada-123"}
    codes = [client.post("/api/auth/login", json=wrong).status_code for _ in range(11)]
    assert codes[:10] == [401] * 10 and codes[10] == 429  # a conta trava
    # E o IP trava em 20 erros, mesmo trocando de e-mail.
    guesses = [{"email": f"x{i}@t.com", "password": "errada-123"} for i in range(11)]
    codes = [client.post("/api/auth/login", json=g).status_code for g in guesses]
    assert codes[:10] == [401] * 10 and codes[10] == 429
    # Bloqueado até para a senha certa, por alguns minutos.
    right = {"email": shop.owner_email, "password": PASSWORD}
    assert client.post("/api/auth/login", json=right).status_code == 429
