"""Agendamento: regras do dono, agenda do lava-rápido e a página pública do cliente."""

import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query, Response

from app.core.errors import DomainError, NotFound
from app.core.schemas import Ok
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import OPERATION_ROLES, Role
from app.modules.catalog import repository as catalog
from app.modules.customer_portal.deps import ShopCtx, bad_token, count_booking, public_shop
from app.modules.messaging.rules import APPT_CONFIRMED, APPT_REMINDER
from app.modules.scheduling import repository as repo
from app.modules.scheduling import service
from app.modules.scheduling.models import Appointment
from app.modules.scheduling.rules import AppointmentStatus
from app.modules.scheduling.schemas import (
    AppointmentIn,
    AppointmentOut,
    BookedOut,
    ClosedDayIn,
    ClosedDayOut,
    DayHoursIO,
    MessageActionOut,
    PendingOut,
    PublicAppointmentIn,
    PublicAppointmentOut,
    PublicService,
    PublicShopOut,
    PublicVehicleType,
    RejectIn,
    SchedulingConfigIn,
    SchedulingConfigOut,
    SlotsOut,
)
from app.modules.service_orders.schemas import ActorIn
from app.modules.service_orders.service import actor_name
from app.modules.tenants.models import Tenant

router = APIRouter(tags=["scheduling"])
op = require(*OPERATION_ROLES)
owner = require(Role.OWNER)

_PRIVATE = {"X-Robots-Tag": "noindex, nofollow", "Cache-Control": "private, no-store"}


def _tenant(ctx: Ctx) -> Tenant:
    tenant = ctx.db.get(Tenant, ctx.tenant_id)
    assert tenant is not None
    return tenant


def _one(ctx: Ctx, appt: Appointment) -> AppointmentOut:
    return service.to_out(ctx.db, [appt])[0]


# ---- Regras do dono --------------------------------------------------------------------


@router.get("/api/scheduling/config", response_model=SchedulingConfigOut)
def get_config(ctx: Ctx = Depends(require(Role.OWNER, Role.ATTENDANT))) -> SchedulingConfigOut:
    return service.config(ctx.db, _tenant(ctx), ctx.base_url)


@router.put("/api/scheduling/config", response_model=SchedulingConfigOut)
def put_config(body: SchedulingConfigIn, ctx: Ctx = Depends(owner)) -> SchedulingConfigOut:
    service.update_config(ctx.db, body, ctx.me.name, ctx.me.user_id)
    return service.config(ctx.db, _tenant(ctx), ctx.base_url)


@router.post("/api/scheduling/closed-days", response_model=ClosedDayOut, status_code=201)
def add_closed_day(body: ClosedDayIn, ctx: Ctx = Depends(owner)) -> ClosedDayOut:
    return ClosedDayOut.model_validate(service.add_closed_day(ctx.db, body))


@router.delete("/api/scheduling/closed-days/{closed_id}", response_model=Ok)
def remove_closed_day(closed_id: uuid.UUID, ctx: Ctx = Depends(owner)) -> Ok:
    service.remove_closed_day(ctx.db, closed_id)
    return Ok()


# ---- Agenda do lava-rápido -------------------------------------------------------------


@router.get("/api/appointments", response_model=list[AppointmentOut])
def list_appointments(
    day: date | None = None,
    days: int = Query(default=1, ge=1, le=31),
    status: list[AppointmentStatus] | None = Query(default=None),
    ctx: Ctx = Depends(op),
) -> list[AppointmentOut]:
    tenant = _tenant(ctx)
    start = end = None
    if day is not None:
        start, _ = service.day_bounds(tenant, day)
        _, end = service.day_bounds(tenant, day.fromordinal(day.toordinal() + days - 1))
    return service.to_out(ctx.db, repo.search(ctx.db, start, end, status))


