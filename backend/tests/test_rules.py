"""Regras de negócio puras (sem banco)."""

import uuid
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.core import totp
from app.core.errors import DomainError
from app.modules.customers import rules as c
from app.modules.daily_wages import rules as dw
from app.modules.insights import rules as ins
from app.modules.messaging.rules import format_brl, render, whatsapp_link
from app.modules.privacy import rules as lgpd
from app.modules.scheduling import rules as ag
from app.modules.scheduling.rules import AppointmentStatus, DayHours
from app.modules.service_orders import rules as o
from app.modules.service_orders.models import OrderStatus, PaymentMethod, PaymentStatus
from app.modules.tenants.rules import instagram_handle, instagram_text


@pytest.mark.parametrize(
    ("raw", "key", "display"),
    [
        ("ABC1234", "ABC1C34", "ABC-1234"),  # antiga → chave Mercosul (2 vira C)
        ("abc-1234", "ABC1C34", "ABC-1234"),
        ("ABC1C34", "ABC1C34", "ABC1C34"),  # a mesma placa já convertida
        ("bra2e19", "BRA2E19", "BRA2E19"),
        ("XYZ9099", "XYZ9A99", "XYZ-9099"),  # 0 vira A
        ("XYZ9999", "XYZ9J99", "XYZ-9999"),  # 9 vira J
    ],
)
def test_plate_key_and_display(raw: str, key: str, display: str) -> None:
    assert c.plate_key(raw) == key
    assert c.plate_display(raw) == display


@pytest.mark.parametrize("raw", ["AB1234", "1234ABC", "ABCD123", "ABC12345", ""])
def test_invalid_plate(raw: str) -> None:
    with pytest.raises(DomainError):
        c.plate_key(raw)


def test_plate_search_converts_fifth_char() -> None:
    assert c.plate_search_prefixes("abc12") == ["ABC1C"]
    assert c.plate_search_prefixes("ABC1C") == ["ABC1C"]
    assert c.plate_search_prefixes("ab") == ["AB"]


def test_whatsapp_normalization() -> None:
    assert c.normalize_whatsapp("(43) 99123-4501") == "5543991234501"
    assert c.normalize_whatsapp("+55 43 99123-4501") == "5543991234501"
    with pytest.raises(DomainError):
        c.normalize_whatsapp("99123-4501")


def test_walk_in_needs_registration_for_club_and_has_no_whatsapp() -> None:
    c.check_registered(False)
    with pytest.raises(DomainError):
        c.check_registered(True)
    assert whatsapp_link("", "Oi") == ""
    assert whatsapp_link("5543991234501", "Oi") == "https://wa.me/5543991234501?text=Oi"


def test_cpf() -> None:
    assert c.normalize_cpf("529.982.247-25") == "52998224725"
    for bad in ("529.982.247-24", "111.111.111-11", "123"):
        with pytest.raises(DomainError):
            c.normalize_cpf(bad)


def test_suggestions_only_forgotten_services() -> None:
    now = datetime(2026, 12, 6, tzinfo=UTC)
    a, b = uuid.uuid4(), uuid.uuid4()
    uses = [(a, "Higienização", now - timedelta(days=150)), (b, "Lavagem", now - timedelta(days=5))]
    assert c.service_suggestions(uses, now, 60) == [(a, "Higienização", 150)]


def test_render_drops_lines_with_empty_values() -> None:
    body = "Olá, {nome}!\nValor: {valor}.\nLink: {link}"
    assert (
        render(body, {"nome": "Ana", "valor": "R$ 70,00", "link": None})
        == "Olá, Ana!\nValor: R$ 70,00."
    )


def test_whatsapp_link_and_money() -> None:
    assert (
        whatsapp_link("5543991234501", "Olá Ana")
        == "https://wa.me/5543991234501?text=Ol%C3%A1%20Ana"
    )
    assert format_brl(123456) == "R$ 1.234,56"
    assert format_brl(700) == "R$ 7,00"


def test_totals_and_discount() -> None:
    assert o.subtotal([o.Line(7000, 1), o.Line(1500, 2)]) == 10000
    o.check_discount(10000, 10000)
    with pytest.raises(DomainError):
        o.check_discount(10001, 10000)
    with pytest.raises(DomainError):
        o.check_discount(-1, 10000)


