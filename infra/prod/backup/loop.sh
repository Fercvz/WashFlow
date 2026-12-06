#!/bin/bash
# Faz o backup uma vez por dia, na hora BACKUP_HOUR (horário de Brasília).
set -u
echo "backup: agendado para as ${BACKUP_HOUR:-3}h"
while true; do
  if [ "$(date +%H)" -eq "${BACKUP_HOUR:-3}" ] && [ "$(date +%F)" != "$(cat /backups/.last 2>/dev/null)" ]; then
    if backup.sh; then date +%F > /backups/.last; fi
  fi
  sleep 300
done
