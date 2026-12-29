"""Regras puras da OS: totais, desconto e mudanças de situação permitidas."""

from dataclasses import dataclass
from datetime import datetime, timedelta

from app.core.errors import Conflict, DomainError
from app.modules.service_orders.models import ExtraStatus, OrderStatus, PaymentMethod, PaymentStatus

# Formas de pagamento que movimentam dinheiro (as outras entram com valor zero).
MONEY_METHODS = (PaymentMethod.CASH, PaymentMethod.PIX, PaymentMethod.DEBIT, PaymentMethod.CREDIT)
ZERO_METHODS = (PaymentMethod.SUBSCRIPTION, PaymentMethod.LOYALTY, PaymentMethod.PACKAGE)

# OS ainda no pátio: na fila, em andamento ou pronta.
OPEN_STATUSES = (OrderStatus.QUEUED, OrderStatus.IN_PROGRESS, OrderStatus.READY)

# Retirada: a tela pode ter ficado aberta um pouco (folga) e ninguém combina para daqui a meses.
PICKUP_GRACE = timedelta(minutes=15)
PICKUP_MAX_AHEAD = timedelta(days=60)

UNDO_WINDOW_SECONDS = 120  # tempo em que o tablet pode desfazer pronto/pago


@dataclass(frozen=True)
class Line:
    unit_price_cents: int
    quantity: int

    @property
    def total(self) -> int:
        return self.unit_price_cents * self.quantity


def check_fee_has_service(fees: list[bool]) -> None:
    """A taxa (ex.: barro) soma com uma lavagem: sozinha não abre OS.

    Recebe, para cada serviço da OS, se ele é taxa."""
    if fees and all(fees):
        raise DomainError("fee_alone", "Escolha também uma lavagem: a taxa não vai sozinha.")


def check_single_other(count: int) -> None:
    """A tela tem um campo "Outros" só: mais de um por OS se perderia ao alterar os serviços."""
    if count > 1:
        raise DomainError("single_other", "Só cabe um serviço em Outros por OS.")


def subtotal(lines: list[Line]) -> int:
    return sum(line.total for line in lines)


def check_discount(discount_cents: int, subtotal_cents: int) -> None:
    if discount_cents < 0:
        raise DomainError("invalid_discount", "O desconto não pode ser negativo.")
    if discount_cents > subtotal_cents:
        raise DomainError("invalid_discount", "O desconto não pode ser maior que o valor da OS.")


def check_editable(status: OrderStatus) -> None:
    if status not in OPEN_STATUSES:
        raise Conflict("not_editable", "Esta OS já foi encerrada e não pode ser alterada.")


def check_pickup(pickup_at: datetime | None, now: datetime) -> None:
    if pickup_at is None:
        return
    if pickup_at < now - PICKUP_GRACE:
        raise DomainError("pickup_past", "O horário de retirada já passou. Escolha outro.")
    if pickup_at > now + PICKUP_MAX_AHEAD:
        raise DomainError("pickup_too_far", "Data de retirada muito longe. Confira o dia.")


def check_can_start(status: OrderStatus) -> None:
    if status != OrderStatus.QUEUED:
        raise Conflict("invalid_transition", "Este carro não está mais na fila.")


def check_can_undo_start(status: OrderStatus) -> None:
    if status != OrderStatus.IN_PROGRESS:
        raise Conflict("invalid_transition", "Este carro não está em andamento.")


def check_can_mark_ready(status: OrderStatus) -> None:
    """Pode ir direto da fila para pronto: quem esqueceu de tocar em Iniciar não fica preso."""
    if status not in (OrderStatus.QUEUED, OrderStatus.IN_PROGRESS):
        raise Conflict(
            "invalid_transition", "Só um carro na fila ou em andamento pode ficar pronto."
        )


def check_can_undo_ready(status: OrderStatus) -> None:
    if status != OrderStatus.READY:
        raise Conflict("invalid_transition", "Esta OS não está pronta.")


def check_can_pay(status: OrderStatus, payment_status: PaymentStatus) -> None:
    if status != OrderStatus.READY or payment_status != PaymentStatus.PENDING:
        raise Conflict("invalid_transition", "Só uma OS pronta e não paga pode ser finalizada.")


def check_payment_method(method: PaymentMethod, total_cents: int) -> None:
    """Formas sem cobrança (assinatura, pacote, fidelidade) são conferidas pela receita
    recorrente; as outras precisam de valor."""
    if method in ZERO_METHODS:
        return
    if total_cents == 0:
        raise DomainError("zero_total", "OS sem valor: use uma forma de pagamento sem cobrança.")


def check_can_settle(status: OrderStatus, payment_status: PaymentStatus) -> None:
    if status != OrderStatus.DELIVERED or payment_status != PaymentStatus.RECEIVABLE:
        raise Conflict("invalid_transition", "Esta OS não está em A receber.")


def check_can_cancel(status: OrderStatus) -> None:
    if status not in OPEN_STATUSES:
        raise Conflict(
            "invalid_transition",
            "Só OS na fila, em andamento ou prontas podem ser canceladas. "
            "Para OS finalizadas, corrija o pagamento.",
        )


def check_can_delete(deleted_at: datetime | None) -> None:
    """O dono pode excluir OS em qualquer situação, uma vez só."""
    if deleted_at is not None:
        raise Conflict("already_deleted", "Esta OS já foi excluída.")


def check_version(current: int, sent: int) -> None:
    if current != sent:
        raise Conflict(
            "stale_version",
            "Esta OS foi alterada em outro aparelho. A tela foi atualizada; tente de novo.",
        )


def check_extra_service_new(already_on_order: bool) -> None:
    if already_on_order:
        raise DomainError("extra_on_order", "Este serviço já está na OS.")


def check_extra_pending(status: ExtraStatus) -> None:
    if status != ExtraStatus.PENDING:
        raise Conflict("already_decided", "Este serviço já foi respondido.")


def check_extra_order_open(status: OrderStatus) -> None:
    if status not in OPEN_STATUSES:
        raise Conflict(
            "order_closed",
            "Este atendimento já foi encerrado. Fale com o lava-rápido pelo WhatsApp.",
        )
