# Roteiro de teste — Incremento 1 (operação do dia a dia)

Use o tablet (pelo túnel) e o celular. Marque cada item; anote problemas como issue no GitHub com
gravidade **Bloqueia**, **Atrapalha** ou **Visual**.

## Tablet (login `tablet@demo.com`)

- [ ] Abrir o app e instalar na tela inicial; ele abre direto no pátio.
- [ ] **Carro conhecido:** Nova entrada → digitar `ABC1C34` (forma Mercosul da `ABC-1234`) → o carro da
      Ana aparece com a sugestão de serviço → escolher Lavagem completa → Pular fotos → tocar em um nome.
      A OS aparece em Em andamento em até 30 segundos do início.
- [ ] **Carro novo:** digitar uma placa nova, preencher tipo, modelo, cor e todos os dados do cliente.
      Sem algum dado, o botão Continuar mostra o que falta. Meta: até 90 segundos.
- [ ] **Mesmo cliente, outro carro:** cadastrar uma segunda placa com o mesmo CPF; o painel mostra os dois
      carros no mesmo cliente.
- [ ] **Fotos:** tirar fotos de frente e traseira, um vídeo curto, marcar um risco no desenho, escolher
      pertences e ficha da chave. Na OS, as fotos aparecem; o Relatório PDF abre com fotos e danos.
- [ ] **Vídeo longo:** um vídeo de mais de 60 segundos é recusado com aviso.
- [ ] **Pronto:** tocar em Pronto → o WhatsApp abre com nome, carro, placa e valor. Desfazer no aviso
      devolve a OS para Em andamento.
- [ ] **Pago:** Pago e retirado → Pix. A OS sai do pátio. Desfazer no aviso devolve para Prontos.
- [ ] **Pagar depois:** a OS some do pátio e aparece em A receber no painel.
- [ ] **Desconto:** dar 10%, escolher quem deu; o total muda e o nome aparece na OS.
- [ ] **Cancelamento:** Pedir cancelamento com motivo; o cartão mostra "aguardando o dono".
- [ ] **Toque duplo:** tocar duas vezes rápido no nome em Quem atende cria uma OS só.
- [ ] **Internet:** desligar o Wi-Fi; aparece o aviso vermelho e as fotos são enviadas quando volta.
- [ ] O tablet não abre o painel (faturamento, clientes, ajustes).

## Celular do dono (login `dono@demo.com`)

- [ ] Hoje: faturamento, lavagens, ticket médio e A receber batem com o que foi feito no tablet.
- [ ] Aprovar o pedido de cancelamento; a OS sai do pátio e não conta no faturamento.
- [ ] Receber uma OS em A receber; o valor entra no faturamento do dia.
- [ ] Ajustes: mudar o preço de um serviço para um tipo; a próxima entrada usa o preço novo e as OS
      antigas não mudam.
- [ ] Ajustes: desativar um funcionário; ele some da lista do tablet.
- [ ] Ajustes › Logins: desativar o login do tablet; o tablet volta para a tela de login.
- [ ] Ajustes › Mensagens: editar o texto de carro pronto; o próximo Pronto usa o texto novo.

## Critério de pronto do incremento

Um dia simulado com 30 carros fictícios sem erro, entrada de cliente novo em até 90 segundos por um
lavador sem treinamento e o faturamento do dia igual à soma manual.