def test_transitions() -> None:
    o.check_can_mark_ready(OrderStatus.IN_PROGRESS)
    with pytest.raises(DomainError):
        o.check_can_mark_ready(OrderStatus.READY)
    o.check_can_pay(OrderStatus.READY, PaymentStatus.PENDING)
    with pytest.raises(DomainError):
        o.check_can_pay(OrderStatus.IN_PROGRESS, PaymentStatus.PENDING)
    with pytest.raises(DomainError):
        o.check_can_cancel(OrderStatus.DELIVERED)
    # Formas sem cobrança são conferidas pela receita recorrente (incremento 4).
    o.check_payment_method(PaymentMethod.SUBSCRIPTION, 7000)
    with pytest.raises(DomainError):
        o.check_payment_method(PaymentMethod.PIX, 0)


# ---- Incremento 2 ----------------------------------------------------------------------


def test_link_token_is_long_stable_and_depends_on_secret() -> None:
    from app.modules.customer_portal import rules as portal

    link_id = uuid.uuid4()
    token = portal.link_token("segredo-a", link_id)
    assert len(token) == 43 and portal.looks_like_token(token)
    assert portal.link_token("segredo-a", link_id) == token  # recalculável
    assert portal.link_token("segredo-b", link_id) != token  # sem o segredo, não se chega nele
    assert portal.link_token("segredo-a", uuid.uuid4()) != token
    assert portal.token_hash(token) != token and len(portal.token_hash(token)) == 64
    assert not portal.looks_like_token("../../etc/passwd")
    assert portal.link_url("https://a.com/", "brilho", token) == f"https://a.com/c/brilho/m/{token}"


def test_mask_cpf() -> None:
    from app.modules.customer_portal.rules import mask_cpf

    assert mask_cpf("52998224725") == "***.982.247-**"
    assert mask_cpf("123") == "***"
    assert mask_cpf("") == ""  # não informado


def test_extra_message_drops_empty_note_line() -> None:
    from app.modules.messaging.rules import DEFAULT_TEMPLATES, EXTRA

    values = {
        "nome": "Ana",
        "modelo": "Onix",
        "placa": "ABC-1234",
        "serviço": "Polimento",
        "valor": "R$ 350,00",
        "observação": None,
        "link": "https://x/c/a/m/t",
    }
    text = render(DEFAULT_TEMPLATES[EXTRA], values)
    assert "{" not in text and "Polimento por R$ 350,00" in text
    assert text.count("\n") == 1  # a linha da observação sumiu


def test_extra_rules() -> None:
    from app.modules.service_orders.models import ExtraStatus

    o.check_extra_pending(ExtraStatus.PENDING)
    for status in (ExtraStatus.APPROVED, ExtraStatus.DECLINED, ExtraStatus.WITHDRAWN):
        with pytest.raises(DomainError):
            o.check_extra_pending(status)
    o.check_extra_order_open(OrderStatus.IN_PROGRESS)
    o.check_extra_order_open(OrderStatus.READY)
    for status in (OrderStatus.DELIVERED, OrderStatus.CANCELLED):
        with pytest.raises(DomainError):
            o.check_extra_order_open(status)
    with pytest.raises(DomainError):
        o.check_extra_service_new(True)


def test_job_retry_backoff_and_give_up() -> None:
    from app.modules.notifications import rules as jobs

    assert [jobs.retry_delay(n).total_seconds() for n in (1, 2, 3, 4)] == [30, 120, 480, 1920]
    assert not jobs.should_give_up(4)
    assert jobs.should_give_up(5)
    assert jobs.gone_subscription(410) and jobs.gone_subscription(404)
    assert not jobs.gone_subscription(500)


def test_rate_limiter_window() -> None:
    from app.core.ratelimit import RateLimiter

    now = [0.0]
    limiter = RateLimiter(2, 60, clock=lambda: now[0])
    assert limiter.allow("ip") and limiter.allow("ip")
    assert not limiter.allow("ip")
    assert limiter.allow("outro-ip")
    now[0] = 61
    assert limiter.allow("ip")  # a janela andou
    assert not limiter.blocked("ip")


# ---- Agendamento (incremento 3) --------------------------------------------------------

SP = ZoneInfo("America/Sao_Paulo")
WEEK = {d: DayHours(time(8), time(18), time(12), time(13)) for d in range(6)}  # seg a sáb


def _sp(y: int, m: int, d: int, h: int, mi: int = 0) -> datetime:
    return datetime(y, m, d, h, mi, tzinfo=SP)


def test_business_minutes_skip_the_night() -> None:
    # Pedido às 22h de segunda: 1 hora de funcionamento vence às 9h de terça.
    assert ag.add_business_minutes(_sp(2026, 12, 7, 22), 60, WEEK, set(), SP) == _sp(2026, 12, 8, 9)


