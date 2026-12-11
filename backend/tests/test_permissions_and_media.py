"""Permissões por perfil e inspeção com fotos e relatório."""

import hashlib
import io
import re

from PIL import Image

from tests.conftest import Shop, login, new_order_payload


def test_tablet_only_sees_operation(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    for path in (
        "/api/customers",
        "/api/dashboard",
        "/api/users",
        "/api/message-templates",
        "/api/cancel-requests",
        "/api/orders",
    ):
        assert tablet.get(path).status_code == 403, path
    assert tablet.get("/api/catalog").status_code == 200
    assert tablet.get("/api/employees").status_code == 200


def test_only_owner_changes_prices_and_logins(shop: Shop) -> None:
    attendant = login(shop.attendant_email)
    body = {"name": "Cera", "category": "Acabamento", "prices": []}
    assert attendant.post("/api/services", json=body).status_code == 403
    assert (
        attendant.post(
            "/api/users",
            json={"name": "X", "email": "x@t.com", "password": "12345678", "role": "tablet"},
        ).status_code
        == 403
    )
    owner = login(shop.owner_email)
    assert owner.post("/api/services", json=body).status_code == 201


def test_disabling_tablet_logs_it_out(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    owner = login(shop.owner_email)
    tablet_user = next(u for u in owner.get("/api/users").json() if u["role"] == "tablet")
    assert (
        owner.put(f"/api/users/{tablet_user['id']}/active", json={"active": False}).status_code
        == 200
    )
    assert tablet.get("/api/orders/board").status_code == 401


def _jpeg() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 48), (30, 120, 220)).save(buf, "JPEG")
    return buf.getvalue()


def test_photo_upload_hash_report_and_logical_delete(shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = tablet.post(
        "/api/orders", json=new_order_payload(shop, belongings="Óculos", key_tag="12")
    ).json()
    data = _jpeg()
    res = tablet.post(
        f"/api/orders/{order['id']}/media",
        files={"file": ("f.jpg", data, "image/jpeg")},
        data={"angle": "Frente"},
    )
    assert res.status_code == 201, res.text
    media = res.json()
    assert media["sha256"] == hashlib.sha256(data).hexdigest()
    assert tablet.get(f"/api/media/{media['id']}").content == data
    assert (
        tablet.post(
            f"/api/orders/{order['id']}/damage-points",
            json={"x": 0.3, "y": 0.4, "description": "Risco na porta"},
        ).status_code
        == 201
    )
    bad = tablet.post(
        f"/api/orders/{order['id']}/media", files={"file": ("a.txt", b"oi", "text/plain")}
    )
    assert bad.status_code == 400

    pdf = tablet.get(f"/api/orders/{order['id']}/report.pdf")
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    # Nome do arquivo: placa e dia da entrada (dd-mm-aaaa).
    assert re.search(
        r'filename="[A-Z0-9]+ \d{2}-\d{2}-\d{4}\.pdf"', pdf.headers["content-disposition"]
    )

    assert tablet.delete(f"/api/media/{media['id']}").status_code == 200
    detail = tablet.get(f"/api/orders/{order['id']}").json()
    assert detail["media"] == [] and len(detail["damage_points"]) == 1
    assert tablet.get(f"/api/media/{media['id']}").status_code == 404
