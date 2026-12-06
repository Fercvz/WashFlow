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
