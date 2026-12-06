"""Regras puras da fila: quando tentar de novo e quando desistir."""

from datetime import timedelta

MAX_ATTEMPTS = 5


def retry_delay(attempts: int) -> timedelta:
    """Espera crescente entre tentativas: 30 s, 2 min, 8 min, 32 min."""
    return timedelta(seconds=30 * (4 ** max(0, attempts - 1)))


def should_give_up(attempts: int) -> bool:
    return attempts >= MAX_ATTEMPTS


def gone_subscription(status_code: int | None) -> bool:
    """O navegador desinstalou ou trocou a inscrição: apagar e seguir."""
    return status_code in (404, 410)
