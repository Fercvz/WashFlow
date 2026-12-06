import enum
import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, Enum, ForeignKey, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, IdMixin, TimestampMixin


class Role(enum.StrEnum):
    ADMIN = "admin"  # administrador do WashFlow
    OWNER = "owner"  # dono do lava-rápido
    ATTENDANT = "attendant"  # atendente
    TABLET = "tablet"  # tablet do pátio (login do estabelecimento)


STAFF_ROLES = (Role.OWNER, Role.ATTENDANT)
OPERATION_ROLES = (Role.OWNER, Role.ATTENDANT, Role.TABLET)


class User(IdMixin, TimestampMixin, Base):
    """Login. Fica fora do RLS porque o login acontece antes de saber o lava-rápido;
    todas as consultas desta tabela filtram por tenant_id no código."""

    __tablename__ = "users"

    tenant_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tenants.id"), index=True
    )
    email: Mapped[str] = mapped_column(String(160), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(200))
    role: Mapped[Role] = mapped_column(
        Enum(Role, name="user_role", values_callable=lambda e: [m.value for m in e])
    )
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Verificação em duas etapas (obrigatória para o administrador do WashFlow).
    totp_secret: Mapped[str | None] = mapped_column(String(300))  # cifrado
    totp_last_step: Mapped[int | None] = mapped_column(BigInteger)  # código já usado não vale


class UserSession(IdMixin, TimestampMixin, Base):
    __tablename__ = "user_sessions"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    token_digest: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    user_agent: Mapped[str | None] = mapped_column(String(300))
