"""Registro de todos os modelos, para o Alembic e para os testes enxergarem as tabelas."""

from app.core.db import Base
from app.modules.audit.models import AuditLog
from app.modules.auth.models import User, UserSession
from app.modules.catalog.models import Product, Service, ServicePrice, VehicleType
from app.modules.customer_portal.models import CustomerLink
from app.modules.customers.models import Customer, Vehicle
from app.modules.employees.models import Employee
from app.modules.inspections.models import DamagePoint, InspectionMedia
from app.modules.messaging.models import MessageTemplate
from app.modules.notifications.models import Job, PushSubscription
from app.modules.scheduling.models import (
    Appointment,
    AppointmentItem,
    BusinessHours,
    ClosedDay,
    SchedulingSettings,
)
from app.modules.service_orders.models import (
    CancelRequest,
    OrderCounter,
    OrderExtra,
    Payment,
    ServiceOrder,
    ServiceOrderItem,
)
from app.modules.tenants.models import Tenant

# Tabelas que ficam FORA do RLS: login acontece antes de saber o lava-rápido.
NON_TENANT_TABLES = {"tenants", "users", "user_sessions"}

__all__ = [
    "NON_TENANT_TABLES",
    "Appointment",
    "AppointmentItem",
    "AuditLog",
    "Base",
    "BusinessHours",
    "CancelRequest",
    "ClosedDay",
    "Customer",
    "CustomerLink",
    "DamagePoint",
    "Employee",
    "InspectionMedia",
    "Job",
    "MessageTemplate",
    "OrderCounter",
    "OrderExtra",
    "Payment",
    "Product",
    "PushSubscription",
    "SchedulingSettings",
    "Service",
    "ServiceOrder",
    "ServiceOrderItem",
    "ServicePrice",
    "Tenant",
    "User",
    "UserSession",
    "Vehicle",
    "VehicleType",
]
