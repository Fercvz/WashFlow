#!/bin/bash
# Prepara um servidor Ubuntu novo (Oracle Cloud, Ampere A1) e coloca o WashFlow no ar.
# Uso, conectado ao servidor por SSH:
#   curl -fsSL https://raw.githubusercontent.com/Fercvz/WashFlow/main/infra/prod/setup-server.sh -o setup.sh
#   sudo bash setup.sh
# Pode rodar de novo sem medo: o que já existe é mantido.
set -euo pipefail

REPO="${WASHFLOW_REPO:-https://github.com/Fercvz/WashFlow.git}"
APP_DIR=/opt/washflow
ENV_FILE="$APP_DIR/infra/prod/.env"
COMPOSE=(docker compose -f "$APP_DIR/infra/prod/docker-compose.yml" --env-file "$ENV_FILE")

say() { printf '\n\033[1;34m▶ %s\033[0m\n' "$*"; }
[ "$(id -u)" -eq 0 ] || { echo "Rode com sudo: sudo bash setup.sh"; exit 1; }

say "1/6 Atualizando o sistema e instalando o Docker"
apt-get update -qq
apt-get install -y -qq ca-certificates curl git openssl iptables-persistent >/dev/null
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker

say "2/6 Liberando as portas 80 e 443 no firewall do servidor"
# As imagens Ubuntu da Oracle bloqueiam tudo além do SSH. (A lista de segurança da
# rede, no painel da Oracle, também precisa liberar 80 e 443: veja o manual.)
for port in 80 443; do
  iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null \
    || iptables -I INPUT 1 -p tcp --dport "$port" -j ACCEPT
done
netfilter-persistent save >/dev/null

say "3/6 Baixando o WashFlow"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" pull --ff-only
else
  git clone "$REPO" "$APP_DIR"
fi

say "4/6 Configuração (.env)"
if [ ! -f "$ENV_FILE" ]; then
  read -rp "Endereço do sistema (ex.: brilho.duckdns.org): " DOMAIN
  read -rp "Seu e-mail (avisos do certificado HTTPS): " ADMIN_EMAIL
  pw() { openssl rand -base64 36 | tr -d '/+=' | cut -c1-40; }
  cp "$APP_DIR/infra/prod/.env.example" "$ENV_FILE"
  sed -i \
    -e "s|^DOMAIN=.*|DOMAIN=$DOMAIN|" \
    -e "s|^ADMIN_EMAIL=.*|ADMIN_EMAIL=$ADMIN_EMAIL|" \
    -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(pw)|" \
    -e "s|^OWNER_DB_PASSWORD=.*|OWNER_DB_PASSWORD=$(pw)|" \
    -e "s|^APP_DB_PASSWORD=.*|APP_DB_PASSWORD=$(pw)|" \
    -e "s|^SECRET_KEY=.*|SECRET_KEY=$(pw)$(pw)|" \
    -e "s|^BACKUP_PASSPHRASE=.*|BACKUP_PASSPHRASE=$(pw)|" \
    "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo "Senhas geradas em $ENV_FILE."
  echo "IMPORTANTE: guarde a BACKUP_PASSPHRASE num lugar seguro (sem ela, o backup não abre):"
  grep '^BACKUP_PASSPHRASE=' "$ENV_FILE"
else
  echo "Já existe: $ENV_FILE (mantido)"
fi

say "5/6 Construindo e subindo (a primeira vez leva alguns minutos)"
"${COMPOSE[@]}" build
if ! grep -q '^VAPID_PUBLIC_KEY=.\+' "$ENV_FILE"; then
  KEYS=$("${COMPOSE[@]}" run --rm --no-deps -T api python -m app.cli vapid-keys)
  PUB=$(echo "$KEYS" | sed -n 's/^WASHFLOW_VAPID_PUBLIC_KEY=//p')
  PRIV=$(echo "$KEYS" | sed -n 's/^WASHFLOW_VAPID_PRIVATE_KEY=//p')
  sed -i -e "s|^VAPID_PUBLIC_KEY=.*|VAPID_PUBLIC_KEY=$PUB|" -e "s|^VAPID_PRIVATE_KEY=.*|VAPID_PRIVATE_KEY=$PRIV|" "$ENV_FILE"
fi
"${COMPOSE[@]}" up -d
for _ in $(seq 60); do
  "${COMPOSE[@]}" exec -T api python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/api/health')" 2>/dev/null && break
  sleep 3
done

say "6/6 Lava-rápido"
read -rp "Criar o lava-rápido agora? (s/n) " CREATE
if [ "$CREATE" = "s" ]; then
  read -rp "Nome do lava-rápido: " SHOP
  read -rp "Nome do dono: " OWNER
  read -rp "E-mail de login do dono: " EMAIL
  read -rsp "Senha do dono (mínimo 8): " PASS; echo
  "${COMPOSE[@]}" exec -T api python -m app.cli create-tenant "$SHOP" "$OWNER" "$EMAIL" "$PASS"
fi

DOMAIN=$(sed -n 's/^DOMAIN=//p' "$ENV_FILE")
cat <<MSG

Pronto! Abra https://$DOMAIN (o certificado HTTPS pode levar 1 minuto na primeira vez).

Para a publicação automática pelo GitHub, cadastre nos segredos do ambiente "producao":
  DEPLOY_HOST        = $(curl -fsS -m 5 https://api.ipify.org || echo "IP público do servidor")
  DEPLOY_USER        = ${SUDO_USER:-ubuntu}
  DEPLOY_KNOWN_HOSTS = (linha abaixo)
$(ssh-keyscan -t ed25519 localhost 2>/dev/null | sed "s/^localhost/$(curl -fsS -m 5 https://api.ipify.org || echo IP)/")
  DEPLOY_SSH_KEY     = chave privada criada no passo do manual
MSG
