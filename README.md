# WashFlow

Gestão simples para lava-rápidos: entrada do carro com fotos, aviso de "carro pronto" no WhatsApp,
registro do pagamento e o faturamento do dia na palma da mão.

Este repositório contém os **incrementos 0, 1 e 2** do [plano de implementação](https://claude.ai/artifact/R86ahF18RdoXS4UrBcr1BV):
fundação, operação do dia a dia, link pessoal do cliente, serviço extra aprovado pelo cliente,
agradecimento com avaliação, avisos no aparelho e e-mail. O que falta está em
[docs/incrementos-pendentes.md](docs/incrementos-pendentes.md).

| Área | Quem usa | Endereço |
| --- | --- | --- |
| Modo pátio | Tablet do lava-rápido | `/patio` |
| Painel | Dono e atendente (celular ou computador) | `/painel` |
| Página do cliente | Cliente, pelo link do WhatsApp (sem senha) | `/c/{lava-rápido}/m/{código}` |

**Colocar no ar (custo zero):** [docs/runbooks/servidor-oracle.md](docs/runbooks/servidor-oracle.md) ·
**Restaurar backup:** [docs/runbooks/restaurar-backup.md](docs/runbooks/restaurar-backup.md)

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

### Testar no celular ou tablet (Windows, dois cliques)

1. Instale o [Docker Desktop](https://www.docker.com/products/docker-desktop/) e abra-o.
2. Baixe este repositório (botão **Code → Download ZIP**) e descompacte.
3. Dê dois cliques em **`iniciar-teste-celular.bat`**. Na primeira vez demora alguns minutos.
4. Abra no celular o link `https://….trycloudflare.com` que aparecer. Ele já vai copiado,
   é só colar no WhatsApp e mandar para você. Funciona no Wi-Fi ou no 4G.
5. Ao terminar, dê dois cliques em **`parar-teste.bat`**. Os dados de teste ficam guardados.

O link muda a cada vez que o teste é iniciado. Qualquer pessoa com o link consegue abrir a tela
de login, por isso use só dados de teste e encerre ao terminar. Pelo túnel, cada arquivo enviado
tem limite de 100 MB, então um vídeo muito longo pode falhar (no servidor de verdade não terá
esse limite).

Em outros sistemas: `docker compose -f infra/docker-compose.yml --profile celular up --build -d`
e veja o link com `docker compose -f infra/docker-compose.yml --profile celular logs tunnel`.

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
uv run python -m app.worker                      # outro terminal: envia avisos e e-mails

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
infra/      Docker Compose local (infra/) e de produção (infra/prod/), backup e scripts do servidor
docs/       Decisões técnicas (ADR), modelo de dados, manuais (runbooks), roteiros de teste e incrementos
```

Regras do projeto para quem programa (pessoa ou Claude Code): [CLAUDE.md](CLAUDE.md).
