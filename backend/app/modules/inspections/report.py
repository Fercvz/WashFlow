"""Relatório PDF da inspeção de entrada."""

import io
from zoneinfo import ZoneInfo

from PIL import Image
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas

from app.modules.inspections.models import DamagePoint, InspectionMedia, MediaKind
from app.modules.inspections.storage import Storage
from app.modules.service_orders.models import ServiceOrder
from app.modules.tenants.models import Tenant

BRAND = colors.HexColor("#0B5FD9")
INK = colors.HexColor("#0F172A")
MUTED = colors.HexColor("#64748B")


def build_pdf(
    tenant: Tenant,
    order: ServiceOrder,
    media: list[InspectionMedia],
    damage: list[DamagePoint],
    storage: Storage,
) -> bytes:
    buf = io.BytesIO()
    pdf = Canvas(buf, pagesize=A4)
    width, height = A4
    tz = ZoneInfo(tenant.timezone)
    y = height - 20 * mm

    pdf.setFillColor(BRAND)
    pdf.rect(0, height - 32 * mm, width, 32 * mm, stroke=0, fill=1)
    pdf.setFillColor(colors.white)
    pdf.setFont("Helvetica-Bold", 18)
    pdf.drawString(15 * mm, y, tenant.name)
    pdf.setFont("Helvetica", 11)
    pdf.drawString(15 * mm, y - 7 * mm, f"Relatório de inspeção de entrada · OS nº {order.number}")
    y = height - 44 * mm

    def line(label: str, value: str) -> None:
        nonlocal y
        pdf.setFillColor(MUTED)
        pdf.setFont("Helvetica", 9)
        pdf.drawString(15 * mm, y, label.upper())
        pdf.setFillColor(INK)
        pdf.setFont("Helvetica-Bold", 11)
        pdf.drawString(55 * mm, y, value[:90])
        y -= 7 * mm

    line("Entrada", order.created_at.astimezone(tz).strftime("%d/%m/%Y às %H:%M"))
    line("Veículo", f"{order.plate or ''} · {order.vehicle_model} · {order.vehicle_color}")
    line("Cliente", order.customer_name)
    line("Atendido por", order.employee_name)
    if order.key_tag:
        line("Ficha da chave", order.key_tag)
    if order.belongings:
        line("Pertences", order.belongings)
    if order.notes:
        line("Observações", order.notes)

    y -= 3 * mm
    pdf.setFillColor(INK)
    pdf.setFont("Helvetica-Bold", 12)
    pdf.drawString(15 * mm, y, "Danos registrados")
    y -= 7 * mm
    pdf.setFont("Helvetica", 10)
    if not damage:
        pdf.drawString(15 * mm, y, "Nenhum dano marcado no desenho.")
        y -= 6 * mm
    for i, point in enumerate(damage, start=1):
        pdf.drawString(15 * mm, y, f"{i}. {point.description[:100]}")
        y -= 6 * mm

    photos = [m for m in media if m.kind == MediaKind.PHOTO]
    videos = [m for m in media if m.kind == MediaKind.VIDEO]
    if videos:
        pdf.drawString(15 * mm, y, f"{len(videos)} vídeo(s) guardado(s) no sistema.")
        y -= 6 * mm

    y -= 4 * mm
    box_w, box_h, gap = 58 * mm, 44 * mm, 5 * mm
    col = 0
    for photo in photos:
        if y - box_h < 20 * mm:
            pdf.showPage()
            y = height - 20 * mm
        try:
            img: Image.Image = Image.open(io.BytesIO(storage.get(photo.storage_key)))
            img.thumbnail((800, 800))
            if img.mode != "RGB":
                img = img.convert("RGB")
            x = 15 * mm + col * (box_w + gap)
            pdf.drawImage(
                ImageReader(img), x, y - box_h, box_w, box_h, preserveAspectRatio=True, anchor="c"
            )
            pdf.setFont("Helvetica", 7)
            pdf.setFillColor(MUTED)
            pdf.drawString(
                x, y - box_h - 3.5 * mm, f"{photo.angle or 'Foto'} · sha256 {photo.sha256[:12]}…"
            )
        except (OSError, ValueError):
            continue
        col += 1
        if col == 3:
            col = 0
            y -= box_h + 10 * mm
    pdf.setFont("Helvetica", 7)
    pdf.setFillColor(MUTED)
    pdf.drawString(
        15 * mm,
        10 * mm,
        "Gerado pelo WashFlow. Cada arquivo guarda autor, horário do servidor "
        "e impressão digital (sha256).",
    )
    pdf.save()
    return buf.getvalue()
