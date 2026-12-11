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


# Cores do relatório (as mesmas do app).
NAVY = colors.HexColor("#0F2A5C")
AQUA = colors.HexColor("#22D3EE")
LINE = colors.HexColor("#E2E8F0")
SOFT = colors.HexColor("#F4F7FB")
BADGE = colors.HexColor("#EEF5FF")
BLUE = colors.HexColor("#1B59ED")

W, H = A4
MARGIN = 14 * mm
CONTENT_W = W - 2 * MARGIN
PAD = 8 * mm
BOTTOM = 22 * mm  # acima do rodapé
GAP = 5 * mm


def fit(pdf: Canvas, text: str, font: str, size: float, width: float) -> str:
    """Corta o texto com reticências para caber na largura."""
    if pdf.stringWidth(text, font, size) <= width:
        return text
    while text and pdf.stringWidth(text + "…", font, size) > width:
        text = text[:-1]
    return text + "…"


def wrap(pdf: Canvas, text: str, font: str, size: float, width: float) -> list[str]:
    lines: list[str] = []
    for paragraph in text.splitlines() or [""]:
        line = ""
        for word in paragraph.split():
            attempt = f"{line} {word}".strip()
            if pdf.stringWidth(attempt, font, size) <= width:
                line = attempt
            else:
                if line:
                    lines.append(line)
                line = fit(pdf, word, font, size, width)
        lines.append(line)
    return lines


class _Report:
    """Página A4 com faixa do lava-rápido em cima, blocos brancos e rodapé."""

    def __init__(self, pdf: Canvas, shop_name: str) -> None:
        self.pdf = pdf
        self.shop = shop_name
        self.page = 0
        self.y = 0.0
        self.new_page()

    def _footer(self) -> None:
        pdf = self.pdf
        pdf.setStrokeColor(LINE)
        pdf.setLineWidth(0.6)
        pdf.line(MARGIN, 16 * mm, W - MARGIN, 16 * mm)
        pdf.setFillColor(MUTED)
        pdf.setFont("Helvetica-Bold", 8)
        pdf.drawString(MARGIN, 11 * mm, "WashFlow")
        pdf.setFont("Helvetica", 8)
        pdf.drawRightString(W - MARGIN, 11 * mm, f"Página {self.page}")

    def new_page(self) -> None:
        pdf = self.pdf
        if self.page:
            self._footer()
            pdf.showPage()
        self.page += 1
        pdf.setFillColor(SOFT)
        pdf.rect(0, 0, W, H, stroke=0, fill=1)
        first = self.page == 1
        band = (30 if first else 16) * mm
        pdf.setFillColor(NAVY)
        pdf.rect(0, H - band, W, band, stroke=0, fill=1)
        pdf.setFillColor(BLUE)
        pdf.rect(0, H - band, W, 1.6 * mm, stroke=0, fill=1)
        pdf.setFillColor(AQUA)
        pdf.rect(0, H - band, W * 0.35, 1.6 * mm, stroke=0, fill=1)
        # Gota da marca num círculo branco.
        r = (7 if first else 4.5) * mm
        cx, cy = MARGIN + r, H - band / 2 + 0.6 * mm
        pdf.setFillColor(colors.white)
        pdf.circle(cx, cy, r, stroke=0, fill=1)
        k = r / (7 * mm)
        drop = pdf.beginPath()
        drop.moveTo(cx, cy + 4.5 * mm * k)
        drop.curveTo(
            cx + 3.6 * mm * k, cy, cx + 3.6 * mm * k, cy - 3.5 * mm * k, cx, cy - 3.5 * mm * k
        )
        drop.curveTo(
            cx - 3.6 * mm * k, cy - 3.5 * mm * k, cx - 3.6 * mm * k, cy, cx, cy + 4.5 * mm * k
        )
        pdf.setFillColor(BLUE)
        pdf.drawPath(drop, stroke=0, fill=1)
        size = 22 if first else 14
        pdf.setFillColor(colors.white)
        pdf.setFont("Helvetica-Bold", size)
        name_x = cx + r + 4 * mm
        pdf.drawString(
            name_x,
            cy - (3 if first else 2) * mm,
            fit(pdf, self.shop, "Helvetica-Bold", size, W - MARGIN - name_x),
        )
        self.y = H - band - 8 * mm

    def room(self) -> float:
        return float(self.y - BOTTOM)

    def card(self, height: float, title: str, badge: str | None = None) -> float:
        """Bloco branco com título; devolve o topo do bloco."""
        if height > self.room():
            self.new_page()
        pdf, top = self.pdf, self.y
        pdf.setFillColor(colors.white)
        pdf.setStrokeColor(LINE)
        pdf.setLineWidth(0.8)
        pdf.roundRect(MARGIN, top - height, CONTENT_W, height, 4 * mm, stroke=1, fill=1)
        pdf.setFillColor(BLUE)
        pdf.roundRect(MARGIN + 6 * mm, top - 9.5 * mm, 1.2 * mm, 5 * mm, 0.6 * mm, stroke=0, fill=1)
        pdf.setFillColor(INK)
        pdf.setFont("Helvetica-Bold", 11.5)
        pdf.drawString(MARGIN + 9.5 * mm, top - 8.6 * mm, title)
        if badge:
            bx = MARGIN + CONTENT_W - 40 * mm
            pdf.setFillColor(BADGE)
            pdf.roundRect(bx, top - 11 * mm, 34 * mm, 7.5 * mm, 3.7 * mm, stroke=0, fill=1)
            pdf.setFillColor(BLUE)
            pdf.setFont("Helvetica-Bold", 10.5)
            pdf.drawCentredString(bx + 17 * mm, top - 8.6 * mm, badge)
        self.y = top - height - GAP
        return top


