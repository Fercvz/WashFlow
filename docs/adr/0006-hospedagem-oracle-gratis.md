# ADR 0006 — Hospedagem inicial num servidor grátis da Oracle

**Situação:** aceita (dezembro de 2026). Substitui a parte de servidores do ADR 0004.

## Contexto

O plano original previa dois servidores pagos (Vultr, cerca de US$ 36/mês). Na fase de
validação com o primeiro lava-rápido, o dono pediu custo zero. Também foram avaliados Vercel
e Supabase.

## Decisão

Um único servidor Oracle Cloud "Always Free" (Ampere A1, 2 OCPU e 12 GB, região São Paulo)
rodando o mesmo Docker Compose de sempre: PostgreSQL, API, worker, Caddy (HTTPS automático)
e backup diário criptografado para o Cloudflare R2. Endereço grátis no DuckDNS.

- Fotos e vídeos ficam no disco do servidor (`LocalStorage`, 200 GB grátis). A
  implementação no R2 (história 2.2) fica para quando o disco ou a venda pedirem.
- Sem servidor de homologação por enquanto: a publicação passa pelo CI e por uma aprovação
  manual no GitHub (ambiente `producao`).
- A conta é convertida para *Pay As You Go* com alerta de orçamento: continua grátis, e a
  Oracle não desliga servidores considerados ociosos.

## Por que não Vercel + Supabase

- O plano grátis da Vercel não permite uso comercial; requisições acima de 4,5 MB não passam
  (vídeos); não há processo contínuo para a fila de avisos.
- O Supabase grátis tem 1 GB para arquivos (as fotos de 60 dias passam disso), pausa após
  uma semana parado e não tem backup automático.
- Juntos, no uso real, custariam cerca de US$ 45/mês e exigiriam mudar a arquitetura.

## Consequências

- Custo zero; o sistema roda sem mudanças de código.
- A Oracle pode mudar as regras do plano grátis (já reduziu os limites em 2026). Por isso o
  backup fica fora da Oracle, e mudar para um servidor pago é subir o mesmo Compose em outra
  máquina e restaurar o backup (cerca de uma hora).
- Ponto único de falha: se o servidor cair, o sistema cai. O monitor (UptimeRobot) avisa e o
  manual de restauração cobre a perda total.
