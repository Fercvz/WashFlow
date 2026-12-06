#!/bin/bash
# Restaura um backup. Uso (dentro do container de backup):
#   restore.sh                      → o mais recente do servidor
#   restore.sh washflow-AAAAMMDD-HHMM.dump.enc        → um do servidor
#   restore.sh r2:washflow-AAAAMMDD-HHMM.dump.enc     → baixa do R2
# ATENÇÃO: substitui os dados atuais do banco.
set -eu
set -o pipefail
: "${BACKUP_PASSPHRASE:?defina BACKUP_PASSPHRASE}"
DIR="${BACKUP_DIR:-/backups}"
CHOICE="${1:-}"
case "$CHOICE" in
  r2:*)
    FILE="$DIR/${CHOICE#r2:}"
    rclone copyto "r2:$R2_BUCKET/db/${CHOICE#r2:}" "$FILE"
    ;;
  "") FILE="$(ls -1t "$DIR"/washflow-*.dump.enc | head -n 1)" ;;
  *) FILE="$DIR/$CHOICE" ;;
esac
echo "restaurando: $FILE"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "$FILE" \
  | pg_restore --clean --if-exists --single-transaction --dbname "$PGDATABASE"
echo "restauração concluída"
