"""Conexão com o banco e contexto do lava-rápido (tenant) por transação.

Cada requisição abre UMA transação. Depois do login, `set_tenant` grava o
lava-rápido em `app.tenant_id` (SET LOCAL), e as políticas de Row-Level
Security do PostgreSQL passam a filtrar todas as tabelas operacionais.
"""

import uuid
from collections.abc import Iterator
from datetime import datetime

from sqlalchemy import (
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    MetaData,
    UniqueConstraint,
    create_engine,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from app.core.config import get_settings

NAMING = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_N_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING)


class IdMixin:
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class TenantMixin:
    """Toda tabela operacional carrega o lava-rápido dono do registro."""

    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenants.id"),
        nullable=False,
        index=True,
        server_default=text("current_setting('app.tenant_id')::uuid"),
    )


def tenant_unique() -> UniqueConstraint:
    """(tenant_id, id) único: alvo das chaves estrangeiras compostas."""
    return UniqueConstraint("tenant_id", "id")


def tenant_fk(column: str, target: str, ondelete: str | None = None) -> ForeignKeyConstraint:
    """Chave estrangeira composta: impede apontar para um registro de outro lava-rápido."""
    return ForeignKeyConstraint(
        ["tenant_id", column], [f"{target}.tenant_id", f"{target}.id"], ondelete=ondelete
    )


_engine = create_engine(get_settings().database_url, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=_engine, autoflush=False, expire_on_commit=False)


def get_session() -> Iterator[Session]:
    """Uma transação por requisição: confirma no sucesso, desfaz no erro."""
    session = SessionLocal()
    try:
        with session.begin():
            yield session
    finally:
        session.close()


def set_tenant(session: Session, tenant_id: uuid.UUID) -> None:
    session.execute(text("SELECT set_config('app.tenant_id', :tid, true)"), {"tid": str(tenant_id)})
