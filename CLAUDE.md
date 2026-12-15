# CLAUDE.md — regras do projeto WashFlow

Leia este arquivo inteiro antes de mudar qualquer coisa. Ele vale para toda sessão.

## Produto

SaaS para lava-rápidos (pt-BR). Usuários: lavador/atendente no **tablet** (mão molhada, pressa,
equipe que muda muito), **dono** no celular, **cliente** por link. Princípio: poucos toques por carro
(entrada → pronto → pago), zero treinamento. Documentos de referência:

- Documento do projeto (o que o sistema faz): https://claude.ai/artifact/W3fBPrNf3Aq9NWEQrpVBnQ
- Arquitetura técnica: https://claude.ai/artifact/UsrFmHkUPjDJdzRRCNsKjV
- Plano de implementação: https://claude.ai/artifact/R86ahF18RdoXS4UrBcr1BV

## Comandos

```bash
cd backend && uv run ruff check app tests && uv run ruff format app tests && uv run mypy app && uv run pytest
cd frontend && npm run lint && npm run typecheck && npm test && npm run build
cd frontend && npm run api:types   # depois de mudar a API (com a API rodando em :8000)
```

Nada entra no `main` sem todos esses comandos passando.

## Backend (app/)

- Um módulo por área em `app/modules/<área>/`: `models.py`, `schemas.py`, `rules.py` (regras puras,
  sem banco), `repository.py` (único lugar que consulta o banco), `service.py` (casos de uso),
  `router.py` (HTTP). Cadastros simples (catálogo, funcionários, mensagens) podem consultar direto
  no router; quando crescerem, ganham `repository.py`.
- Um módulo usa outro pelo `service`/`repository` público, nunca mexendo nas tabelas alheias.
- **Separação por lava-rápido é inegociável.** Toda tabela operacional usa `TenantMixin` e tem RLS
  (migração `seguranca_por_lava_rapido`). Tabela nova operacional ⇒ adicionar à lista de RLS na
  migração nova e um teste em `tests/test_isolation.py`. Referências entre tabelas usam
  `tenant_fk(...)` (chave composta) para impossibilitar apontar para outro lava-rápido.
- A API conecta como `washflow_app` (sem BYPASSRLS). Nunca use o usuário dono na API.
- Rotas sempre com `Depends(require(...))`: ele resolve o login e grava o lava-rápido na transação.
  Única exceção: a página pública do cliente (`/api/public/...`) usa `Depends(portal)`, que resolve
  o link pessoal, grava o lava-rápido na transação e limita acessos por IP. A página pública do
  lava-rápido (agendamento, `/api/public/{slug}` e abaixo) usa `Depends(public_shop)`, com o mesmo
  limite por IP. A área do administrador do WashFlow (`/api/admin/...`) usa
  `Depends(require_admin)`: login próprio com código do autenticador e nenhum lava-rápido na
  transação (só mexe em `tenants` e `users`, fora do RLS, e grava o lava-rápido ao criá-lo).
- Links que vão para o cliente usam `ctx.base_url` (configuração `WASHFLOW_PUBLIC_URL` ou o
  cabeçalho `X-App-Origin` que o app envia). Nunca monte endereço à mão.
- Trabalho depois da resposta (push, e-mail) vai para a fila: `notifications.service.notify(...)`
  ou `.email(...)`. O `worker` envia. Erro de envio grava só o tipo do erro, nunca a mensagem.
- Dinheiro em **centavos (int)**. Datas em UTC; exibição no fuso do lava-rápido.
- Ações que criam/mudam dinheiro usam **chave de idempotência**; mudanças em OS checam `version`.
- Nada é apagado de verdade em OS, pagamentos, mídias e serviços extras: anula-se com autor e hora
  + `core.audit.record`. Pedido LGPD de apagar (`privacy`) tira os dados pessoais e mantém o
  histórico de valores anônimo; tabela nova com dado pessoal ⇒ incluir em `privacy` (exportar e
  apagar).
- Erros para o usuário: `DomainError("codigo", "Mensagem curta em português.")`.
- Migrações: `uv run alembic revision --autogenerate -m "..."`; nunca editar migração já aplicada
  em produção (nem reformatar). Confira a ordem do que foi gerado: restrição única usada por chave
  composta precisa vir antes da tabela que aponta para ela.
- `tests/test_isolation.py` falha se alguma tabela fora de `NON_TENANT_TABLES` estiver sem RLS.

## Frontend (src/)

- Organização por funcionalidade: `features/<área>/`. Componentes visuais em `shared/ui/`.
- API tipada a partir do OpenAPI (`src/api/schema.d.ts`, gerado). Nunca escreva tipos da API à mão.
- Tablet: botões de no mínimo 56 px de altura, texto grande, ícone + palavra, nada escondido em
  menus. Pronto/pago **sem "Tem certeza?"**: ação imediata + "Desfazer" no aviso.
- Cores com significado fixo (`shared/ui/StatusPill.tsx`): cinza = aguardando, azul = em andamento,
  verde-azulado = pronto, verde = finalizado, laranja = pagamento pendente, vermelho = cancelado.
- Textos em português do Brasil, curtos, sem jargão técnico.
- A página do cliente (`features/portal/`) é pensada para celular e não exige login.

## Testes obrigatórios por mudança

Regra de negócio nova ⇒ teste em `tests/test_rules.py`; endpoint novo ⇒ teste de fluxo, de permissão
por perfil e de isolamento entre lava-rápidos.

## Nunca

- Commitar `.env`, senhas ou chaves.
- Consultar dados sem o contexto do lava-rápido.
- Colocar CPF, telefone ou e-mail em logs (nem no Sentry, nem em erro de tarefa da fila).
- Mostrar o CPF inteiro na página pública do cliente.
- Quebrar o fluxo entrada → pronto → pago para adicionar uma funcionalidade nova.
