import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, IdMixin, TenantMixin, TimestampMixin, tenant_fk, tenant_unique


class Campaign(IdMixin, TenantMixin, TimestampMixin, Base):
    """Campanha pelo WhatsApp: a lista de quem recebe é fixada na criação."""

    __tablename__ = "campaigns"
    __table_args__ = (tenant_unique(),)

    name: Mapped[str] = mapped_column(String(80))
    message: Mapped[str] = mapped_column(Text)
    filters: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    created_by: Mapped[str] = mapped_column(String(120))
    recipients_count: Mapped[int] = mapped_column(Integer, default=0)


class CampaignRecipient(IdMixin, TenantMixin, Base):
    """Um cliente da campanha. O envio é um a um, pelo WhatsApp do aparelho."""

    __tablename__ = "campaign_recipients"
    __table_args__ = (
        tenant_fk("campaign_id", "campaigns", ondelete="CASCADE"),
        tenant_fk("customer_id", "customers"),
        UniqueConstraint("campaign_id", "customer_id"),
    )

    campaign_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    customer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    sent_by: Mapped[str | None] = mapped_column(String(120))


class ContactLog(IdMixin, TenantMixin, TimestampMixin, Base):
    """Contato feito pelas Ações do dia (lembrete de retorno, prêmio perto, oferta de plano):
    some da lista por alguns dias para ninguém receber a mesma mensagem duas vezes."""

    __tablename__ = "contact_logs"
    __table_args__ = (tenant_fk("customer_id", "customers"),)

    customer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    kind: Mapped[str] = mapped_column(String(30))
    contacted_by: Mapped[str] = mapped_column(String(120))
