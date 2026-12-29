"""Tipos de veículo, serviços com preço por tipo e produtos avulsos.
Cadastro simples: as consultas ficam no próprio módulo (sem camada de repositório)."""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from pydantic import Field
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.audit import record
from app.core.errors import DomainError, NotFound
from app.core.schemas import Ok, Schema
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import OPERATION_ROLES, Role
from app.modules.catalog.models import Product, Service, ServicePrice, VehicleType
from app.modules.recurring import service as recurring

router = APIRouter(prefix="/api", tags=["catalog"])


class VehicleTypeIn(Schema):
    name: str = Field(min_length=1, max_length=60)
    sort_order: int = 0
    active: bool = True


class VehicleTypeOut(VehicleTypeIn):
    id: uuid.UUID


class PriceIn(Schema):
    vehicle_type_id: uuid.UUID
    price_cents: int = Field(ge=0, le=10_000_000)


class ServiceIn(Schema):
    name: str = Field(min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    category: str = Field(default="Lavagem", min_length=1, max_length=60)
    estimated_minutes: int = Field(default=30, ge=5, le=600)
    is_fee: bool = False  # taxa opcional que a equipe marca na entrada
    sort_order: int = 0
    active: bool = True
    prices: list[PriceIn] = Field(default_factory=list)


class ServiceOut(Schema):
    id: uuid.UUID
    name: str
    description: str | None
    category: str
    estimated_minutes: int
    is_fee: bool
    sort_order: int
    active: bool
    prices: dict[str, int]  # vehicle_type_id -> centavos


class ProductIn(Schema):
    name: str = Field(min_length=1, max_length=80)
    price_cents: int = Field(ge=0, le=10_000_000)
    active: bool = True


class ProductOut(ProductIn):
    id: uuid.UUID


class CatalogOut(Schema):
    vehicle_types: list[VehicleTypeOut]
    services: list[ServiceOut]
    products: list[ProductOut]


def _service_out(service: Service, prices: list[ServicePrice]) -> ServiceOut:
    return ServiceOut(
        id=service.id,
        name=service.name,
        description=service.description,
        category=service.category,
        estimated_minutes=service.estimated_minutes,
        is_fee=service.is_fee,
        sort_order=service.sort_order,
        active=service.active,
        prices={
            str(p.vehicle_type_id): p.price_cents for p in prices if p.service_id == service.id
        },
    )


def _set_prices(db: Session, service_id: uuid.UUID, prices: list[PriceIn]) -> None:
    valid = set(db.scalars(select(VehicleType.id).where(VehicleType.deleted_at.is_(None))))
    db.execute(delete(ServicePrice).where(ServicePrice.service_id == service_id))
    seen: set[uuid.UUID] = set()
    for p in prices:
        if p.vehicle_type_id not in valid:
            raise DomainError("invalid_vehicle_type", "Tipo de veículo inválido.")
        if p.vehicle_type_id in seen:
            continue
        seen.add(p.vehicle_type_id)
        db.add(
            ServicePrice(
                service_id=service_id, vehicle_type_id=p.vehicle_type_id, price_cents=p.price_cents
            )
        )


@router.get("/catalog", response_model=CatalogOut)
def get_catalog(ctx: Ctx = Depends(require(*OPERATION_ROLES))) -> CatalogOut:
    db = ctx.db
    services = list(
        db.scalars(
            select(Service)
            .where(Service.deleted_at.is_(None))
            .order_by(Service.sort_order, Service.name)
        )
    )
    prices = list(db.scalars(select(ServicePrice)))
    return CatalogOut(
        vehicle_types=[
            VehicleTypeOut.model_validate(v)
            for v in db.scalars(
                select(VehicleType)
                .where(VehicleType.deleted_at.is_(None))
                .order_by(VehicleType.sort_order, VehicleType.name)
            )
        ],
        services=[_service_out(s, prices) for s in services],
        products=[
            ProductOut.model_validate(p)
            for p in db.scalars(
                select(Product).where(Product.deleted_at.is_(None)).order_by(Product.name)
            )
        ],
    )


@router.post("/vehicle-types", response_model=VehicleTypeOut, status_code=201)
def create_vehicle_type(
    body: VehicleTypeIn, ctx: Ctx = Depends(require(Role.OWNER))
) -> VehicleType:
    vtype = VehicleType(**body.model_dump())
    ctx.db.add(vtype)
    ctx.db.flush()
    return vtype


@router.put("/vehicle-types/{type_id}", response_model=VehicleTypeOut)
def update_vehicle_type(
    type_id: uuid.UUID, body: VehicleTypeIn, ctx: Ctx = Depends(require(Role.OWNER))
) -> VehicleType:
    vtype = ctx.db.get(VehicleType, type_id)
    if vtype is None or vtype.deleted_at is not None:
        raise NotFound("Tipo de veículo")
    for k, v in body.model_dump().items():
        setattr(vtype, k, v)
    return vtype


@router.post("/services", response_model=ServiceOut, status_code=201)
def create_service(body: ServiceIn, ctx: Ctx = Depends(require(Role.OWNER))) -> ServiceOut:
    service = Service(**body.model_dump(exclude={"prices"}))
    ctx.db.add(service)
    ctx.db.flush()
    _set_prices(ctx.db, service.id, body.prices)
    ctx.db.flush()
    return _service_out(
        service,
        list(ctx.db.scalars(select(ServicePrice).where(ServicePrice.service_id == service.id))),
    )


@router.put("/services/{service_id}", response_model=ServiceOut)
def update_service(
    service_id: uuid.UUID, body: ServiceIn, ctx: Ctx = Depends(require(Role.OWNER))
) -> ServiceOut:
    service = ctx.db.get(Service, service_id)
    if service is None or service.deleted_at is not None:
        raise NotFound("Serviço")
    for k, v in body.model_dump(exclude={"prices"}).items():
        setattr(service, k, v)
    _set_prices(ctx.db, service.id, body.prices)
    ctx.db.flush()
    record(
        ctx.db,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
        action="service.update",
        entity="service",
        entity_id=service.id,
    )
    return _service_out(
        service,
        list(ctx.db.scalars(select(ServicePrice).where(ServicePrice.service_id == service.id))),
    )


@router.post("/products", response_model=ProductOut, status_code=201)
def create_product(body: ProductIn, ctx: Ctx = Depends(require(Role.OWNER))) -> Product:
    product = Product(**body.model_dump())
    ctx.db.add(product)
    ctx.db.flush()
    return product


@router.put("/products/{product_id}", response_model=ProductOut)
def update_product(
    product_id: uuid.UUID, body: ProductIn, ctx: Ctx = Depends(require(Role.OWNER))
) -> Product:
    product = ctx.db.get(Product, product_id)
    if product is None or product.deleted_at is not None:
        raise NotFound("Produto")
    for k, v in body.model_dump().items():
        setattr(product, k, v)
    return product


# ---- Excluir ---------------------------------------------------------------------------
# Some das listas e da entrada; o histórico (OS, agendamentos, planos já vendidos) continua
# apontando para o registro, por isso ele é marcado como excluído, não apagado.


def _soft_delete(ctx: Ctx, row: Service | VehicleType | Product, entity: str) -> None:
    row.active = False
    row.deleted_at = datetime.now(UTC)
    record(
        ctx.db,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
        action=f"{entity}.delete",
        entity=entity,
        entity_id=row.id,
    )
    ctx.db.flush()


@router.delete("/services/{service_id}", response_model=Ok)
def delete_service(service_id: uuid.UUID, ctx: Ctx = Depends(require(Role.OWNER))) -> Ok:
    service = ctx.db.get(Service, service_id)
    if service is None or service.deleted_at is not None:
        raise NotFound("Serviço")
    recurring.forget_service(ctx.db, service.id)
    _soft_delete(ctx, service, "service")
    return Ok()


@router.delete("/vehicle-types/{type_id}", response_model=Ok)
def delete_vehicle_type(type_id: uuid.UUID, ctx: Ctx = Depends(require(Role.OWNER))) -> Ok:
    vtype = ctx.db.get(VehicleType, type_id)
    if vtype is None or vtype.deleted_at is not None:
        raise NotFound("Tipo de veículo")
    left = ctx.db.scalar(
        select(func.count(VehicleType.id)).where(
            VehicleType.deleted_at.is_(None),
            VehicleType.active.is_(True),
            VehicleType.id != type_id,
        )
    )
    if not left:
        raise DomainError("last_vehicle_type", "Deixe pelo menos um tipo de veículo ativo.")
    recurring.forget_vehicle_type(ctx.db, vtype.id)
    ctx.db.execute(delete(ServicePrice).where(ServicePrice.vehicle_type_id == type_id))
    _soft_delete(ctx, vtype, "vehicle_type")
    return Ok()


@router.delete("/products/{product_id}", response_model=Ok)
def delete_product(product_id: uuid.UUID, ctx: Ctx = Depends(require(Role.OWNER))) -> Ok:
    product = ctx.db.get(Product, product_id)
    if product is None or product.deleted_at is not None:
        raise NotFound("Produto")
    _soft_delete(ctx, product, "product")
    return Ok()
