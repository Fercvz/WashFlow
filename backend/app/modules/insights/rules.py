"""Regras puras dos indicadores, das campanhas e das Ações do dia (sem banco)."""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from itertools import pairwise
from zoneinfo import ZoneInfo

from app.core.errors import DomainError

RETURN_WINDOW_DAYS = 60  # "voltou" = nova visita em até 60 dias
INACTIVE_DAYS = 60  # sem visita há mais que isso = inativo
CAMPAIGN_RETURN_DAYS = 30  # visita até 30 dias depois da mensagem conta como retorno
CONTACT_PAUSE_DAYS = 14  # depois de um contato, a sugestão some por 14 dias
MAX_PERIOD_DAYS = 366
MAX_STAY_MINUTES = 10 * 60  # carro que ficou mais que isso (dormiu no pátio) sai das médias


# ---- Período --------------------------------------------------------------------------


@dataclass(frozen=True)
class Period:
    start: date
    end: date  # inclusive

    @property
    def days(self) -> int:
        return (self.end - self.start).days + 1


def check_period(start: date, end: date) -> Period:
    if end < start:
        raise DomainError("bad_period", "A data final vem antes da inicial.")
    if (end - start).days + 1 > MAX_PERIOD_DAYS:
        raise DomainError("bad_period", "Escolha um período de até 1 ano.")
    return Period(start, end)


def previous_period(p: Period) -> Period:
    """O período de mesmo tamanho logo antes (ex.: mês → mês anterior com os mesmos dias)."""
    end = p.start - timedelta(days=1)
    return Period(end - timedelta(days=p.days - 1), end)


def delta_pct(current: float, previous: float) -> int | None:
    """Variação em % arredondada; sem base de comparação = None."""
    if previous == 0:
        return None
    return round((current - previous) * 100 / previous)


# ---- Visitas --------------------------------------------------------------------------


def in_period(when: datetime, p: Period, tz: ZoneInfo) -> bool:
    return p.start <= when.astimezone(tz).date() <= p.end


def return_rate(
    visits_by_customer: Iterable[Sequence[datetime]], p: Period, tz: ZoneInfo, now: datetime
) -> int | None:
    """% dos clientes atendidos no período que voltaram em até 60 dias depois da primeira visita
    do período. Só entra quem já teve 60 dias para voltar ou já voltou."""
    window = timedelta(days=RETURN_WINDOW_DAYS)
    eligible = returned = 0
    for visits in visits_by_customer:
        ordered = sorted(visits)
        first = next((v for v in ordered if in_period(v, p, tz)), None)
        if first is None:
            continue
        came_back = any(first < v <= first + window for v in ordered)
        if came_back or now - first >= window:
            eligible += 1
            returned += came_back
    return round(returned * 100 / eligible) if eligible else None


def average_interval_days(visits_by_customer: Iterable[Sequence[datetime]]) -> float | None:
    """Média dos intervalos entre visitas seguidas (só clientes com 2 ou mais visitas)."""
    gaps: list[float] = []
    for visits in visits_by_customer:
        ordered = sorted(visits)
        gaps += [(b - a).total_seconds() / 86400 for a, b in pairwise(ordered)]
    return round(sum(gaps) / len(gaps), 1) if gaps else None


def heatmap(moments: Iterable[datetime], tz: ZoneInfo) -> list[list[int]]:
    """Movimento por dia da semana (0 = segunda) × hora (0 a 23), no fuso do lava-rápido."""
    grid = [[0] * 24 for _ in range(7)]
    for m in moments:
        local = m.astimezone(tz)
        grid[local.weekday()][local.hour] += 1
    return grid


# ---- Tempo em cada etapa --------------------------------------------------------------


@dataclass(frozen=True)
class Stay:
    """Minutos de um carro em cada etapa, da entrada até o dono retirar."""

    queue: int
    washing: int
    waiting: int

    @property
    def total(self) -> int:
        return self.queue + self.washing + self.waiting


