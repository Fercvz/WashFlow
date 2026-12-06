# Roteiro de teste — Incremento 3 (agendamento)

Use o túnel de teste ou o servidor. Leva uns 15 minutos.

1. **Regras (dono, celular ou computador):** Painel › Agenda › Regras. Marque os dias e horários,
   a pausa do almoço, "Carros ao mesmo tempo" = 1 e ligue "Clientes podem agendar". Salve e copie
   o endereço da página.
2. **Agendar como cliente (outro celular, sem login):** abra o endereço copiado. Placa, tipo,
   serviço, dia e horário, nome, WhatsApp e e-mail. Deve levar menos de 1 minuto.
   - Os horários começam pelo menos 2 horas de funcionamento depois de agora.
   - A página do agendamento mostra "Pedido enviado".
3. **Aviso no tablet:** em até 20 segundos aparece "Pedidos de agendamento" com um bipe;
   o dono recebe a notificação no celular (se os avisos estiverem ligados).
4. **Vaga segurada:** em outro celular, tente o mesmo horário: ele não aparece mais.
   Em Regras, mude para 2 carros: o horário volta a aparecer na hora.
5. **Aceitar:** no tablet, toque **Aceitar**: o WhatsApp abre com a confirmação e o link.
   A página do cliente passa para "Agendamento confirmado".
6. **Recusar:** faça outro pedido e toque **Recusar**, com motivo e sugestão. O WhatsApp abre
   com a mensagem; a página do cliente mostra a sugestão.
7. **Expiração:** faça um pedido e não responda. Depois de 1 hora de funcionamento ele expira,
   a página mostra o aviso e chega um e-mail. Pedido feito à noite só expira 1 hora depois
   da abertura do dia seguinte.
8. **Chegada:** com um agendamento confirmado para hoje, toque **Chegou** no Início do tablet.
   A entrada abre preenchida (placa, tipo, serviços, nome, WhatsApp, e-mail). Complete e salve:
   o agendamento sai da lista.
9. **Não compareceu:** em outro agendamento de hoje, toque **Não veio**.
10. **Pelo atendente:** Painel › Agenda › Novo agendamento: entra já confirmado.
11. **Lembrete:** um agendamento confirmado para amanhã recebe o e-mail a partir das 10h de hoje.
    Na Agenda, **Lembrete no WhatsApp** abre a mensagem pronta.
12. **Cancelamento pelo cliente:** na página do agendamento, **Cancelar agendamento** (até o prazo).
