# 0003 — Sessão em cookie protegido

**Decisão:** login com e-mail e senha (Argon2), sessão por token aleatório em cookie `HttpOnly`,
`SameSite=Lax` (e `Secure` em produção). No banco fica só o SHA-256 do token. Tablet: sessão de
180 dias; dono e atendente: 30 dias. Desativar um login revoga as sessões na hora.

**Motivo:** o tablet não pode pedir senha toda manhã, e um tablet perdido precisa ser desconectado
pelo dono. O site e a API ficam no mesmo endereço (`/api`), então não há configuração entre domínios.
