@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo  Encerrando o WashFlow e o tunel (os dados de teste ficam guardados)...
docker compose -f infra/docker-compose.yml --profile celular down
echo  Encerrado. O link do celular parou de funcionar.
pause
