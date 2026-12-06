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

    @property
    def is_production(self) -> bool:
        return self.env == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
