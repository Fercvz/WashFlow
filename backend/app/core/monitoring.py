"""Monitoramento de erros (Sentry), ligado só quando WASHFLOW_SENTRY_DSN existe."""

import sentry_sdk

from app.core.config import get_settings


def init_sentry() -> None:
    s = get_settings()
    if not s.sentry_dsn:
        return
    sentry_sdk.init(
        dsn=s.sentry_dsn,
        environment=s.env,
        # Sem dados pessoais: CPF, telefone e e-mail não saem do servidor.
        data_collection={
            "user_info": False,
            "http_bodies": [],
            "stack_frame_variables": False,
            "database_query_data": False,
        },
        traces_sample_rate=0.0,
    )