def test_business_minutes_skip_break_sunday_and_holiday() -> None:
    # 11h30 + 60 min: 30 antes da pausa, 30 depois → 13h30.
    assert ag.add_business_minutes(_sp(2026, 12, 7, 11, 30), 60, WEEK, set(), SP) == _sp(
        2026, 12, 7, 13, 30
    )
    # Sábado 17h30 + 60 min: domingo fechado e segunda é feriado → terça 8h30.
    holiday = {date(2026, 12, 14)}
    assert ag.add_business_minutes(_sp(2026, 12, 12, 17, 30), 60, WEEK, holiday, SP) == _sp(
        2026, 12, 15, 8, 30
    )


def test_business_minutes_without_hours_use_the_clock() -> None:
    start = _sp(2026, 12, 7, 22)
    assert ag.add_business_minutes(start, 60, {}, set(), SP) == start + timedelta(hours=1)


def test_slots_fit_inside_open_periods() -> None:
    slots = ag.slot_starts(date(2026, 12, 7), WEEK, set(), SP, 30, 60)
    assert slots[0] == _sp(2026, 12, 7, 8)
    assert _sp(2026, 12, 7, 11) in slots
    assert _sp(2026, 12, 7, 11, 30) not in slots  # invadiria a pausa
    assert slots[-1] == _sp(2026, 12, 7, 17)
    assert ag.slot_starts(date(2026, 12, 13), WEEK, set(), SP, 30, 60) == []  # domingo


def test_capacity_counts_overlapping_cars() -> None:
    nine = _sp(2026, 12, 7, 9)
    taken = [(nine, nine + timedelta(minutes=90))]
    assert not ag.has_capacity(nine, nine + timedelta(hours=1), taken, 1)
    assert ag.has_capacity(nine, nine + timedelta(hours=1), taken, 2)
    # Começa antes e termina depois que o outro começa: também conflita.
    eight = _sp(2026, 12, 7, 8)
    assert not ag.has_capacity(eight, eight + timedelta(hours=2), taken, 1)
    assert ag.has_capacity(eight, nine, taken, 1)  # termina quando o outro começa


def test_free_slots_respect_capacity_and_notice() -> None:
    day = ag.slot_starts(date(2026, 12, 7), WEEK, set(), SP, 60, 60)
    taken = [(_sp(2026, 12, 7, 9), _sp(2026, 12, 7, 10))]
    free = ag.free_slots(day, 60, taken, 1, earliest=_sp(2026, 12, 7, 8, 30))
    assert _sp(2026, 12, 7, 8) not in free  # antes da antecedência
    assert _sp(2026, 12, 7, 9) not in free  # ocupado
    assert _sp(2026, 12, 7, 10) in free


def test_duration_never_below_one_slot() -> None:
    assert ag.duration_of([15], 30) == 30
    assert ag.duration_of([40, 50], 30) == 90


def test_customer_cancel_window() -> None:
    start = _sp(2026, 12, 7, 10)
    ag.check_customer_can_cancel(AppointmentStatus.CONFIRMED, start, _sp(2026, 12, 7, 7), 2)
    with pytest.raises(DomainError):
        ag.check_customer_can_cancel(AppointmentStatus.CONFIRMED, start, _sp(2026, 12, 7, 9), 2)
    with pytest.raises(DomainError):
        ag.check_customer_can_cancel(AppointmentStatus.ARRIVED, start, _sp(2026, 12, 6, 9), 2)


def test_reminder_goes_out_on_the_eve() -> None:
    start = _sp(2026, 12, 8, 9)
    assert not ag.reminder_due(start, _sp(2026, 12, 7, 9), SP, time(10))
    assert ag.reminder_due(start, _sp(2026, 12, 7, 10), SP, time(10))
    assert not ag.reminder_due(start, _sp(2026, 12, 8, 9, 30), SP, time(10))


def test_hours_validation() -> None:
    ag.check_hours(DayHours(time(8), time(18), time(12), time(13)))
    for bad in (
        DayHours(time(18), time(8)),
        DayHours(time(8), time(18), time(12), None),
        DayHours(time(8), time(18), time(7), time(9)),
    ):
        with pytest.raises(DomainError):
            ag.check_hours(bad)


# ---- Receita recorrente (incremento 4) --------------------------------------------------


def test_subscription_due_dates_and_cycle() -> None:
    from app.modules.recurring import rules as r

    start = date(2026, 1, 15)
    assert r.due_dates(start, 10, date(2026, 3, 20)) == [
        date(2026, 1, 15),
        date(2026, 2, 10),
        date(2026, 3, 10),
    ]
    assert r.cycle_bounds(start, 10, date(2026, 1, 20)) == (date(2026, 1, 15), date(2026, 2, 10))
    assert r.cycle_bounds(start, 10, date(2026, 2, 20)) == (date(2026, 2, 10), date(2026, 3, 10))
    assert r.cycle_bounds(date(2026, 12, 5), 5, date(2026, 12, 31)) == (
        date(2026, 12, 5),
        date(2027, 1, 5),
    )


