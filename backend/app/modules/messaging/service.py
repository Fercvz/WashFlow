"""Texto atual de cada mensagem: o do dono, ou o padrão se ele nunca mudou."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.messaging.models import MessageTemplate
from app.modules.messaging.rules import DEFAULT_TEMPLATES, render, whatsapp_link


def template_body(db: Session, key: str) -> str:
    saved = db.scalar(select(MessageTemplate.body).where(MessageTemplate.key == key))
    return saved or DEFAULT_TEMPLATES[key]


def whatsapp_message(
    db: Session, key: str, phone: str, values: dict[str, str | None]
) -> tuple[str, str]:
    """Mensagem pronta e o link do WhatsApp que a abre no aparelho."""
    text = render(template_body(db, key), values)
    return text, whatsapp_link(phone, text)
