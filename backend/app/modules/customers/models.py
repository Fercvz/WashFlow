import uuid
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, Index, String, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, IdMixin, TenantMixin, TimestampMixin, tenant_fk, tenant_unique


class Customer(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "customers"
    __table_args__ = (
        tenant_unique(),
        Index(
            "uq_customers_deleted_bucket",
            "tenant_id",
            unique=True,
            postgresql_where=text("is_deleted_bucket"),
        ),
    )

    name: Mapped[str] = mapped_column(String(120))
    whatsapp: Mapped[str] = mapped_column(String(13))  # só dígitos, com DDI 55
    email: Mapped[str] = mapped_column(String(160))  # vazio = não informado
    cpf: Mapped[str] = mapped_column(String(11))  # só dígitos; vazio = não informado
    birth_date: Mapped[date | None] = mapped_column(Date)
    accepts_marketing: Mapped[bool] = mapped_column(Boolean, default=False)
    # LGPD: dados pessoais apagados a pedido do cliente (o histórico de dinheiro fica, anônimo).
    erased_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    gender: Mapped[str | None] = mapped_column(String(1))  # F, M ou vazio (não informado)
    # "Cliente excluído": um por lava-rápido, guarda anônimo o histórico de quem foi excluído.
    is_deleted_bucket: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # "Cliente avulso": lavagem única sem informar os dados. Um registro por carro, fora das listas
    # e do clube; se um dia o cliente se cadastrar, este mesmo registro recebe os dados.
    is_walk_in: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")


class Vehicle(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "vehicles"
    __table_args__ = (
        tenant_unique(),
        tenant_fk("customer_id", "customers"),
        tenant_fk("vehicle_type_id", "vehicle_types"),
        # A forma Mercosul da placa é a chave: placa antiga e nova = mesmo carro.
        Index(
            "uq_vehicles_tenant_plate_key",
            "tenant_id",
            "plate_key",
            unique=True,
            postgresql_where=text("plate_key IS NOT NULL"),
        ),
    )

    plate_key: Mapped[str | None] = mapped_column(String(7))  # forma Mercosul, sem hífen
    plate_display: Mapped[str | None] = mapped_column(String(8))  # como está no carro
    provisional_label: Mapped[str | None] = mapped_column(String(60))  # carro sem placa
    model: Mapped[str] = mapped_column(String(60))
    color: Mapped[str] = mapped_column(String(30))
    vehicle_type_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    customer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
