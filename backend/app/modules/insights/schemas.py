import uuid
from datetime import date

from app.core.schemas import Schema


class Numbers(Schema):
    revenue_cents: int  # tudo o que entrou: OS + mensalidades + pacotes
    order_revenue_cents: int
    recurring_revenue_cents: int  # mensalidades e pacotes
    daily_wages_cents: int  # diárias da equipe no período, pagas ou a pagar
    washes: int
    average_ticket_cents: int
    new_customers: int
    returning_customers: int
    return_rate_pct: int | None
    average_interval_days: float | None
    average_service_minutes: int | None
    discounts_cents: int
    extras_count: int
    extras_cents: int
    appointments: int
    no_shows: int
    subscription_washes: int
    package_washes: int
    loyalty_rewards: int
    campaign_messages: int
    campaign_returns: int


class ServiceRank(Schema):
    service_id: uuid.UUID | None  # vazio = serviços digitados em "Outros", somados
    name: str
    count: int
    amount_cents: int


class TypeTotal(Schema):
    name: str
    amount_cents: int
    count: int


class CustomerRank(Schema):
    customer_id: uuid.UUID
    name: str
    washes: int
    spent_cents: int


class StageRow(Schema):
    """Tempo médio em cada etapa, em minutos. Sem carros na conta = tudo vazio."""

    name: str
    cars: int
    queue: int | None
    washing: int | None
    waiting: int | None
    total: int | None


class StageTimes(Schema):
    rows: list[StageRow]  # um por tipo de veículo
    overall: StageRow
    left_out: int  # carros já retirados que ficaram fora das médias


class InsightsOut(Schema):
    start: date
    end: date
    previous_start: date
    previous_end: date
    current: Numbers
    previous: Numbers
    top_services: list[ServiceRank]
    by_vehicle_type: list[TypeTotal]
    heatmap: list[list[int]]  # 7 dias (0 = segunda) × 24 horas
    stage_times: StageTimes
    top_customers: list[CustomerRank]
    inactive_customers: int
    active_subscriptions: int


class ActionItem(Schema):
    customer_id: uuid.UUID
    name: str
    kind: str  # return | reward | subscription
    detail: str
    whatsapp_url: str


class ActionsOut(Schema):
    return_reminders: list[ActionItem]
    near_reward: list[ActionItem]
    subscription_candidates: list[ActionItem]
