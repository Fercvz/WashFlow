@echo off
chcp 65001 >nul
title WashFlow - teste no celular
cd /d "%~dp0"
set COMPOSE=docker compose -f infra/docker-compose.yml --profile celular

echo.
echo  WashFlow - preparando o teste no celular
echo  ----------------------------------------
echo.

where docker >nul 2>nul
if errorlevel 1 (
  echo  O Docker Desktop nao esta instalado.
  echo  Baixe em https://www.docker.com/products/docker-desktop/ , instale e rode este arquivo de novo.
  pause
  exit /b 1
)

docker info >nul 2>nul
if errorlevel 1 (
  echo  Abra o Docker Desktop e espere aparecer "Engine running". Depois rode este arquivo de novo.
  pause
  exit /b 1
)

echo  [1/3] Subindo o sistema. Na primeira vez demora alguns minutos...
%COMPOSE% up --build -d
if errorlevel 1 (
  echo.
  echo  Algo deu errado ao subir o sistema. Copie as mensagens acima e mande para o Claude.
  pause
  exit /b 1
)

echo  [2/3] Criando os dados de demonstracao...
set /a TRIES=0
:seed
%COMPOSE% exec -T api python -m app.cli seed-demo >nul 2>nul
if not errorlevel 1 goto tunnel
set /a TRIES+=1
if %TRIES% geq 40 (
  echo  A API nao respondeu. Veja os detalhes com:  %COMPOSE% logs api
  pause
  exit /b 1
)
timeout /t 3 /nobreak >nul
goto seed

:tunnel
echo  [3/3] Abrindo o tunel para o celular...
set URL=
set /a TRIES=0
:wait_url
for /f "delims=" %%u in ('powershell -NoProfile -Command "$m = (%COMPOSE% logs tunnel 2>&1 | Select-String -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -Last 1); if ($m) { $m.Matches[0].Value }"') do set URL=%%u
if defined URL goto done
set /a TRIES+=1
if %TRIES% geq 30 (
  echo  O tunel nao abriu. O sistema funciona neste computador em http://localhost:8080
  echo  Detalhes:  %COMPOSE% logs tunnel
  pause
  exit /b 1
)
timeout /t 2 /nobreak >nul
goto wait_url

:done
echo %URL%| clip
echo.
echo  ===========================================================
echo   Pronto! Abra no celular:
echo.
echo     %URL%
echo.
echo   (o link ja foi copiado - cole no WhatsApp e mande para voce)
echo.
echo   Logins (senha washflow123):
echo     tablet@demo.com     - tela do patio
echo     dono@demo.com       - painel do dono
echo     atendente@demo.com  - atendente
echo.
echo   Para encerrar: rode parar-teste.bat
echo  ===========================================================
echo.
start "" "%URL%"
pause
