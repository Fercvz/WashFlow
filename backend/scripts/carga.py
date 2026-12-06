"""Teste de carga leve: simula o movimento de um sábado cheio em poucos minutos.

Uso (com a API rodando e o lava-rápido de demonstração criado por `app.cli seed-demo`):

    uv run python scripts/carga.py --url http://localhost:8000 --users 10 --seconds 60

Cada usuário simulado faz o que o pátio e o dono fazem: abre o pátio, procura placa, abre uma OS,
marca pronto e pago, e o dono olha o painel e os números. No fim mostra tempos por rota.
Meta da versão 1: nenhuma falha e 95% das respostas abaixo de 500 ms com 10 usuários.
"""

import argparse
import random
import statistics
import threading
import time
import uuid
from collections import defaultdict

import httpx

PASSWORD = "washflow123"


class Stats:
    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.times: dict[str, list[float]] = defaultdict(list)
        self.errors: dict[str, int] = defaultdict(int)

    def add(self, name: str, seconds: float, ok: bool) -> None:
        with self.lock:
            self.times[name].append(seconds)
            if not ok:
                self.errors[name] += 1


def timed(stats: Stats, name: str, fn):  # type: ignore[no-untyped-def]
    start = time.perf_counter()
    try:
        res = fn()
        ok = res.status_code < 400
    except httpx.HTTPError:
        res, ok = None, False
    stats.add(name, time.perf_counter() - start, ok)
    return res


def login(url: str, email: str) -> httpx.Client:
    client = httpx.Client(base_url=url, timeout=10)
    res = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    res.raise_for_status()
    return client


def yard_worker(url: str, until: float, stats: Stats) -> None:
    c = login(url, "tablet@demo.com")
    catalog = c.get("/api/catalog").json()
    employees = c.get("/api/employees").json()
    service = catalog["services"][0]["id"]
    vtype = catalog["vehicle_types"][1]["id"]
    while time.time() < until:
        timed(stats, "GET pátio", lambda: c.get("/api/orders/board"))
        plate = "".join(random.choice("ABCDEFGHJKLMNPRSTUVWXYZ") for _ in range(3)) + str(
            random.randint(1000, 9999)
        )
        timed(stats, "GET placa", lambda: c.get("/api/vehicles/lookup", params={"plate": plate[:4]}))
        body = {
            "idempotency_key": uuid.uuid4().hex,
            "customer": {
                "name": "Cliente Carga",
                "whatsapp": f"4399{random.randint(1000000, 9999999)}",
                "email": "carga@exemplo.com",
                "cpf": "52998224725",
                "birth_date": "1990-01-01",
                "accepts_marketing": False,
            },
            "vehicle": {"plate": plate, "model": "Carga", "color": "Prata", "vehicle_type_id": vtype},
            "items": [{"kind": "service", "service_id": service}],
            "employee_id": employees[0]["id"],
        }
        res = timed(stats, "POST abrir OS", lambda: c.post("/api/orders", json=body))
        if res is None or res.status_code >= 400:
            continue
        order = res.json()
        res = timed(
            stats,
            "POST pronto",
            lambda: c.post(f"/api/orders/{order['id']}/ready", json={"version": order["version"]}),
        )
        if res is None or res.status_code >= 400:
            continue
        version = res.json()["order"]["version"]
        timed(
            stats,
            "POST pago",
            lambda: c.post(
                f"/api/orders/{order['id']}/pay",
                json={"version": version, "idempotency_key": uuid.uuid4().hex, "method": "pix"},
            ),
        )


def owner_worker(url: str, until: float, stats: Stats) -> None:
    c = login(url, "dono@demo.com")
    while time.time() < until:
        timed(stats, "GET painel", lambda: c.get("/api/dashboard"))
        timed(stats, "GET ações do dia", lambda: c.get("/api/insights/actions"))
        timed(stats, "GET indicadores", lambda: c.get("/api/insights"))
        time.sleep(1)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://localhost:8000")
    parser.add_argument("--users", type=int, default=10)
    parser.add_argument("--seconds", type=int, default=60)
    args = parser.parse_args()
    stats = Stats()
    until = time.time() + args.seconds
    threads = [
        threading.Thread(
            target=owner_worker if i % 5 == 0 else yard_worker, args=(args.url, until, stats)
        )
        for i in range(args.users)
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    print(f"{'rota':<20}{'pedidos':>8}{'falhas':>8}{'mediana':>10}{'p95':>10}")
    worst = 0.0
    failures = 0
    for name, times in sorted(stats.times.items()):
        times.sort()
        p95 = times[int(len(times) * 0.95) - 1] if len(times) > 1 else times[0]
        worst = max(worst, p95)
        failures += stats.errors[name]
        print(
            f"{name:<20}{len(times):>8}{stats.errors[name]:>8}"
            f"{statistics.median(times) * 1000:>8.0f}ms{p95 * 1000:>8.0f}ms"
        )
    ok = failures == 0 and worst < 0.5
    print("Resultado:", "dentro da meta" if ok else "FORA da meta (veja acima)")


if __name__ == "__main__":
    main()
