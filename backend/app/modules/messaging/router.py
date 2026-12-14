from fastapi import APIRouter, Depends
from pydantic import Field
from sqlalchemy import select

from app.core.audit import record
from app.core.errors import NotFound
from app.core.schemas import Schema
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import STAFF_ROLES, Role
from app.modules.messaging.models import MessageTemplate
from app.modules.messaging.rules import (
    CLUB_FIELDS,
    DEFAULT_TEMPLATES,
    FIELD_LABELS,
    PLACEHOLDERS,
    SERVICE_KEYS,
    TEMPLATE_LABELS,
)

router = APIRouter(prefix="/api/message-templates", tags=["messaging"])


class TemplateField(Schema):
    """Campo que a equipe toca para pôr na mensagem (vira o dado do cliente)."""

    key: str
    label: str


class TemplateOut(Schema):
    key: str
    label: str
    body: str
    default_body: str
    placeholders: list[str]
    fields: list[TemplateField]
    service: bool  # cobrança ou lembrete de uso: vai também para quem não aceitou promoções


def _fields(keys: list[str]) -> list[TemplateField]:
    return [TemplateField(key=k, label=FIELD_LABELS.get(k, k)) for k in keys]


class TemplateIn(Schema):
    body: str = Field(min_length=5, max_length=1000)


def _out(key: str, body: str) -> TemplateOut:
    return TemplateOut(
        key=key,
        label=TEMPLATE_LABELS.get(key, key),
        body=body,
        default_body=DEFAULT_TEMPLATES.get(key, ""),
        placeholders=PLACEHOLDERS.get(key, []),
        fields=_fields(PLACEHOLDERS.get(key, [])),
        service=key in SERVICE_KEYS,
    )


@router.get("", response_model=list[TemplateOut])
def list_templates(ctx: Ctx = Depends(require(*STAFF_ROLES))) -> list[TemplateOut]:
    """Todas as mensagens do sistema; as que o dono nunca mudou aparecem com o texto padrão."""
    saved = {t.key: t.body for t in ctx.db.scalars(select(MessageTemplate))}
    return [_out(key, saved.get(key, default)) for key, default in DEFAULT_TEMPLATES.items()]


@router.get("/club-fields", response_model=list[TemplateField])
def club_fields(ctx: Ctx = Depends(require(*STAFF_ROLES))) -> list[TemplateField]:
    """Campos das mensagens do clube e das campanhas."""
    return _fields(CLUB_FIELDS)


@router.put("/{key}", response_model=TemplateOut)
def update_template(
    key: str, body: TemplateIn, ctx: Ctx = Depends(require(Role.OWNER))
) -> TemplateOut:
    if key not in DEFAULT_TEMPLATES:
        raise NotFound("Mensagem")
    template = ctx.db.scalar(select(MessageTemplate).where(MessageTemplate.key == key))
    if template is None:
        template = MessageTemplate(key=key, body="")
        ctx.db.add(template)
    template.body = body.body.strip()
    record(
        ctx.db,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
        action="template.update",
        entity="message_template",
        key=key,
    )
    return _out(key, template.body)
