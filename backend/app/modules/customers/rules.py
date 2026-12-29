"""Regras puras de cadastro: nome, placa, WhatsApp e CPF."""

import re
import uuid
from datetime import date, datetime

from app.core.errors import DomainError

# Cadastro de quem não informou os dados (lavagem única).
WALK_IN_NAME = "Cliente avulso"
WALK_IN_BIRTH = date(1900, 1, 1)

# Ligações que ficam minúsculas no meio do nome: "Maria da Silva", "João dos Santos".
NAME_PARTICLES = frozenset({"da", "das", "de", "di", "do", "dos", "du", "e"})


def normalize_name(raw: str) -> str:
    """Primeira letra de cada nome maiúscula, o resto minúsculo, acentos mantidos.

    "MARIA DA SILVA" e "maria da silva" viram "Maria da Silva"; "joão d'ávila-souza" vira
    "João D'Ávila-Souza"."""

    def cap(word: str) -> str:
        return "".join(p[:1].upper() + p[1:] for p in re.split(r"([-'’])", word))

    words = raw.split()
    return " ".join(
        w.lower() if i > 0 and w.lower() in NAME_PARTICLES else cap(w.lower())
        for i, w in enumerate(words)
    )


_OLD = re.compile(r"^[A-Z]{3}[0-9]{4}$")  # ABC1234
_MERCOSUL = re.compile(r"^[A-Z]{3}[0-9][A-Z][0-9]{2}$")  # ABC1D23
_LETTERS = "ABCDEFGHIJ"  # conversão oficial do 5º caractere: 0=A, 1=B ... 9=J


def clean_plate(raw: str) -> str:
    return re.sub(r"[^A-Za-z0-9]", "", raw).upper()


def plate_key(raw: str) -> str:
    """Forma Mercosul da placa. Placa antiga e convertida viram a mesma chave."""
    plate = clean_plate(raw)
    if _MERCOSUL.match(plate):
        return plate
    if _OLD.match(plate):
        return plate[:4] + _LETTERS[int(plate[4])] + plate[5:]
    raise DomainError("invalid_plate", "Placa inválida. Use o formato ABC1234 ou ABC1D23.")


def plate_display(raw: str) -> str:
    plate = clean_plate(raw)
    plate_key(plate)  # valida
    return f"{plate[:3]}-{plate[3:]}" if _OLD.match(plate) else plate


def plate_search_prefixes(partial: str) -> list[str]:
    """Prefixos da chave a procurar enquanto o atendente digita.
    Com 5+ caracteres, o 5º pode ser número (placa antiga) ou letra (Mercosul)."""
    text = clean_plate(partial)[:7]
    if len(text) >= 5 and text[4].isdigit():
        return [text[:4] + _LETTERS[int(text[4])] + text[5:]]
    return [text]


def normalize_whatsapp(raw: str) -> str:
    digits = re.sub(r"\D", "", raw)
    if len(digits) in (10, 11):
        digits = "55" + digits
    if len(digits) not in (12, 13) or not digits.startswith("55"):
        raise DomainError("invalid_whatsapp", "WhatsApp inválido. Informe DDD e número.")
    ddd = int(digits[2:4])
    if ddd < 11:
        raise DomainError("invalid_whatsapp", "DDD inválido.")
    return digits


def normalize_cpf(raw: str) -> str:
    cpf = re.sub(r"\D", "", raw)
    if len(cpf) != 11 or cpf == cpf[0] * 11:
        raise DomainError("invalid_cpf", "CPF inválido.")
    for size in (9, 10):
        total = sum(int(cpf[i]) * (size + 1 - i) for i in range(size))
        digit = (total * 10) % 11 % 10
        if digit != int(cpf[size]):
            raise DomainError("invalid_cpf", "CPF inválido.")
    return cpf


def check_registered(is_walk_in: bool) -> None:
    """Assinatura, pacote e link pessoal precisam de um cliente com dados."""
    if is_walk_in:
        raise DomainError("walk_in", "Cadastre os dados do cliente primeiro.")


def service_suggestions(
    last_uses: list[tuple[uuid.UUID, str, datetime]], now: datetime, min_days: int, limit: int = 2
) -> list[tuple[uuid.UUID, str, int]]:
    """Serviços que o cliente já fez, mas não faz há pelo menos `min_days` dias.
    Os mais esquecidos vêm primeiro (ex.: "última higienização há 150 dias")."""
    found = [
        (service_id, name, (now - last).days)
        for service_id, name, last in last_uses
        if (now - last).days >= min_days
    ]
    found.sort(key=lambda s: s[2], reverse=True)
    return found[:limit]
