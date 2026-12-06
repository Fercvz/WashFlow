"""Regras de negócio puras (sem banco)."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest

from app.core.errors import DomainError
from app.modules.customers import rules as c
from app.modules.messaging.rules import format_brl, render, whatsapp_link
from app.modules.service_orders import rules as o
from app.modules.service_orders.models import OrderStatus, PaymentMethod, PaymentStatus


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
    with pytest.raises(DomainError):
        o.check_payment_method(PaymentMethod.SUBSCRIPTION, 7000)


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
    from app.core.errors import Conflict
    from app.modules.service_orders.models import ExtraStatus

    o.check_extra_pending(ExtraStatus.PENDING)
    for status in (ExtraStatus.APPROVED, ExtraStatus.DECLINED, ExtraStatus.WITHDRAWN):
        with pytest.raises(Conflict):
            o.check_extra_pending(status)
    o.check_extra_order_open(OrderStatus.IN_PROGRESS)
    o.check_extra_order_open(OrderStatus.READY)
    for status in (OrderStatus.DELIVERED, OrderStatus.CANCELLED):
        with pytest.raises(Conflict):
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
