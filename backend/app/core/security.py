"""Senhas (Argon2), tokens de sessão e segredos guardados cifrados."""

import base64
import hashlib
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from cryptography.fernet import Fernet

from app.core.config import get_settings

_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


_DUMMY_HASH = _hasher.hash("washflow-login-inexistente")


def check_password(password_hash: str | None, password: str) -> bool:
    """Confere a senha; sem login (hash None), confere uma falsa para levar o mesmo tempo
    e não revelar quais e-mails têm acesso."""
    ok = verify_password(password_hash or _DUMMY_HASH, password)
    return ok and password_hash is not None


def new_token() -> str:
    """Token aleatório longo, impossível de adivinhar."""
    return secrets.token_urlsafe(32)


def token_digest(token: str) -> str:
    """Só o resumo do token fica no banco; o token em si fica no cookie."""
    return hashlib.sha256(token.encode()).hexdigest()


def _fernet() -> Fernet:
    key = hashlib.sha256(f"washflow-secrets:{get_settings().secret_key}".encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def encrypt(text: str) -> str:
    """Cifra um segredo (ex.: o da verificação em duas etapas) com a chave do servidor."""
    return _fernet().encrypt(text.encode()).decode()


def decrypt(token: str) -> str:
    return _fernet().decrypt(token.encode()).decode()
