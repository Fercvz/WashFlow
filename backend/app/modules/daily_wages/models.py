import enum
import uuid
from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, DateTime, Enum, Index, Integer, String, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, IdMixin, TenantMixin, TimestampMixin, tenant_fk, tenant_unique


class Presence(enum.StrEnum):
    FULL = "full"  # dia inteiro
    HALF = "half"  # meio dia
    ABSENT = "absent"  # não veio


class DailyWage(IdMixin, TenantMixin, TimestampMixin, Base):
    """Presença e pagamento de um funcionário num dia. Só o dono vê e altera.

    O valor é digitado a cada dia e não depende do tempo trabalhado (pode haver adiantamento)."""

    __tablename__ = "daily_wages"
    __table_args__ = (
        tenant_unique(),
        tenant_fk("employee_id", "employees"),
        # Um lançamento válido por pessoa e dia: salvar de novo corrige, nunca duplica.
        Index(
            "uq_daily_wages_employee_day",
            "tenant_id",
            "employee_id",
            "work_date",
            unique=True,
            postgresql_where=text("voided_at IS NULL"),
        ),
        CheckConstraint("amount_cents >= 0 AND amount_cents + extra_cents >= 0", name="amounts"),
    )

    employee_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    work_date: Mapped[date] = mapped_column(Date, index=True)
    presence: Mapped[Presence] = mapped_column(
        Enum(Presence, name="daily_presence", values_callable=lambda e: [m.value for m in e])
    )
    amount_cents: Mapped[int] = mapped_column(Integer)
    extra_cents: Mapped[int] = mapped_column(Integer, default=0)  # negativo = desconto
    extra_note: Mapped[str | None] = mapped_column(String(120))
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # vazio = a pagar
    recorded_by: Mapped[str] = mapped_column(String(120))
    voided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    voided_by: Mapped[str | None] = mapped_column(String(120))

    @property
    def total_cents(self) -> int:
        return self.amount_cents + self.extra_cents
