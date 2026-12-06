"""Senhas (Argon2) e tokens de sessão."""

import hashlib
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def new_token() -> str:
    """Token aleatório longo, impossível de adivinhar."""
    return secrets.token_urlsafe(32)


def token_digest(token: str) -> str:
    """Só o resumo do token fica no banco; o token em si fica no cookie."""
    return hashlib.sha256(token.encode()).hexdigest()
