"""Um lava-rápido nunca enxerga dados de outro — nem pela API, nem direto no banco."""

from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy import create_engine, text

from tests.conftest import TEST_APP_URL, Shop, link_token_in, login, new_order_payload


def test_api_never_crosses_tenants(shop: Shop, other_shop: Shop) -> None:
    mine = login(shop.tablet_email)
    order = mine.post("/api/orders", json=new_order_payload(shop)).json()

    other = login(other_shop.owner_email)
    assert other.get(f"/api/orders/{order['id']}").status_code == 404
    assert other.get(f"/api/customers/{order['customer_id']}").status_code == 404
    assert other.get("/api/customers").json() == []
    assert other.get("/api/vehicles/lookup", params={"plate": "ABC1234"}).json() == []
    assert other.get("/api/orders/board").json() == {
        "queued": [],
        "in_progress": [],
        "ready": [],
        "delivered": [],
    }
    assert other.post(f"/api/orders/{order['id']}/ready", json={"version": 1}).status_code == 404
    assert other.post(f"/api/orders/{order['id']}/start", json={"version": 1}).status_code == 404
    undo = other.post(f"/api/orders/{order['id']}/start/undo", json={"version": 1})
    assert undo.status_code == 404
    pickup = other.put(f"/api/orders/{order['id']}/pickup", json={"version": 1, "pickup_at": None})
    assert pickup.status_code == 404
    # Usar um funcionário ou serviço do outro lava-rápido também falha.
    foreign = new_order_payload(other_shop, plate="QWE4R56")
    foreign["employee_id"] = str(shop.employee_id)
    assert login(other_shop.tablet_email).post("/api/orders", json=foreign).status_code == 400


def test_database_policy_blocks_rows_of_other_tenants(shop: Shop, other_shop: Shop) -> None:
    login(shop.tablet_email).post("/api/orders", json=new_order_payload(shop))
    login(other_shop.tablet_email).post("/api/orders", json=new_order_payload(other_shop))
    engine = create_engine(TEST_APP_URL)
    with engine.begin() as conn:
        # Sem lava-rápido definido: nenhuma linha aparece.
        assert conn.execute(text("SELECT count(*) FROM service_orders")).scalar() == 0
        conn.execute(
            text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(shop.tenant_id)}
        )
        tenants = (
            conn.execute(text("SELECT DISTINCT tenant_id FROM service_orders")).scalars().all()
        )
        assert [str(t) for t in tenants] == [str(shop.tenant_id)]
    with engine.begin() as conn:
        conn.execute(
            text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(shop.tenant_id)}
        )
        # Gravar um registro em nome de outro lava-rápido é recusado pelo banco.
        try:
            conn.execute(
                text(
                    "INSERT INTO employees (id, tenant_id, name, active, created_at) "
                    "VALUES (gen_random_uuid(), :t, 'Intruso', true, now())"
                ),
                {"t": str(other_shop.tenant_id)},
            )
            raise AssertionError("o banco deveria recusar")
        except Exception as exc:
            assert "row-level security" in str(exc)
    engine.dispose()


def test_api_user_cannot_bypass_rls() -> None:
    engine = create_engine(TEST_APP_URL)
    with engine.connect() as conn:
        bypass = conn.execute(
            text("SELECT rolbypassrls, rolsuper FROM pg_roles WHERE rolname = current_user")
        ).one()
        assert tuple(bypass) == (False, False)
    engine.dispose()


def test_every_operational_table_has_forced_rls() -> None:
    """Tabela nova esquecida fora do RLS quebra este teste."""
    from app.models import NON_TENANT_TABLES, Base

    engine = create_engine(TEST_APP_URL)
    with engine.connect() as conn:
        rows = conn.execute(
            text(
                "SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class "
                "WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace"
            )
        ).all()
    engine.dispose()
    security = {name: (enabled, forced) for name, enabled, forced in rows}
    for table in Base.metadata.tables:
        if table in NON_TENANT_TABLES:
            continue
        assert security[table] == (True, True), table


def test_customer_link_and_extras_never_cross_tenants(shop: Shop, other_shop: Shop) -> None:
    tablet = login(shop.tablet_email)
    order = tablet.post("/api/orders", json=new_order_payload(shop)).json()
    proposed = tablet.post(
        f"/api/orders/{order['id']}/extras", json={"service_id": str(shop.service_polish)}
    ).json()
    token = link_token_in(proposed["message"])

    # O código do link não abre nada com o endereço de outro lava-rápido.
    assert (
        login(other_shop.owner_email)
        .get(f"/api/public/{other_shop.slug}/links/{token}")
        .status_code
        == 404
    )
    # Nem o outro lava-rápido decide o extra, nem vê o link do cliente.
    other = login(other_shop.tablet_email)
    extra_id = proposed["extra"]["id"]
    assert other.post(f"/api/extras/{extra_id}/decide", json={"approve": True}).status_code == 404
    assert (
        login(other_shop.owner_email).get(f"/api/customers/{order['customer_id']}/link").status_code
        == 404
    )
    # Um cliente do outro lava-rápido, pelo próprio link, também não.
    other_order = other.post("/api/orders", json=new_order_payload(other_shop)).json()
    other_link = (
        login(other_shop.owner_email)
        .get(f"/api/customers/{other_order['customer_id']}/link")
        .json()["url"]
    )
    other_token = link_token_in(other_link)
    res = other.post(
        f"/api/public/{other_shop.slug}/links/{other_token}/extras/{extra_id}/decide",
        json={"approve": True},
    )
    assert res.status_code == 404


def test_daily_wages_never_cross_tenants(shop: Shop, other_shop: Shop) -> None:
    day = datetime.now(ZoneInfo("America/Sao_Paulo")).date()
    url = f"/api/daily-wages/days/{day}/{shop.employee_id}"
    body = {"presence": "full", "amount_cents": 12000}
    wage = login(shop.owner_email).put(url, json=body).json()

    other = login(other_shop.owner_email)
    assert other.put(url, json=body).status_code == 404
    assert other.delete(url).status_code == 404
    assert other.post("/api/daily-wages/settle", json={"ids": [wage["id"]]}).status_code == 404
    rows = other.get(f"/api/daily-wages/days/{day}").json()["rows"]
    assert [r["employee_id"] for r in rows] == [str(other_shop.employee_id)]
    report = other.get("/api/daily-wages/report").json()
    assert report["total_cents"] == 0 and report["wages"] == [] and report["due"] == []
    params = {"employee_id": str(shop.employee_id)}
    assert other.get("/api/daily-wages/report", params=params).status_code == 404
    assert other.get("/api/insights").json()["current"]["daily_wages_cents"] == 0