def build_pdf(
    tenant: Tenant,
    order: ServiceOrder,
    media: list[InspectionMedia],
    damage: list[DamagePoint],
    storage: Storage,
) -> bytes:
    buf = io.BytesIO()
    pdf = Canvas(buf, pagesize=A4)
    pdf.setTitle(f"Relatório de inspeção · OS {order.number}")
    tz = ZoneInfo(tenant.timezone)
    doc = _Report(pdf, tenant.name)
    inner = CONTENT_W - 2 * PAD

    # Relatório de inspeção: veículo em cima, entrada e pessoas embaixo.
    top = doc.card(44 * mm, "RELATÓRIO DE INSPEÇÃO", f"OS nº {order.number}")
    no_plate = not order.plate or order.plate.lower().startswith("sem placa")
    fields = [
        ("PLACA", "Sem placa" if no_plate else (order.plate or "")),
        ("MODELO", order.vehicle_model),
        ("COR", order.vehicle_color),
        ("ENTRADA", order.created_at.astimezone(tz).strftime("%d/%m/%Y às %H:%M")),
        ("CLIENTE", order.customer_name),
        ("ATENDIDO POR", order.employee_name),
    ]
    col = inner / 3
    for i, (label, value) in enumerate(fields):
        fx = MARGIN + PAD + (i % 3) * col
        fy = top - 16 * mm - (i // 3) * 14 * mm
        pdf.setFillColor(MUTED)
        pdf.setFont("Helvetica-Bold", 8)
        pdf.drawString(fx, fy, label)
        pdf.setFillColor(INK)
        pdf.setFont("Helvetica-Bold", 13)
        pdf.drawString(fx, fy - 5.6 * mm, fit(pdf, value, "Helvetica-Bold", 13, col - 4 * mm))
    pdf.setStrokeColor(LINE)
    pdf.setLineWidth(0.6)
    pdf.line(MARGIN + PAD, top - 25.5 * mm, MARGIN + CONTENT_W - PAD, top - 25.5 * mm)

    if order.notes:
        lines = wrap(pdf, order.notes, "Helvetica", 12, inner)[:6]
        top = doc.card(18 * mm + 6 * mm * len(lines), "OBSERVAÇÕES")
        pdf.setFillColor(INK)
        pdf.setFont("Helvetica", 12)
        for i, text in enumerate(lines):
            pdf.drawString(MARGIN + PAD, top - 17 * mm - i * 6 * mm, text)

    if order.belongings:
        items = [b.strip() for b in order.belongings.split(",") if b.strip()][:16]
        # Lista curta: uma coluna. Lista longa: duas, para os danos caberem na página 1.
        cols = 1 if len(items) <= 4 else 2
        per_col = -(-len(items) // cols)
        col_w = (inner - (cols - 1) * 8 * mm) / cols
        top = doc.card(16 * mm + 8.5 * mm * per_col, "PERTENCES DEIXADOS NO VEÍCULO")
        for i, item in enumerate(items):
            c, r = divmod(i, per_col)
            lx = MARGIN + PAD + c * (col_w + 8 * mm)
            ly = top - 17 * mm - r * 8.5 * mm
            pdf.setFillColor(INK)
            pdf.setFont("Helvetica", 12)
            pdf.drawString(lx, ly, fit(pdf, item, "Helvetica", 12, col_w))
            if r < per_col - 1 and i < len(items) - 1:
                pdf.setStrokeColor(LINE)
                pdf.setLineWidth(0.6)
                pdf.line(lx, ly - 3.2 * mm, lx + col_w, ly - 3.2 * mm)

    # Danos: o desenho encolhe para o bloco caber na mesma página.
    if not damage:
        top = doc.card(24 * mm, "DANOS REGISTRADOS")
        pdf.setFillColor(MUTED)
        pdf.setFont("Helvetica", 12)
        pdf.drawString(MARGIN + PAD, top - 17 * mm, "Nenhum dano marcado na entrada.")
    else:
        list_h = 18 * mm + 14 * mm * len(damage)
        height = max(min(86 * mm, doc.room()), list_h, 46 * mm)
        if height > doc.room():
            height = max(86 * mm, list_h)
        top = doc.card(height, "DANOS REGISTRADOS")
        box_h = min(height, 86 * mm) - 18 * mm
        car_w = (box_h - 4 * mm) * CAR_W / CAR_H
        box_w = car_w + 14 * mm
        pdf.setFillColor(SOFT)
        pdf.roundRect(MARGIN + PAD, top - 13 * mm - box_h, box_w, box_h, 3 * mm, stroke=0, fill=1)
        draw_car(pdf, MARGIN + PAD + 7 * mm, top - 14.5 * mm, car_w, damage)
        lx = MARGIN + PAD + box_w + 6 * mm
        lw = MARGIN + CONTENT_W - PAD - lx
        ly = top - 18 * mm
        for i, point in enumerate(damage, start=1):
            kind, _, where = point.description.partition(" · ")
            pdf.setFillColor(colors.white)
            pdf.setStrokeColor(LINE)
            pdf.roundRect(lx, ly - 7 * mm, lw, 11 * mm, 2.5 * mm, stroke=1, fill=1)
            pdf.setFillColor(RED)
            pdf.circle(lx + 6 * mm, ly - 1.5 * mm, 3 * mm, stroke=0, fill=1)
            pdf.setFillColor(colors.white)
            pdf.setFont("Helvetica-Bold", 9.5)
            pdf.drawCentredString(lx + 6 * mm, ly - 2.8 * mm, str(i))
            pdf.setFillColor(INK)
            pdf.setFont("Helvetica-Bold", 11.5)
            pdf.drawString(
                lx + 12 * mm, ly - 0.2 * mm, fit(pdf, kind, "Helvetica-Bold", 11.5, lw - 15 * mm)
            )
            if where:
                pdf.setFillColor(MUTED)
                pdf.setFont("Helvetica", 9.5)
                pdf.drawString(
                    lx + 12 * mm, ly - 4.8 * mm, fit(pdf, where, "Helvetica", 9.5, lw - 15 * mm)
                )
            ly -= 14 * mm

    # Fotos: duas por linha; o que não couber vai para a página seguinte.
    pictures: list[tuple[Image.Image, str]] = []
    for photo in (m for m in media if m.kind == MediaKind.PHOTO):
        try:
            img: Image.Image = Image.open(io.BytesIO(storage.get(photo.storage_key)))
            img.thumbnail((1200, 1200))
            if img.mode != "RGB":
                img = img.convert("RGB")
        except (OSError, ValueError):
            continue
        day = photo.created_at.astimezone(tz).strftime("%d/%m/%Y")
        pictures.append((img, f"Foto {len(pictures) + 1} · {day}"))
    videos = sum(1 for m in media if m.kind == MediaKind.VIDEO)

    gap = 5 * mm
    pw = (inner - gap) / 2
    ph = pw * 0.75
    row_h = ph + 8 * mm
    rows = [pictures[i : i + 2] for i in range(0, len(pictures), 2)]
    first = True
    while rows:
        if doc.room() < 13 * mm + row_h:
            doc.new_page()
        fits = max(1, min(len(rows), int((doc.room() - 13 * mm) // row_h)))
        chunk, rows = rows[:fits], rows[fits:]
        top = doc.card(13 * mm + fits * row_h, "FOTOS" if first else "FOTOS (continuação)")
        first = False
        for r, row in enumerate(chunk):
            for c, (img, caption) in enumerate(row):
                x = MARGIN + PAD + c * (pw + gap)
                yb = top - 13 * mm - r * row_h - ph
                pdf.saveState()
                clip = pdf.beginPath()
                clip.roundRect(x, yb, pw, ph, 2.5 * mm)
                pdf.clipPath(clip, stroke=0, fill=0)
                # Preenche o quadro sem distorcer (corta as sobras).
                scale = max(pw / img.width, ph / img.height)
                dw, dh = img.width * scale, img.height * scale
                pdf.drawImage(ImageReader(img), x + (pw - dw) / 2, yb + (ph - dh) / 2, dw, dh)
                pdf.restoreState()
                pdf.setFillColor(MUTED)
                pdf.setFont("Helvetica-Bold", 9)
                pdf.drawString(x, yb - 4.5 * mm, caption)
    if videos:
        top = doc.card(24 * mm, "VÍDEOS")
        pdf.setFillColor(INK)
        pdf.setFont("Helvetica", 12)
        word = "vídeo guardado" if videos == 1 else "vídeos guardados"
        pdf.drawString(MARGIN + PAD, top - 17 * mm, f"{videos} {word} no sistema.")

    doc._footer()
    pdf.save()
    return buf.getvalue()
