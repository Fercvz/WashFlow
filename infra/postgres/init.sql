-- Dois usuários: o dono das tabelas (migrações) e o da API (sem permissão de ignorar o RLS).
CREATE ROLE washflow_owner LOGIN PASSWORD 'owner_dev';
CREATE ROLE washflow_app LOGIN PASSWORD 'app_dev' NOSUPERUSER NOBYPASSRLS;
CREATE DATABASE washflow OWNER washflow_owner;
