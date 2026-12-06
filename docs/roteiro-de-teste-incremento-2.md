# Roteiro de teste — incremento 2

Para validar no celular e no tablet, com o `iniciar-teste-celular.bat` (dados de demonstração)
ou com o servidor no ar. Marque cada item; se algo sair diferente, anote o passo e mande um print.

Logins (senha `washflow123`): `tablet@demo.com`, `dono@demo.com`, `atendente@demo.com`.
No túnel de teste, os avisos no aparelho (sininho) não aparecem: eles precisam do servidor.

## Link pessoal do cliente
- [ ] No tablet, marque um carro como **Pronto**. A mensagem do WhatsApp termina com o link.
- [ ] Abra o link no celular (sem login): aparece "Olá, nome", o histórico e os dados.
- [ ] O CPF aparece mascarado (`***.982.247-**`).
- [ ] Em **Seus dados → Atualizar**, mude o WhatsApp e salve. No painel, a ficha do cliente mostra o novo número.
- [ ] No painel, ficha do cliente → **Gerar novo link**. O link antigo mostra "Link indisponível".

## Serviço extra
- [ ] No tablet, abra um carro em andamento → **Sugerir serviço** → escolha um serviço, tire uma foto, escreva um recado → **Enviar para o cliente aprovar**. O WhatsApp abre com serviço, valor e link.
- [ ] O cartão do carro no pátio mostra "Serviço extra aguardando o cliente".
- [ ] Pelo link, o cliente vê a foto e toca em **Aprovar**.
- [ ] Em até 15 segundos, a OS no tablet mostra o serviço novo e o total atualizado. O cartão mostra "Cliente aprovou".
- [ ] Sugira outro serviço e toque em **Cliente aprovou** no próprio tablet (resposta dada pessoalmente): o total muda.
- [ ] Tente aprovar pelo link um extra de uma OS já paga: aparece "Este atendimento já foi encerrado".

## Agradecimento
- [ ] Em Ajustes → Estabelecimento, coloque o link de avaliação do Google.
- [ ] Marque um carro como pago: o aviso tem o botão **Agradecer**. Ele abre o WhatsApp com o agradecimento e o link do Google.
- [ ] Na OS finalizada, o botão **Agradecer no WhatsApp** faz o mesmo.

## Mensagens
- [ ] Em Ajustes → Mensagens aparecem "Carro pronto", "Serviço extra" e "Agradecimento". Mude um texto, salve e confira no WhatsApp.

## E-mail (com Docker: caixa de teste em http://localhost:8025)
- [ ] Cadastre um cliente novo pela entrada do carro. Em até 5 segundos chega o e-mail "Bem-vindo ao ..." com o link.
- [ ] Desligue "Enviar e-mail de boas-vindas" em Ajustes e cadastre outro cliente: nenhum e-mail.

## Avisos no aparelho (só com o servidor no ar)
- [ ] No tablet e no celular do dono, toque no sininho e aceite.
- [ ] No tablet, peça o cancelamento de uma OS: o celular do dono recebe o aviso.
- [ ] Aprove um serviço extra pelo link: o tablet recebe o aviso; tocar nele abre a OS.
