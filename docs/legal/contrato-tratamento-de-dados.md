# Contrato de Tratamento de Dados Pessoais (rascunho)

> **Rascunho para revisão de um advogado.** Reflete o funcionamento real do sistema em
> dezembro de 2026; atualize se o sistema mudar.

Entre o **Estabelecimento** (lava-rápido, *controlador*) e o **WashFlow** (*operador*), nos
termos da Lei 13.709/2018 (LGPD), artigos 37 a 40.

## 1. Objeto
O WashFlow trata dados pessoais de clientes do Estabelecimento apenas para prestar o serviço
descrito nos [Termos de Uso](termos-de-uso.md), seguindo as instruções do Estabelecimento.

## 2. Dados tratados
| Titular | Dados | Para quê |
| --- | --- | --- |
| Clientes do lava-rápido | nome, WhatsApp, e-mail, CPF, data de nascimento, aceite de promoções | identificar o cliente, avisar que o carro está pronto, fidelidade, aniversário |
| Clientes do lava-rápido | placa, modelo, cor, fotos e vídeos do carro, pertences anotados | inspeção de entrada e proteção contra reclamações |
| Clientes do lava-rápido | lavagens, valores, pagamentos, agendamentos, assinaturas, pacotes | operação e contas do Estabelecimento |
| Equipe do lava-rápido | nome, e-mail de login, registro das ações (quem fez o quê e quando) | segurança e auditoria |

Não tratamos dados sensíveis (art. 5º, II). Dados de cartão não passam pelo sistema.

## 3. Bases legais (definidas pelo controlador)
- Execução de contrato (art. 7º, V): cadastro, OS, pagamentos, agendamento.
- Legítimo interesse (art. 7º, IX): fotos da inspeção, lembrete de retorno, indicadores.
- Consentimento (art. 7º, I): mensagens de promoção e campanhas, só com "aceita promoções".
- Cumprimento de obrigação legal (art. 7º, II): guarda dos registros de pagamento.

## 4. Obrigações do WashFlow
1. Tratar os dados só conforme as instruções do Estabelecimento e este contrato.
2. Manter a separação entre estabelecimentos no banco de dados (cada um só vê os próprios dados).
3. Medidas de segurança: HTTPS, senhas com Argon2, links de cliente sem senha protegidos por
   código longo e limite de tentativas, backup diário cifrado, registro de auditoria, login do
   administrador com verificação em duas etapas.
4. Não colocar CPF, telefone ou e-mail em registros de erro.
5. Avisar o Estabelecimento em até 48 horas sobre qualquer incidente de segurança que possa
   afetar os dados, com o que se sabe e o que está sendo feito.
6. Ajudar o Estabelecimento a responder pedidos dos titulares: o sistema permite **exportar**
   (arquivo com todos os dados do cliente) e **apagar** os dados pessoais na ficha do cliente.
7. Garantir que a equipe do WashFlow com acesso aos dados tenha dever de sigilo.

## 5. Suboperadores
O Estabelecimento autoriza os seguintes suboperadores, com dados armazenados no Brasil
sempre que o fornecedor permitir:

| Fornecedor | Uso | Local |
| --- | --- | --- |
| Oracle Cloud | servidor e banco de dados | São Paulo (Brasil) |
| Cloudflare R2 | cópia de segurança cifrada | conforme o fornecedor |
| Resend (opcional) | envio de e-mails | Estados Unidos |
| Sentry (opcional) | avisos de erro, sem CPF, telefone ou e-mail | Estados Unidos |

Mudanças de suboperador são avisadas com 30 dias de antecedência.

## 6. Prazo de guarda
- Enquanto o contrato durar, os dados ficam pelo tempo que o Estabelecimento definir.
- Fotos e vídeos de inspeção ficam junto da OS. *Pendente:* a exclusão automática depois de um
  prazo ainda não existe no sistema; até lá, o prazo é o do contrato. A OS já pode ser marcada
  para guardar as fotos (ex.: reclamação em andamento), o que servirá de exceção quando a
  exclusão automática existir.
- Quando o cliente pede para apagar, os dados pessoais saem e o histórico de valores fica
  anônimo (obrigação contábil).
- No fim do contrato: cópia completa ao Estabelecimento e exclusão em até 60 dias.

## 7. Direitos dos titulares
Pedidos que chegarem ao WashFlow são repassados ao Estabelecimento em até 2 dias úteis. O
roteiro de atendimento está em [docs/runbooks/pedido-lgpd.md](../runbooks/pedido-lgpd.md).

## 8. Auditoria
O Estabelecimento pode pedir, uma vez por ano, um relatório das medidas de segurança adotadas.
