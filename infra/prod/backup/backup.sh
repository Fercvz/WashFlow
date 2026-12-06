#!/bin/bash
# Cópia do banco: pg_dump → criptografia (AES-256) → disco do servidor e Cloudflare R2.
# Guarda 7 cópias no servidor; no R2, 30 dias. Sem a BACKUP_PASSPHRASE, o arquivo é inútil.
# Roda como o administrador do banco (postgres): o RLS esconde as linhas de todos os
# outros usuários, inclusive do dono das tabelas, e a cópia sairia vazia.
set -eu
set -o pipefail
: "${BACKUP_PASSPHRASE:?defina BACKUP_PASSPHRASE}"
DIR="${BACKUP_DIR:-/backups}"
NAME="washflow-$(date +%Y%m%d-%H%M).dump.enc"
mkdir -p "$DIR"
trap 'rm -f "$DIR/$NAME.tmp"' EXIT  # cópia que falhou não fica para trás

pg_dump --format=custom \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE \
  > "$DIR/$NAME.tmp"
# Confere que a cópia abre e lista as tabelas antes de considerá-la boa.
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "$DIR/$NAME.tmp" \
  | pg_restore --list | grep -q "TABLE DATA public service_orders"
mv "$DIR/$NAME.tmp" "$DIR/$NAME"
echo "backup: $NAME ($(du -h "$DIR/$NAME" | cut -f1))"

# Só as 7 mais recentes ficam no servidor.
ls -1t "$DIR"/washflow-*.dump.enc | tail -n +8 | xargs -r rm -f

if [ -n "${R2_BUCKET:-}" ]; then
  rclone copyto "$DIR/$NAME" "r2:$R2_BUCKET/db/$NAME"
  rclone delete --min-age 30d "r2:$R2_BUCKET/db/"
  echo "backup: enviado para o R2"
else
  echo "backup: R2 não configurado; cópia só no servidor"
fi

if [ -n "${BACKUP_PING_URL:-}" ]; then
  curl -fsS -m 10 --retry 3 "$BACKUP_PING_URL" > /dev/null || true
fi
