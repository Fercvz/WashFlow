from datetime import datetime

from sqlalchemy import Boolean, DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, IdMixin, TenantMixin, TimestampMixin, tenant_unique


class Employee(IdMixin, TenantMixin, TimestampMixin, Base):
    """Nome que aparece na lista do tablet. Não tem login."""

    __tablename__ = "employees"
    __table_args__ = (tenant_unique(),)

    name: Mapped[str] = mapped_column(String(80))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Excluído pelo dono: some das listas; as OS antigas guardam o nome.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
