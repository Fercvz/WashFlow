"""Ajudas de HTTP: endereço público do sistema e IP de quem acessa."""

import ipaddress
import re

from fastapi import Request

from app.core.config import get_settings

_ORIGIN = re.compile(r"^https?://[A-Za-z0-9.\-]+(:\d{1,5})?$")


def public_base(request: Request) -> str:
    """Endereço usado nos links enviados ao cliente.

    Em produção vem da configuração (WASHFLOW_PUBLIC_URL). No computador e no túnel
    de teste, o app informa o próprio endereço no cabeçalho X-App-Origin."""
    settings = get_settings()
    if settings.public_url:
        return settings.public_url.rstrip("/")
    if settings.is_production:  # em produção, ninguém escolhe o endereço dos links pelo cabeçalho
        return str(request.base_url).rstrip("/")
    origin = request.headers.get("x-app-origin", "")
    if _ORIGIN.match(origin):
        return origin
    return str(request.base_url).rstrip("/")


def client_ip(request: Request) -> str:
    """IP de quem acessa. Serve só para limitar abusos.

    Cabeçalhos como X-Forwarded-For e CF-Connecting-IP podem ser inventados por quem
    chama. Por isso só vale o X-Real-IP, que o Caddy da frente regrava em toda
    requisição, e só quando a conexão vem da rede interna (o próprio Caddy)."""
    peer = request.client.host if request.client else "?"
    real = request.headers.get("x-real-ip", "").strip()
    if real and trusted_peer(peer):
        return real
    return peer


def trusted_peer(host: str) -> bool:
    """A conexão vem da rede interna (proxy da frente) e não da internet?"""
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return False
    return ip.is_private or ip.is_loopback
