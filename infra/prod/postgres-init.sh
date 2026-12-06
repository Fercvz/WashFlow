#!/bin/sh
# Roda uma vez, na criação do banco. Dois usuários: o dono das tabelas (migrações)
# e o da API, que NÃO pode ignorar o RLS (separação entre lava-rápidos).
set -eu
psql -v ON_ERROR_STOP=1 --username postgres <<SQL
CREATE ROLE washflow_owner LOGIN PASSWORD '${OWNER_DB_PASSWORD}';
CREATE ROLE washflow_app LOGIN PASSWORD '${APP_DB_PASSWORD}' NOSUPERUSER NOBYPASSRLS;
CREATE DATABASE washflow OWNER washflow_owner;
SQL
