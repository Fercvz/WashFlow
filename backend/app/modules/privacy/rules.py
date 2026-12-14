"""LGPD: o que fica e o que sai quando o cliente pede para apagar os dados (regras puras)."""

from datetime import date

from app.core.errors import DomainError

ERASED_NAME = "Cliente excluído"
ERASED_BIRTH = date(1900, 1, 1)
ERASED_VEHICLE = "Veículo removido"


def check_can_erase(
    is_deleted_bucket: bool, open_orders: int, receivable_cents: int, active_subscriptions: int
) -> None:
    """Excluir não pode esconder dívida nem serviço em andamento: resolva antes."""
    if is_deleted_bucket:
        raise DomainError(
            "deleted_bucket", "Este é o registro dos clientes excluídos. Ele não pode ser excluído."
        )
    if open_orders:
        raise DomainError("open_orders", "Finalize as OS em andamento deste cliente antes.")
    if receivable_cents:
        raise DomainError(
            "receivable", "Este cliente tem valor a receber. Receba antes de excluir."
        )
    if active_subscriptions:
        raise DomainError("active_subscription", "Cancele a assinatura deste cliente antes.")


def check_confirmation(typed: str, name: str) -> None:
    """O dono digita o nome do cliente para confirmar: não dá para desfazer."""
    if " ".join(typed.split()).casefold() != " ".join(name.split()).casefold():
        raise DomainError(
            "confirm_name", "Digite o nome do cliente exatamente como está no cadastro."
        )
