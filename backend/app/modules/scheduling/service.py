"""Casos de uso do agendamento: regras do dono, horários livres, pedido, aceite e avisos."""

import uuid
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.core.audit import record
from app.core.config import get_settings
from app.core.errors import DomainError, NotFound
from app.modules.auth.models import OPERATION_ROLES
from app.modules.catalog import repository as catalog
from app.modules.customer_portal.rules import looks_like_token, token_hash
from app.modules.customers import repository as customers_repo
from app.modules.customers import rules as customer_rules
from app.modules.messaging import service as messaging
from app.modules.messaging.rules import (
    APPT_CONFIRMED,
    APPT_REJECTED,
    APPT_REMINDER,
    whatsapp_link,
)
from app.modules.notifications import service as notifications
from app.modules.recurring import service as recurring
from app.modules.scheduling import repository as repo
from app.modules.scheduling import rules
from app.modules.scheduling.models import (
    Appointment,
    AppointmentItem,
    BusinessHours,
    ClosedDay,
    SchedulingSettings,
)
from app.modules.scheduling.rules import AppointmentStatus, DayHours, Week
from app.modules.scheduling.schemas import (
    AppointmentItemOut,
    AppointmentOut,
    ClosedDayIn,
    ClosedDayOut,
    DayHoursIO,
    PublicAppointmentOut,
    SchedulingConfigIn,
    SchedulingConfigOut,
    SettingsIO,
    SlotsOut,
    _BookingBase,
)
from app.modules.tenants.models import Tenant

EXPIRE_MINUTES = 60  # pedido sem resposta expira após 1 hora de funcionamento
REMINDER_FROM = time(10, 0)  # lembrete da véspera sai a partir das 10h


def _now() -> datetime:
    return datetime.now(UTC)


def tz_of(tenant: Tenant) -> ZoneInfo:
    return ZoneInfo(tenant.timezone)


# ---- Regras do dono --------------------------------------------------------------------


def settings_of(db: Session) -> SchedulingSettings:
    row = repo.settings(db)
    if row is None:
        row = SchedulingSettings(
            online_enabled=False,
            cars_per_slot=1,
            slot_minutes=30,
            min_notice_hours=2,
            cancel_hours=2,
        )
        db.add(row)
        db.flush()
    return row


def week_of(db: Session) -> Week:
    return {
        h.weekday: DayHours(h.opens, h.closes, h.break_start, h.break_end) for h in repo.hours(db)
    }


def closed_set(db: Session, start: date, end: date) -> set[date]:
    return {c.day for c in repo.closed_days(db, start, end)}


def config(db: Session, tenant: Tenant, base: str) -> SchedulingConfigOut:
    today = datetime.now(tz_of(tenant)).date()
    return SchedulingConfigOut(
        settings=SettingsIO.model_validate(settings_of(db)),
        hours=[DayHoursIO.model_validate(h) for h in repo.hours(db)],
        closed_days=[ClosedDayOut.model_validate(c) for c in repo.closed_days(db, today)],
        public_url=rules.shop_url(base, tenant.slug),
    )


def update_config(db: Session, data: SchedulingConfigIn, actor: str, user_id: uuid.UUID) -> None:
    seen: set[int] = set()
    for h in data.hours:
        if h.weekday in seen:
            raise DomainError("invalid_hours", "Cada dia da semana aparece uma vez só.")
        seen.add(h.weekday)
        rules.check_hours(DayHours(h.opens, h.closes, h.break_start, h.break_end))
    row = settings_of(db)
    for k, v in data.settings.model_dump().items():
        setattr(row, k, v)
    db.execute(delete(BusinessHours))
    for h in data.hours:
        db.add(BusinessHours(**h.model_dump()))
    record(
        db,
        actor=actor,
        user_id=user_id,
        action="scheduling.update",
        entity="scheduling_settings",
        **data.settings.model_dump(),
    )
    db.flush()


def add_closed_day(db: Session, data: ClosedDayIn) -> ClosedDay:
    existing = repo.closed_day(db, data.day)
    if existing is not None:
        existing.reason = data.reason
        return existing
    row = ClosedDay(day=data.day, reason=data.reason)
    db.add(row)
    db.flush()
    return row


