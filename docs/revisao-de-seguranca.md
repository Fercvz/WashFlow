# Revisão de segurança (história 6.1)

**Situação:** revisão **interna** feita (dezembro de 2026). A revisão **externa**, por um
desenvolvedor experiente de fora do projeto, ainda precisa ser contratada antes de vender
para o segundo lava-rápido. Este documento serve de roteiro para ela.

## O que já está garantido por código e testado
| Área | Como | Teste |
| --- | --- | --- |
| Separação por lava-rápido | RLS forçado em toda tabela operacional; API conecta sem BYPASSRLS; chaves compostas (`tenant_fk`) | `tests/test_isolation.py` (falha se faltar RLS em tabela nova) e um teste de isolamento por módulo |
| Login | Argon2; cookie `HttpOnly` + `SameSite=Lax` (+ `Secure` em produção); sessão revogável; desativar login derruba na hora; 20 senhas erradas por IP a cada 10 min bloqueiam | `tests/test_permissions_and_media.py`, `tests/test_privacy_admin.py` |
| Administrador | Login separado (`/api/admin`, cookie próprio com `SameSite=Strict`), senha de 12+ caracteres, código TOTP de uso único, segredo cifrado com a chave do servidor, 10 tentativas por IP a cada 10 min; login de admin não abre dados de lava-rápido e vice-versa | `tests/test_privacy_admin.py` |
| Link do cliente | Código HMAC de 256 bits; banco guarda só o hash; limite por IP e bloqueio de quem erra muito; nunca mostra CPF inteiro | `tests/test_increment2.py`, `tests/test_isolation.py` |
| Página pública de agendamento | Limite por IP; código do agendamento HMAC; não revela dados de outros clientes | `tests/test_scheduling.py` |
| Dinheiro | Idempotência em pagamentos, mensalidades e pacotes; `version` nas OS; nada apagado de verdade | `tests/test_orders.py`, `tests/test_recurring.py` |
| Dados pessoais em logs | Erros da fila gravam só o tipo do erro; nada de CPF/telefone/e-mail em logs | revisão de código |
| LGPD | Exportar e apagar dados do cliente (só o dono), com auditoria | `tests/test_privacy_admin.py` |

## O que a revisão externa deve olhar (prioridade)
1. **Isolamento:** tentar ler ou alterar dados de outro lava-rápido por qualquer rota, inclusive
   trocando IDs no corpo das requisições e nos links públicos.
2. **Login e sessões:** força bruta no `/api/auth/login` (limite atual: 20 erros por IP a cada
   10 min), fixação de sessão, logout, troca de senha.
3. **Área do administrador:** força bruta, repetição de código, CSRF.
4. **Upload de fotos e vídeos:** tipo e tamanho dos arquivos, caminho onde são salvos.
5. **Backups:** cifragem, onde fica a chave, teste de restauração.
6. **Servidor:** portas abertas, atualizações automáticas, SSH só com chave.
7. **Dependências:** `npm audit` e `uv pip list --outdated` / avisos do GitHub.

## Pendências conhecidas (corrigir ou aceitar com justificativa)
- A exclusão automática de fotos antigas da inspeção ainda não existe.
- O limite por IP fica na memória do processo (um servidor só); com mais de um servidor da API
  precisará ir para o banco ou Redis.
- Trocar a `WASHFLOW_SECRET_KEY` invalida links de clientes e o 2FA do administrador (é o
  esperado, mas precisa estar no manual: está em `runbooks/sistema-fora-do-ar.md`).

## Teste de carga leve
`backend/scripts/carga.py`, com 10 usuários por 45 s no computador de desenvolvimento
(4 núcleos, banco local), dezembro de 2026: **0 falhas** em 2.900 requisições; p95 de
431 ms na abertura de OS e de 422 ms nos indicadores; demais rotas abaixo de 200 ms. Repetir
no servidor de produção antes do segundo lava-rápido.