def test_subscription_late_only_the_day_after_due() -> None:
    from app.modules.recurring import rules as r

    active = r.SubscriptionStatus.ACTIVE
    due = [date(2026, 3, 10)]
    assert r.subscription_state(active, due, date(2026, 3, 10)) == r.SubscriptionState.OK
    assert r.subscription_state(active, due, date(2026, 3, 11)) == r.SubscriptionState.OVERDUE
    with pytest.raises(DomainError):
        r.check_subscription_use(r.SubscriptionState.OVERDUE, 0, None)
    with pytest.raises(DomainError):
        r.check_subscription_use(r.SubscriptionState.OK, 4, 4)
    r.check_subscription_use(r.SubscriptionState.OK, 99, None)  # ilimitado


def test_covered_only_when_every_item_is_included() -> None:
    from app.modules.recurring import rules as r

    r.check_covered(["a"], False, {"a", "b"}, "plano")
    for services, products in ((["a", "c"], False), (["a"], True), ([], False)):
        with pytest.raises(DomainError):
            r.check_covered(services, products, {"a", "b"}, "plano")


def test_stamps_only_for_paid_or_package_washes() -> None:
    from app.modules.recurring import rules as r

    counted = {"wash"}
    assert r.earns_stamp(True, None, {"wash"}, counted)
    assert r.earns_stamp(True, "package", {"wash"}, counted)
    assert not r.earns_stamp(True, "subscription", {"wash"}, counted)
    assert not r.earns_stamp(True, "loyalty", {"wash"}, counted)
    assert not r.earns_stamp(True, None, {"polish"}, counted)
    assert not r.earns_stamp(False, None, {"wash"}, counted)


def test_stamp_expires_counting_from_payment() -> None:
    from app.modules.recurring import rules as r

    paid = datetime(2026, 12, 1, 9, tzinfo=SP)
    assert r.stamp_expiry(paid, None) is None
    assert r.stamp_expiry(paid, 30) == datetime(2026, 12, 31, 9, tzinfo=SP)


def test_best_promotion_by_weekday_and_time() -> None:
    from app.modules.recurring import rules as r

    tuesday_morning = r.Promo("1", "Terça", 0b10, time(8), time(12), 20)
    weekdays = r.Promo("2", "Semana", 0b11111, time(8), time(18), 10)
    tue_9 = datetime(2026, 12, 8, 9, tzinfo=SP)
    assert r.best_promotion([tuesday_morning, weekdays], tue_9, 7000) == (tuesday_morning, 1400)
    tue_14 = datetime(2026, 12, 8, 14, tzinfo=SP)
    assert r.best_promotion([tuesday_morning, weekdays], tue_14, 7000) == (weekdays, 700)
    sunday = datetime(2026, 12, 13, 9, tzinfo=SP)
    assert r.best_promotion([tuesday_morning, weekdays], sunday, 7000) is None


def test_promotion_audience_gender_and_vehicle_type() -> None:
    from app.modules.recurring import rules as r

    ladies = r.Promo("1", "Dia delas", 0b1111111, time(0), time(23), 30, gender="F")
    big = r.Promo(
        "2", "Grandes", 0b1111111, time(0), time(23), 15, vehicle_types=frozenset({"suv"})
    )
    noon = datetime(2026, 12, 8, 12, tzinfo=SP)
    woman_suv = r.Audience("F", "suv")
    assert r.best_promotion([ladies, big], noon, 10000, woman_suv) == (ladies, 3000)
    assert r.best_promotion([ladies, big], noon, 10000, r.Audience("M", "suv")) == (big, 1500)
    assert r.best_promotion([ladies, big], noon, 10000, r.Audience("M", "hatch")) is None
    # Sexo não informado não ganha a promoção só para mulheres.
    assert r.best_promotion([ladies], noon, 10000, r.Audience(None, "hatch")) is None
    assert r.best_promotion([ladies], noon, 10000) is None
    with pytest.raises(DomainError):
        r.check_promo(r.Promo("3", "X", 1, time(8), time(9), 10, gender="X"))


# ---- Incremento 5: indicadores, campanhas e Ações do dia ---------------------------------


def test_previous_period_has_same_length() -> None:
    p = ins.check_period(date(2026, 11, 1), date(2026, 11, 30))
    assert ins.previous_period(p) == ins.Period(date(2026, 10, 2), date(2026, 10, 31))
    one = ins.check_period(date(2026, 12, 6), date(2026, 12, 6))
    assert ins.previous_period(one) == ins.Period(date(2026, 12, 5), date(2026, 12, 5))
    with pytest.raises(DomainError):
        ins.check_period(date(2026, 12, 6), date(2026, 12, 1))
    with pytest.raises(DomainError):
        ins.check_period(date(2025, 1, 1), date(2026, 12, 1))


