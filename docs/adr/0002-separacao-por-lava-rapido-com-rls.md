# 0002 — Separação por lava-rápido com Row-Level Security

**Decisão:** banco compartilhado, `tenant_id` em toda tabela operacional, políticas de RLS com
`FORCE ROW LEVEL SECURITY`, chaves estrangeiras compostas `(tenant_id, id)` e a API conectando com um
usuário sem `BYPASSRLS`. O lava-rápido da sessão é gravado com `SET LOCAL app.tenant_id` no início de
cada transação.

**Motivo:** um erro de filtro no código não pode vazar dados de um lava-rápido para outro. Com RLS, o
próprio banco recusa. As tabelas de login (`tenants`, `users`, `user_sessions`) ficam fora do RLS
porque o login acontece antes de saber o lava-rápido; todas as consultas a elas filtram por
`tenant_id` no código e são cobertas por testes.
