"""Montagem das mensagens e dos links do WhatsApp (regras puras, sem banco)."""

import re
from urllib.parse import quote

READY = "ready"
EXTRA = "extra"
THANKS = "thanks"
APPT_CONFIRMED = "appointment_confirmed"
APPT_REJECTED = "appointment_rejected"
APPT_REMINDER = "appointment_reminder"
SUBSCRIPTION_DUE = "subscription_due"
RETURN_REMINDER = "return_reminder"
REWARD_NEAR = "reward_near"
SUBSCRIPTION_OFFER = "subscription_offer"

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
        "⭐ Avalie o {lava-rápido} no Google: {avaliação}\n"
        "📸 Siga no Instagram: {instagram}\n"
        "Suas lavagens e fotos ficam aqui: {link}"
    ),
    APPT_CONFIRMED: (
        "Olá, {nome}! Seu agendamento no {lava-rápido} está confirmado: {data} às {hora}.\n"
        "Serviços: {serviços}.\n"
        "Detalhes ou cancelamento: {link}"
    ),
    APPT_REJECTED: (
        "Olá, {nome}! Infelizmente não conseguimos atender no dia {data} às {hora}.\n"
        "{motivo}\n"
        "Podemos te receber {sugestão}? Responda esta mensagem que já deixamos marcado.\n"
        "Para escolher outro horário: {agendar}"
    ),
    APPT_REMINDER: (
        "Olá, {nome}! Lembrete: amanhã, {data} às {hora}, te esperamos no {lava-rápido}.\n"
        "Serviços: {serviços}.\n"
        "Se não puder vir, avise por aqui: {link}"
    ),
    SUBSCRIPTION_DUE: (
        "Olá, {nome}! A mensalidade do plano {plano} ({valor}), com vencimento em {vencimento}, "
        "ainda está em aberto.\n"
        "Pode pagar por Pix ou na próxima visita ao {lava-rápido}. Qualquer dúvida, é só chamar!"
    ),
    RETURN_REMINDER: (
        "Olá, {nome}! Já faz {dias} dias da última lavagem do seu {modelo} no {lava-rápido}.\n"
        "Que tal deixar ele brilhando de novo esta semana?\n"
        "Agende pelo link: {agendar}"
    ),
    REWARD_NEAR: (
        "Olá, {nome}! Falta só 1 lavagem para você ganhar {prêmio} no {lava-rápido}.\nTe esperamos!"
    ),
    SUBSCRIPTION_OFFER: (
        "Olá, {nome}! Você veio {lavagens} vezes nos últimos 2 meses ao {lava-rápido}.\n"
        "Com um plano mensal ({planos}) sai mais em conta para quem lava sempre.\n"
        "Quer saber como funciona? É só responder esta mensagem."
    ),
}

TEMPLATE_LABELS: dict[str, str] = {
    READY: "Carro pronto",
    EXTRA: "Serviço extra",
    THANKS: "Agradecimento",
    APPT_CONFIRMED: "Agendamento confirmado",
    APPT_REJECTED: "Agendamento recusado",
    APPT_REMINDER: "Lembrete do agendamento",
    SUBSCRIPTION_DUE: "Cobrança da mensalidade",
    RETURN_REMINDER: "Lembrete de retorno",
    REWARD_NEAR: "Prêmio da fidelidade perto",
    SUBSCRIPTION_OFFER: "Oferta de plano",
}

PLACEHOLDERS: dict[str, list[str]] = {
    READY: ["nome", "modelo", "placa", "lava-rápido", "valor", "link"],
    EXTRA: ["nome", "modelo", "placa", "serviço", "valor", "observação", "link"],
    THANKS: ["nome", "modelo", "lava-rápido", "avaliação", "instagram", "link"],
    APPT_CONFIRMED: ["nome", "lava-rápido", "data", "hora", "serviços", "link"],
    APPT_REJECTED: ["nome", "data", "hora", "motivo", "sugestão", "agendar"],
    APPT_REMINDER: ["nome", "lava-rápido", "data", "hora", "serviços", "link"],
    SUBSCRIPTION_DUE: ["nome", "plano", "valor", "vencimento", "lava-rápido"],
    RETURN_REMINDER: ["nome", "dias", "modelo", "lava-rápido", "agendar"],
    REWARD_NEAR: ["nome", "prêmio", "lava-rápido"],
    SUBSCRIPTION_OFFER: ["nome", "lavagens", "lava-rápido", "planos"],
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