@router.get("/api/appointments/pending", response_model=PendingOut)
def pending(ctx: Ctx = Depends(op)) -> PendingOut:
    """Pedidos esperando resposta e os agendamentos de hoje (Início do tablet)."""
    tenant = _tenant(ctx)
    start, end = service.day_bounds(tenant, service.today(tenant))
    requested = repo.search(ctx.db, None, None, [AppointmentStatus.REQUESTED])
    today = repo.search(ctx.db, start, end, [AppointmentStatus.CONFIRMED])
    return PendingOut(
        requested=len(requested),
        pending=service.to_out(ctx.db, requested),
        today=service.to_out(ctx.db, today),
    )


@router.get("/api/appointments/slots", response_model=SlotsOut)
def staff_slots(
    day: date,
    vehicle_type_id: uuid.UUID | None = None,
    service_ids: list[uuid.UUID] = Query(default=[]),
    ctx: Ctx = Depends(op),
) -> SlotsOut:
    """Horários livres para o atendente (sem a antecedência mínima do cliente). Sem serviço
    escolhido usa a duração de um horário; o agendamento confere de novo com os serviços."""
    return service.available_slots(
        ctx.db, _tenant(ctx), day, vehicle_type_id, service_ids, online=False
    )


@router.post("/api/appointments", response_model=AppointmentOut, status_code=201)
def create_appointment(body: AppointmentIn, ctx: Ctx = Depends(op)) -> AppointmentOut:
    appt = service.book(
        ctx.db,
        _tenant(ctx),
        body,
        email=str(body.email) if body.email else None,
        plate=body.plate,
        online=False,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
    )
    return _one(ctx, appt)


@router.get("/api/appointments/{appointment_id}", response_model=AppointmentOut)
def get_appointment(appointment_id: uuid.UUID, ctx: Ctx = Depends(op)) -> AppointmentOut:
    return _one(ctx, service.get(ctx.db, appointment_id))


@router.post("/api/appointments/{appointment_id}/confirm", response_model=MessageActionOut)
def confirm(appointment_id: uuid.UUID, body: ActorIn, ctx: Ctx = Depends(op)) -> MessageActionOut:
    """Aceitar: o WhatsApp abre com a confirmação pronta para o cliente."""
    actor = actor_name(ctx, body.acting_employee_id)
    appt, text, url = service.confirm(ctx.db, _tenant(ctx), appointment_id, actor, ctx.base_url)
    return MessageActionOut(appointment=_one(ctx, appt), message=text, whatsapp_url=url)


@router.post("/api/appointments/{appointment_id}/reject", response_model=MessageActionOut)
def reject(appointment_id: uuid.UUID, body: RejectIn, ctx: Ctx = Depends(op)) -> MessageActionOut:
    """Recusar, com sugestão de outro horário: o WhatsApp abre com a mensagem pronta."""
    appt, text, url = service.reject(
        ctx.db,
        _tenant(ctx),
        appointment_id,
        ctx.me.name,
        ctx.base_url,
        body.reason,
        body.suggestion,
    )
    return MessageActionOut(appointment=_one(ctx, appt), message=text, whatsapp_url=url)


@router.get("/api/appointments/{appointment_id}/message", response_model=MessageActionOut)
def appointment_message(
    appointment_id: uuid.UUID,
    kind: str = Query(pattern="^(confirmed|reminder)$"),
    ctx: Ctx = Depends(op),
) -> MessageActionOut:
    """Reabrir a confirmação ou enviar o lembrete pelo WhatsApp."""
    appt = service.get(ctx.db, appointment_id)
    if appt.status != AppointmentStatus.CONFIRMED:
        raise DomainError("invalid_transition", "Este agendamento não está confirmado.")
    key = APPT_CONFIRMED if kind == "confirmed" else APPT_REMINDER
    text, url = service.message(ctx.db, _tenant(ctx), appt, key, ctx.base_url)
    return MessageActionOut(appointment=_one(ctx, appt), message=text, whatsapp_url=url)


