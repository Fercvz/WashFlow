# 0004 — Fotos e vídeos em armazenamento privado

**Decisão:** interface `Storage` com implementação local (pasta) na fase local; em produção, Cloudflare
R2 com a mesma interface. Cada arquivo guarda autor, hora do servidor e SHA-256. Um arquivo nunca é
substituído; exclusão é lógica e auditada. Fotos são reduzidas no tablet (1600 px, JPEG 82%) antes
do envio; vídeos limitados a 60 s.

**Motivo:** prova da condição do carro na entrada, sem travar o Wi-Fi do pátio. Na produção, o envio
passará a ser direto do tablet para o R2 com autorização temporária, e uma regra do R2 apagará os
arquivos após 60 dias (exceto OS marcadas para guardar).