def remove_closed_day(db: Session, closed_id: uuid.UUID) -> None:
    row = db.get(ClosedDay, closed_id)
    if row is None:
        raise NotFound("Dia fechado")
    db.delete(row)
    db.flush()


# ---- Horários livres -------------------------------------------------------------------


def _build_items(
    db: Session, vehicle_type_id: uuid.UUID, service_ids: list[uuid.UUID]
) -> list[AppointmentItem]:
    vtype = catalog.get_vehicle_type(db, vehicle_type_id)
    if vtype is None or not vtype.active:
        raise DomainError("invalid_vehicle_type", "Escolha o tipo do veículo.")
    items: list[AppointmentItem] = []
    for service_id in dict.fromkeys(service_ids):
        service = catalog.get_service(db, service_id)
        if service is None or not service.active or service.is_fee:
            raise DomainError("invalid_service", "Serviço indisponível.")
        price = catalog.price_of(db, service_id, vehicle_type_id)
        if price is None:
            raise DomainError(
                "service_not_offered", f"{service.name} não é oferecido para este veículo."
            )
        items.append(
            AppointmentItem(
                service_id=service.id,
                description=service.name,
                price_cents=price,
                minutes=service.estimated_minutes,
            )
        )
    return items


def _earliest(db: Session, tenant: Tenant, s: SchedulingSettings, now: datetime) -> datetime:
    """O cliente só vê horários a partir de N horas de funcionamento depois do pedido."""
    tz = tz_of(tenant)
    today = now.astimezone(tz).date()
    return rules.add_business_minutes(
        now,
        s.min_notice_hours * 60,
        week_of(db),
        closed_set(db, today, today + timedelta(days=rules.MAX_SEARCH_DAYS)),
        tz,
    )


def _valid_starts(
    db: Session, tenant: Tenant, s: SchedulingSettings, day: date, duration: int
) -> list[datetime]:
    return rules.slot_starts(
        day, week_of(db), closed_set(db, day, day), tz_of(tenant), s.slot_minutes, duration
    )


def available_slots(
    db: Session,
    tenant: Tenant,
    day: date,
    vehicle_type_id: uuid.UUID | None,
    service_ids: list[uuid.UUID],
    *,
    online: bool,
    now: datetime | None = None,
) -> SlotsOut:
    now = now or _now()
    s = settings_of(db)
    if vehicle_type_id is None or not service_ids:
        duration = s.slot_minutes
    else:
        items = _build_items(db, vehicle_type_id, service_ids)
        duration = rules.duration_of([i.minutes for i in items], s.slot_minutes)
    candidates = _valid_starts(db, tenant, s, day, duration)
    if not candidates:
        return SlotsOut(day=day, duration_minutes=duration, slots=[])
    taken = repo.holding_between(db, candidates[0], candidates[-1] + timedelta(minutes=duration))
    earliest = _earliest(db, tenant, s, now) if online else now
    slots = rules.free_slots(candidates, duration, taken, s.cars_per_slot, earliest)
    return SlotsOut(day=day, duration_minutes=duration, slots=slots)


# ---- Pedido ----------------------------------------------------------------------------


def token_of(appointment: Appointment) -> str:
    return rules.appointment_token(get_settings().secret_key, appointment.id)


