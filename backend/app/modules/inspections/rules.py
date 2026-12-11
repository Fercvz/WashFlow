"""Regras puras da vistoria (sem banco)."""

import re
from datetime import date

_QUICKTIME_ATOMS = (b"ftyp", b"moov", b"wide", b"mdat", b"free", b"skip", b"pnot")


def content_matches(content_type: str, data: bytes) -> bool:
    """O arquivo é mesmo do tipo informado? Confere a assinatura dos primeiros bytes.

    Quem envia escolhe o tipo; sem esta conferência daria para guardar uma página HTML
    ou um script com nome de foto."""
    if content_type == "image/jpeg":
        return data[:3] == b"\xff\xd8\xff"
    if content_type == "image/png":
        return data[:8] == b"\x89PNG\r\n\x1a\n"
    if content_type == "image/webp":
        return data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if content_type == "video/mp4":
        return data[4:8] == b"ftyp"
    if content_type == "video/quicktime":
        return data[4:8] in _QUICKTIME_ATOMS
    if content_type == "video/webm":
        return data[:4] == b"\x1a\x45\xdf\xa3"
    return False


# Arquivo servido pela API: nunca interpretado como página, mesmo que alguém tente.
MEDIA_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
}


def report_filename(plate: str | None, number: int, entered_on: date) -> str:
    """Nome do PDF da vistoria: placa e dia da entrada ("ABC1D23 10-12-2026.pdf").

    Carro sem placa usa o número da OS. Só letras, números, espaço e traço: o nome vai no
    cabeçalho da resposta e no arquivo que o cliente recebe."""
    clean = re.sub(r"[^A-Z0-9]", "", (plate or "").upper())
    has_plate = bool(clean) and not (plate or "").strip().lower().startswith("sem placa")
    who = clean if has_plate else f"OS {number}"
    return f"{who} {entered_on:%d-%m-%Y}.pdf"
