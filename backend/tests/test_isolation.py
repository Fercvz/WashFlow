"""Um lava-rápido nunca enxerga dados de outro — nem pela API, nem direto no banco."""

from sqlalchemy import create_engine, text

from tests.conftest import TEST_APP_URL, Shop, login, new_order_payload


def test_api_never_crosses_tenants(shop: Shop, other_shop: Shop) -> None:
    mine = login(shop.tablet_email)
    order = mine.post("/api/orders", json=new_order_payload(shop)).json()

    other = login(other_shop.owner_email)
    assert other.get(f"/api/orders/{order['id']}").status_code == 404
    assert other.get(f"/api/customers/{order['customer_id']}").status_code == 404
    assert other.get("/api/customers").json() == []
    assert other.get("/api/vehicles/lookup", params={"plate": "ABC1234"}).json() == []
    assert other.get("/api/orders/board").json() == {"in_progress": [], "ready": []}
    assert other.post(f"/api/orders/{order['id']}/ready", json={"version": 1}).status_code == 404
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