def test_delta_pct() -> None:
    assert ins.delta_pct(150, 100) == 50
    assert ins.delta_pct(50, 100) == -50
    assert ins.delta_pct(10, 0) is None


def test_return_rate_counts_only_who_had_time_to_return() -> None:
    p = ins.Period(date(2026, 9, 1), date(2026, 9, 30))
    now = datetime(2026, 12, 6, 12, tzinfo=SP)
    came_back = [datetime(2026, 9, 5, 10, tzinfo=SP), datetime(2026, 10, 20, 10, tzinfo=SP)]
    gone = [datetime(2026, 9, 10, 10, tzinfo=SP)]
    late = [datetime(2026, 9, 1, 10, tzinfo=SP), datetime(2026, 11, 30, 10, tzinfo=SP)]  # 90 dias
    assert ins.return_rate([came_back, gone, late], p, SP, now) == 33
    # Visita recente, sem retorno ainda: não entra na conta.
    recent = ins.Period(date(2026, 12, 1), date(2026, 12, 6))
    assert ins.return_rate([[datetime(2026, 12, 2, tzinfo=SP)]], recent, SP, now) is None


def test_average_interval_and_heatmap() -> None:
    a = [datetime(2026, 11, 1, tzinfo=SP), datetime(2026, 11, 11, tzinfo=SP)]
    b = [datetime(2026, 11, 1, tzinfo=SP), datetime(2026, 11, 21, tzinfo=SP)]
    assert ins.average_interval_days([a, b, [a[0]]]) == 15.0
    assert ins.average_interval_days([[a[0]]]) is None
    # Segunda 9h em São Paulo = 12h UTC: conta na segunda, 9h.
    grid = ins.heatmap([datetime(2026, 12, 7, 12, tzinfo=UTC)], SP)
    assert grid[0][9] == 1 and sum(map(sum, grid)) == 1


def test_campaign_filters() -> None:
    today = date(2026, 12, 6)
    loyal = ins.CustomerFacts(10, 90000, date(2026, 12, 1), date(1990, 12, 10))
    away = ins.CustomerFacts(2, 10000, date(2026, 8, 1), date(1985, 3, 3))
    assert ins.matches(ins.CampaignFilter(min_washes=5), loyal, today)
    assert not ins.matches(ins.CampaignFilter(min_washes=5), away, today)
    assert ins.matches(ins.CampaignFilter(min_spent_cents=50000), loyal, today)
    assert ins.matches(ins.CampaignFilter(inactive_days=60), away, today)
    assert not ins.matches(ins.CampaignFilter(inactive_days=60), loyal, today)
    assert ins.matches(ins.CampaignFilter(birthday_within_days=7), loyal, today)
    assert not ins.matches(ins.CampaignFilter(birthday_within_days=7), away, today)
    period = ins.CampaignFilter(visited_from=date(2026, 7, 1), visited_to=date(2026, 8, 31))
    assert ins.matches(period, away, today) and not ins.matches(period, loyal, today)
    never = ins.CustomerFacts(0, 0, None, None)
    assert not ins.matches(ins.CampaignFilter(inactive_days=1), never, today)


def test_campaign_audience_gender_and_vehicle_type() -> None:
    today = date(2026, 12, 6)
    ana = ins.CustomerFacts(3, 9000, today, None, "F", frozenset({"suv"}))
    bruno = ins.CustomerFacts(3, 9000, today, None, "M", frozenset({"hatch"}))
    unknown = ins.CustomerFacts(3, 9000, today, None)
    women = ins.CampaignFilter(gender="F")
    assert ins.matches(women, ana, today)
    assert not ins.matches(women, bruno, today) and not ins.matches(women, unknown, today)
    suv = ins.CampaignFilter(vehicle_type_ids=("suv", "pickup"))
    assert ins.matches(suv, ana, today) and not ins.matches(suv, bruno, today)
    assert not ins.matches(ins.CampaignFilter(gender="M", vehicle_type_ids=("suv",)), bruno, today)
    with pytest.raises(DomainError):
        ins.check_filter(ins.CampaignFilter(min_washes=-1))


def test_birthday_counts_leap_day() -> None:
    assert ins.days_until_birthday(date(2000, 2, 29), date(2027, 2, 27)) == 1
    assert ins.days_until_birthday(date(1990, 12, 6), date(2026, 12, 6)) == 0
    assert ins.days_until_birthday(date(1990, 12, 5), date(2026, 12, 6)) == 364


