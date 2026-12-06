from sqlalchemy import String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, IdMixin, TenantMixin, TimestampMixin


class MessageTemplate(IdMixin, TenantMixin, TimestampMixin, Base):
    """Texto padrão editável pelo dono (ex.: carro pronto)."""

    __tablename__ = "message_templates"
    __table_args__ = (UniqueConstraint("tenant_id", "key"),)

    key: Mapped[str] = mapped_column(String(40))
    body: Mapped[str] = mapped_column(Text)
