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
    Suggestion,
    VehicleCard,
    VehicleIn,
    VehicleOut,
    VehicleUpdate,
)


def _stats(row: tuple[int, int, datetime | None, int] | None) -> CustomerStats:
    if row is None:
        return CustomerStats(washes=0, total_spent_cents=0, last_visit=None, receivable_cents=0)
    return CustomerStats(
        washes=row[0], total_spent_cents=row[1], last_visit=row[2], receivable_cents=row[3]
    )


def _vehicle_label(v: Vehicle) -> str:
    return f"{v.plate_display or v.provisional_label} · {v.model}"


def apply_customer(customer: Customer, data: CustomerIn) -> None:
    customer.name = rules.normalize_name(data.name)
    customer.whatsapp = rules.normalize_whatsapp(data.whatsapp)
    customer.email = str(data.email).lower()
    customer.cpf = rules.normalize_cpf(data.cpf)
    customer.birth_date = data.birth_date
    customer.accepts_marketing = data.accepts_marketing
    customer.gender = data.gender


def check_editable(customer: Customer) -> None:
    if customer.is_deleted_bucket:
        raise DomainError(
            "deleted_bucket", "Este registro guarda o histórico dos clientes excluídos."
        )


def find_or_create_customer(db: Session, data: CustomerIn) -> Customer:
    """Cliente que já tem outro carro aqui: o CPF liga o carro novo ao cadastro existente."""
    existing = repo.customer_by_cpf(db, rules.normalize_cpf(data.cpf))
    return existing if existing is not None else create_customer(db, data)


def register_customer(db: Session, data: CustomerIn) -> Customer:
    """Cadastro avulso: o CPF não pode repetir (o mesmo cliente não fica em duas fichas)."""
    if repo.customer_by_cpf(db, rules.normalize_cpf(data.cpf)) is not None:
        raise Conflict("cpf_exists", "Já existe um cliente com este CPF. Busque pelo nome.")
    return create_customer(db, data)


def create_customer(db: Session, data: CustomerIn) -> Customer:
    customer = Customer()
    apply_customer(customer, data)
    db.add(customer)
    db.flush()
    return customer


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
        if repo.vehicle_by_key(db, key) is not None:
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
        whatsapp_end=customer.whatsapp[-4:],
        last_visit=stats.last_visit,
        washes=stats.washes,
        open_order_number=open_order.number if open_order else None,
        suggestions=[
            Suggestion(service_id=s, service_name=n, days_since=d) for s, n, d in suggestions
        ],
    )


def list_customers(db: Session, q: str | None, limit: int, offset: int) -> list[CustomerListItem]:
    customers = repo.search_customers(db, q, limit, offset)
    ids = [c.id for c in customers]
    stats = repo.stats_for(db, ids)
    vehicles: dict[uuid.UUID, list[str]] = {}
    for v in repo.vehicles_of(db, ids):
        vehicles.setdefault(v.customer_id, []).append(_vehicle_label(v))
    return [
        CustomerListItem(
            id=c.id,
            name=c.name,
            whatsapp=c.whatsapp,
            vehicles=vehicles.get(c.id, []),
            stats=_stats(stats.get(c.id)),
            created_at=c.created_at,
        )
        for c in customers
    ]


def detail(db: Session, customer_id: uuid.UUID) -> CustomerDetail:
    customer = db.get(Customer, customer_id)
    if customer is None:
        raise NotFound("Cliente")
    return CustomerDetail(
        customer=CustomerOut.model_validate(customer),
        vehicles=[VehicleOut.model_validate(v) for v in repo.vehicles_of(db, [customer.id])],
        stats=_stats(repo.stats_for(db, [customer.id]).get(customer.id)),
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
    apply_customer(customer, data)
    return customer
