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
DEBT = "debt"
SUBSCRIPTION_USE = "subscription_use"
PACKAGE_USE = "package_use"
LOYALTY_PROGRESS = "loyalty_progress"
REWARD_READY = "reward_ready"
OFFER_SUBSCRIPTIONS = "offer_subscriptions"
OFFER_PACKAGES = "offer_packages"

# Avisos de serviço (cobrança e lembrete de uso): vão também para quem não aceitou promoções.
SERVICE_KEYS = frozenset(
    {SUBSCRIPTION_DUE, DEBT, SUBSCRIPTION_USE, PACKAGE_USE, LOYALTY_PROGRESS, REWARD_READY}
)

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
    DEBT: (
        "Olá, {nome}! Consta um valor em aberto de {devendo} no {lava-rápido}.\n"
        "Pode pagar por Pix ou na próxima visita. Qualquer dúvida, é só chamar!"
    ),
    SUBSCRIPTION_USE: (
        "Olá, {nome}! Sua assinatura {plano} do {lava-rápido} está te esperando.\n"
        "Ainda restam {restam} neste mês.\n"
        "Agende pelo link: {agendar}"
    ),
    PACKAGE_USE: (
        "Olá, {nome}! Você ainda tem {saldo} no pacote {pacote} do {lava-rápido}.\n"
        "Vale até {validade}.\n"
        "Que tal agendar a próxima? {agendar}"
    ),
    LOYALTY_PROGRESS: (
        "Olá, {nome}! Faltam {faltam} para você ganhar {prêmio} no {lava-rápido}.\n"
        "Te esperamos!\n"
        "Agende pelo link: {agendar}"
    ),
    REWARD_READY: (
        "Olá, {nome}! Você completou a cartela e ganhou {prêmio} no {lava-rápido}! 🎉\n"
        "É só vir aproveitar.\n"
        "Agende pelo link: {agendar}"
    ),
    OFFER_SUBSCRIPTIONS: (
        "Olá, {nome}! Você ainda não faz parte de nenhuma assinatura do {lava-rápido}.\n"
        "Com a assinatura seu carro fica sempre limpo e sai mais em conta:\n"
        "{assinaturas}\n"
        "Quer saber mais? É só responder esta mensagem."
    ),
    OFFER_PACKAGES: (
        "Olá, {nome}! Confira nossos pacotes promocionais no {lava-rápido}:\n"
        "{pacotes}\n"
        "Quer garantir o seu? É só responder esta mensagem."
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
    DEBT: "Cobrança",
    SUBSCRIPTION_USE: "Lembrete da assinatura",
    PACKAGE_USE: "Lembrete do pacote",
    LOYALTY_PROGRESS: "Faltam lavagens para a grátis",
    REWARD_READY: "Lavagem grátis liberada",
    OFFER_SUBSCRIPTIONS: "Convite para assinatura",
    OFFER_PACKAGES: "Pacotes promocionais",
}

# Nome de cada campo como aparece para a equipe (ninguém precisa digitar as chaves).
FIELD_LABELS: dict[str, str] = {
    "nome": "Nome do cliente",
    "lava-rápido": "Nome do lava-rápido",
    "modelo": "Carro",
    "placa": "Placa",
    "valor": "Valor",
    "link": "Link do cliente",
    "serviço": "Serviço",
    "observação": "Observação",
    "avaliação": "Link de avaliação",
    "instagram": "Instagram",
    "data": "Data",
    "hora": "Hora",
    "serviços": "Serviços",
    "motivo": "Motivo",
    "sugestão": "Sugestão de horário",
    "agendar": "Link para agendar",
    "plano": "Assinatura do cliente",
    "vencimento": "Vencimento",
    "dias": "Dias sem vir",
    "prêmio": "Prêmio da fidelidade",
    "lavagens": "Lavagens no período",
    "planos": "Planos sugeridos",
    "devendo": "Valor em aberto",
    "restam": "Lavagens que restam no mês",
    "saldo": "Lavagens no pacote",
    "pacote": "Pacote do cliente",
    "validade": "Validade do pacote",
    "faltam": "Lavagens que faltam",
    "assinaturas": "Assinaturas à venda",
    "pacotes": "Pacotes à venda",
}

# Campos que valem em qualquer mensagem do clube e das campanhas.
CLUB_FIELDS = [
    "nome",
    "lava-rápido",
    "agendar",
    "devendo",
    "plano",
    "restam",
    "pacote",
    "saldo",
    "validade",
    "faltam",
    "prêmio",
    "assinaturas",
    "pacotes",
]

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
    DEBT: ["nome", "devendo", "lava-rápido"],
    SUBSCRIPTION_USE: ["nome", "plano", "restam", "lava-rápido", "agendar"],
    PACKAGE_USE: ["nome", "saldo", "pacote", "validade", "lava-rápido", "agendar"],
    LOYALTY_PROGRESS: ["nome", "faltam", "prêmio", "lava-rápido", "agendar"],
    REWARD_READY: ["nome", "prêmio", "lava-rápido", "agendar"],
    OFFER_SUBSCRIPTIONS: ["nome", "lava-rápido", "assinaturas", "agendar"],
    OFFER_PACKAGES: ["nome", "lava-rápido", "pacotes", "agendar"],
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
    """Endereço que abre o WhatsApp. Sem telefone (cliente avulso), fica vazio."""
    if not phone_digits:
        return ""
    return f"https://wa.me/{phone_digits}?text={quote(text)}"


def format_brl(cents: int) -> str:
    reais, centavos = divmod(abs(cents), 100)
    inteiro = f"{reais:,}".replace(",", ".")
    sinal = "-" if cents < 0 else ""
    return f"{sinal}R$ {inteiro},{centavos:02d}"
