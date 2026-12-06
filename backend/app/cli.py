"""Comandos de administração.

uv run python -m app.cli create-tenant "Nome do Lava-Rápido" "Nome do dono" dono@email.com SENHA
uv run python -m app.cli seed-demo     # lava-rápido de demonstração com dados fictícios
uv run python -m app.cli vapid-keys    # chaves das notificações push (vão no .env)
uv run python -m app.cli secret-key    # chave secreta do servidor (vai no .env)
"""

import base64
import random
import secrets
import sys
import uuid
from datetime import UTC, date, datetime, time, timedelta

from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from sqlalchemy import select

from app.core.db import SessionLocal, set_tenant
from app.core.security import hash_password
from app.modules.auth.models import Role, User
from app.modules.catalog.models import Product, Service, ServicePrice, VehicleType
from app.modules.customers.models import Customer, Vehicle
from app.modules.customers.rules import plate_display, plate_key
from app.modules.employees.models import Employee
from app.modules.scheduling.models import BusinessHours, SchedulingSettings
from app.modules.service_orders.models import (
    ItemKind,
    OrderCounter,
    OrderStatus,
    Payment,
    PaymentMethod,
    PaymentStatus,
    ServiceOrder,
    ServiceOrderItem,
)
from app.modules.tenants.models import Tenant
from app.modules.tenants.service import create_tenant

DEMO_PASSWORD = "washflow123"

# (nome, categoria, minutos, preços por tipo: moto, pequeno, médio, grande, extra)
DEMO_SERVICES: list[tuple[str, str, int, list[int | None]]] = [
    ("Lavagem simples", "Lavagem", 30, [25, 40, 45, 55, 70]),
    ("Lavagem completa", "Lavagem", 60, [40, 70, 80, 95, 120]),
    ("Higienização interna", "Interno", 180, [None, 180, 200, 240, 300]),
    ("Enceramento", "Acabamento", 60, [30, 60, 70, 85, 110]),
    ("Polimento", "Acabamento", 240, [None, 350, 400, 480, 600]),
    ("Lavagem de motor", "Lavagem", 30, [None, 50, 55, 65, 80]),
]
DEMO_PRODUCTS = [("Aromatizante", 1500), ("Pretinho para pneu", 1000), ("Água mineral", 400)]
DEMO_PEOPLE = [
    ("Ana Souza", "43991234501", "ABC1234", "Onix", "Prata", 1),
    ("Bruno Lima", "43991234502", "BRA2E19", "HB20", "Branco", 1),
    ("Carla Mendes", "43991234503", "QWE4R56", "Corolla", "Preto", 2),
    ("Diego Rocha", "43991234504", "HJK5678", "Hilux", "Cinza", 3),
    ("Eduarda Alves", "43991234505", "MNB3C21", "Compass", "Vermelho", 3),
    ("Felipe Costa", "43991234506", "ZXC9V87", "CG 160", "Azul", 0),
    ("Gabriela Nunes", "43991234507", "PLM2K34", "Civic", "Branco", 2),
    ("Henrique Dias", "43991234508", "TRE7654", "Gol", "Prata", 1),
]
CPFS = [
    "52998224725",
    "11144477735",
    "39053344705",
    "15350946056",
    "71428793860",
    "86288366757",
    "27100380010",
    "45317828791",
]


def _create(args: list[str]) -> None:
    name, owner_name, email, password = args
    with SessionLocal.begin() as db:
        tenant = create_tenant(
            db, name=name, owner_name=owner_name, owner_email=email, owner_password=password
        )
        print(f"Lava-rápido criado: {tenant.name} ({tenant.slug})")


