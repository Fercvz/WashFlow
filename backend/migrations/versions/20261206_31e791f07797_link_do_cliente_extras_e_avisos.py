"""Incremento 2: link do cliente, serviço extra, fila de avisos e e-mails.

Revision ID: 31e791f07797
Revises: b1a2c3d4e5f6
Create Date: 2026-12-06
"""

import os
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

APP_ROLE = os.environ.get("WASHFLOW_APP_DB_ROLE", "washflow_app")
NEW_TENANT_TABLES = ["jobs", "customer_links", "push_subscriptions", "order_extras"]
POLICY = "tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid"

revision: str = "31e791f07797"
down_revision: str | None = "b1a2c3d4e5f6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Alvo da chave composta de order_extras.media_id: precisa existir antes.
    op.create_unique_constraint(
        op.f("uq_inspection_media_tenant_id_id"), "inspection_media", ["tenant_id", "id"]
    )
    op.create_table(
        "jobs",
        sa.Column("kind", sa.Enum("push", "email", name="job_kind"), nullable=False),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "status",
            sa.Enum("pending", "done", "skipped", "failed", name="job_status"),
            nullable=False,
        ),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column(
            "run_after", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.String(length=120), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column(
            "tenant_id",
            sa.UUID(),
            server_default=sa.text("current_setting('app.tenant_id')::uuid"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], name=op.f("fk_jobs_tenant_id_tenants")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_jobs")),
    )
    op.create_index("ix_jobs_pending", "jobs", ["status", "run_after"], unique=False)
    op.create_index(op.f("ix_jobs_tenant_id"), "jobs", ["tenant_id"], unique=False)
    op.create_table(
        "customer_links",
        sa.Column("customer_id", sa.UUID(), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_by", sa.String(length=120), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column(
            "tenant_id",
            sa.UUID(),
            server_default=sa.text("current_setting('app.tenant_id')::uuid"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "customer_id"],
            ["customers.tenant_id", "customers.id"],
            name=op.f("fk_customer_links_tenant_id_customer_id_customers"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], name=op.f("fk_customer_links_tenant_id_tenants")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_customer_links")),
        sa.UniqueConstraint("token_hash", name=op.f("uq_customer_links_token_hash")),
    )
    op.create_index(
        op.f("ix_customer_links_customer_id"), "customer_links", ["customer_id"], unique=False
    )
    op.create_index(
        op.f("ix_customer_links_tenant_id"), "customer_links", ["tenant_id"], unique=False
    )
    op.create_index(
        "uq_customer_links_active",
        "customer_links",
        ["tenant_id", "customer_id"],
        unique=True,
        postgresql_where=sa.text("revoked_at IS NULL"),
    )
    op.create_table(
        "push_subscriptions",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("endpoint", sa.Text(), nullable=False),
        sa.Column("p256dh", sa.String(length=200), nullable=False),
        sa.Column("auth", sa.String(length=100), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column(
            "tenant_id",
            sa.UUID(),
            server_default=sa.text("current_setting('app.tenant_id')::uuid"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], name=op.f("fk_push_subscriptions_tenant_id_tenants")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_push_subscriptions_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_push_subscriptions")),
        sa.UniqueConstraint(
            "tenant_id", "endpoint", name=op.f("uq_push_subscriptions_tenant_id_endpoint")
        ),
    )
    op.create_index(
        op.f("ix_push_subscriptions_tenant_id"), "push_subscriptions", ["tenant_id"], unique=False
    )
    op.create_index(
        op.f("ix_push_subscriptions_user_id"), "push_subscriptions", ["user_id"], unique=False
    )
    op.create_table(
        "order_extras",
        sa.Column("order_id", sa.UUID(), nullable=False),
        sa.Column("service_id", sa.UUID(), nullable=False),
        sa.Column("description", sa.String(length=120), nullable=False),
        sa.Column("price_cents", sa.Integer(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("media_id", sa.UUID(), nullable=True),
        sa.Column(
            "status",
            sa.Enum("pending", "approved", "declined", "withdrawn", name="extra_status"),
            nullable=False,
        ),
        sa.Column("proposed_by", sa.String(length=120), nullable=False),
        sa.Column("decided_by", sa.String(length=120), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column(
            "tenant_id",
            sa.UUID(),
            server_default=sa.text("current_setting('app.tenant_id')::uuid"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("price_cents >= 0", name=op.f("ck_order_extras_price")),
        sa.ForeignKeyConstraint(
            ["tenant_id", "media_id"],
            ["inspection_media.tenant_id", "inspection_media.id"],
            name=op.f("fk_order_extras_tenant_id_media_id_inspection_media"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "order_id"],
            ["service_orders.tenant_id", "service_orders.id"],
            name=op.f("fk_order_extras_tenant_id_order_id_service_orders"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "service_id"],
            ["services.tenant_id", "services.id"],
            name=op.f("fk_order_extras_tenant_id_service_id_services"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], name=op.f("fk_order_extras_tenant_id_tenants")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_order_extras")),
    )
    op.create_index(op.f("ix_order_extras_order_id"), "order_extras", ["order_id"], unique=False)
    op.create_index(op.f("ix_order_extras_tenant_id"), "order_extras", ["tenant_id"], unique=False)
    op.add_column(
        "tenants",
        sa.Column(
            "send_welcome_email", sa.Boolean(), server_default=sa.text("true"), nullable=False
        ),
    )

    # Separação por lava-rápido, igual às demais tabelas operacionais.
    for table in NEW_TENANT_TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(
            f"CREATE POLICY tenant_isolation ON {table} USING ({POLICY}) WITH CHECK ({POLICY})"
        )
        op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {table} TO {APP_ROLE}")


def downgrade() -> None:
    op.drop_column("tenants", "send_welcome_email")
    op.drop_index(op.f("ix_order_extras_tenant_id"), table_name="order_extras")
    op.drop_index(op.f("ix_order_extras_order_id"), table_name="order_extras")
    op.drop_table("order_extras")
    op.drop_index(op.f("ix_push_subscriptions_user_id"), table_name="push_subscriptions")
    op.drop_index(op.f("ix_push_subscriptions_tenant_id"), table_name="push_subscriptions")
    op.drop_table("push_subscriptions")
    op.drop_index(
        "uq_customer_links_active",
        table_name="customer_links",
        postgresql_where=sa.text("revoked_at IS NULL"),
    )
    op.drop_index(op.f("ix_customer_links_tenant_id"), table_name="customer_links")
    op.drop_index(op.f("ix_customer_links_customer_id"), table_name="customer_links")
    op.drop_table("customer_links")
    op.drop_index(op.f("ix_jobs_tenant_id"), table_name="jobs")
    op.drop_index("ix_jobs_pending", table_name="jobs")
    op.drop_table("jobs")
    op.drop_constraint(op.f("uq_inspection_media_tenant_id_id"), "inspection_media", type_="unique")
    for enum in ("job_kind", "job_status", "extra_status"):
        sa.Enum(name=enum).drop(op.get_bind(), checkfirst=True)
