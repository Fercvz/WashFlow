# Manual: restaurar um backup

Use quando o banco foi perdido ou estragado, ou para **testar** que o backup funciona
(recomendado uma vez por mês, fora do horário de movimento).

A restauração **substitui** os dados atuais pelos do backup escolhido. O que foi registrado
depois do horário do backup se perde.

## 1. Escolher o backup

Conectado ao servidor por SSH:

```
cd /opt/washflow
C="sudo docker compose -f infra/prod/docker-compose.yml --env-file infra/prod/.env"
$C exec backup ls -lt /backups            # cópias no servidor (últimos 7 dias)
$C exec backup rclone ls r2:washflow-backup/db/   # cópias no R2 (últimos 30 dias)
```

## 2. Parar o sistema (para ninguém gravar durante a restauração)

```
$C stop api worker web
```

## 3. Restaurar

```
$C exec backup restore.sh                                   # a mais recente do servidor
$C exec backup restore.sh washflow-20261206-0300.dump.enc   # uma específica do servidor
$C exec backup restore.sh r2:washflow-20261206-0300.dump.enc  # baixando do R2
```

Ao final aparece `restauração concluída`. Se aparecer `bad decrypt` ou
`error writing output file`, a `BACKUP_PASSPHRASE` do `.env` não é a mesma de quando o
backup foi feito. Nada foi alterado no banco nesse caso.

## 4. Subir o sistema de novo

```
$C start api worker web
```

Entre no painel e confira o faturamento do dia do backup e as últimas OS.

## Servidor perdido por completo

1. Crie um servidor novo e rode o `setup.sh` (veja [servidor-oracle.md](servidor-oracle.md)).
2. **Antes** de criar o lava-rápido, edite o `.env` e coloque a **mesma `BACKUP_PASSPHRASE`**,
   a **mesma `SECRET_KEY`** (sem ela, os links pessoais dos clientes mudam) e os dados do R2.
3. Restaure do R2 (passo 3, opção `r2:`), suba o sistema e aponte o DuckDNS para o IP novo.

## Como foi testado

O ciclo backup → apagar dados → restaurar foi testado com o banco de demonstração:
80 OS de volta, tabelas com o dono certo e a separação entre lava-rápidos (RLS) mantida.
Uma senha errada falha sem alterar nada.
