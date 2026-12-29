import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import (
    Base,
    IdMixin,
    TenantMixin,
    TimestampMixin,
    tenant_fk,
    tenant_unique,
)


class VehicleType(IdMixin, TenantMixin, TimestampMixin, Base):
    """Porte do veículo: Moto, Pequeno, Médio, Grande, Extra e os que o dono criar."""

    __tablename__ = "vehicle_types"
    __table_args__ = (tenant_unique(),)

    name: Mapped[str] = mapped_column(String(60))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Excluído pelo dono: some das listas, mas o histórico (OS, planos) continua apontando.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Service(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "services"
    __table_args__ = (tenant_unique(),)

    name: Mapped[str] = mapped_column(String(80))
    description: Mapped[str | None] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(60), default="Lavagem")
    estimated_minutes: Mapped[int] = mapped_column(Integer, default=30)
    # Taxa que só a equipe marca na entrada (ex.: barro): soma com a lavagem, nunca vai sozinha
    # e não aparece no agendamento.
    is_fee: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Excluído pelo dono: some das listas, mas o histórico (OS, planos) continua apontando.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ServicePrice(TenantMixin, Base):
    """Preço de um serviço para um tipo de veículo. Sem linha = não oferecido."""

    __tablename__ = "service_prices"
    __table_args__ = (
        tenant_fk("service_id", "services", ondelete="CASCADE"),
        tenant_fk("vehicle_type_id", "vehicle_types", ondelete="CASCADE"),
        CheckConstraint("price_cents >= 0", name="price_positive"),
    )

    service_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    vehicle_type_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    price_cents: Mapped[int] = mapped_column(Integer)


class Product(IdMixin, TenantMixin, TimestampMixin, Base):
    """Item vendido no balcão (aromatizante, pretinho, bebida)."""

    __tablename__ = "products"
    __table_args__ = (tenant_unique(), CheckConstraint("price_cents >= 0", name="price_positive"))

    name: Mapped[str] = mapped_column(String(80))
    price_cents: Mapped[int] = mapped_column(Integer)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Excluído pelo dono: some das listas, mas o histórico (OS, planos) continua apontando.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
