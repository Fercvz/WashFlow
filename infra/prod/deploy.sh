#!/bin/bash
# Publica uma versão já aprovada no GitHub. Chamado pela Action "Publicar" via SSH:
#   sudo /opt/washflow/infra/prod/deploy.sh <commit>
# As migrações do banco rodam sozinhas quando a API sobe.
set -euo pipefail
SHA="${1:?informe o commit}"
[[ "$SHA" =~ ^[0-9a-f]{7,40}$ ]] || { echo "commit inválido"; exit 1; }
cd /opt/washflow
COMPOSE=(docker compose -f infra/prod/docker-compose.yml --env-file infra/prod/.env)

git fetch --quiet origin main
git checkout --quiet --detach "$SHA"
"${COMPOSE[@]}" up -d --build --remove-orphans

for _ in $(seq 40); do
  if "${COMPOSE[@]}" exec -T api python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/api/health')" 2>/dev/null; then
    docker image prune -f >/dev/null
    echo "publicado: $SHA"
    exit 0
  fi
  sleep 3
done
echo "A API não respondeu depois da publicação. Últimas linhas:"
"${COMPOSE[@]}" logs --tail 60 api
exit 1
