import uuid
from datetime import UTC, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import Conflict, DomainError, NotFound
from app.modules.catalog.models import VehicleType
from app.modules.customers import repository as repo
from app.modules.customers import rules
from app.modules.customers.models import Customer, Vehicle
from app.modules.customers.schemas import (
    CustomerDetail,
    CustomerIn,
    CustomerListItem,
    CustomerOut,
    CustomerStats,
    OrderSummary,
    SpendingItem,
    SpendingOut,
    Suggestion,
    VehicleCard,
    VehicleIn,
    VehicleOut,
    VehicleUpdate,
)
from app.modules.messaging.rules import format_brl
from app.modules.recurring import repository as recurring_repo
from app.modules.recurring import service as recurring
from app.modules.service_orders.models import PaymentMethod


def _stats(
    row: tuple[int, int, datetime | None, int] | None, club_spent: int = 0, overdue: int = 0
) -> CustomerStats:
    washes, spent, last, receivable = row or (0, 0, None, 0)
    return CustomerStats(
        washes=washes,
        total_spent_cents=spent + club_spent,
        last_visit=last,
        receivable_cents=receivable,
        overdue_cents=overdue,
    )


def _vehicle_label(v: Vehicle) -> str:
    return f"{v.plate_display or v.provisional_label} · {v.model}"


def apply_customer(customer: Customer, data: CustomerIn) -> None:
    customer.name = rules.normalize_name(data.name)
    customer.whatsapp = rules.normalize_whatsapp(data.whatsapp)
    customer.email = (data.email or "").lower()
    customer.cpf = _cpf(data)
    customer.birth_date = data.birth_date
    customer.accepts_marketing = data.accepts_marketing
    customer.gender = data.gender
    customer.is_walk_in = False  # quem era avulso e informou os dados vira cliente


def check_editable(customer: Customer) -> None:
    if customer.is_deleted_bucket:
        raise DomainError(
            "deleted_bucket", "Este registro guarda o histórico dos clientes excluídos."
        )


def _cpf(data: CustomerIn) -> str:
    return rules.normalize_cpf(data.cpf) if data.cpf else ""


def known_customer(db: Session, data: CustomerIn) -> Customer | None:
    """Quem já está cadastrado: pelo CPF ou, se um dos lados não tem CPF, por nome e WhatsApp."""
    cpf = _cpf(data)
    if cpf and (found := repo.customer_by_cpf(db, cpf)) is not None:
        return found
    same = repo.customer_by_contact(
        db, rules.normalize_name(data.name), rules.normalize_whatsapp(data.whatsapp)
    )
    return None if same is not None and cpf and same.cpf else same


def _fill_missing(customer: Customer, data: CustomerIn) -> None:
    """Completa só o que a ficha ainda não tinha; o que já estava lá não muda."""
    customer.email = customer.email or (data.email or "").lower()
    customer.cpf = customer.cpf or _cpf(data)
    customer.birth_date = customer.birth_date or data.birth_date


def find_or_create_customer(db: Session, data: CustomerIn) -> tuple[Customer, bool]:
    """Cliente que já tem outro carro aqui: o carro novo vai para a mesma ficha.
    Devolve o cliente e se ele é novo."""
    known = known_customer(db, data)
    if known is None:
        return create_customer(db, data), True
    _fill_missing(known, data)
    return known, False


def register_customer(db: Session, data: CustomerIn) -> Customer:
    """Cadastro avulso: o mesmo cliente não fica em duas fichas."""
    known = known_customer(db, data)
    if known is not None:
        if data.cpf and known.cpf:
            raise Conflict("cpf_exists", "Já existe um cliente com este CPF. Busque pelo nome.")
        raise Conflict("customer_exists", "Este cliente já está cadastrado. Busque pelo nome.")
    return create_customer(db, data)


def create_customer(db: Session, data: CustomerIn) -> Customer:
    customer = Customer()
    apply_customer(customer, data)
    db.add(customer)
    db.flush()
    return customer


def create_walk_in(db: Session) -> Customer:
    """Lavagem única: o carro entra sem os dados da pessoa."""
    customer = Customer(
        name=rules.WALK_IN_NAME,
        whatsapp="",
        email="",
        cpf="",
        birth_date=rules.WALK_IN_BIRTH,
        accepts_marketing=False,
        is_walk_in=True,
    )
    db.add(customer)
    db.flush()
    return customer


def is_walk_in(db: Session, customer_id: uuid.UUID) -> bool:
    customer = db.get(Customer, customer_id)
    return customer is not None and customer.is_walk_in


