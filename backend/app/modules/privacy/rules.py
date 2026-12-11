"""LGPD: o que fica e o que sai quando o cliente pede para apagar os dados (regras puras)."""

from datetime import date

from app.core.errors import DomainError

ERASED_NAME = "Cliente removido"
ERASED_BIRTH = date(1900, 1, 1)
ERASED_VEHICLE = "Veículo removido"


def check_can_erase(
    already_erased: bool, open_orders: int, receivable_cents: int, active_subscriptions: int
) -> None:
    """Apagar não pode esconder dívida nem serviço em andamento: resolva antes."""
    if already_erased:
        raise DomainError("already_erased", "Os dados deste cliente já foram apagados.")
    if open_orders:
        raise DomainError("open_orders", "Finalize as OS em andamento deste cliente antes.")
    if receivable_cents:
        raise DomainError("receivable", "Este cliente tem valor a receber. Receba antes de apagar.")
    if active_subscriptions:
        raise DomainError("active_subscription", "Cancele a assinatura deste cliente antes.")


def check_confirmation(typed: str, name: str) -> None:
    """O dono digita o nome do cliente para confirmar: não dá para desfazer."""
    if " ".join(typed.split()).casefold() != " ".join(name.split()).casefold():
        raise DomainError(
            "confirm_name", "Digite o nome do cliente exatamente como está no cadastro."
        )
