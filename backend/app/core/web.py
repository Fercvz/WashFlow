"""Ajudas de HTTP: endereço público do sistema e IP de quem acessa."""

import re

from fastapi import Request

from app.core.config import get_settings

_ORIGIN = re.compile(r"^https?://[A-Za-z0-9.\-]+(:\d{1,5})?$")


def public_base(request: Request) -> str:
    """Endereço usado nos links enviados ao cliente.

    Em produção vem da configuração (WASHFLOW_PUBLIC_URL). No computador e no túnel
    de teste, o app informa o próprio endereço no cabeçalho X-App-Origin."""
    configured = get_settings().public_url
    if configured:
        return configured.rstrip("/")
    origin = request.headers.get("x-app-origin", "")
    if _ORIGIN.match(origin):
        return origin
    return str(request.base_url).rstrip("/")


def client_ip(request: Request) -> str:
    """IP de quem acessa, atrás do túnel/Caddy. Serve só para limitar abusos."""
    for header in ("cf-connecting-ip", "x-forwarded-for"):
        value = request.headers.get(header)
        if value:
            return value.split(",")[0].strip()
    return request.client.host if request.client else "?"
