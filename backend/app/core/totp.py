"""Código de 6 dígitos do aplicativo autenticador (TOTP, RFC 6238), sem dependências."""

import base64
import hashlib
import hmac
import secrets
import struct
from urllib.parse import quote

STEP_SECONDS = 30
DIGITS = 6


def new_secret() -> str:
    """Segredo em base32 (160 bits), o formato que os autenticadores leem."""
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def _key(secret: str) -> bytes:
    padded = secret.upper() + "=" * (-len(secret) % 8)
    return base64.b32decode(padded)


def code_at(secret: str, step: int) -> str:
    digest = hmac.new(_key(secret), struct.pack(">Q", step), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    value = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(value % 10**DIGITS).zfill(DIGITS)


def step_of(timestamp: float) -> int:
    return int(timestamp // STEP_SECONDS)


def verify(secret: str, code: str, timestamp: float, last_step: int | None) -> int | None:
    """Devolve o passo usado quando o código vale (aceita 30 s de diferença no relógio).
    Um código já usado não vale de novo."""
    code = "".join(c for c in code if c.isdigit())
    if len(code) != DIGITS:
        return None
    now = step_of(timestamp)
    for step in (now - 1, now, now + 1):
        if last_step is not None and step <= last_step:
            continue
        if hmac.compare_digest(code_at(secret, step), code):
            return step
    return None


def provisioning_uri(secret: str, account: str, issuer: str = "WashFlow") -> str:
    """Endereço do QR Code para cadastrar no autenticador."""
    label = quote(f"{issuer}:{account}")
    return f"otpauth://totp/{label}?secret={secret}&issuer={quote(issuer)}&digits={DIGITS}&period={STEP_SECONDS}"
