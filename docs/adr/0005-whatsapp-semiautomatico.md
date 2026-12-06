# 0005 — WhatsApp semiautomático

**Decisão:** o sistema monta a mensagem a partir de modelos editáveis e abre o WhatsApp do aparelho
com um link `wa.me`; a pessoa toca em enviar.

**Motivo:** custo zero e nenhuma burocracia com a Meta na validação. Os modelos e a montagem das
mensagens já ficam no módulo `messaging`, então trocar pelo envio automático da API oficial muda só
esse módulo.
