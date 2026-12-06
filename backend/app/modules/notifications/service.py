"""Fila de tarefas: quem pede só enfileira (a resposta sai na hora); o worker envia depois."""

import logging
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.modules.auth.models import Role
from app.modules.notifications import repository as repo
from app.modules.notifications import rules
from app.modules.notifications.models import Job, JobKind, JobStatus
from app.modules.notifications.senders import Mailer, PushGone, PushSender, PushTarget

log = logging.getLogger("washflow.jobs")


def notify(db: Session, roles: Sequence[Role], title: str, body: str, url: str) -> None:
    """Aviso no tablet e/ou no celular de quem tiver esses perfis."""
    db.add(
        Job(
            kind=JobKind.PUSH,
            payload={"roles": [r.value for r in roles], "title": title, "body": body, "url": url},
        )
    )


def email(db: Session, to: str, subject: str, text: str) -> None:
    db.add(Job(kind=JobKind.EMAIL, payload={"to": to, "subject": subject, "text": text}))


def _run_push(db: Session, job: Job, sender: PushSender) -> JobStatus:
    roles = [Role(r) for r in job.payload["roles"]]
    subs = repo.subscriptions_for_roles(db, job.tenant_id, roles)
    data = {k: job.payload[k] for k in ("title", "body", "url")}
    for sub in subs:
        try:
            sender(PushTarget(sub.endpoint, sub.p256dh, sub.auth), data)
        except PushGone:
            db.delete(sub)
        except Exception as exc:  # um aparelho com problema não trava os outros
            log.warning("push falhou para uma inscrição: %s", type(exc).__name__)
    return JobStatus.DONE if subs else JobStatus.SKIPPED


def _run_email(job: Job, mailer: Mailer | None) -> JobStatus:
    if mailer is None:
        return JobStatus.SKIPPED
    p = job.payload
    mailer.send(p["to"], p["subject"], p["text"])
    return JobStatus.DONE


def run_job(db: Session, job: Job, push_sender: PushSender, mailer: Mailer | None) -> None:
    now = datetime.now(UTC)
    job.attempts += 1
    try:
        if job.kind == JobKind.PUSH:
            job.status = _run_push(db, job, push_sender)
        else:
            job.status = _run_email(job, mailer)
        job.finished_at = now
        job.last_error = None
    except Exception as exc:
        # Nunca registrar a mensagem do erro: pode conter e-mail ou telefone.
        job.last_error = type(exc).__name__
        log.warning("tarefa %s (%s) falhou: %s", job.id, job.kind.value, job.last_error)
        if rules.should_give_up(job.attempts):
            job.status = JobStatus.FAILED
            job.finished_at = now
        else:
            job.run_after = now + rules.retry_delay(job.attempts)