def book(
    db: Session,
    tenant: Tenant,
    data: _BookingBase,
    *,
    email: str | None,
    plate: str | None,
    online: bool,
    actor: str,
    user_id: uuid.UUID | None = None,
    now: datetime | None = None,
) -> Appointment:
    """Cria o agendamento. Pelo cliente: pedido que segura a vaga até o aceite.
    Pelo atendente: já confirmado."""
    now = now or _now()
    existing = repo.by_key(db, data.idempotency_key)
    if existing is not None:
        return existing  # toque duplo ou reenvio
    s = settings_of(db)
    if online and not s.online_enabled:
        raise DomainError(
            "scheduling_off", "O agendamento online está desligado. Chame no WhatsApp."
        )
    whatsapp = customer_rules.normalize_whatsapp(data.whatsapp)
    plate_display: str | None = None
    vehicle = None
    if plate and plate.strip():
        key = customer_rules.plate_key(plate)
        plate_display = customer_rules.plate_display(plate)
        vehicle = customers_repo.vehicle_by_key(db, key)
    items = _build_items(db, data.vehicle_type_id, data.service_ids)
    duration = rules.duration_of([i.minutes for i in items], s.slot_minutes)
    tz = tz_of(tenant)
    starts = data.starts_at.astimezone(tz)
    ends = starts + timedelta(minutes=duration)

    repo.lock_agenda(db, tenant.id)
    rules.check_bookable(starts, _valid_starts(db, tenant, s, starts.date(), duration))
    if online and starts < _earliest(db, tenant, s, now):
        raise DomainError("too_soon", "Este horário está muito próximo. Escolha outro.")
    rules.check_slot_free(
        rules.has_capacity(starts, ends, repo.holding_between(db, starts, ends), s.cars_per_slot)
    )

    expires_at: datetime | None = None
    if online:
        today = now.astimezone(tz).date()
        expires_at = rules.add_business_minutes(
            now,
            EXPIRE_MINUTES,
            week_of(db),
            closed_set(db, today, today + timedelta(days=rules.MAX_SEARCH_DAYS)),
            tz,
        )
        expires_at = min(expires_at, starts)

    subtotal = sum(i.price_cents for i in items)
    promo = recurring.promotion_discount(
        db,
        tenant.id,
        starts,
        subtotal,
        vehicle.customer_id if vehicle else None,
        data.vehicle_type_id,
    )
    appt = Appointment(
        id=uuid.uuid4(),
        idempotency_key=data.idempotency_key,
        source="online" if online else "staff",
        status=AppointmentStatus.REQUESTED if online else AppointmentStatus.CONFIRMED,
        starts_at=starts,
        ends_at=ends,
        expires_at=expires_at,
        customer_id=vehicle.customer_id if vehicle else None,
        vehicle_id=vehicle.id if vehicle else None,
        vehicle_type_id=data.vehicle_type_id,
        customer_name=customer_rules.normalize_name(data.name),
        whatsapp=whatsapp,
        email=email.lower() if email else None,
        plate=plate_display,
        vehicle_model=(data.vehicle_model or "").strip() or (vehicle.model if vehicle else None),
        notes=(data.notes or "").strip() or None,
        total_cents=subtotal - (promo[1] if promo else 0),
        discount_cents=promo[1] if promo else 0,
        discount_label=promo[0] if promo else None,
        created_by=actor,
        decided_by=None if online else actor,
        decided_at=None if online else now,
    )
    appt.token_hash = token_hash(token_of(appt))
    db.add(appt)
    db.flush()
    for item in items:
        item.appointment_id = appt.id
        db.add(item)
    db.flush()
    local = starts.astimezone(tz)
    if online:
        notifications.notify(
            db,
            OPERATION_ROLES,
            "Novo pedido de agendamento",
            f"{appt.customer_name} · {rules.format_day(local)} às {local:%H:%M} · "
            + ", ".join(i.description for i in items),
            "/agenda",
        )
    else:
        record(
            db,
            actor=actor,
            user_id=user_id,
            action="appointment.create",
            entity="appointment",
            entity_id=appt.id,
            starts_at=starts.isoformat(),
        )
    return appt


# ---- Respostas -------------------------------------------------------------------------


def get(db: Session, appointment_id: uuid.UUID, *, lock: bool = False) -> Appointment:
    appt = repo.get_for_update(db, appointment_id) if lock else db.get(Appointment, appointment_id)
    if appt is None:
        raise NotFound("Agendamento")
    return appt


def _values(db: Session, tenant: Tenant, appt: Appointment, base: str) -> dict[str, str | None]:
    local = appt.starts_at.astimezone(tz_of(tenant))
    items = repo.items_of(db, [appt.id])
    return {
        "nome": appt.customer_name.split()[0],
        "lava-rápido": tenant.name,
        "data": rules.format_day(local),
        "hora": f"{local:%H:%M}",
        "serviços": ", ".join(i.description for i in items),
        "link": rules.appointment_url(base, tenant.slug, token_of(appt)) if base else None,
        "agendar": rules.shop_url(base, tenant.slug) if base else None,
        "motivo": appt.reject_reason,
        "sugestão": appt.suggestion,
    }


