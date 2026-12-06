"""LGPD: exportar e apagar os dados de um cliente (só o dono)."""

import json
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from pydantic import Field

from app.core.schemas import Ok, Schema
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import Role
from app.modules.privacy import service

router = APIRouter(prefix="/api/customers", tags=["privacy"])
owner = require(Role.OWNER)


class EraseIn(Schema):
    confirm_name: str = Field(min_length=1, max_length=120)


@router.get("/{customer_id}/export", response_class=Response)
def export_customer(customer_id: uuid.UUID, ctx: Ctx = Depends(owner)) -> Response:
    data = service.export_data(ctx.db, customer_id, ctx.me.name, ctx.me.user_id)
    body = json.dumps(data, ensure_ascii=False, indent=2)
    return Response(
        body,
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="dados-cliente-{customer_id}.json"'},
    )


@router.post("/{customer_id}/erase", response_model=Ok)
def erase_customer(customer_id: uuid.UUID, body: EraseIn, ctx: Ctx = Depends(owner)) -> Ok:
    service.erase(
        ctx.db, customer_id, body.confirm_name, ctx.me.name, ctx.me.user_id, datetime.now(UTC)
    )
    return Ok()