def stay(
    created: datetime, started: datetime | None, ready: datetime | None, delivered: datetime | None
) -> Stay | None:
    """Tempos do carro, ou None se ele fica fora das médias: ainda não foi retirado, foi direto
    para pronto (sem tocar em Iniciar), é de antes de existir a fila (início igual à entrada) ou
    passou de 10 horas no total."""
    if started is None or ready is None or delivered is None:
        return None
    if started in (ready, created):
        return None
    # Minutos de relógio, como na OS: 14:02 até 14:20 = 18.
    a, b, c, d = (int(t.timestamp() // 60) for t in (created, started, ready, delivered))
    found = Stay(max(0, b - a), max(0, c - b), max(0, d - c))
    return found if found.total <= MAX_STAY_MINUTES else None


def average_stay(stays: Sequence[Stay]) -> Stay | None:
    """Média de cada etapa. O total é a soma das médias mostradas, para a conta sempre fechar."""
    if not stays:
        return None
    n = len(stays)
    return Stay(
        round(sum(s.queue for s in stays) / n),
        round(sum(s.washing for s in stays) / n),
        round(sum(s.waiting for s in stays) / n),
    )


# ---- Campanhas ------------------------------------------------------------------------


@dataclass(frozen=True)
class CustomerFacts:
    washes: int
    spent_cents: int
    last_visit: date | None
    birth_date: date | None
    gender: str | None = None
    vehicle_types: frozenset[str] = frozenset()
    customer_id: str | None = None
    subscription_plans: frozenset[str] = frozenset()  # assinaturas ativas
    package_plans: frozenset[str] = frozenset()  # pacotes com lavagens
    loyalty_stamps: int = 0  # carimbos na cartela + prêmios ganhos
    loyalty_missing: int | None = None  # quantas faltam para a grátis; vazio = desligada
    debt: bool = False  # mensalidade vencida ou lavagem a receber


CLUB_STATUSES = (
    "none",
    "no_subscription",
    "no_package",
    "subscriber",
    "package",
    "loyalty",
    "debtor",
)
# Públicos de quem já é do clube ou deve: aceitam aviso de serviço (cobrança, lembrete de uso).
SERVICE_STATUSES = ("subscriber", "package", "loyalty", "debtor")


@dataclass(frozen=True)
class CampaignFilter:
    min_washes: int | None = None
    min_spent_cents: int | None = None
    visited_from: date | None = None  # última visita dentro deste período
    visited_to: date | None = None
    inactive_days: int | None = None  # sem visita há pelo menos X dias
    birthday_within_days: int | None = None  # aniversário nos próximos X dias (0 = hoje)
    gender: str | None = None  # F ou M; vazio = todos
    vehicle_type_ids: tuple[str, ...] = ()  # tem carro de um destes tipos; vazio = todos
    club: str | None = None  # um de CLUB_STATUSES
    subscription_plan_id: str | None = None
    package_plan_id: str | None = None
    loyalty_missing_max: int | None = None  # faltam no máximo X lavagens para a grátis
    customer_ids: tuple[str, ...] = ()  # escolhidos um a um (listas do clube e de clientes)
    service_message: bool = False  # cobrança ou lembrete: vai também para quem não aceitou ofertas


def days_until_birthday(birth: date, today: date) -> int:
    def on(year: int) -> date:
        try:
            return birth.replace(year=year)
        except ValueError:  # 29/02 em ano comum: comemora em 28/02
            return date(year, 2, 28)

    nxt = on(today.year)
    if nxt < today:
        nxt = on(today.year + 1)
    return (nxt - today).days


def club_matches(status: str | None, c: CustomerFacts) -> bool:
    subs, pkgs = bool(c.subscription_plans), bool(c.package_plans)
    return {
        None: True,
        "none": not subs and not pkgs,
        "no_subscription": not subs,
        "no_package": not pkgs,
        "subscriber": subs,
        "package": pkgs,
        "loyalty": c.loyalty_stamps > 0,
        "debtor": c.debt,
    }.get(status, False)


def matches(f: CampaignFilter, c: CustomerFacts, today: date) -> bool:
    if f.customer_ids and c.customer_id not in f.customer_ids:
        return False
    if not club_matches(f.club, c):
        return False
    if f.subscription_plan_id and f.subscription_plan_id not in c.subscription_plans:
        return False
    if f.package_plan_id and f.package_plan_id not in c.package_plans:
        return False
    if f.loyalty_missing_max is not None and (
        c.loyalty_missing is None or c.loyalty_missing > f.loyalty_missing_max
    ):
        return False
    if f.gender and c.gender != f.gender:
        return False
    if f.vehicle_type_ids and not c.vehicle_types.intersection(f.vehicle_type_ids):
        return False
    if f.min_washes is not None and c.washes < f.min_washes:
        return False
    if f.min_spent_cents is not None and c.spent_cents < f.min_spent_cents:
        return False
    if f.visited_from or f.visited_to:
        if c.last_visit is None:
            return False
        if f.visited_from and c.last_visit < f.visited_from:
            return False
        if f.visited_to and c.last_visit > f.visited_to:
            return False
    if f.inactive_days is not None and (
        c.last_visit is None or (today - c.last_visit).days < f.inactive_days
    ):
        return False
    return not (
        f.birthday_within_days is not None
        and (
            c.birth_date is None
            or days_until_birthday(c.birth_date, today) > f.birthday_within_days
        )
    )


def check_filter(f: CampaignFilter) -> None:
    for value in (
        f.min_washes,
        f.min_spent_cents,
        f.inactive_days,
        f.birthday_within_days,
        f.loyalty_missing_max,
    ):
        if value is not None and value < 0:
            raise DomainError("bad_filter", "Use apenas números positivos nos filtros.")
    if f.club is not None and f.club not in CLUB_STATUSES:
        raise DomainError("bad_filter", "Filtro do clube inválido.")
    if f.service_message and not (
        f.club in SERVICE_STATUSES
        or f.subscription_plan_id
        or f.package_plan_id
        or f.loyalty_missing_max is not None
        or f.customer_ids
    ):
        raise DomainError(
            "bad_filter", "Cobrança e lembrete vão só para quem é do clube ou está devendo."
        )
    if f.visited_from and f.visited_to and f.visited_to < f.visited_from:
        raise DomainError("bad_filter", "A data final vem antes da inicial.")


def returned_after(sent_at: datetime, visits: Iterable[datetime]) -> bool:
    """A mensagem trouxe o cliente: visita em até 30 dias depois do envio."""
    limit = sent_at + timedelta(days=CAMPAIGN_RETURN_DAYS)
    return any(sent_at < v <= limit for v in visits)


# ---- Ações do dia ---------------------------------------------------------------------


def near_reward(stamps: int, required: int) -> bool:
    """Falta uma lavagem para o prêmio."""
    return required > 1 and stamps % required == required - 1


def subscription_candidate(washes_60d: int, has_subscription: bool) -> bool:
    """Lava pelo menos 3 vezes em 60 dias e ainda não assina: vale oferecer o plano."""
    return not has_subscription and washes_60d >= 3


def return_due(last_visit: date, interval_days: float | None, today: date) -> int | None:
    """Dias desde a última visita, quando já passou da hora de voltar (intervalo de costume + 3
    dias, ou 30 dias para quem veio uma vez só). Depois de 90 dias vira caso de campanha."""
    since = (today - last_visit).days
    expected = (interval_days or 27) + 3
    return since if expected <= since <= 90 else None
