"""Relatório PDF da inspeção de entrada."""

import io
import re
from zoneinfo import ZoneInfo

from PIL import Image
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfgen.pathobject import PDFPathObject

from app.modules.inspections.models import DamagePoint, InspectionMedia, MediaKind
from app.modules.inspections.storage import Storage
from app.modules.service_orders.models import ServiceOrder
from app.modules.tenants.models import Tenant

BRAND = colors.HexColor("#0B5FD9")
INK = colors.HexColor("#0F172A")
MUTED = colors.HexColor("#64748B")
RED = colors.HexColor("#DC2626")

# Mesmo desenho do app (frontend/src/features/orders/CarDiagram.tsx), em unidades do SVG.
CAR_W, CAR_H = 240, 420
CAR_BODY = (
    "M70 24 Q120 14 170 24 Q204 34 206 80 L210 330 Q210 392 170 400 "
    "Q120 408 70 400 Q30 392 30 330 L34 80 Q36 34 70 24 Z"
)
CAR_WINDSHIELD = "M64 118 Q120 98 176 118 L168 168 Q120 158 72 168 Z"
CAR_REAR_WINDOW = "M72 290 Q120 282 168 290 L174 330 Q120 342 66 330 Z"
CAR_WHEELS = ((22, 72), (196, 72), (22, 290), (196, 290))


def _svg_path(pdf: Canvas, d: str) -> PDFPathObject:
    """Converte um caminho simples do SVG (M, L, Q e Z, coordenadas absolutas) para o PDF."""
    path = pdf.beginPath()
    tokens = re.findall(r"[MLQZ]|-?\d+(?:\.\d+)?", d)
    i, x, y = 0, 0.0, 0.0
    while i < len(tokens):
        cmd = tokens[i]
        if cmd == "M":
            x, y = float(tokens[i + 1]), float(tokens[i + 2])
            path.moveTo(x, y)
            i += 3
        elif cmd == "L":
            x, y = float(tokens[i + 1]), float(tokens[i + 2])
            path.lineTo(x, y)
            i += 3
        elif cmd == "Q":
            qx, qy, ex, ey = (float(t) for t in tokens[i + 1 : i + 5])
            # Curva quadrática do SVG vira a cúbica equivalente do PDF.
            path.curveTo(
                x + 2 / 3 * (qx - x),
                y + 2 / 3 * (qy - y),
                ex + 2 / 3 * (qx - ex),
                ey + 2 / 3 * (qy - ey),
                ex,
                ey,
            )
            x, y = ex, ey
            i += 5
        else:
            path.close()
            i += 1
    return path


def draw_car(
    pdf: Canvas, left: float, top: float, width: float, damage: list[DamagePoint]
) -> float:
    """Desenho do carro visto de cima com os danos numerados. Devolve a altura usada."""
    scale = width / CAR_W
    height = CAR_H * scale
    pdf.saveState()
    pdf.translate(left, top)
    pdf.scale(scale, -scale)  # a partir daqui, coordenadas do SVG (y para baixo)
    pdf.setFillColor(colors.HexColor("#334155"))
    for wx, wy in CAR_WHEELS:
        pdf.roundRect(wx, wy, 22, 58, 8, stroke=0, fill=1)
    pdf.setStrokeColor(colors.HexColor("#64748B"))
    pdf.setLineWidth(2.5)
    pdf.setFillColor(colors.HexColor("#F1F5F9"))
    pdf.drawPath(_svg_path(pdf, CAR_BODY), stroke=1, fill=1)
    pdf.setLineWidth(2)
    pdf.setFillColor(colors.HexColor("#BFDBFE"))
    pdf.drawPath(_svg_path(pdf, CAR_WINDSHIELD), stroke=1, fill=1)
    pdf.drawPath(_svg_path(pdf, CAR_REAR_WINDOW), stroke=1, fill=1)
    pdf.setStrokeColor(colors.HexColor("#94A3B8"))
    pdf.setLineWidth(1.5)
    pdf.setFillColor(colors.HexColor("#F8FAFC"))
    pdf.roundRect(74, 176, 92, 104, 14, stroke=1, fill=1)
    pdf.setLineWidth(2)
    pdf.line(40, 200, 40, 250)
    pdf.line(200, 200, 200, 250)
    pdf.setFillColor(RED)
    pdf.setStrokeColor(colors.white)
    for point in damage:
        pdf.circle(point.x * CAR_W, point.y * CAR_H, 12, stroke=1, fill=1)
    pdf.restoreState()

    # Textos fora da escala invertida (senão sairiam espelhados).
    pdf.setFillColor(MUTED)
    pdf.setFont("Helvetica-Bold", 6)
    pdf.drawCentredString(left + width / 2, top - 12 * scale, "FRENTE")
    pdf.drawCentredString(left + width / 2, top - 416 * scale, "TRASEIRA")
    pdf.setFillColor(colors.white)
    pdf.setFont("Helvetica-Bold", 7)
    for i, point in enumerate(damage, start=1):
        cx = left + point.x * CAR_W * scale
        cy = top - point.y * CAR_H * scale
        pdf.drawCentredString(cx, cy - 2.4, str(i))
    return height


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
    if order.notes:
        line("Observações", order.notes)

    def section(title: str) -> None:
        nonlocal y
        y -= 3 * mm
        pdf.setFillColor(INK)
        pdf.setFont("Helvetica-Bold", 12)
        pdf.drawString(15 * mm, y, title)
        y -= 7 * mm

    if order.belongings:
        section("PERTENCES DEIXADOS NO VEÍCULO")
        pdf.setFont("Helvetica", 10)
        for item in order.belongings.split(", "):
            pdf.drawString(18 * mm, y, f"• {item[:100]}")
            y -= 5.5 * mm

    section("Danos registrados")
    pdf.setFillColor(INK)
    pdf.setFont("Helvetica", 10)
    if not damage:
        pdf.drawString(15 * mm, y, "Nenhum dano marcado no desenho.")
        y -= 6 * mm
    else:
        car_w = 46 * mm
        if y - car_w * CAR_H / CAR_W < 20 * mm:
            pdf.showPage()
            y = height - 20 * mm
        car_h = draw_car(pdf, 15 * mm, y, car_w, damage)
        list_y = y - 3 * mm
        for i, point in enumerate(damage, start=1):
            pdf.setFillColor(RED)
            pdf.circle(70 * mm, list_y + 1.2 * mm, 2.6 * mm, stroke=0, fill=1)
            pdf.setFillColor(colors.white)
            pdf.setFont("Helvetica-Bold", 8)
            pdf.drawCentredString(70 * mm, list_y, str(i))
            pdf.setFillColor(INK)
            pdf.setFont("Helvetica", 10)
            pdf.drawString(75 * mm, list_y, point.description[:90])
            list_y -= 7 * mm
        y = min(y - car_h, list_y) - 4 * mm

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
