"""Envio de fato: Web Push e e-mail (SMTP). Separados para os testes trocarem por dublês."""

import json
import smtplib
from dataclasses import dataclass
from email.message import EmailMessage
from typing import Any, Protocol

from pywebpush import WebPushException, webpush

from app.core.config import get_settings


@dataclass(frozen=True)
class PushTarget:
    endpoint: str
    p256dh: str
    auth: str


class PushGone(Exception):
    """A inscrição não existe mais no navegador."""


class PushSender(Protocol):
    def __call__(self, target: PushTarget, data: dict[str, Any]) -> None: ...


def send_push(target: PushTarget, data: dict[str, Any]) -> None:
    settings = get_settings()
    try:
        webpush(
            subscription_info={
                "endpoint": target.endpoint,
                "keys": {"p256dh": target.p256dh, "auth": target.auth},
            },
            data=json.dumps(data),
            vapid_private_key=settings.vapid_private_key,
            vapid_claims={"sub": settings.vapid_subject},
            ttl=3600,
            timeout=10,
        )
    except WebPushException as exc:
        status = exc.response.status_code if exc.response is not None else None
        if status in (404, 410):
            raise PushGone from exc
        raise


class Mailer(Protocol):
    def send(self, to: str, subject: str, text: str) -> None: ...


class SmtpMailer:
    """Funciona com o Mailpit (no computador) e com o Resend (smtp.resend.com)."""

    def send(self, to: str, subject: str, text: str) -> None:
        s = get_settings()
        assert s.smtp_host
        msg = EmailMessage()
        msg["From"] = s.mail_from
        msg["To"] = to
        msg["Subject"] = subject
        msg.set_content(text)
        smtp: smtplib.SMTP
        if s.smtp_port == 465:
            smtp = smtplib.SMTP_SSL(s.smtp_host, s.smtp_port, timeout=20)
        else:
            smtp = smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=20)
        with smtp:
            if s.smtp_tls and s.smtp_port != 465:
                smtp.starttls()
            if s.smtp_user and s.smtp_password:
                smtp.login(s.smtp_user, s.smtp_password)
            smtp.send_message(msg)


def get_mailer() -> Mailer | None:
    return SmtpMailer() if get_settings().smtp_host else None