def message(db: Session, tenant: Tenant, appt: Appointment, key: str, base: str) -> tuple[str, str]:
    return messaging.whatsapp_message(db, key, appt.whatsapp, _values(db, tenant, appt, base))


def _email(db: Session, appt: Appointment, subject: str, body: str) -> None:
    if appt.email:
        notifications.email(db, appt.email, subject, body)


def confirm(
    db: Session, tenant: Tenant, appointment_id: uuid.UUID, actor: str, base: str
) -> tuple[Appointment, str, str]:
    appt = get(db, appointment_id, lock=True)
    rules.check_can_decide(appt.status)
    appt.status = AppointmentStatus.CONFIRMED
    appt.decided_by = actor
    appt.decided_at = _now()
    appt.expires_at = None
    text, url = message(db, tenant, appt, APPT_CONFIRMED, base)
    _email(db, appt, f"Agendamento confirmado no {tenant.name}", text)
    db.flush()
    return appt, text, url


def reject(
    db: Session,
    tenant: Tenant,
    appointment_id: uuid.UUID,
    actor: str,
    base: str,
    reason: str | None,
    suggestion: str | None,
) -> tuple[Appointment, str, str]:
    appt = get(db, appointment_id, lock=True)
    rules.check_can_decide(appt.status)
    appt.status = AppointmentStatus.REJECTED
    appt.decided_by = actor
    appt.decided_at = _now()
    appt.reject_reason = (reason or "").strip() or None
    appt.suggestion = (suggestion or "").strip() or None
    text, url = message(db, tenant, appt, APPT_REJECTED, base)
    _email(db, appt, f"Sobre o seu pedido de agendamento no {tenant.name}", text)
    db.flush()
    return appt, text, url


def cancel_by_staff(
    db: Session, appointment_id: uuid.UUID, actor: str, user_id: uuid.UUID
) -> Appointment:
    appt = get(db, appointment_id, lock=True)
    if appt.status not in (AppointmentStatus.REQUESTED, AppointmentStatus.CONFIRMED):
        raise DomainError("invalid_transition", "Este agendamento não está mais ativo.")
    appt.status = AppointmentStatus.CANCELLED
    appt.cancelled_by = actor
    record(
        db,
        actor=actor,
        user_id=user_id,
        action="appointment.cancel",
        entity="appointment",
        entity_id=appt.id,
    )
    db.flush()
    return appt


def cancel_by_customer(db: Session, tenant: Tenant, appt: Appointment) -> Appointment:
    s = settings_of(db)
    rules.check_customer_can_cancel(appt.status, appt.starts_at, _now(), s.cancel_hours)
    appt.status = AppointmentStatus.CANCELLED
    appt.cancelled_by = "Cliente (página do agendamento)"
    local = appt.starts_at.astimezone(tz_of(tenant))
    notifications.notify(
        db,
        OPERATION_ROLES,
        "Cliente cancelou o agendamento",
        f"{appt.customer_name} · {rules.format_day(local)} às {local:%H:%M}",
        "/agenda",
    )
    db.flush()
    return appt


def no_show(db: Session, appointment_id: uuid.UUID, actor: str, user_id: uuid.UUID) -> Appointment:
    appt = get(db, appointment_id, lock=True)
    rules.check_can_no_show(appt.status)
    appt.status = AppointmentStatus.NO_SHOW
    record(
        db,
        actor=actor,
        user_id=user_id,
        action="appointment.no_show",
        entity="appointment",
        entity_id=appt.id,
    )
    db.flush()
    return appt


def arrive(db: Session, appointment_id: uuid.UUID, order_id: uuid.UUID, actor: str) -> None:
    """Chegou: a entrada do carro (OS) foi aberta a partir do agendamento."""
    appt = get(db, appointment_id, lock=True)
    rules.check_can_arrive(appt.status)
    if appt.status == AppointmentStatus.REQUESTED:
        appt.decided_by = actor
        appt.decided_at = _now()
    appt.status = AppointmentStatus.ARRIVED
    appt.order_id = order_id
    appt.expires_at = None
    db.flush()


