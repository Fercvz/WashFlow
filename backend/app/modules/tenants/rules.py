"""Regras puras do cadastro do lava-rápido."""

import re

from app.core.errors import DomainError

_HANDLE = re.compile(r"^[a-z0-9._]{1,30}$")


def instagram_handle(value: str | None) -> str | None:
    """Aceita "@perfil", "perfil" ou o endereço do perfil e guarda só o nome, sem o @."""
    text = (value or "").strip()
    if not text:
        return None
    text = re.sub(r"^(https?://)?(www\.)?instagram\.com/", "", text, flags=re.IGNORECASE)
    handle = text.strip("/").split("?")[0].lstrip("@").lower()
    if not _HANDLE.match(handle):
        raise DomainError("instagram_invalid", "Instagram inválido. Use só o @ do perfil.")
    return handle


def instagram_text(handle: str | None) -> str | None:
    """Como o Instagram aparece na mensagem: o @ e o endereço (o WhatsApp só abre endereço)."""
    if not handle:
        return None
    return f"@{handle} (instagram.com/{handle})"