@router.post("/api/appointments/{appointment_id}/no-show", response_model=AppointmentOut)
def no_show(appointment_id: uuid.UUID, body: ActorIn, ctx: Ctx = Depends(op)) -> AppointmentOut:
    actor = actor_name(ctx, body.acting_employee_id)
    return _one(ctx, service.no_show(ctx.db, appointment_id, actor, ctx.me.user_id))


@router.post("/api/appointments/{appointment_id}/cancel", response_model=AppointmentOut)
def cancel(appointment_id: uuid.UUID, body: ActorIn, ctx: Ctx = Depends(op)) -> AppointmentOut:
    actor = actor_name(ctx, body.acting_employee_id)
    return _one(ctx, service.cancel_by_staff(ctx.db, appointment_id, actor, ctx.me.user_id))


# ---- Página pública do lava-rápido -----------------------------------------------------


@router.get("/api/public/{slug}", response_model=PublicShopOut)
def public_page(response: Response, p: ShopCtx = Depends(public_shop)) -> PublicShopOut:
    response.headers["Cache-Control"] = "public, max-age=60"
    prices = catalog.prices_by_service(p.db)
    return PublicShopOut(
        name=p.tenant.name,
        slug=p.tenant.slug,
        address=p.tenant.address,
        whatsapp=p.tenant.whatsapp,
        online_enabled=service.settings_of(p.db).online_enabled,
        hours=[DayHoursIO.model_validate(h) for h in repo.hours(p.db)],
        vehicle_types=[
            PublicVehicleType(id=v.id, name=v.name) for v in catalog.active_vehicle_types(p.db)
        ],
        services=[
            PublicService(
                id=s.id,
                name=s.name,
                description=s.description,
                minutes=s.estimated_minutes,
                prices={str(k): v for k, v in prices.get(s.id, {}).items()},
            )
            for s in catalog.active_services(p.db)
            if prices.get(s.id)
        ],
    )


@router.get("/api/public/{slug}/slots", response_model=SlotsOut)
def public_slots(
    day: date,
    vehicle_type_id: uuid.UUID | None = None,
    service_ids: list[uuid.UUID] = Query(default=[]),
    p: ShopCtx = Depends(public_shop),
) -> SlotsOut:
    """Horários livres. Sem serviço escolhido (o cliente escolhe o dia e a hora primeiro),
    usa a duração de um horário; o pedido confere de novo com os serviços."""
    if not service.settings_of(p.db).online_enabled:
        return SlotsOut(day=day, duration_minutes=0, slots=[])
    return service.available_slots(p.db, p.tenant, day, vehicle_type_id, service_ids, online=True)


@router.post("/api/public/{slug}/appointments", response_model=BookedOut, status_code=201)
def public_book(
    body: PublicAppointmentIn, response: Response, p: ShopCtx = Depends(public_shop)
) -> BookedOut:
    response.headers.update(_PRIVATE)
    count_booking(p.ip)
    appt = service.book(
        p.db,
        p.tenant,
        body,
        email=str(body.email) if body.email else None,
        plate=body.plate,
        online=True,
        actor="Cliente (página de agendamento)",
    )
    return BookedOut(
        token=service.token_of(appt), appointment=service.public_view(p.db, p.tenant, appt)
    )


def _public_appointment(p: ShopCtx, token: str) -> Appointment:
    appt = service.by_token(p.db, token)
    if appt is None:
        bad_token(p.ip)
        raise NotFound("Agendamento")
    return appt


@router.get("/api/public/{slug}/appointments/{token}", response_model=PublicAppointmentOut)
def public_appointment(
    token: str, response: Response, p: ShopCtx = Depends(public_shop)
) -> PublicAppointmentOut:
    response.headers.update(_PRIVATE)
    return service.public_view(p.db, p.tenant, _public_appointment(p, token))


@router.post("/api/public/{slug}/appointments/{token}/cancel", response_model=PublicAppointmentOut)
def public_cancel(token: str, p: ShopCtx = Depends(public_shop)) -> PublicAppointmentOut:
    appt = service.cancel_by_customer(p.db, p.tenant, _public_appointment(p, token))
    return service.public_view(p.db, p.tenant, appt)
