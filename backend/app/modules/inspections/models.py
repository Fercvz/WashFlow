import enum
import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Enum, Float, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, IdMixin, TenantMixin, TimestampMixin, tenant_fk, tenant_unique


class MediaKind(enum.StrEnum):
    PHOTO = "photo"
    VIDEO = "video"


class InspectionMedia(IdMixin, TenantMixin, TimestampMixin, Base):
    """Foto ou vídeo da entrada. O arquivo fica no armazenamento privado; aqui, a prova:
    quem enviou, hora do servidor e impressão digital (sha256)."""

    __tablename__ = "inspection_media"
    __table_args__ = (tenant_unique(), tenant_fk("order_id", "service_orders"))

    order_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    kind: Mapped[MediaKind] = mapped_column(
        Enum(MediaKind, name="media_kind", values_callable=lambda e: [m.value for m in e])
    )
    storage_key: Mapped[str] = mapped_column(String(200))
    content_type: Mapped[str] = mapped_column(String(60))
    size_bytes: Mapped[int] = mapped_column(Integer)
    sha256: Mapped[str] = mapped_column(String(64))
    angle: Mapped[str | None] = mapped_column(String(30))  # frente, traseira, laterais...
    uploaded_by: Mapped[str] = mapped_column(String(120))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_by: Mapped[str | None] = mapped_column(String(120))


class DamagePoint(IdMixin, TenantMixin, TimestampMixin, Base):
    """Ponto marcado no desenho do carro (coordenadas de 0 a 1)."""

    __tablename__ = "inspection_damage_points"
    __table_args__ = (
        tenant_fk("order_id", "service_orders"),
        CheckConstraint("x >= 0 AND x <= 1 AND y >= 0 AND y <= 1", name="coords"),
    )

    order_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    x: Mapped[float] = mapped_column(Float)
    y: Mapped[float] = mapped_column(Float)
    description: Mapped[str] = mapped_column(Text)
    created_by: Mapped[str] = mapped_column(String(120))