# ---- Página do cliente -----------------------------------------------------------------


def by_token(db: Session, token: str) -> Appointment | None:
    if not looks_like_token(token):
        return None
    return repo.by_token_hash(db, token_hash(token))


def public_view(db: Session, tenant: Tenant, appt: Appointment) -> PublicAppointmentOut:
    s = settings_of(db)
    try:
        rules.check_customer_can_cancel(appt.status, appt.starts_at, _now(), s.cancel_hours)
        can_cancel = True
    except DomainError:
        can_cancel = False
    return PublicAppointmentOut(
        status=appt.status,
        starts_at=appt.starts_at,
        ends_at=appt.ends_at,
        expires_at=appt.expires_at,
        plate=appt.plate,
        services=[AppointmentItemOut.model_validate(i) for i in repo.items_of(db, [appt.id])],
        total_cents=appt.total_cents,
        discount_cents=appt.discount_cents,
        discount_label=appt.discount_label,
        reject_reason=appt.reject_reason,
        suggestion=appt.suggestion,
        can_cancel=can_cancel,
        cancel_hours=s.cancel_hours,
        shop_name=tenant.name,
        shop_whatsapp=tenant.whatsapp,
        shop_address=tenant.address,
    )


# ---- Listas ----------------------------------------------------------------------------


def to_out(db: Session, appts: list[Appointment]) -> list[AppointmentOut]:
    items: dict[uuid.UUID, list[AppointmentItemOut]] = {}
    for i in repo.items_of(db, [a.id for a in appts]):
        items.setdefault(i.appointment_id, []).append(AppointmentItemOut.model_validate(i))
    return [
        AppointmentOut.model_validate(
            {**{c: getattr(a, c) for c in AppointmentOut.model_fields if c != "items"}}
            | {"items": items.get(a.id, [])}
        )
        for a in appts
    ]


def day_bounds(tenant: Tenant, day: date) -> tuple[datetime, datetime]:
    start = datetime.combine(day, time.min, tzinfo=tz_of(tenant))
    return start, start + timedelta(days=1)


# ---- Worker: expiração e lembretes ------------------------------------------------------


def run_due(db: Session, tenant: Tenant, now: datetime | None = None) -> tuple[int, int]:
    """Expira pedidos sem resposta e envia os lembretes da véspera.

    Devolve (expirados, lembretes)."""
    now = now or _now()
    base = (get_settings().public_url or "").rstrip("/")
    tz = tz_of(tenant)
    expired = 0
    for appt in repo.expired_requests(db, now):
        appt.status = AppointmentStatus.EXPIRED
        expired += 1
        local = appt.starts_at.astimezone(tz)
        again = f"\nPara escolher outro horário: {rules.shop_url(base, tenant.slug)}\n"
        contact = (
            f"\nFale com a gente pelo WhatsApp: {whatsapp_link(tenant.whatsapp, '')}"
            if tenant.whatsapp
            else ""
        )
        _email(
            db,
            appt,
            f"Seu pedido de agendamento no {tenant.name}",
            f"Olá, {appt.customer_name.split()[0]}!\n\n"
            f"Não conseguimos responder a tempo o seu pedido para {rules.format_day(local)} "
            f"às {local:%H:%M}, e ele foi cancelado. Desculpe!{contact}\n"
            + (again if base else ""),
        )
        notifications.notify(
            db,
            OPERATION_ROLES,
            "Pedido de agendamento expirou",
            f"{appt.customer_name} · {rules.format_day(local)} às {local:%H:%M}",
            "/agenda",
        )
    reminded = 0
    for appt in repo.reminder_candidates(db, now, now + timedelta(days=2)):
        if not rules.reminder_due(appt.starts_at, now, tz, REMINDER_FROM):
            continue
        text, _ = message(db, tenant, appt, APPT_REMINDER, base)
        _email(db, appt, f"Lembrete: amanhã no {tenant.name}", text)
        appt.reminder_sent_at = now
        reminded += 1
    db.flush()
    return expired, reminded


def today(tenant: Tenant) -> date:
    return datetime.now(tz_of(tenant)).date()