def test_campaign_return_window() -> None:
    sent = datetime(2026, 11, 1, 10, tzinfo=SP)
    assert ins.returned_after(sent, [sent + timedelta(days=12)])
    assert not ins.returned_after(sent, [sent - timedelta(days=1), sent + timedelta(days=31)])


def test_daily_action_rules() -> None:
    assert ins.near_reward(9, 10) and ins.near_reward(19, 10)
    assert not ins.near_reward(8, 10) and not ins.near_reward(10, 10)
    assert ins.subscription_candidate(3, False) and not ins.subscription_candidate(3, True)
    assert not ins.subscription_candidate(2, False)
    today = date(2026, 12, 6)
    assert ins.return_due(today - timedelta(days=30), None, today) == 30
    assert ins.return_due(today - timedelta(days=20), None, today) is None
    assert ins.return_due(today - timedelta(days=12), 7.0, today) == 12  # lava toda semana
    assert ins.return_due(today - timedelta(days=120), None, today) is None  # campanha


# ---- Incremento 6: LGPD e verificação em duas etapas --------------------------------------


def test_erase_needs_everything_settled() -> None:
    lgpd.check_can_erase(False, 0, 0, 0)
    for args in ((True, 0, 0, 0), (False, 1, 0, 0), (False, 0, 4000, 0), (False, 0, 0, 1)):
        with pytest.raises(DomainError):
            lgpd.check_can_erase(*args)


def test_erase_confirmation_by_name() -> None:
    lgpd.check_confirmation("  ana   souza ", "Ana Souza")
    with pytest.raises(DomainError):
        lgpd.check_confirmation("Ana", "Ana Souza")


def test_totp_matches_rfc_6238() -> None:
    secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"  # "12345678901234567890"
    assert totp.code_at(secret, 1) == "287082"  # RFC 6238, T = 59 s
    assert totp.code_at(secret, totp.step_of(1111111109)) == "081804"
    assert totp.verify(secret, "287 082", 59, None) == 1
    assert totp.verify(secret, "287082", 59 + 30, None) == 1  # 30 s de folga no relógio
    assert totp.verify(secret, "287082", 59 + 90, None) is None  # velho demais
    assert totp.verify(secret, "287082", 59, last_step=1) is None  # já usado
    assert totp.verify(secret, "12345", 59, None) is None
    assert len(totp.new_secret()) == 32
    assert totp.provisioning_uri(secret, "a@b.com").startswith(
        "otpauth://totp/WashFlow%3Aa%40b.com?secret="
    )


def test_uploaded_file_must_match_its_declared_type() -> None:
    from app.modules.inspections.rules import content_matches

    assert content_matches("image/jpeg", b"\xff\xd8\xff\xe0" + b"\x00" * 10)
    assert content_matches("image/png", b"\x89PNG\r\n\x1a\n" + b"\x00" * 10)
    assert content_matches("image/webp", b"RIFF\x00\x00\x00\x00WEBPVP8 ")
    assert content_matches("video/mp4", b"\x00\x00\x00\x18ftypmp42")
    assert content_matches("video/quicktime", b"\x00\x00\x00\x14ftypqt  ")
    assert content_matches("video/webm", b"\x1a\x45\xdf\xa3\x00")
    assert not content_matches("image/png", b"<html><script>alert(1)</script>")
    assert not content_matches("image/jpeg", b"<svg onload=alert(1)>")
    assert not content_matches("video/mp4", b"MZ\x90\x00\x03\x00\x00\x00")
    assert not content_matches("text/html", b"<html>")


@pytest.mark.parametrize(
    ("plate", "expected"),
    [
        ("UBZ7E33", "UBZ7E33 10-12-2026.pdf"),
        ("ABC-1234", "ABC1234 10-12-2026.pdf"),
        ("Sem placa 3", "OS 42 10-12-2026.pdf"),
        (None, "OS 42 10-12-2026.pdf"),
    ],
)
def test_report_filename_uses_plate_and_entry_day(plate: str | None, expected: str) -> None:
    from app.modules.inspections.rules import report_filename

    assert report_filename(plate, 42, date(2026, 12, 10)) == expected


def test_report_text_fits_its_column() -> None:
    import io

    from reportlab.pdfgen.canvas import Canvas

    from app.modules.inspections.report import fit, wrap

    pdf = Canvas(io.BytesIO())
    assert fit(pdf, "Curto", "Helvetica", 12, 200) == "Curto"
    cut = fit(pdf, "Nome muito comprido " * 10, "Helvetica", 12, 100)
    assert cut.endswith("…") and pdf.stringWidth(cut, "Helvetica", 12) <= 100
    lines = wrap(pdf, "palavra " * 40, "Helvetica", 12, 150)
    assert len(lines) > 1
    assert all(pdf.stringWidth(line, "Helvetica", 12) <= 150 for line in lines)


