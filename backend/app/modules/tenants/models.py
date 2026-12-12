from sqlalchemy import Boolean, String, true
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, IdMixin, TimestampMixin


class Tenant(IdMixin, TimestampMixin, Base):
    """Um lava-rápido (estabelecimento). Cada um enxerga só os próprios dados."""

    __tablename__ = "tenants"

    name: Mapped[str] = mapped_column(String(120))
    slug: Mapped[str] = mapped_column(String(60), unique=True)
    whatsapp: Mapped[str | None] = mapped_column(String(20))
    cnpj: Mapped[str | None] = mapped_column(String(18))  # texto: aceita o CNPJ alfanumérico
    address: Mapped[str | None] = mapped_column(String(200))
    timezone: Mapped[str] = mapped_column(String(40), default="America/Sao_Paulo")
    google_review_url: Mapped[str | None] = mapped_column(String(300))
    # Perfil do Instagram, sem o @ (ex.: gwlavacar.londrina).
    instagram: Mapped[str | None] = mapped_column(String(30))
    # E-mail de boas-vindas com o link pessoal para cada cliente novo.
    send_welcome_email: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())
