import hashlib
import uuid
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, File, Form, Response, UploadFile
from pydantic import Field

from app.core.audit import record
from app.core.config import get_settings
from app.core.errors import DomainError, NotFound
from app.core.schemas import Ok, Schema
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import OPERATION_ROLES
from app.modules.inspections.models import DamagePoint, InspectionMedia, MediaKind
from app.modules.inspections.report import build_pdf
from app.modules.inspections.rules import MEDIA_HEADERS, content_matches, report_filename
from app.modules.inspections.storage import get_storage
from app.modules.service_orders import repository as orders_repo
from app.modules.service_orders import rules as order_rules
from app.modules.service_orders import service as orders
from app.modules.service_orders.schemas import DamageOut, MediaOut
from app.modules.tenants.models import Tenant

router = APIRouter(prefix="/api", tags=["inspection"])
op = require(*OPERATION_ROLES)

_EXT = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
}


class DamageIn(Schema):
    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    description: str = Field(min_length=2, max_length=300)
    acting_employee_id: uuid.UUID | None = None


@router.post("/orders/{order_id}/media", response_model=MediaOut, status_code=201)
async def upload_media(
    order_id: uuid.UUID,
    file: UploadFile = File(...),
    angle: str | None = Form(default=None, max_length=30),
    acting_employee_id: uuid.UUID | None = Form(default=None),
    ctx: Ctx = Depends(op),
) -> MediaOut:
    order = orders.get_order(ctx.db, order_id)
    order_rules.check_editable(order.status)
    content_type = (file.content_type or "").split(";")[0]
    if content_type not in _EXT:
        raise DomainError(
            "invalid_file", "Envie uma foto (JPG, PNG, WEBP) ou um vídeo (MP4, WEBM, MOV)."
        )
    kind = MediaKind.VIDEO if content_type.startswith("video/") else MediaKind.PHOTO
    settings = get_settings()
    limit = settings.max_video_bytes if kind == MediaKind.VIDEO else settings.max_photo_bytes
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise DomainError(
            "file_too_large", f"Arquivo grande demais (máximo {limit // (1024 * 1024)} MB)."
        )
    if not data:
        raise DomainError("empty_file", "O arquivo chegou vazio. Tente de novo.")
    if not content_matches(content_type, data):
        raise DomainError(
            "invalid_file", "Este arquivo não é uma foto ou vídeo válido. Tire a foto de novo."
        )
    media_id = uuid.uuid4()
    key = f"{ctx.tenant_id}/{order.id}/{media_id}.{_EXT[content_type]}"
    get_storage().put(key, data)
    media = InspectionMedia(
        id=media_id,
        order_id=order.id,
        kind=kind,
        storage_key=key,
        content_type=content_type,
        size_bytes=len(data),
        sha256=hashlib.sha256(data).hexdigest(),
        angle=angle,
        uploaded_by=orders.actor_name(ctx, acting_employee_id),
    )
    ctx.db.add(media)
    ctx.db.flush()
    return MediaOut.model_validate(media)


@router.get("/media/{media_id}")
def get_media(media_id: uuid.UUID, ctx: Ctx = Depends(op)) -> Response:
    media = ctx.db.get(InspectionMedia, media_id)
    if media is None or media.deleted_at is not None:
        raise NotFound("Arquivo")
    return Response(
        get_storage().get(media.storage_key),
        media_type=media.content_type,
        headers={**MEDIA_HEADERS, "Cache-Control": "private, max-age=86400"},
    )


@router.delete("/media/{media_id}", response_model=Ok)
def delete_media(
    media_id: uuid.UUID, acting_employee_id: uuid.UUID | None = None, ctx: Ctx = Depends(op)
) -> Ok:
    """Exclusão lógica: o registro fica, com quem excluiu e quando."""
    media = ctx.db.get(InspectionMedia, media_id)
    if media is None or media.deleted_at is not None:
        raise NotFound("Arquivo")
    order_rules.check_editable(orders.get_order(ctx.db, media.order_id).status)
    actor = orders.actor_name(ctx, acting_employee_id)
    media.deleted_at = datetime.now(UTC)
    media.deleted_by = actor
    record(
        ctx.db,
        actor=actor,
        user_id=ctx.me.user_id,
        action="media.delete",
        entity="inspection_media",
        entity_id=media.id,
        sha256=media.sha256,
    )
    return Ok()


@router.post("/orders/{order_id}/damage-points", response_model=DamageOut, status_code=201)
def add_damage(order_id: uuid.UUID, body: DamageIn, ctx: Ctx = Depends(op)) -> DamagePoint:
    order = orders.get_order(ctx.db, order_id)
    order_rules.check_editable(order.status)
    point = DamagePoint(
        order_id=order.id,
        x=body.x,
        y=body.y,
        description=body.description.strip(),
        created_by=orders.actor_name(ctx, body.acting_employee_id),
    )
    ctx.db.add(point)
    ctx.db.flush()
    return point


@router.delete("/damage-points/{point_id}", response_model=Ok)
def delete_damage(point_id: uuid.UUID, ctx: Ctx = Depends(op)) -> Ok:
    point = ctx.db.get(DamagePoint, point_id)
    if point is None:
        raise NotFound("Marcação")
    order_rules.check_editable(orders.get_order(ctx.db, point.order_id).status)
    record(
        ctx.db,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
        action="damage.delete",
        entity="inspection_damage_point",
        entity_id=point.id,
        description=point.description,
    )
    ctx.db.delete(point)
    return Ok()


@router.get("/orders/{order_id}/report.pdf")
def report(order_id: uuid.UUID, ctx: Ctx = Depends(op)) -> Response:
    order = orders.get_order(ctx.db, order_id)
    tenant = ctx.db.get(Tenant, ctx.tenant_id)
    assert tenant is not None
    pdf = build_pdf(
        tenant,
        order,
        orders_repo.media_of(ctx.db, order.id),
        orders_repo.damage_of(ctx.db, order.id),
        get_storage(),
    )
    entered = order.created_at.astimezone(ZoneInfo(tenant.timezone)).date()
    name = report_filename(order.plate, order.number, entered)
    return Response(
        pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{name}"'},
    )
