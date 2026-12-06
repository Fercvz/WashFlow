from fastapi import APIRouter, Depends
from pydantic import Field
from sqlalchemy import select

from app.core.audit import record
from app.core.errors import NotFound
from app.core.schemas import Schema
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import STAFF_ROLES, Role
from app.modules.messaging.models import MessageTemplate
from app.modules.messaging.rules import DEFAULT_TEMPLATES, PLACEHOLDERS, TEMPLATE_LABELS

router = APIRouter(prefix="/api/message-templates", tags=["messaging"])


class TemplateOut(Schema):
    key: str
    label: str
    body: str
    default_body: str
    placeholders: list[str]


class TemplateIn(Schema):
    body: str = Field(min_length=5, max_length=1000)


def _out(t: MessageTemplate) -> TemplateOut:
    return TemplateOut(
        key=t.key,
        label=TEMPLATE_LABELS.get(t.key, t.key),
        body=t.body,
        default_body=DEFAULT_TEMPLATES.get(t.key, ""),
        placeholders=PLACEHOLDERS.get(t.key, []),
    )


@router.get("", response_model=list[TemplateOut])
def list_templates(ctx: Ctx = Depends(require(*STAFF_ROLES))) -> list[TemplateOut]:
    return [_out(t) for t in ctx.db.scalars(select(MessageTemplate).order_by(MessageTemplate.key))]


@router.put("/{key}", response_model=TemplateOut)
def update_template(
    key: str, body: TemplateIn, ctx: Ctx = Depends(require(Role.OWNER))
) -> TemplateOut:
    template = ctx.db.scalar(select(MessageTemplate).where(MessageTemplate.key == key))
    if template is None:
        raise NotFound("Mensagem")
    template.body = body.body.strip()
    record(
        ctx.db,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
        action="template.update",
        entity="message_template",
        key=key,
    )
    return _out(template)
