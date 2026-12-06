# Incrementos pendentes (2 a 6)

Este documento é o roteiro do que falta construir no WashFlow, depois dos incrementos 0 e 1 que já
estão neste repositório. Cada incremento termina com o sistema funcionando de verdade, testado e
pronto para uso, e só começa quando o anterior cumpre o seu critério de saída.

Referências: [Documento do projeto](https://claude.ai/artifact/W3fBPrNf3Aq9NWEQrpVBnQ) ·
[Arquitetura técnica](https://claude.ai/artifact/UsrFmHkUPjDJdzRRCNsKjV) ·
[Plano de implementação](https://claude.ai/artifact/R86ahF18RdoXS4UrBcr1BV) · [CLAUDE.md](../CLAUDE.md)

| Incremento | Objetivo | Situação |
| --- | --- | --- |
| 0 · Fundação | Banco, login, separação por lava-rápido, CI | Concluído |
| 1 · Operação do dia a dia | Entrada, inspeção, pronto, pago, a receber, painel | Concluído |
| 2 · No lava-rápido | Servidores, link do cliente, serviço extra, uso real | **Código pronto; falta pôr no ar** |
| 3 · Agendamento | Pedido com aceite, avisos, lembretes | **Código pronto** (falta uso real) |
| 4 · Receita recorrente | Assinaturas, pacotes, fidelidade, indicação, promoções | **Código pronto** (falta uso real) |
| 5 · Inteligência e campanhas | Indicadores, campanhas, Ações do dia completas | **Código pronto** (falta uso real) |
| 6 · Pronto para vender | Segurança, LGPD, novo lava-rápido | **Código pronto**; falta revisão externa e advogado |

## Como cada história é entregue

1. Vira uma issue no GitHub com os critérios de aceite deste documento.
2. É implementada num branch próprio, com testes, e entra por pull request com o CI verde.
3. É validada no tablet ou no celular com um roteiro de teste (túnel de teste ou servidor),
   e vai para produção depois da aprovação manual no GitHub.
4. Toda tabela operacional nova tem `tenant_id`, RLS na migração e teste de isolamento.
5. Todo endpoint novo tem teste de fluxo, de permissão por perfil e de isolamento.

---

## Incremento 2 — No lava-rápido

**Objetivo:** colocar o sistema em uso real e incluir o que depende do link pessoal do cliente.

**Situação:** todo o código está pronto e testado (backend com 66 testes; fluxo completo
conferido no navegador). Falta só criar as contas e pôr o servidor no ar, seguindo
[docs/runbooks/servidor-oracle.md](runbooks/servidor-oracle.md). Hospedagem decidida no
[ADR 0006](adr/0006-hospedagem-oracle-gratis.md): servidor grátis da Oracle em vez de dois
servidores pagos.

| História | Situação |
| --- | --- |
| 2.1 Servidor e publicação | Pronto: `infra/prod/` (Compose, HTTPS automático, `setup-server.sh`), Action **Publicar** com aprovação manual. Falta: criar o servidor. |
| 2.2 Fotos no R2 | **Adiado** (ADR 0006): fotos no disco do servidor (200 GB grátis). Volta quando o disco ou a venda pedirem. |
| 2.3 Backup e monitoramento | Pronto: backup diário criptografado (servidor + R2), testado com restauração real; Sentry; `/api/health` com alerta de disco; manual de restauração. Falta: contas R2, healthchecks.io, UptimeRobot. |
| 2.4 Link pessoal do cliente | **Pronto** |
| 2.5 Serviço extra aprovado pelo cliente | **Pronto** |
| 2.6 Agradecimento com avaliação | **Pronto** |
| 2.7 Notificações push | **Pronto** (chaves geradas pelo `setup-server.sh`) |
| 2.8 E-mail transacional | **Pronto**: fila + worker + Mailpit local; boas-vindas com o link. Falta: conta Resend e domínio próprio. |

### O que foi construído

**2.4 Link pessoal do cliente**
- Tabela `customer_links`: o banco guarda só o hash; o código do link é recalculado pelo
  servidor (HMAC com `WASHFLOW_SECRET_KEY`), então o mesmo cliente recebe sempre o mesmo link.
- Página pública `/c/{slug}/m/{token}`: histórico, fotos e danos da inspeção, serviços extras
  para aprovar, dados para atualizar (o CPF aparece mascarado e não muda pelo link).
  Limite de acessos por IP; 10 links errados em 10 minutos bloqueiam o IP.
- `{link}` preenchido nas mensagens; no painel, a ficha do cliente tem o link para copiar,
  enviar no WhatsApp ou trocar por um novo (o anterior para na hora).

**2.5 Serviço extra**
- Tabela `order_extras`. No tablet: **Sugerir serviço** → escolhe o serviço (preço do tipo do
  veículo), foto opcional e recado → o WhatsApp abre com o pedido e o link.
- O cliente aprova ou recusa na página do link; aprovado, o serviço entra na OS e no total.
  O tablet também registra a resposta dada pessoalmente ou por telefone.
- O cartão do pátio mostra "aguardando o cliente" e "cliente aprovou"; o tablet recebe aviso.

**2.6 Agradecimento** — depois de **Pago**, o aviso traz o botão **Agradecer**, que abre o
WhatsApp com o agradecimento, o link de avaliação do Google e o link pessoal. Também na OS.

**2.7 Notificações** — sininho na barra do tablet e do painel. Avisos: pedido de cancelamento
(dono e atendente) e resposta do cliente ao serviço extra (todos).

**2.8 E-mail** — fila `jobs` (com RLS) processada pelo container `worker`, com novas
tentativas e sem gravar e-mail em registro de erro. Primeiro uso: boas-vindas ao cliente novo
com o link pessoal (pode ser desligado em Ajustes).

### Critério de saída
Duas semanas de uso real em paralelo com o controle atual do lava-rápido, com o faturamento do sistema
igual ao do controle; restauração de backup testada no servidor; ajustes pedidos pela equipe aplicados.

---

## Incremento 3 — Agendamento

**Objetivo:** o cliente agenda sozinho, sem risco de chegar e não ter vaga.

**Situação:** código pronto e testado (`tests/test_scheduling.py` e regras em `tests/test_rules.py`).
Roteiro de teste no aparelho: [roteiro-de-teste-incremento-3.md](roteiro-de-teste-incremento-3.md).
Decisões tomadas na implementação:
- "Carros agendados por horário" = quantos carros agendados podem estar no lava-rápido ao mesmo
  tempo; o agendamento ocupa a soma dos tempos estimados dos serviços (no mínimo um intervalo).
- A trava é por lava-rápido (`pg_advisory_xact_lock`) durante a reserva: simples e suficiente
  para o volume de um lava-rápido.
- O cliente recebe uma página própria do agendamento (`/c/{slug}/a/{código}`), onde vê a situação
  e pode cancelar até o prazo definido pelo dono. Não precisa de CPF para agendar; o cadastro
  completo é feito no **Chegou**, como em qualquer entrada.
- Confirmação e recusa também vão por e-mail (além do WhatsApp aberto pelo atendente).
- O lembrete da véspera sai por e-mail a partir das 10h do dia anterior.

### Histórias

**3.1 Regras de agendamento (aba Agendamento do dono)**
- Tabelas `business_hours` (dia da semana, abertura, fechamento, pausas), `closed_days` e
  `scheduling_settings` (agendamento online ligado, carros agendados por horário, intervalo entre
  horários, antecedência mínima em horas de funcionamento, prazo para cancelar).
- *Aceite:* mudar a capacidade muda os horários oferecidos na hora.

**3.2 Página pública do lava-rápido e agendamento em 4 passos**
- `/c/{slug}`: logo, endereço, horários e botão Agendar.
- Passos: veículo (placa e tipo) → serviço com preço → dia e horário → nome, WhatsApp e e-mail.
- Horários livres calculados pela capacidade e pelo tempo estimado dos serviços.
- O cliente só vê horários que comecem pelo menos 2 horas de funcionamento depois do pedido.
- *Aceite:* agendamento completo no celular em menos de 1 minuto.

**3.3 Pedido com aceite obrigatório**
- Tabela `appointments` com situação: `requested`, `confirmed`, `rejected`, `expired`, `cancelled`,
  `arrived`, `no_show`.
- O pedido segura a vaga enquanto espera resposta (reserva com trava no banco para dois pedidos
  simultâneos nunca ocuparem a mesma vaga).
- Aviso sonoro no tablet e push no celular do dono; aceitar ou recusar (com sugestão de outro horário)
  abre o WhatsApp com a mensagem pronta.
- *Aceite:* dois pedidos ao mesmo tempo para a última vaga: só um entra.

**3.4 Expiração em 1 hora**
- O worker expira pedidos sem resposta após 1 hora contada só dentro do horário de funcionamento.
- O cliente vê o aviso na página com botão de WhatsApp do lava-rápido e recebe o mesmo aviso por e-mail.
- *Aceite:* pedido feito às 22h para o dia seguinte não expira de madrugada.

**3.5 Do agendamento à OS**
- Agendamentos confirmados aparecem no Início do tablet; **Chegou** abre a entrada já preenchida.
- **Não compareceu** registra a falta.
- Agendamento feito pelo atendente entra já confirmado.

**3.6 Lembrete na véspera**
- E-mail automático na véspera; envio pelo WhatsApp disponível na lista de agendamentos.

### Critério de saída
20 agendamentos reais sem conflito de vaga e nenhum pedido sem resposta ou sem aviso ao cliente.

---

## Incremento 4 — Receita recorrente

**Objetivo:** fazer o cliente voltar e pagar antes.

**Situação:** código pronto e testado (`tests/test_recurring.py` e regras em `tests/test_rules.py`).
Roteiro de teste no aparelho: [roteiro-de-teste-incremento-4.md](roteiro-de-teste-incremento-4.md).
Decisões tomadas na implementação:
- A primeira mensalidade vence no dia em que a assinatura começa; as seguintes, no dia de vencimento
  escolhido (1 a 28). As mensalidades são geradas ao abrir a assinatura ou a lista de vencidas.
- A forma `subscription` só vale quando **todos** os serviços da OS estão no plano e não há produtos;
  o que não estiver coberto é cobrado numa OS separada. Com a mensalidade atrasada ou a assinatura
  cancelada, a lavagem é cobrada normalmente até a mensalidade ser recebida.
- O faturamento do período soma pagamentos de OS + mensalidades pagas + vendas de pacote. O ticket
  médio continua sendo só das OS pagas com dinheiro de verdade.
- Promoção: vale a de maior desconto (nunca acumula), só sobre serviços. No agendamento vale o
  horário marcado; na entrada sem agendamento, a hora da entrada.
- Indicação: o código vale só na primeira visita do cliente novo; os dois descontos ficam
  disponíveis a partir da próxima lavagem e voltam se a OS em que foram usados for cancelada.
- Fidelidade: carimbo ao pagar (lavagens de pacote contam; grátis e de assinatura não); desfazer o
  pagamento anula o carimbo. O prêmio é usado como forma `loyalty` na OS que tem o serviço prêmio.

### Histórias

**4.1 Planos de assinatura**
- Tabelas `subscription_plans` (nome, serviços incluídos, limite por ciclo ou ilimitado, ativo),
  `subscription_plan_prices` (valor por tipo de veículo), `subscriptions` (plano, veículo, início,
  dia de vencimento, situação) e `subscription_charges` (mensalidades e pagamentos).
- Situação: Em dia; Atrasada no dia seguinte ao vencimento sem pagamento; Cancelada.
- Na entrada: o cartão mostra a situação e as lavagens usadas no ciclo; a forma de pagamento
  `subscription` (já prevista) entra com valor zero.
- Lista de mensalidades vencidas com mensagem de cobrança.
- *Aceite:* faturamento = mensalidade quando paga; a lavagem do assinante não soma de novo.

**4.2 Pacotes pré-pagos**
- Tabelas `package_plans` (ex.: 5 lavagens completas para Médio) e `customer_packages` (saldo).
- Venda entra no faturamento; cada uso desconta o saldo e usa a forma `package` com valor zero.

**4.3 Fidelidade por frequência**
- Regra configurável: N lavagens pagas dão uma grátis; serviços que contam; serviço prêmio;
  validade opcional. Lavagens grátis e de assinatura não contam; de pacote contam.
- Registro em `loyalty_entries` (histórico, nunca só um saldo).
- Aviso de lavagem grátis na entrada; forma `loyalty` com valor zero; cartela de carimbos no link.

**4.4 Indicação**
- Código por cliente no link; o cliente novo informa o código na primeira visita; os dois ganham o
  desconto definido pelo dono na próxima lavagem.

**4.5 Promoção por horário**
- Descontos por dia da semana e faixa de horário, aplicados automaticamente na entrada e no agendamento.

### Critério de saída
Cenários de dinheiro sem nenhum valor contado em dobro (assinatura, pacote, lavagem grátis, desconto e
promoção juntos) e cartela de fidelidade correta para 10 clientes conferidos à mão.

---

## Incremento 5 — Inteligência e campanhas

**Objetivo:** transformar os dados acumulados em decisões e vendas.

**Situação:** código pronto e testado (`tests/test_insights.py` e regras em `tests/test_rules.py`).
Telas: **Números** no painel do dono (Indicadores e Campanhas) e as Ações do dia em **Hoje**.
Roteiro de teste no aparelho: [roteiro-de-teste-incremento-5.md](roteiro-de-teste-incremento-5.md).
Decisões tomadas na implementação:
- Período padrão: últimos 30 dias, comparado com os 30 dias anteriores; atalhos de 7 dias, este mês
  e mês passado, ou datas à mão (até 1 ano).
- "Voltou" = nova visita em até 60 dias depois da primeira visita do período; quem ainda não teve
  60 dias para voltar (e não voltou) fica fora da conta. Inativo = sem visita há mais de 60 dias.
- O retorno da campanha conta quem teve visita em até 30 dias depois da mensagem enviada.
- A lista de quem recebe a campanha é fixada ao criar; só entra quem aceitou promoções. O envio é
  um a um: o toque abre o WhatsApp e marca como enviado (tocar de novo não muda a hora).
- Ações do dia novas: pedidos de horário, mensalidades atrasadas, lembrete de retorno (passou do
  intervalo de costume do cliente + 3 dias, ou 30 dias para quem veio uma vez; até 90 dias),
  prêmio perto (falta 1 lavagem) e candidato a plano (3 lavagens em 60 dias, sem assinatura,
  só quando existe plano ativo). Depois do contato a sugestão some por 14 dias (`contact_logs`).
  Lembrete de retorno e oferta de plano só para quem aceitou promoções.
- Indicadores e campanhas são do dono; o atendente vê as Ações do dia e pode enviar campanhas já
  criadas.

### Histórias

**5.1 Indicadores**
- Serviços mais executados e de maior faturamento; dias e horários de maior movimento (mapa de calor
  dia × hora); clientes mais fiéis.
- Ticket médio; faturamento por tipo de veículo; clientes novos × recorrentes; taxa de retorno em 60
  dias; intervalo médio entre visitas; clientes inativos; tempo médio de serviço; agendamentos;
  assinaturas; fidelidade; descontos; vendas extras; retorno das campanhas.
- Escolha de período e comparação com o período anterior.

**5.2 Campanhas**
- Filtros: lavagens mínimas, valor gasto, período, sem visita há X dias, aniversariantes.
- Só clientes que aceitaram promoções; envio semiautomático um a um; histórico em `campaigns` e
  `campaign_recipients`.

**5.3 Ações do dia completas**
- Pedidos pendentes, mensalidades vencidas, a receber, clientes perto do prêmio, candidatos a
  assinatura e lembretes de retorno, cada um com botão de ação.

### Critério de saída
Os números de um mês batem com uma conferência manual, e o dono usa as Ações do dia por 2 semanas.

---

## Incremento 6 — Pronto para vender

**Objetivo:** deixar o sistema seguro e simples de oferecer a um segundo lava-rápido.

**Situação:** código pronto e testado (`tests/test_privacy_admin.py` e regras em `tests/test_rules.py`).
O que foi entregue e o que ainda depende de gente:
- 6.1 Revisão **interna** feita, com roteiro para a externa: [revisao-de-seguranca.md](revisao-de-seguranca.md).
  Corrigido nela: limite de senhas erradas no login. *Falta:* contratar a revisão externa.
- 6.2 LGPD: **Baixar dados** e **Apagar dados** na ficha do cliente (só o dono). Apagar tira
  nome, WhatsApp, e-mail, CPF, aniversário e placa (também das OS e agendamentos antigos),
  cancela o link e o código de indicação; os valores ficam, anônimos. Bloqueia com carro no
  pátio, valor a receber ou assinatura ativa. Rascunhos de [termos de uso](legal/termos-de-uso.md)
  e [contrato de tratamento de dados](legal/contrato-tratamento-de-dados.md). *Falta:* revisão
  de um advogado.
- 6.3 Área do administrador em `/admin`: senha (12+) e código do aplicativo autenticador (TOTP,
  segredo cifrado, código de uso único, limite por IP). Cria o lava-rápido com dono (senha
  inicial gerada e mostrada uma vez), WhatsApp, endereço, serviços e preços comuns e horário
  padrão. Administrador criado pelo comando `create-admin` no servidor. O dono troca a senha
  em Ajustes › Logins.
- 6.4 [Teste de carga leve](../backend/scripts/carga.py) (resultado na revisão de segurança),
  manuais [sistema fora do ar](runbooks/sistema-fora-do-ar.md),
  [novo lava-rápido](runbooks/novo-lava-rapido.md), [pedido LGPD](runbooks/pedido-lgpd.md) e
  [guia rápido da equipe](guia-rapido-equipe.md). Checklist de publicação:
  [checklist-de-implantacao.md](checklist-de-implantacao.md).
- *Ainda não existe:* exclusão automática de fotos antigas da inspeção.

### Histórias

**6.1 Revisão de segurança externa** por um desenvolvedor experiente, com correção do que for
encontrado (foco em isolamento entre lava-rápidos, login, link do cliente e backups).

**6.2 LGPD**
- Exportar e apagar os dados de um cliente quando pedido.
- Termos de uso e contrato de tratamento de dados entre o WashFlow e cada lava-rápido.

**6.3 Administração do WashFlow**
- Área do administrador (login com verificação em duas etapas) para criar um lava-rápido com marca,
  link e dados iniciais (tipos de veículo, mensagens padrão, primeiro login do dono).

**6.4 Operação**
- Teste de carga leve, runbooks de recuperação completos e guia rápido de uso para a equipe.

### Critério de saída
Um segundo lava-rápido configurado em menos de 1 hora e a revisão de segurança sem falha grave em aberto.

---

## Fora da versão 1 (etapas futuras)

Emissão de NFS-e, pagamento online, WhatsApp automático (API oficial), despesas e caixa, fidelidade por
pontos, inspeção final e áudio, integração com clima, impressão térmica e cobrança do próprio WashFlow
para os lava-rápidos.
