"""Regras puras do link pessoal: código, hash e o que o cliente pode ver."""

import base64
import hashlib
import hmac
import re
import uuid

_TOKEN = re.compile(r"^[A-Za-z0-9_-]{43}$")


def link_token(secret: str, link_id: uuid.UUID) -> str:
    """Código do link: 256 bits, impossível de adivinhar, recalculável pelo servidor."""
    digest = hmac.new(secret.encode(), b"customer-link:" + link_id.bytes, hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).decode().rstrip("=")


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def looks_like_token(token: str) -> bool:
    return bool(_TOKEN.match(token))


def link_url(base: str, slug: str, token: str) -> str:
    return f"{base.rstrip('/')}/c/{slug}/m/{token}"


def mask_cpf(cpf: str) -> str:
    """O cliente confere o CPF sem que ele apareça inteiro na tela."""
    if not cpf:
        return ""  # não informado
    if len(cpf) != 11:
        return "***"
    return f"***.{cpf[3:6]}.{cpf[6:9]}-**"
