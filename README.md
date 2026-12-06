# WashFlow

Gestão simples para lava-rápidos: entrada do carro com fotos, aviso de "carro pronto" no WhatsApp,
registro do pagamento e o faturamento do dia na palma da mão.

Este repositório contém os **incrementos 0 e 1** do [plano de implementação](https://claude.ai/artifact/R86ahF18RdoXS4UrBcr1BV):
fundação do sistema e operação do dia a dia. O que falta está em [docs/incrementos-pendentes.md](docs/incrementos-pendentes.md).

| Área | Quem usa | Endereço |
| --- | --- | --- |
| Modo pátio | Tablet do lava-rápido | `/patio` |
| Painel | Dono e atendente (celular ou computador) | `/painel` |

## Rodar no seu computador

### Opção 1 — Docker (recomendado para testar)

Precisa do [Docker Desktop](https://www.docker.com/products/docker-desktop/) instalado.

```bash
docker compose -f infra/docker-compose.yml up --build -d
docker compose -f infra/docker-compose.yml exec api python -m app.cli seed-demo
```

Abra **http://localhost:8080**. Logins de demonstração (senha `washflow123`):

| Login | Perfil |
| --- | --- |
| `tablet@demo.com` | Tablet do pátio |
| `dono@demo.com` | Dono |
| `atendente@demo.com` | Atendente |

Para usar o tablet de verdade (câmera e instalação do app exigem HTTPS), crie um túnel seguro:

```bash
cloudflared tunnel --url http://localhost:8080
```

e abra no tablet o endereço `https://….trycloudflare.com` que aparecer.

### Opção 2 — Desenvolvimento (com recarga automática)

Precisa de PostgreSQL 16, Python 3.12+ com [uv](https://docs.astral.sh/uv/) e Node 22.

```bash
# Banco: cria os dois usuários e os bancos
psql -U postgres -f infra/postgres/init.sql
psql -U postgres -c "CREATE DATABASE washflow_test OWNER washflow_owner"

# API
cd backend
cp .env.example .env
uv sync
uv run alembic upgrade head
uv run python -m app.cli seed-demo
uv run uvicorn app.main:app --reload            # http://localhost:8000/api/docs

# App (outro terminal)
cd frontend
npm install
npm run dev                                      # http://localhost:5173
```

## Testes e padronização

```bash
cd backend && uv run ruff check app tests && uv run mypy app && uv run pytest
cd frontend && npm run lint && npm run typecheck && npm test && npm run build
```

O GitHub Actions roda tudo isso em cada pull request. Os testes do backend usam PostgreSQL de verdade,
com a separação entre lava-rápidos (RLS) ligada.

## Organização

```text
backend/    API Python + FastAPI (monólito modular, um módulo por área do negócio)
frontend/   App web React + TypeScript + Vite (PWA)
infra/      Docker Compose e configuração do banco
docs/       Decisões técnicas (ADR), modelo de dados, roteiro de teste e incrementos pendentes
```

Regras do projeto para quem programa (pessoa ou Claude Code): [CLAUDE.md](CLAUDE.md).
