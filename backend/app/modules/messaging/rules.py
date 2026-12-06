"""Montagem das mensagens e dos links do WhatsApp (regras puras, sem banco)."""

import re
from urllib.parse import quote

READY = "ready"
EXTRA = "extra"
THANKS = "thanks"

DEFAULT_TEMPLATES: dict[str, str] = {
    READY: (
        "Olá, {nome}! Seu {modelo} ({placa}) está pronto para retirada no {lava-rápido}.\n"
        "Valor: {valor}. Te esperamos!\n"
        "Acompanhe suas lavagens e fotos: {link}"
    ),
    EXTRA: (
        "Olá, {nome}! Durante o serviço no seu {modelo} ({placa}), recomendamos: "
        "{serviço} por {valor}.\n"
        "{observação}\n"
        "Veja a foto e aprove ou recuse aqui: {link}"
    ),
    THANKS: (
        "Obrigado pela preferência, {nome}! Foi um prazer cuidar do seu {modelo}.\n"
        "Se puder, deixe sua avaliação no Google. Ajuda muito o {lava-rápido}: {avaliação}\n"
        "Suas lavagens e fotos ficam aqui: {link}"
    ),
}

TEMPLATE_LABELS: dict[str, str] = {
    READY: "Carro pronto",
    EXTRA: "Serviço extra",
    THANKS: "Agradecimento",
}

PLACEHOLDERS: dict[str, list[str]] = {
    READY: ["nome", "modelo", "placa", "lava-rápido", "valor", "link"],
    EXTRA: ["nome", "modelo", "placa", "serviço", "valor", "observação", "link"],
    THANKS: ["nome", "modelo", "lava-rápido", "avaliação", "link"],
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