def identify_walk_in(db: Session, vehicle: Vehicle, data: CustomerIn) -> tuple[Customer, bool]:
    """O carro avulso voltou e o cliente informou os dados. Devolve o dono e se é cliente novo.

    Cliente já cadastrado: o carro passa para esse cliente. Senão, o próprio registro avulso
    recebe os dados e as lavagens anteriores continuam nele."""
    known = known_customer(db, data)
    if known is not None:
        _fill_missing(known, data)
        vehicle.customer_id = known.id
        db.flush()
        return known, False
    owner = db.get(Customer, vehicle.customer_id)
    assert owner is not None
    apply_customer(owner, data)
    db.flush()
    return owner, True


def _check_type(db: Session, vehicle_type_id: uuid.UUID) -> None:
    vtype = db.get(VehicleType, vehicle_type_id)
    if vtype is None or not vtype.active:
        raise DomainError("invalid_vehicle_type", "Tipo de veículo inválido.")


def create_vehicle(db: Session, customer_id: uuid.UUID, data: VehicleIn) -> Vehicle:
    owner = db.get(Customer, customer_id)
    if owner is not None:
        check_editable(owner)
    _check_type(db, data.vehicle_type_id)
    vehicle = Vehicle(
        customer_id=customer_id,
        model=data.model.strip(),
        color=data.color.strip(),
        vehicle_type_id=data.vehicle_type_id,
    )
    if data.no_plate:
        vehicle.provisional_label = f"Sem placa · {data.model.strip()} {data.color.strip()}"[:60]
    else:
        assert data.plate is not None
        key = rules.plate_key(data.plate)
        existing = repo.vehicle_by_key(db, key)
        if existing is not None:
            # Carro que só veio como avulso: passa para o cliente que está sendo cadastrado.
            if is_walk_in(db, existing.customer_id) and not (owner and owner.is_walk_in):
                existing.customer_id = customer_id
                existing.model = vehicle.model
                existing.color = vehicle.color
                existing.vehicle_type_id = vehicle.vehicle_type_id
                db.flush()
                return existing
            raise Conflict("plate_exists", "Este carro já está cadastrado. Busque pela placa.")
        vehicle.plate_key = key
        vehicle.plate_display = rules.plate_display(data.plate)
    db.add(vehicle)
    try:
        with db.begin_nested():
            db.flush()
    except IntegrityError as exc:
        raise Conflict("plate_exists", "Este carro já está cadastrado. Busque pela placa.") from exc
    return vehicle


def update_vehicle(db: Session, vehicle_id: uuid.UUID, data: VehicleUpdate) -> Vehicle:
    vehicle = db.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise NotFound("Veículo")
    _check_type(db, data.vehicle_type_id)
    if data.plate:
        key = rules.plate_key(data.plate)
        other = repo.vehicle_by_key(db, key)
        if other is not None and other.id != vehicle.id:
            raise Conflict("plate_exists", "Já existe outro carro com esta placa.")
        vehicle.plate_key = key
        vehicle.plate_display = rules.plate_display(data.plate)
        vehicle.provisional_label = None  # carro zero km recebeu a placa
    vehicle.model = data.model.strip()
    vehicle.color = data.color.strip()
    vehicle.vehicle_type_id = data.vehicle_type_id
    if data.customer_id and data.customer_id != vehicle.customer_id:
        if db.get(Customer, data.customer_id) is None:
            raise NotFound("Cliente")
        vehicle.customer_id = data.customer_id  # OS antigas guardam o dono da época
    return vehicle


def lookup(db: Session, partial: str) -> list[VehicleCard]:
    if len(rules.clean_plate(partial)) < 3:
        return []
    vehicles = repo.vehicles_by_plate_prefix(db, rules.plate_search_prefixes(partial))
    return [card(db, v) for v in vehicles]


def card(db: Session, vehicle: Vehicle) -> VehicleCard:
    customer = db.get(Customer, vehicle.customer_id)
    assert customer is not None
    stats = _stats(repo.stats_for(db, [customer.id]).get(customer.id))
    open_order = repo.open_order_for_vehicle(db, vehicle.id)
    suggestions = rules.service_suggestions(
        repo.last_use_per_service(db, customer.id),
        datetime.now(UTC),
        get_settings().suggestion_days,
    )
    return VehicleCard(
        vehicle=VehicleOut.model_validate(vehicle),
        customer_id=customer.id,
        customer_name=customer.name,
        walk_in=customer.is_walk_in,
        whatsapp_end=customer.whatsapp[-4:],
        last_visit=stats.last_visit,
        washes=stats.washes,
        open_order_number=open_order.number if open_order else None,
        suggestions=[
            Suggestion(service_id=s, service_name=n, days_since=d) for s, n, d in suggestions
        ],
    )


