"""Montagem das mensagens e dos links do WhatsApp (regras puras, sem banco)."""

import re
from urllib.parse import quote

READY = "ready"

DEFAULT_TEMPLATES: dict[str, str] = {
    READY: (
        "Olá, {nome}! Seu {modelo} ({placa}) está pronto para retirada no {lava-rápido}.\n"
        "Valor: {valor}. Te esperamos!\n"
        "Acompanhe suas lavagens e prêmios: {link}"
    ),
}

TEMPLATE_LABELS: dict[str, str] = {READY: "Carro pronto"}

PLACEHOLDERS: dict[str, list[str]] = {
    READY: ["nome", "modelo", "placa", "lava-rápido", "valor", "link"],
}

_TOKEN = re.compile(r"\{([a-zà-ú\- ]+)\}")


def render(body: str, values: dict[str, str | None]) -> str:
    """Troca {campo} pelo valor. Uma linha cujo campo esteja vazio some inteira
    (ex.: sem valor na lavagem de assinante, sem link antes do link pessoal existir)."""
    lines: list[str] = []
    for line in body.splitlines():
        keys = _TOKEN.findall(line)
        if any(not values.get(k) for k in keys):
            continue
        lines.append(_TOKEN.sub(lambda m: str(values.get(m.group(1)) or ""), line))
    return "\n".join(lines).strip()


def whatsapp_link(phone_digits: str, text: str) -> str:
    return f"https://wa.me/{phone_digits}?text={quote(text)}"


def format_brl(cents: int) -> str:
    reais, centavos = divmod(abs(cents), 100)
    inteiro = f"{reais:,}".replace(",", ".")
    sinal = "-" if cents < 0 else ""
    return f"{sinal}R$ {inteiro},{centavos:02d}"
