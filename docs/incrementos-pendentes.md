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
| 2 · No lava-rápido | Servidores, link do cliente, serviço extra, uso real | **Próximo** |
| 3 · Agendamento | Pedido com aceite, avisos, lembretes | Pendente |
| 4 · Receita recorrente | Assinaturas, pacotes, fidelidade, indicação, promoções | Pendente |
| 5 · Inteligência e campanhas | Indicadores, campanhas, Ações do dia completas | Pendente |
| 6 · Pronto para vender | Segurança, LGPD, novo lava-rápido | Pendente |

## Como cada história é entregue

1. Vira uma issue no GitHub com os critérios de aceite deste documento.
2. É implementada num branch próprio, com testes, e entra por pull request com o CI verde.
3. Vai para a homologação e é validada no tablet ou no celular com um roteiro de teste.
4. Toda tabela operacional nova tem `tenant_id`, RLS na migração e teste de isolamento.
5. Todo endpoint novo tem teste de fluxo, de permissão por perfil e de isolamento.

---

## Incremento 2 — No lava-rápido

**Objetivo:** colocar o sistema em uso real e incluir o que depende do link pessoal do cliente.

### Histórias

**2.1 Servidores de homologação e produção**
- Servidor de produção (Vultr São Paulo, 2 vCPU/4 GB) e de homologação (1 vCPU/2 GB) com Docker
  Compose, Caddy e HTTPS automático; domínio na Cloudflare.
- Publicação pelo GitHub Actions: merge no `main` publica em homologação; produção só com aprovação
  manual (GitHub Environments). Migrações rodam na publicação.
- Segredos só nos GitHub Secrets e num `.env` protegido no servidor.
- *Aceite:* um merge aparece em homologação sozinho; produção só muda depois do botão de aprovação.

**2.2 Armazenamento no Cloudflare R2**
- Implementação `R2Storage` da interface `Storage` (já existe a `LocalStorage`).
- Envio direto do tablet para o R2 com URL assinada; a API confirma o envio e calcula o SHA-256.
- Regra de ciclo de vida do R2 apaga arquivos após 60 dias; OS com `retain_media` ficam fora.
- *Aceite:* foto enviada aparece na OS; arquivo de OS marcada para guardar não é apagado.

**2.3 Backup, monitoramento e alertas**
- WAL-G com cópia contínua para um bucket R2 separado, criptografado, retenção de 30 dias.
- Sentry no backend e no frontend; verificação de disponibilidade a cada minuto; alerta de disco.
- Runbook de restauração em `docs/runbooks/`.
- *Aceite:* restauração completa testada em homologação; erro forçado chega no Sentry.

**2.4 Link pessoal do cliente**
- Tabela `customer_links` (token aleatório longo, só o hash no banco, revogável, sem senha).
- Página pública `/c/{slug}/m/{token}`: histórico de lavagens, fotos e danos da inspeção, dados
  cadastrais para atualizar. Limite de tentativas por IP.
- A mensagem de carro pronto passa a preencher `{link}`.
- *Aceite:* o link abre sem login, mostra só os dados daquele cliente e para de funcionar se revogado.

**2.5 Serviço extra aprovado pelo cliente**
- Na OS em andamento, o lavador propõe um serviço com foto e observação (`order_extras`).
- O WhatsApp abre com a mensagem de serviço extra e o link; o cliente toca em **Aprovar** ou
  **Recusar** na página do link.
- Aprovado: o serviço entra na OS e no total; o tablet recebe aviso.
- *Aceite:* aprovar pelo link atualiza o total da OS sem ninguém mexer no tablet.

**2.6 Agradecimento com avaliação**
- Ao marcar pago, o tablet oferece enviar agradecimento com o link de avaliação do Google
  (`google_review_url` do estabelecimento, já existe no cadastro).

**2.7 Notificações push**
- Web Push (VAPID) para o tablet e o celular do dono: pedido de cancelamento, serviço extra aprovado.
- Tabela `push_subscriptions` por login.

**2.8 E-mail transacional**
- Serviço `Mailer` com Resend em produção e Mailpit no ambiente local; fila no PostgreSQL processada
  por um worker (container próprio no Compose).

### Critério de saída
Duas semanas de uso real em paralelo com o controle atual do lava-rápido, com o faturamento do sistema
igual ao do controle; restauração de backup testada; ajustes pedidos pela equipe aplicados.

---

## Incremento 3 — Agendamento

**Objetivo:** o cliente agenda sozinho, sem risco de chegar e não ter vaga.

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
