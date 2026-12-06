"""Separação por lava-rápido: Row-Level Security e permissões do usuário da API.

Revision ID: b1a2c3d4e5f6
Revises: c42a8c871bb5
Create Date: 2026-12-06
"""

import os
from collections.abc import Sequence

from alembic import op

revision: str = "b1a2c3d4e5f6"
down_revision: str | None = "c42a8c871bb5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

APP_ROLE = os.environ.get("WASHFLOW_APP_DB_ROLE", "washflow_app")

TENANT_TABLES = [
    "audit_logs",
    "customers",
    "employees",
    "message_templates",
    "order_counters",
    "products",
    "services",
    "vehicle_types",
    "service_prices",
    "vehicles",
    "service_orders",
    "cancel_requests",
    "inspection_damage_points",
    "inspection_media",
    "payments",
    "service_order_items",
]

POLICY = "tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid"


def upgrade() -> None:
    for table in TENANT_TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        # FORCE: nem o dono das tabelas escapa da regra.
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(
            f"CREATE POLICY tenant_isolation ON {table} USING ({POLICY}) WITH CHECK ({POLICY})"
        )
    op.execute(f"GRANT USAGE ON SCHEMA public TO {APP_ROLE}")
    op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO {APP_ROLE}")
    op.execute(f"REVOKE ALL ON alembic_version FROM {APP_ROLE}")
    # O registro de auditoria só aceita inclusão: ninguém altera nem apaga.
    op.execute(f"REVOKE UPDATE, DELETE ON audit_logs FROM {APP_ROLE}")


def downgrade() -> None:
    for table in TENANT_TABLES:
        op.execute(f"DROP POLICY IF EXISTS tenant_isolation ON {table}")
        op.execute(f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
    op.execute(f"REVOKE ALL ON ALL TABLES IN SCHEMA public FROM {APP_ROLE}")
