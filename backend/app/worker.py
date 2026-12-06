"""Worker: envia notificações e e-mails da fila, expira pedidos de agendamento e lembra a véspera.

uv run python -m app.worker          # fica rodando (container próprio em produção)
uv run python -m app.worker --once   # processa o que estiver pendente e sai
"""

import logging
import signal
import sys
import time
from datetime import UTC, datetime
from types import FrameType

from sqlalchemy import select

import app.models  # noqa: F401  (registra todas as tabelas antes de gravar)
from app.core.db import SessionLocal, set_tenant
from app.core.monitoring import init_sentry
from app.modules.notifications import repository as repo
from app.modules.notifications.senders import Mailer, PushSender, get_mailer, send_push
from app.modules.notifications.service import run_job
from app.modules.scheduling import service as scheduling
from app.modules.tenants.models import Tenant

log = logging.getLogger("washflow.worker")
_stop = False


def run_once(
    push_sender: PushSender = send_push,
    mailer: Mailer | None = None,
    use_default_mailer: bool = True,
) -> int:
    """Passa por cada lava-rápido (o RLS exige) e faz as tarefas vencidas. Devolve quantas."""
    if mailer is None and use_default_mailer:
        mailer = get_mailer()
    with SessionLocal.begin() as db:
        tenant_ids = list(db.scalars(select(Tenant.id)))
    done = 0
    for tenant_id in tenant_ids:
        with SessionLocal.begin() as db:
            set_tenant(db, tenant_id)
            tenant = db.get(Tenant, tenant_id)
            assert tenant is not None
            scheduling.run_due(db, tenant)  # expira pedidos e agenda lembretes (viram e-mails)
        while not _stop:
            with SessionLocal.begin() as db:
                set_tenant(db, tenant_id)
                job = repo.claim_next_job(db, datetime.now(UTC))
                if job is None:
                    break
                run_job(db, job, push_sender, mailer)
                done += 1
    return done


def _handle_stop(_sig: int, _frame: FrameType | None) -> None:
    global _stop
    _stop = True


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s")
    init_sentry()
    if "--once" in sys.argv:
        log.info("tarefas feitas: %s", run_once())
        return
    signal.signal(signal.SIGTERM, _handle_stop)
    signal.signal(signal.SIGINT, _handle_stop)
    log.info("worker iniciado")
    while not _stop:
        try:
            run_once()
        except Exception:  # banco fora do ar, por exemplo: tenta de novo em instantes
            log.exception("falha no ciclo do worker")
        time.sleep(3)


if __name__ == "__main__":
    main()
