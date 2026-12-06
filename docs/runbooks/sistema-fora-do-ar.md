# Manual: o sistema caiu ou está estranho

Comece pelo passo 1 e só siga se não resolver. Todos os comandos rodam no servidor (SSH):

```
cd /opt/washflow
C="sudo docker compose -f infra/prod/docker-compose.yml --env-file infra/prod/.env"
```

## 1. O que está rodando?
```
$C ps
```
Todos devem estar `running` (db, api, worker, web, backup). Algum parado:
```
$C up -d
```

## 2. O que diz o erro?
```
$C logs --tail 100 api
$C logs --tail 100 worker
$C logs --tail 50 web
```
- `could not connect to server` → o banco caiu: `$C restart db`, espere 30 s, `$C restart api worker`.
- `No space left on device` → disco cheio: `df -h`; apague backups locais antigos
  (`$C exec backup ls -lt /backups`) ou imagens velhas (`sudo docker image prune -a`).
- Erro novo logo depois de uma publicação → volte a versão (passo 4).

## 3. O site abre mas está lento
```
$C restart api worker
```
Se continuar: `top` no servidor. Memória cheia → `sudo reboot` (o sistema volta sozinho).

## 4. Voltar para a versão anterior
A publicação automática usa o código do `main`. Para voltar:
1. No GitHub, reverta o último PR (botão **Revert**) e faça o merge do PR de reversão.
2. A publicação automática instala a versão anterior em alguns minutos.
3. Se a publicação automática também estiver com problema, no servidor:
   ```
   git log --oneline -5
   git checkout <commit-bom>
   $C up -d --build
   ```
   (Depois volte com `git checkout main` quando o `main` estiver corrigido.)

## 5. Dados estragados ou apagados por engano
Use o [manual de restauração do backup](restaurar-backup.md).

## 6. Tablet perdido ou funcionário saiu
Painel do dono › **Ajustes › Logins** › **Desativar** no login. O aparelho é desconectado na hora.
Para o funcionário que continua, **Trocar senha**.

## 7. Suspeita de invasão
1. Troque a `WASHFLOW_SECRET_KEY` no `.env` (isso invalida todos os links de cliente e os
   códigos de verificação em duas etapas cifrados: refaça o `reset-admin-2fa`).
2. `$C restart api worker`.
3. Desative logins suspeitos; peça aos donos para trocar as senhas.
4. Veja a auditoria no banco (`audit_logs`) para saber o que foi feito.
5. Avise os lava-rápidos afetados em até 48 horas (contrato de tratamento de dados, item 4.5).

## Depois de resolver
Anote em `docs/runbooks/ocorrencias.md`: data, sintoma, causa e o que foi feito.
