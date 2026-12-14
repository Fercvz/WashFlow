"""Lista de funcionários do tablet. Cadastro simples, sem camada de repositório."""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from app.core.audit import record
from app.core.errors import NotFound
from app.core.schemas import Ok, Schema
from app.modules.auth.deps import Ctx, require
from app.modules.auth.models import OPERATION_ROLES, Role
from app.modules.employees.models import Employee

router = APIRouter(prefix="/api/employees", tags=["employees"])


class EmployeeIn(Schema):
    name: str = Field(min_length=2, max_length=80)
    active: bool = True


class EmployeeOut(EmployeeIn):
    id: uuid.UUID


@router.get("", response_model=list[EmployeeOut])
def list_employees(
    active_only: bool = Query(default=False), ctx: Ctx = Depends(require(*OPERATION_ROLES))
) -> list[Employee]:
    stmt = select(Employee).where(Employee.deleted_at.is_(None)).order_by(Employee.name)
    if active_only or not ctx.is_staff:
        stmt = stmt.where(Employee.active.is_(True))
    return list(ctx.db.scalars(stmt))


@router.post("", response_model=EmployeeOut, status_code=201)
def create_employee(
    body: EmployeeIn, ctx: Ctx = Depends(require(Role.OWNER, Role.ATTENDANT))
) -> Employee:
    employee = Employee(name=body.name.strip(), active=body.active)
    ctx.db.add(employee)
    ctx.db.flush()
    return employee


@router.put("/{employee_id}", response_model=EmployeeOut)
def update_employee(
    employee_id: uuid.UUID,
    body: EmployeeIn,
    ctx: Ctx = Depends(require(Role.OWNER, Role.ATTENDANT)),
) -> Employee:
    employee = ctx.db.get(Employee, employee_id)
    if employee is None or employee.deleted_at is not None:
        raise NotFound("Funcionário")
    employee.name = body.name.strip()
    employee.active = body.active
    return employee


@router.delete("/{employee_id}", response_model=Ok)
def delete_employee(
    employee_id: uuid.UUID, ctx: Ctx = Depends(require(Role.OWNER, Role.ATTENDANT))
) -> Ok:
    """Some da lista do tablet; as OS antigas continuam com o nome de quem atendeu."""
    employee = ctx.db.get(Employee, employee_id)
    if employee is None or employee.deleted_at is not None:
        raise NotFound("Funcionário")
    employee.active = False
    employee.deleted_at = datetime.now(UTC)
    record(
        ctx.db,
        actor=ctx.me.name,
        user_id=ctx.me.user_id,
        action="employee.delete",
        entity="employee",
        entity_id=employee.id,
    )
    return Ok()