def _seed_demo() -> None:
    with SessionLocal.begin() as db:
        if db.scalar(select(Tenant).where(Tenant.slug == "lava-rapido-brilho")):
            print(
                "Demonstração já existe. Logins: dono@demo.com, atendente@demo.com, tablet@demo.com"
            )
            return
        tenant = create_tenant(
            db,
            name="Lava Rápido Brilho",
            owner_name="Rafael (dono)",
            owner_email="dono@demo.com",
            owner_password=DEMO_PASSWORD,
        )
        tenant.whatsapp = "5543999990000"
        tenant.address = "Av. Higienópolis, 1000 · Londrina, PR"
        for name, email, role in (
            ("Juliana (atendente)", "atendente@demo.com", Role.ATTENDANT),
            ("Tablet do pátio", "tablet@demo.com", Role.TABLET),
        ):
            db.add(
                User(
                    tenant_id=tenant.id,
                    name=name,
                    email=email,
                    password_hash=hash_password(DEMO_PASSWORD),
                    role=role,
                )
            )
        set_tenant(db, tenant.id)
        types = list(db.scalars(select(VehicleType).order_by(VehicleType.sort_order)))
        employees = [Employee(name=n) for n in ("João", "Pedro", "Marcos", "Lucas")]
        db.add_all(employees)
        services = []
        for i, (name, cat, minutes, prices) in enumerate(DEMO_SERVICES):
            s = Service(name=name, category=cat, estimated_minutes=minutes, sort_order=i)
            db.add(s)
            db.flush()
            services.append((s, prices))
            for vtype, price in zip(types, prices, strict=True):
                if price is not None:
                    db.add(
                        ServicePrice(
                            service_id=s.id, vehicle_type_id=vtype.id, price_cents=price * 100
                        )
                    )
        db.add_all([Product(name=n, price_cents=p) for n, p in DEMO_PRODUCTS])
        # Agendamento online ligado: segunda a sábado, 8h às 18h com pausa no almoço.
        db.add(
            SchedulingSettings(
                online_enabled=True,
                cars_per_slot=2,
                slot_minutes=30,
                min_notice_hours=2,
                cancel_hours=2,
            )
        )
        for weekday in range(6):
            db.add(
                BusinessHours(
                    weekday=weekday,
                    opens=time(8),
                    closes=time(18) if weekday < 5 else time(13),
                    break_start=time(12) if weekday < 5 else None,
                    break_end=time(13) if weekday < 5 else None,
                )
            )
        db.flush()

        rng = random.Random(7)
        counter = db.get(OrderCounter, tenant.id)
        assert counter is not None
        now = datetime.now(UTC)
        vehicles = []
        for (name, phone, plate, model, color, type_idx), cpf in zip(
            DEMO_PEOPLE, CPFS, strict=True
        ):
            first = name.split()[0].lower()
            c = Customer(
                name=name,
                whatsapp="55" + phone,
                email=f"{first}@exemplo.com",
                cpf=cpf,
                birth_date=date(1985 + rng.randint(0, 15), rng.randint(1, 12), rng.randint(1, 28)),
                accepts_marketing=rng.random() > 0.3,
            )
            db.add(c)
            db.flush()
            v = Vehicle(
                customer_id=c.id,
                plate_key=plate_key(plate),
                plate_display=plate_display(plate),
                model=model,
                color=color,
                vehicle_type_id=types[type_idx].id,
            )
            db.add(v)
            db.flush()
            vehicles.append((c, v, type_idx))

        def order(
            c: Customer,
            v: Vehicle,
            type_idx: int,
            when: datetime,
            status: OrderStatus,
            pay: PaymentMethod | None,
            receivable: bool = False,
        ) -> None:
            counter.last_number += 1
            emp = rng.choice(employees)
            options: list[tuple[Service, int]] = [
                (s, price) for s, p in services if (price := p[type_idx]) is not None
            ]
            chosen = rng.sample(options, k=1 if rng.random() < 0.7 else 2)
            total = sum(price * 100 for _, price in chosen)
            o = ServiceOrder(
                number=counter.last_number,
                idempotency_key=str(uuid.uuid4()),
                customer_id=c.id,
                vehicle_id=v.id,
                vehicle_type_id=v.vehicle_type_id,
                employee_id=emp.id,
                customer_name=c.name,
                customer_whatsapp=c.whatsapp,
                plate=v.plate_display,
                vehicle_model=v.model,
                vehicle_color=v.color,
                employee_name=emp.name,
                status=status,
                payment_status=PaymentStatus.PAID
                if pay
                else (PaymentStatus.RECEIVABLE if receivable else PaymentStatus.PENDING),
                subtotal_cents=total,
                discount_cents=0,
                total_cents=total,
                created_by_user_id=uuid.uuid4(),
                created_at=when,
                ready_at=when + timedelta(minutes=50)
                if status != OrderStatus.IN_PROGRESS
                else None,
                delivered_at=when + timedelta(minutes=70)
                if status == OrderStatus.DELIVERED
                else None,
                paid_at=when + timedelta(minutes=70) if pay else None,
            )
            db.add(o)
            db.flush()
            for s, price in chosen:
                db.add(
                    ServiceOrderItem(
                        order_id=o.id,
                        kind=ItemKind.SERVICE,
                        service_id=s.id,
                        description=s.name,
                        unit_price_cents=price * 100,
                        quantity=1,
                        total_cents=price * 100,
                    )
                )
            if pay:
                p = Payment(
                    order_id=o.id,
                    idempotency_key=str(uuid.uuid4()),
                    method=pay,
                    amount_cents=total,
                    recorded_by=emp.name,
                )
                db.add(p)
                db.flush()
                p.created_at = when + timedelta(minutes=70)

        methods = [
            PaymentMethod.PIX,
            PaymentMethod.PIX,
            PaymentMethod.CREDIT,
            PaymentMethod.DEBIT,
            PaymentMethod.CASH,
        ]
        for days_ago in range(1, 120, 3):
            for c, v, t in rng.sample(vehicles, k=rng.randint(1, 3)):
                when = now - timedelta(days=days_ago, hours=rng.randint(0, 6))
                order(c, v, t, when, OrderStatus.DELIVERED, rng.choice(methods))
        c, v, t = vehicles[3]
        order(c, v, t, now - timedelta(days=2), OrderStatus.DELIVERED, None, receivable=True)
        for c, v, t in vehicles[:2]:
            order(c, v, t, now - timedelta(hours=3), OrderStatus.DELIVERED, rng.choice(methods))
        order(*vehicles[2], now - timedelta(minutes=80), OrderStatus.READY, None)
        order(*vehicles[4], now - timedelta(minutes=40), OrderStatus.IN_PROGRESS, None)
        order(*vehicles[6], now - timedelta(minutes=15), OrderStatus.IN_PROGRESS, None)
        print("Demonstração criada. Senha de todos: " + DEMO_PASSWORD)
        print("  dono@demo.com · atendente@demo.com · tablet@demo.com")


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def _vapid_keys() -> None:
    """Par de chaves P-256 no formato que o navegador (applicationServerKey) e o
    pywebpush esperam: público sem compressão e privado bruto, em base64url."""
    key = ec.generate_private_key(ec.SECP256R1())
    public = key.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
    private = key.private_numbers().private_value.to_bytes(32, "big")
    print(f"WASHFLOW_VAPID_PUBLIC_KEY={_b64(public)}")
    print(f"WASHFLOW_VAPID_PRIVATE_KEY={_b64(private)}")


def main() -> None:
    command, *args = sys.argv[1:] or ["help"]
    if command == "create-tenant" and len(args) == 4:
        _create(args)
    elif command == "seed-demo":
        _seed_demo()
    elif command == "vapid-keys":
        _vapid_keys()
    elif command == "secret-key":
        print(f"WASHFLOW_SECRET_KEY={secrets.token_urlsafe(48)}")
    else:
        print(__doc__)


if __name__ == "__main__":
    main()
