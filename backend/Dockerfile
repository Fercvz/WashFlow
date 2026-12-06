FROM python:3.12-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /usr/local/bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY . .
RUN uv sync --frozen --no-dev && useradd --create-home washflow && mkdir -p /data/storage && chown washflow /data/storage
USER washflow
ENV PATH="/app/.venv/bin:$PATH" WASHFLOW_STORAGE_DIR=/data/storage
EXPOSE 8000
# Migrações com o usuário dono das tabelas; a API roda com o usuário sem permissão de ignorar o RLS.
CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers"]
