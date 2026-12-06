import uuid
from datetime import datetime

from sqlalchemy import DateTime, Index, String, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, IdMixin, TenantMixin, TimestampMixin, tenant_fk


class CustomerLink(IdMixin, TenantMixin, TimestampMixin, Base):
    """Link pessoal do cliente, sem senha.

    O banco guarda só o hash do código do link. O código é recalculado pelo servidor
    (HMAC com a chave secreta), então um vazamento do banco não revela os links."""

    __tablename__ = "customer_links"
    __table_args__ = (
        tenant_fk("customer_id", "customers"),
        UniqueConstraint("token_hash"),
        # No máximo um link valendo por cliente.
        Index(
            "uq_customer_links_active",
            "tenant_id",
            "customer_id",
            unique=True,
            postgresql_where=text("revoked_at IS NULL"),
        ),
    )

    customer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    token_hash: Mapped[str] = mapped_column(String(64))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_by: Mapped[str | None] = mapped_column(String(120))
