import uuid
from datetime import date, datetime, time

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    Time,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, IdMixin, TenantMixin, TimestampMixin, tenant_fk, tenant_unique
from app.modules.scheduling.rules import AppointmentStatus


class BusinessHours(IdMixin, TenantMixin, Base):
    """Expediente de um dia da semana (0 = segunda). Dia sem linha = fechado."""

    __tablename__ = "business_hours"
    __table_args__ = (
        UniqueConstraint("tenant_id", "weekday"),
        CheckConstraint("weekday BETWEEN 0 AND 6", name="weekday"),
        CheckConstraint("opens < closes", name="hours"),
    )

    weekday: Mapped[int] = mapped_column(SmallInteger)
    opens: Mapped[time] = mapped_column(Time)
    closes: Mapped[time] = mapped_column(Time)
    break_start: Mapped[time | None] = mapped_column(Time)
    break_end: Mapped[time | None] = mapped_column(Time)


class ClosedDay(IdMixin, TenantMixin, Base):
    """Feriado ou dia fechado fora da rotina."""

    __tablename__ = "closed_days"
    __table_args__ = (UniqueConstraint("tenant_id", "day"),)

    day: Mapped[date] = mapped_column(Date)
    reason: Mapped[str | None] = mapped_column(String(120))


class SchedulingSettings(TenantMixin, Base):
    __tablename__ = "scheduling_settings"

    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenants.id"),
        primary_key=True,
        server_default=text("current_setting('app.tenant_id')::uuid"),
    )
    online_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    cars_per_slot: Mapped[int] = mapped_column(Integer, default=1)
    slot_minutes: Mapped[int] = mapped_column(Integer, default=30)
    min_notice_hours: Mapped[int] = mapped_column(Integer, default=2)
    cancel_hours: Mapped[int] = mapped_column(Integer, default=2)


class Appointment(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "appointments"
    __table_args__ = (
        tenant_unique(),
        UniqueConstraint("tenant_id", "idempotency_key"),
        UniqueConstraint("token_hash"),
        tenant_fk("customer_id", "customers"),
        tenant_fk("vehicle_id", "vehicles"),
        tenant_fk("vehicle_type_id", "vehicle_types"),
        tenant_fk("order_id", "service_orders"),
        Index("ix_appointments_tenant_starts", "tenant_id", "starts_at"),
        CheckConstraint("starts_at < ends_at", name="period"),
    )

    idempotency_key: Mapped[str] = mapped_column(String(64))
    token_hash: Mapped[str] = mapped_column(String(64))  # página do agendamento para o cliente
    source: Mapped[str] = mapped_column(String(10))  # online | staff
    status: Mapped[AppointmentStatus] = mapped_column(
        Enum(
            AppointmentStatus,
            name="appointment_status",
            values_callable=lambda e: [m.value for m in e],
        ),
        index=True,
    )
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    customer_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    vehicle_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    vehicle_type_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    customer_name: Mapped[str] = mapped_column(String(120))
    whatsapp: Mapped[str] = mapped_column(String(13))
    email: Mapped[str | None] = mapped_column(String(160))
    plate: Mapped[str | None] = mapped_column(String(8))
    vehicle_model: Mapped[str | None] = mapped_column(String(60))
    notes: Mapped[str | None] = mapped_column(Text)
    total_cents: Mapped[int] = mapped_column(Integer, default=0)  # já com a promoção
    discount_cents: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    discount_label: Mapped[str | None] = mapped_column(String(120))

    created_by: Mapped[str] = mapped_column(String(120))
    decided_by: Mapped[str | None] = mapped_column(String(120))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reject_reason: Mapped[str | None] = mapped_column(String(300))
    suggestion: Mapped[str | None] = mapped_column(String(120))
    cancelled_by: Mapped[str | None] = mapped_column(String(120))
    order_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    reminder_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AppointmentItem(IdMixin, TenantMixin, Base):
    """Serviço pedido no agendamento, com preço e tempo do momento do pedido."""

    __tablename__ = "appointment_items"
    __table_args__ = (
        tenant_fk("appointment_id", "appointments", ondelete="CASCADE"),
        tenant_fk("service_id", "services"),
    )

    appointment_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    service_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    description: Mapped[str] = mapped_column(String(80))
    price_cents: Mapped[int] = mapped_column(Integer)
    minutes: Mapped[int] = mapped_column(Integer)
