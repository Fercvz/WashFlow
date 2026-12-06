"""Configuração do sistema, lida de variáveis de ambiente (prefixo WASHFLOW_)."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="WASHFLOW_", env_file=".env", extra="ignore")

    env: str = "development"

    # A API conecta com um usuário SEM permissão para ignorar o RLS.
    database_url: str = "postgresql+psycopg://washflow_app:app_dev@localhost:5432/washflow"
    # Migrações rodam com o usuário dono das tabelas.
    database_owner_url: str = (
        "postgresql+psycopg://washflow_owner:owner_dev@localhost:5432/washflow"
    )

    session_cookie: str = "wf_session"
    cookie_secure: bool = False
    session_days_staff: int = 30
    session_days_tablet: int = 180

    storage_dir: Path = Path("./data/storage")
    max_photo_bytes: int = 15 * 1024 * 1024
    max_video_bytes: int = 120 * 1024 * 1024

    timezone_default: str = "America/Sao_Paulo"
    suggestion_days: int = 60

    # Segredo do servidor: gera os links pessoais dos clientes. Em produção, troque!
    secret_key: str = "dev-somente-local-troque-em-producao"
    # Endereço público do sistema (ex.: https://brilho.duckdns.org). Sem ele, usa o do aparelho.
    public_url: str | None = None

    # Notificações push (Web Push). Gere com: uv run python -m app.cli vapid-keys
    vapid_public_key: str | None = None
    vapid_private_key: str | None = None
    vapid_subject: str = "mailto:contato@washflow.app"

    # E-mail (SMTP): Mailpit no computador, Resend (smtp.resend.com) em produção.
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    smtp_tls: bool = True
    mail_from: str = "WashFlow <nao-responda@washflow.app>"

    # Monitoramento de erros (Sentry). Vazio = desligado.
    sentry_dsn: str | None = None

    # Limite de acessos às páginas públicas (por IP, por minuto).
    public_rate_per_minute: int = 60

    @property
    def push_enabled(self) -> bool:
        return bool(self.vapid_public_key and self.vapid_private_key)

    @property
    def is_production(self) -> bool:
        return self.env == "production"


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if settings.is_production and settings.secret_key.startswith("dev-"):
        raise RuntimeError("Defina WASHFLOW_SECRET_KEY em produção.")
    return settings
