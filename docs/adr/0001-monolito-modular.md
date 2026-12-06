# 0001 — Monólito modular

**Decisão:** um único backend (FastAPI) dividido em módulos por área do negócio, em vez de microsserviços.

**Motivo:** um lava-rápido na validação, uma pessoa validando e o Claude Code programando. Um sistema só
é mais barato de hospedar, testar e entender. A divisão em módulos com camadas (rules, repository,
service, router) permite separar uma parte no futuro sem reescrever.