def list_customers(
    db: Session, tenant_id: uuid.UUID, q: str | None, limit: int, offset: int
) -> list[CustomerListItem]:
    customers = repo.search_customers(db, q, limit, offset)
    ids = [c.id for c in customers]
    stats = repo.stats_for(db, ids)
    spent = recurring_repo.club_spent(db, ids)
    club = recurring.club_summary(db, tenant_id, set(ids))
    vehicles: dict[uuid.UUID, list[str]] = {}
    for v in repo.vehicles_of(db, ids):
        vehicles.setdefault(v.customer_id, []).append(_vehicle_label(v))
    return [
        CustomerListItem(
            id=c.id,
            name=c.name,
            whatsapp=c.whatsapp,
            vehicles=vehicles.get(c.id, []),
            stats=_stats(stats.get(c.id), spent.get(c.id, 0), club.get(c.id).overdue_cents),
            created_at=c.created_at,
            accepts_marketing=c.accepts_marketing,
            gender=c.gender,
            club=club.get(c.id),
        )
        for c in customers
    ]


def customer_stats(db: Session, tenant_id: uuid.UUID, customer_id: uuid.UUID) -> CustomerStats:
    club = recurring.club_summary(db, tenant_id, {customer_id}).get(customer_id)
    return _stats(
        repo.stats_for(db, [customer_id]).get(customer_id),
        recurring_repo.club_spent(db, [customer_id]).get(customer_id, 0),
        club.overdue_cents,
    )


def detail(db: Session, tenant_id: uuid.UUID, customer_id: uuid.UUID) -> CustomerDetail:
    customer = db.get(Customer, customer_id)
    if customer is None:
        raise NotFound("Cliente")
    return CustomerDetail(
        customer=CustomerOut.model_validate(customer),
        vehicles=[VehicleOut.model_validate(v) for v in repo.vehicles_of(db, [customer.id])],
        stats=customer_stats(db, tenant_id, customer.id),
        orders=[
            OrderSummary(
                id=o.id,
                number=o.number,
                created_at=o.created_at,
                plate=o.plate,
                vehicle_model=o.vehicle_model,
                total_cents=o.total_cents,
                status=o.status.value,
                payment_status=o.payment_status.value,
            )
            for o in repo.orders_of(db, customer.id)
        ],
    )


def update_customer(db: Session, customer_id: uuid.UUID, data: CustomerIn) -> Customer:
    customer = db.get(Customer, customer_id)
    if customer is None:
        raise NotFound("Cliente")
    check_editable(customer)
    cpf = _cpf(data)
    if cpf and cpf != customer.cpf and repo.customer_by_cpf(db, cpf) is not None:
        raise Conflict("cpf_exists", "Já existe um cliente com este CPF. Busque pelo nome.")
    apply_customer(customer, data)
    return customer


_COVERED = {
    PaymentMethod.SUBSCRIPTION: "Usou a assinatura",
    PaymentMethod.PACKAGE: "Usou o pacote",
    PaymentMethod.LOYALTY: "Lavagem grátis da fidelidade",
}


def spending(db: Session, customer_id: uuid.UUID) -> SpendingOut:
    """Lavagens pagas, mensalidades e pacotes. A lavagem coberta aparece com valor zero:
    o dinheiro entrou na mensalidade ou na compra do pacote."""
    if db.get(Customer, customer_id) is None:
        raise NotFound("Cliente")
    orders = repo.paid_orders_of(db, customer_id)
    names = repo.item_names(db, [o.id for o, _ in orders])
    items: list[SpendingItem] = []
    for order, payment in orders:
        notes = [", ".join(names.get(order.id, []))]
        if payment and payment.method in _COVERED:
            notes.append(_COVERED[payment.method])
        if order.discount_cents:
            notes.append(f"{order.discount_by or 'Desconto'}: -{format_brl(order.discount_cents)}")
        items.append(
            SpendingItem(
                when=order.created_at,
                kind="wash",
                title=f"Lavagem · {order.vehicle_model}",
                detail=" · ".join(n for n in notes if n) or None,
                amount_cents=payment.amount_cents if payment else order.total_cents,
                order_id=order.id,
            )
        )
    for charge, plan_name in recurring_repo.paid_charges_of(db, customer_id):
        assert charge.paid_at is not None
        items.append(
            SpendingItem(
                when=charge.paid_at,
                kind="subscription",
                title=f"Mensalidade · {plan_name}",
                detail=f"Vencimento {charge.due_date.strftime('%d/%m/%Y')}",
                amount_cents=charge.amount_cents,
            )
        )
    for pkg in recurring_repo.packages_of(db, customer_id):
        items.append(
            SpendingItem(
                when=pkg.created_at,
                kind="package",
                title=f"Pacote · {pkg.name}",
                detail=f"{pkg.quantity} lavagens",
                amount_cents=pkg.price_cents,
            )
        )
    items.sort(key=lambda i: i.when, reverse=True)

    def total(kind: str) -> int:
        return sum(i.amount_cents for i in items if i.kind == kind)

    return SpendingOut(
        total_cents=sum(i.amount_cents for i in items),
        washes_cents=total("wash"),
        subscriptions_cents=total("subscription"),
        packages_cents=total("package"),
        items=items,
    )
