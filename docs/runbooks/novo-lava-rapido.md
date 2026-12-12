# Manual: configurar um novo lava-rápido (meta: menos de 1 hora)

## Uma vez só: criar o administrador do WashFlow
No servidor (SSH), dentro de `/opt/washflow`:

```
C="sudo docker compose -f infra/prod/docker-compose.yml --env-file infra/prod/.env"
$C exec api python -m app.cli create-admin voce@seuemail.com "Seu Nome"
```

Digite uma senha de 12 caracteres ou mais. O comando mostra uma **chave** e um endereço
`otpauth://`: cadastre no aplicativo autenticador do celular (Google Authenticator, Authy,
1Password). Guarde a chave num lugar seguro.

Perdeu o celular? `$C exec api python -m app.cli reset-admin-2fa voce@seuemail.com`

## Para cada lava-rápido novo (10 minutos)
1. Abra `https://SEU-ENDERECO/admin`, entre com e-mail, senha e o código de 6 dígitos.
2. **Novo lava-rápido**: nome, WhatsApp, endereço, nome e e-mail do dono. Deixe marcados
   "serviços e preços comuns" e "horário padrão" para ganhar tempo.
3. Toque **Copiar mensagem** e envie ao dono por WhatsApp. A senha inicial aparece só uma vez.

## Com o dono (40 minutos, de preferência no lava-rápido)
1. Dono entra em `/entrar`, troca a senha em **Ajustes › Logins › Trocar senha**.
2. **Ajustes › Estabelecimento**: confira nome, WhatsApp, endereço, link de avaliação do Google
   e o @ do Instagram (os dois vão na mensagem de agradecimento).
3. **Ajustes › Serviços e preços**: ajuste os preços e apague o que não faz.
4. **Ajustes › Funcionários**: cadastre os lavadores (só o nome).
5. **Ajustes › Logins**: crie o login do **tablet** e entre com ele no tablet do pátio.
6. **Agenda › Regras**: confira o horário; ligue o agendamento online quando quiser.
7. Faça uma entrada de teste com um carro de verdade e mostre o fluxo entrada → pronto → pago.
8. Entregue o [guia rápido da equipe](../guia-rapido-equipe.md) impresso perto do tablet.

## Cadastrar a lista de serviços padrão num lava-rápido que já existe
Cadastra os 10 serviços padrão (lavagens, higienizações e estética) com preço e descrição. Serviço
com o mesmo nome é atualizado; os outros serviços do lava-rápido ficam como estão.

```
$C exec api python -m app.cli update-services dono@email.com
```
