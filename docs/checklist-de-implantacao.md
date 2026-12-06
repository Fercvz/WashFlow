# Checklist de implantação (do PR ao lava-rápido usando)

O passo a passo detalhado está em [runbooks/servidor-oracle.md](runbooks/servidor-oracle.md).
Esta lista é para conferir que nada ficou para trás.

## Antes do primeiro deploy
- [ ] Servidor Oracle criado em São Paulo, conta Pay As You Go, alerta de orçamento de R$ 1.
- [ ] Endereço no DuckDNS apontando para o IP do servidor; portas 80 e 443 abertas.
- [ ] `infra/prod/.env` preenchido no servidor a partir do `.env.example` (nunca no GitHub):
  - [ ] `DOMAIN` e `ADMIN_EMAIL`
  - [ ] `SECRET_KEY` gerada com `python -m app.cli secret-key`
  - [ ] `POSTGRES_PASSWORD`, `OWNER_DB_PASSWORD` e `APP_DB_PASSWORD` fortes e diferentes
  - [ ] `BACKUP_PASSPHRASE` (guarde também fora do servidor: sem ela o backup não abre)
  - [ ] `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` (`python -m app.cli vapid-keys`)
  - [ ] Cloudflare R2 e `BACKUP_PING_URL` (healthchecks.io)
  - [ ] `SMTP_*` (Resend) e `SENTRY_DSN*`, se for usar
  - O compose já liga `WASHFLOW_PUBLIC_URL=https://DOMAIN` e o cookie seguro.
- [ ] Segredos do GitHub para a publicação automática: `DEPLOY_HOST`, `DEPLOY_USER`,
      `DEPLOY_SSH_KEY` e `DEPLOY_KNOWN_HOSTS`.
- [ ] UptimeRobot olhando `https://SEU-ENDERECO/api/health`.

## A cada publicação
- [ ] CI verde no PR (backend e frontend).
- [ ] Migrações novas revisadas: tabela operacional nova tem RLS.
- [ ] Depois do merge, a publicação automática terminou sem erro (aba *Actions*).
- [ ] Abrir o sistema, entrar como dono e conferir o painel.

## Depois do primeiro deploy
- [ ] Criar o administrador: `create-admin` (ver [novo-lava-rapido.md](runbooks/novo-lava-rapido.md)).
- [ ] Criar o lava-rápido pela área `/admin`.
- [ ] Testar o backup: rodar uma restauração de teste ([restaurar-backup.md](runbooks/restaurar-backup.md)).
- [ ] Rodar o teste de carga leve contra o servidor (`backend/scripts/carga.py`) com o
      lava-rápido de demonstração, num horário sem movimento.
- [ ] Revisão de segurança externa ([revisao-de-seguranca.md](revisao-de-seguranca.md)).
- [ ] Termos de uso e contrato de dados revisados por um advogado ([legal/](legal/)).