@pytest.mark.parametrize(
    ("raw", "handle"),
    [
        ("@gwlavacar.londrina", "gwlavacar.londrina"),
        ("gwlavacar.londrina", "gwlavacar.londrina"),
        ("https://www.instagram.com/gwlavacar.londrina/", "gwlavacar.londrina"),
        ("instagram.com/GW_Lava?igsh=abc", "gw_lava"),
        ("", None),
        (None, None),
    ],
)
def test_instagram_handle(raw: str | None, handle: str | None) -> None:
    assert instagram_handle(raw) == handle


def test_instagram_handle_rejects_invalid_and_text_shows_at_and_address() -> None:
    with pytest.raises(DomainError):
        instagram_handle("meu perfil")
    assert instagram_text("gw") == "@gw (instagram.com/gw)"
    assert instagram_text(None) is None


def test_customer_name_capitalized_with_accents() -> None:
    assert c.normalize_name("MARIA DA SILVA") == "Maria da Silva"
    assert c.normalize_name("  joão   dos santos ") == "João dos Santos"
    assert c.normalize_name("ÉRICA d'ávila-souza") == "Érica D'Ávila-Souza"
    assert c.normalize_name("DA COSTA e silva") == "Da Costa e Silva"
    assert c.normalize_name("Ana Souza") == "Ana Souza"


def test_loyalty_progress_and_offer_lines() -> None:
    from app.modules.recurring import rules as rec

    assert rec.loyalty_progress(0, 5) == (0, 5, 0)
    assert rec.loyalty_progress(4, 5) == (4, 1, 0)
    assert rec.loyalty_progress(6, 5) == (1, 4, 1)
    assert rec.offer_lines([("Ouro", "R$ 99,90/mês")]) == "• Ouro: R$ 99,90/mês"
    assert rec.washes_text(1) == "1 lavagem" and rec.washes_text(3) == "3 lavagens"


def test_campaign_club_filters_match() -> None:
    today = date(2026, 12, 14)
    subscriber = ins.CustomerFacts(
        5, 0, today, None, customer_id="a", subscription_plans=frozenset({"p1"})
    )
    nobody = ins.CustomerFacts(1, 0, today, None, customer_id="b", loyalty_missing=2)
    debtor = ins.CustomerFacts(1, 0, today, None, debt=True, package_plans=frozenset({"k"}))
    f = ins.CampaignFilter
    assert ins.matches(f(club="subscriber"), subscriber, today)
    assert not ins.matches(f(club="none"), subscriber, today)
    assert ins.matches(f(club="none"), nobody, today)
    assert ins.matches(f(club="no_package"), subscriber, today)
    assert not ins.matches(f(club="no_package"), debtor, today)
    assert ins.matches(f(club="debtor"), debtor, today)
    assert ins.matches(f(subscription_plan_id="p1"), subscriber, today)
    assert not ins.matches(f(subscription_plan_id="p2"), subscriber, today)
    assert ins.matches(f(loyalty_missing_max=2), nobody, today)
    assert not ins.matches(f(loyalty_missing_max=1), nobody, today)
    assert not ins.matches(f(loyalty_missing_max=3), subscriber, today)  # fidelidade desligada
    assert ins.matches(f(customer_ids=("b",)), nobody, today)
    assert not ins.matches(f(customer_ids=("b",)), subscriber, today)


def test_service_message_only_for_club_or_debt() -> None:
    ins.check_filter(ins.CampaignFilter(club="debtor", service_message=True))
    ins.check_filter(ins.CampaignFilter(customer_ids=("x",), service_message=True))
    with pytest.raises(DomainError):
        ins.check_filter(ins.CampaignFilter(club="none", service_message=True))
    with pytest.raises(DomainError):
        ins.check_filter(ins.CampaignFilter(club="vip"))


def test_render_drops_line_without_club_value() -> None:
    body = "Olá, {nome}!\nAinda restam {restam} neste mês.\n{assinaturas}"
    text = render(body, {"nome": "Ana", "restam": None, "assinaturas": "• Ouro: R$ 99,90/mês"})
    assert text == "Olá, Ana!\n• Ouro: R$ 99,90/mês"


def test_owner_deletes_order_only_once() -> None:
    o.check_can_delete(None)
    with pytest.raises(DomainError) as err:
        o.check_can_delete(datetime.now(UTC))
    assert err.value.code == "already_deleted"


