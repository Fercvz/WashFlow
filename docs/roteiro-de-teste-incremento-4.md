# Roteiro de teste no aparelho — Incremento 4 (receita recorrente)

Use o lava-rápido de demonstração (`dono@demo.com` no celular, `tablet@demo.com` no tablet).
Anote no fim o faturamento do dia antes e depois de cada passo: nenhum valor pode contar em dobro.

## 1. Plano de assinatura
1. Celular do dono › **Clube › Planos e pacotes › Novo plano**: "Lavagem ilimitada", serviço
   Lavagem simples, preço por tipo de veículo.
2. **Clientes › (cliente) › Assinar plano**: escolha o carro, início hoje, vencimento dia 10.
3. **Clube › Assinaturas › Vencidas**: a primeira mensalidade aparece. Toque **Receber** e escolha
   Pix. O faturamento do dia sobe o valor da mensalidade.
4. Tablet: entrada do carro do assinante, só Lavagem simples. Ao pagar, aparece **Assinatura ·
   Lavagem ilimitada**. Toque nela: a OS fica paga com R$ 0 e o faturamento **não** muda.
5. Adicione um produto à OS e tente pagar com a assinatura: o sistema recusa.
6. Com a mensalidade atrasada, a assinatura também é recusada até a mensalidade ser recebida.

## 2. Pacote pré-pago
1. **Clube › Planos e pacotes › Novo pacote**: 5 lavagens completas para Médio.
2. Na ficha de um cliente, **Vender pacote** (Pix). O faturamento sobe o valor do pacote.
3. Entrada no tablet com o serviço do pacote: pague com **Pacote · (nome)**. O saldo cai
   para 4 e o faturamento não muda. Desfaça o pagamento: o saldo volta a 5.

## 3. Fidelidade
1. **Clube › Fidelidade e indicação**: ligue a fidelidade com 3 lavagens e um serviço prêmio.
2. Pague 3 OS do mesmo cliente com dinheiro. Abra o link do cliente: a cartela mostra 3 carimbos
   e o aviso do prêmio.
3. Na 4ª entrada com o serviço prêmio, pague com **Lavagem grátis**: a cartela zera.

## 4. Indicação
1. Defina o desconto da indicação (ex.: R$ 10). O link do cliente A mostra o código dele.
2. Entrada de um cliente novo B informando o código de A. Pague normalmente.
3. Na próxima OS de B e na próxima de A, a OS mostra **Usar desconto de indicação**. Use e
   confira o total com R$ 10 a menos. Cancele uma dessas OS: o desconto volta.

## 5. Promoção por horário
1. **Clube › Promoções**: 15% às terças das 8h às 12h.
2. Agende pelo link público para terça às 9h: a página do agendamento mostra o desconto.
3. Entrada pelo **Chegou** desse agendamento: a OS já vem com a promoção.
