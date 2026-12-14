import uuid

from fastapi import APIRouter, Depends, Query

from app.core.audit import record
from app.core.errors import NotFound
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import OPERATION_ROLES, STAFF_ROLES
from app.modules.customers import service
from app.modules.customers.models import Customer
from app.modules.customers.schemas import (
    CustomerDetail,
    CustomerIn,
    CustomerListItem,
    CustomerOut,
    SpendingOut,
    VehicleCard,
    VehicleIn,
    VehicleOut,
    VehicleUpdate,
)

router = APIRouter(prefix="/api", tags=["customers"])


@router.get("/vehicles/lookup", response_model=list[VehicleCard])
def lookup(
    plate: str = Query(min_length=1, max_length=10), ctx: Ctx = Depends(require(*OPERATION_ROLES))
) -> list[VehicleCard]:
    """Busca por placa enquanto o atendente digita (a partir do 3º caractere)."""
    return service.lookup(ctx.db, plate)


@router.get("/customers", response_model=list[CustomerListItem])
def list_customers(
    q: str | None = Query(default=None, max_length=80),
    limit: int = Query(default=50, le=1000),
    offset: int = Query(default=0, ge=0),
    ctx: Ctx = Depends(require(*STAFF_ROLES)),
) -> list[CustomerListItem]:
    return service.list_customers(ctx.db, ctx.tenant_id, q, limit, offset)


@router.post("/customers", response_model=CustomerOut, status_code=201)
def create_customer(body: CustomerIn, ctx: Ctx = Depends(require(*STAFF_ROLES))) -> Customer:
    """Cadastro pelo painel, sem precisar abrir uma OS. O carro entra depois, na ficha."""
    customer = service.register_customer(ctx.db, body)
    record(
        ctx.db,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
        action="customer.create",
        entity="customer",
        entity_id=customer.id,
    )
    return customer


@router.get("/customers/{customer_id}", response_model=CustomerDetail)
def get_customer(
    customer_id: uuid.UUID, ctx: Ctx = Depends(require(*STAFF_ROLES))
) -> CustomerDetail:
    return service.detail(ctx.db, ctx.tenant_id, customer_id)


@router.get("/customers/{customer_id}/spending", response_model=SpendingOut)
def customer_spending(
    customer_id: uuid.UUID, ctx: Ctx = Depends(require(*STAFF_ROLES))
) -> SpendingOut:
    """Em que o cliente gastou (abre ao tocar no gasto total)."""
    return service.spending(ctx.db, customer_id)


@router.put("/customers/{customer_id}", response_model=CustomerOut)
def update_customer(
    customer_id: uuid.UUID, body: CustomerIn, ctx: Ctx = Depends(require(*STAFF_ROLES))
) -> Customer:
    customer = service.update_customer(ctx.db, customer_id, body)
    record(
        ctx.db,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
        action="customer.update",
        entity="customer",
        entity_id=customer.id,
    )
    return customer


@router.post("/customers/{customer_id}/vehicles", response_model=VehicleOut, status_code=201)
def add_vehicle(
    customer_id: uuid.UUID, body: VehicleIn, ctx: Ctx = Depends(require(*STAFF_ROLES))
) -> VehicleOut:
    if ctx.db.get(Customer, customer_id) is None:
        raise NotFound("Cliente")
    return VehicleOut.model_validate(service.create_vehicle(ctx.db, customer_id, body))


@router.put("/vehicles/{vehicle_id}", response_model=VehicleOut)
def update_vehicle(
    vehicle_id: uuid.UUID, body: VehicleUpdate, ctx: Ctx = Depends(require(*STAFF_ROLES))
) -> VehicleOut:
    vehicle = service.update_vehicle(ctx.db, vehicle_id, body)
    record(
        ctx.db,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
        action="vehicle.update",
        entity="vehicle",
        entity_id=vehicle.id,
        customer_id=str(vehicle.customer_id),
    )
    return VehicleOut.model_validate(vehicle)