def test_plan_can_be_deleted_only_when_nobody_pays_for_it() -> None:
    from app.modules.recurring.rules import check_can_delete_plan

    check_can_delete_plan(None, 0)
    with pytest.raises(DomainError) as one:
        check_can_delete_plan(None, 1)
    assert "1 cliente ainda assina" in one.value.message
    with pytest.raises(DomainError) as many:
        check_can_delete_plan(None, 3)
    assert "3 clientes ainda assinam" in many.value.message
    with pytest.raises(DomainError):
        check_can_delete_plan(datetime.now(UTC), 0)


def test_referral_only_counts_when_switched_on_and_has_value() -> None:
    from app.modules.recurring.rules import referral_value

    assert referral_value(True, 1000) == 1000
    assert referral_value(False, 1000) == 0  # desligada guarda o valor, mas não vale
    assert referral_value(True, 0) == 0


def test_queue_start_and_ready_transitions() -> None:
    from app.core.errors import Conflict

    o.check_can_start(OrderStatus.QUEUED)
    o.check_can_undo_start(OrderStatus.IN_PROGRESS)
    # Quem esqueceu de iniciar ainda pode marcar pronto direto da fila.
    o.check_can_mark_ready(OrderStatus.QUEUED)
    o.check_can_mark_ready(OrderStatus.IN_PROGRESS)
    for bad in (OrderStatus.IN_PROGRESS, OrderStatus.READY, OrderStatus.DELIVERED):
        with pytest.raises(Conflict):
            o.check_can_start(bad)
    with pytest.raises(Conflict):
        o.check_can_undo_start(OrderStatus.QUEUED)
    # Na fila ainda é OS aberta: dá para editar e cancelar.
    o.check_editable(OrderStatus.QUEUED)
    o.check_can_cancel(OrderStatus.QUEUED)


def test_fee_needs_a_service() -> None:
    o.check_fee_has_service([False, True])
    o.check_fee_has_service([False])
    o.check_fee_has_service([])  # OS só com produtos segue como antes
    with pytest.raises(DomainError):
        o.check_fee_has_service([True])


def test_pickup_time_must_be_ahead() -> None:
    now = datetime(2026, 12, 29, 17, 0, tzinfo=UTC)
    o.check_pickup(None, now)  # é opcional
    o.check_pickup(now + timedelta(hours=2), now)
    o.check_pickup(now - timedelta(minutes=10), now)  # a tela ficou aberta um pouco
    with pytest.raises(DomainError):
        o.check_pickup(now - timedelta(hours=1), now)
    with pytest.raises(DomainError):
        o.check_pickup(now + timedelta(days=90), now)


def test_daily_wage_rules() -> None:
    today = date(2026, 12, 30)  # quarta-feira
    dw.check_day(today, today)
    dw.check_day(date(2026, 1, 1), today)  # corrigir dias passados pode
    with pytest.raises(DomainError):
        dw.check_day(date(2026, 12, 31), today)
    dw.check_total(10000, -10000)
    with pytest.raises(DomainError):
        dw.check_total(10000, -10001)
    assert dw.week_start(today) == date(2026, 12, 28)
    assert dw.week_start(date(2026, 12, 28)) == date(2026, 12, 28)
    assert dw.week_start(date(2027, 1, 3)) == date(2026, 12, 28)  # domingo fecha a semana
    assert dw.month_start(today) == date(2026, 12, 1)


def test_stay_minutes_and_what_is_left_out() -> None:
    t0 = datetime(2026, 12, 29, 12, 0, 50, tzinfo=UTC)

    def at(minutes: int) -> datetime:
        return t0 + timedelta(minutes=minutes)

    assert ins.stay(t0, at(10), at(70), at(80)) == ins.Stay(10, 60, 10)
    # Minutos de relógio, como na OS: 12:00:50 até 12:01:05 já é 1 minuto.
    seconds = ins.stay(t0, t0 + timedelta(seconds=15), at(5), at(6))
    assert seconds is not None and seconds.queue == 1 and seconds.total == 6
    assert ins.stay(t0, at(10), at(70), None) is None  # ainda no pátio
    assert ins.stay(t0, at(70), at(70), at(80)) is None  # direto para pronto
    assert ins.stay(t0, t0, at(70), at(80)) is None  # de antes de existir a fila
    assert ins.stay(t0, at(10), at(70), at(600)) is not None  # 10h em ponto ainda conta
    assert ins.stay(t0, at(10), at(70), at(601)) is None

    avg = ins.average_stay([ins.Stay(10, 60, 10), ins.Stay(21, 81, 11)])
    assert avg == ins.Stay(16, 70, 10) and avg.total == 96
    assert ins.average_stay([]) is None
