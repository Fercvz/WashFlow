"""Regras puras da receita recorrente: assinaturas, pacotes, fidelidade, indicação e promoções.

Princípio do dinheiro: cada real entra uma vez só. A mensalidade e a venda do pacote entram no
faturamento quando são pagas; a lavagem coberta (assinatura, pacote ou fidelidade) entra com
valor zero."""

import enum
import secrets
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

from app.core.errors import Conflict, DomainError

REFERRAL_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # sem 0/O e 1/I para ditar no balcão


class SubscriptionStatus(enum.StrEnum):
    ACTIVE = "active"
    CANCELLED = "cancelled"


class SubscriptionState(enum.StrEnum):
    """Como aparece para a equipe."""

    OK = "ok"  # Em dia
    OVERDUE = "overdue"  # Atrasada
    CANCELLED = "cancelled"


# ---- Ciclos e mensalidades -------------------------------------------------------------


def add_months(d: date, months: int, day: int) -> date:
    month_index = d.year * 12 + (d.month - 1) + months
    return date(month_index // 12, month_index % 12 + 1, day)


def check_due_day(day: int) -> None:
    if not 1 <= day <= 28:
        raise DomainError("invalid_due_day", "O vencimento precisa ser entre os dias 1 e 28.")


def next_due(after: date, due_day: int) -> date:
    """Próximo vencimento depois de `after`, no dia escolhido."""
    candidate = date(after.year, after.month, due_day)
    return candidate if candidate > after else add_months(candidate, 1, due_day)


def due_dates(start: date, due_day: int, until: date) -> list[date]:
    """Vencimentos do início até `until` (inclusive). A primeira vence no dia da adesão;
    as seguintes, no dia escolhido de cada mês."""
    out: list[date] = []
    current = start
    while current <= until:
        out.append(current)
        current = next_due(current, due_day)
    return out


def cycle_bounds(start: date, due_day: int, today: date) -> tuple[date, date]:
    """Ciclo atual [início, fim) para contar as lavagens usadas."""
    dates = due_dates(start, due_day, today)
    begin = dates[-1] if dates else start
    return begin, next_due(begin, due_day)


def subscription_state(
    status: SubscriptionStatus, unpaid_due: list[date], today: date
) -> SubscriptionState:
    """Atrasada a partir do dia seguinte ao vencimento sem pagamento."""
    if status == SubscriptionStatus.CANCELLED:
        return SubscriptionState.CANCELLED
    if any(d < today for d in unpaid_due):
        return SubscriptionState.OVERDUE
    return SubscriptionState.OK


def check_subscription_use(state: SubscriptionState, used_in_cycle: int, limit: int | None) -> None:
    if state == SubscriptionState.CANCELLED:
        raise Conflict("subscription_cancelled", "Esta assinatura foi cancelada.")
    if state == SubscriptionState.OVERDUE:
        raise Conflict("subscription_overdue", "Mensalidade atrasada. Receba a mensalidade antes.")
    if limit is not None and used_in_cycle >= limit:
        raise Conflict(
            "subscription_limit", "As lavagens deste mês já foram usadas. Cobre normalmente."
        )


# ---- O que a forma sem cobrança cobre --------------------------------------------------


def check_covered(service_ids: list[str], has_products: bool, allowed: set[str], what: str) -> None:
    """A lavagem sem cobrança só vale se a OS tiver apenas serviços cobertos.

    Item fora do que está coberto: a OS é cobrada normalmente (nada sai de graça por engano)."""
    if has_products or not service_ids or any(s not in allowed for s in service_ids):
        raise DomainError(
            "not_covered",
            f"Esta OS tem itens fora do {what}. Tire os itens a mais ou cobre normalmente.",
        )


def check_package_balance(balance: int, expired: bool) -> None:
    if expired:
        raise Conflict("package_expired", "Este pacote venceu.")
    if balance <= 0:
        raise Conflict("package_empty", "Este pacote não tem mais lavagens.")


# ---- Fidelidade ------------------------------------------------------------------------


def earns_stamp(
    enabled: bool, zero_method: str | None, service_ids: set[str], counted: set[str]
) -> bool:
    """N lavagens pagas dão uma grátis. Grátis e assinatura não contam; pacote conta."""
    if not enabled or zero_method in ("loyalty", "subscription"):
        return False
    return bool(service_ids & counted)


def stamp_expiry(paid_at: datetime, valid_days: int | None) -> datetime | None:
    """O prazo do carimbo corre do pagamento, também quando ele é lançado depois."""
    return paid_at + timedelta(days=valid_days) if valid_days else None


def check_can_redeem(available: int, required: int, enabled: bool) -> None:
    if not enabled:
        raise DomainError("loyalty_off", "A fidelidade está desligada.")
    if available < required:
        raise Conflict(
            "loyalty_not_enough", f"Faltam {required - available} lavagens para a grátis."
        )


# ---- Indicação -------------------------------------------------------------------------


def new_referral_code() -> str:
    return "".join(secrets.choice(REFERRAL_ALPHABET) for _ in range(6))


def normalize_referral_code(raw: str) -> str:
    return "".join(c for c in raw.upper() if c.isalnum())


# ---- Promoções -------------------------------------------------------------------------


@dataclass(frozen=True)
class Promo:
    key: str
    name: str
    weekdays: int  # bit 0 = segunda ... bit 6 = domingo
    starts: time
    ends: time
    percent: int
    gender: str | None = None  # F ou M; vazio = todos
    vehicle_types: frozenset[str] = frozenset()  # vazio = todos os tipos


@dataclass(frozen=True)
class Audience:
    """Quem está sendo atendido: sexo do cliente (se informado) e tipo do veículo."""

    gender: str | None = None
    vehicle_type: str | None = None


def promo_applies(p: Promo, local: datetime, who: Audience | None = None) -> bool:
    if not (p.weekdays & (1 << local.weekday())) or not (p.starts <= local.time() < p.ends):
        return False
    who = who or Audience()
    # Promoção com público: só vale quando o dado bate (sexo não informado não ganha).
    if p.gender and who.gender != p.gender:
        return False
    return not (p.vehicle_types and who.vehicle_type not in p.vehicle_types)


def best_promotion(
    promos: list[Promo], local: datetime, services_cents: int, who: Audience | None = None
) -> tuple[Promo, int] | None:
    """A maior promoção válida no momento para quem está sendo atendido (não acumulam).
    Desconto só sobre os serviços."""
    valid = [p for p in promos if promo_applies(p, local, who)]
    if not valid or services_cents <= 0:
        return None
    best = max(valid, key=lambda p: p.percent)
    return best, services_cents * best.percent // 100


def check_promo(p: Promo) -> None:
    if not 1 <= p.percent <= 100:
        raise DomainError("invalid_promotion", "O desconto precisa ser entre 1% e 100%.")
    if p.starts >= p.ends:
        raise DomainError("invalid_promotion", "O horário de início precisa ser antes do fim.")
    if not p.weekdays:
        raise DomainError("invalid_promotion", "Escolha pelo menos um dia da semana.")
    if p.gender not in (None, "F", "M"):
        raise DomainError("invalid_promotion", "Público inválido.")


# ---- Clube de cada cliente -------------------------------------------------------------


def loyalty_progress(stamps: int, required: int) -> tuple[int, int, int]:
    """Carimbos na cartela atual, quantos faltam para o próximo prêmio e prêmios já ganhos."""
    if required <= 0:
        return 0, 0, 0
    return stamps % required, required - stamps % required, stamps // required


def offer_lines(items: list[tuple[str, str]]) -> str:
    """Lista curta para a mensagem: uma linha por assinatura ou pacote à venda."""
    return "\n".join(f"• {name}: {price}" for name, price in items)


def washes_text(n: int) -> str:
    return f"{n} lavagem" if n == 1 else f"{n} lavagens"


def check_can_delete_plan(deleted_at: datetime | None, active_subscriptions: int) -> None:
    """Assinatura só sai da lista quando ninguém mais paga por ela."""
    if deleted_at is not None:
        raise Conflict("already_deleted", "Esta assinatura já foi excluída.")
    if active_subscriptions:
        who = (
            "1 cliente ainda assina"
            if active_subscriptions == 1
            else (f"{active_subscriptions} clientes ainda assinam")
        )
        raise Conflict(
            "plan_in_use",
            f"{who}. Cancele na ficha do cliente ou use Pausar para parar de vender.",
        )


def referral_value(enabled: bool, cents: int) -> int:
    """Desconto da indicação em vigor: zero quando o dono desligou, mesmo com valor salvo."""
    return cents if enabled and cents > 0 else 0
