# Manual: colocar o WashFlow no ar (Oracle Cloud, custo zero)

Passo a passo para quem não é programador. Leva de 1 a 2 horas na primeira vez.
Ao final, o sistema fica em `https://SEU-ENDERECO.duckdns.org`, com HTTPS, backup diário
e publicação automática pelo GitHub.

> Por que Oracle: o plano "Always Free" dá um servidor de 2 núcleos e 12 GB de memória sem
> custo, mais do que um lava-rápido precisa. Decisão registrada em
> [ADR 0006](../adr/0006-hospedagem-oracle-gratis.md).

## O que você vai criar

| Conta | Para quê | Custo |
| --- | --- | --- |
| Oracle Cloud | O servidor | Grátis (pede cartão só para confirmar identidade) |
| DuckDNS | O endereço (`brilho.duckdns.org`) | Grátis |
| Cloudflare | Guardar o backup (R2) | Grátis até 10 GB (pede cartão) |
| healthchecks.io | Avisar se o backup falhar | Grátis |
| UptimeRobot | Avisar se o sistema cair | Grátis |
| Sentry (opcional) | Avisar quando der erro | Grátis |
| Resend (opcional) | Enviar e-mails | Grátis até 3 mil/mês |

> **Sem CNPJ ou sem vaga na Oracle?** Desde novembro de 2026 o cadastro grátis da Oracle no
> Brasil só aceita empresa (CNPJ), e a Ampere em São Paulo vive sem vaga. Qualquer servidor
> Ubuntu 24.04 com 4 GB serve (ex.: Hostinger KVM 1, cerca de R$ 30/mês no plano de 24 meses,
> localização São Paulo, sem painel). Pule a parte 1, entre com `ssh root@IP` e rode o
> `setup.sh` sem `sudo`. Na parte 5, `DEPLOY_USER` é `root`.

## 1. Conta e servidor na Oracle

1. Crie a conta em <https://www.oracle.com/cloud/free/>. **Região: Brazil East (São Paulo)**.
   A região não muda depois.
2. **Converta a conta para "Pay As You Go"** (menu *Billing* → *Upgrade*). Continua sem custo
   enquanto você ficar dentro dos limites grátis, e a Oracle deixa de desligar servidores
   "parados" (ela faz isso com contas só grátis).
3. Crie um **alerta de orçamento** de R$ 1 (*Billing* → *Budgets*). Se algo for cobrado, você
   recebe um e-mail no mesmo dia.
4. Crie o servidor: *Compute* → *Instances* → *Create instance*:
   - Imagem: **Ubuntu 24.04**.
   - Shape: **Ampere (VM.Standard.A1.Flex)**, **2 OCPU e 12 GB**. Não passe disso: acima do
     limite grátis a Oracle cobra.
   - SSH: escolha *Generate a key pair* e **baixe as duas chaves**. Guarde num lugar seguro.
   - Se aparecer "Out of host capacity", tente de novo mais tarde ou no dia seguinte.
5. Libere a entrada do site: na página do servidor, clique na *Subnet* → *Security List* →
   *Add Ingress Rules*: origem `0.0.0.0/0`, protocolo TCP, portas **80** e depois **443**.
6. Anote o **IP público** do servidor.

## 2. Endereço no DuckDNS

1. Entre em <https://www.duckdns.org> com sua conta Google.
2. Crie o subdomínio (ex.: `brilho`) e, em *current ip*, coloque o IP público do servidor.

## 3. Instalar o WashFlow no servidor

1. Conecte no servidor. No Windows, abra o **PowerShell**:
   ```
   ssh -i C:\caminho\da\chave-privada.key ubuntu@IP-DO-SERVIDOR
   ```
2. Rode:
   ```
   curl -fsSL https://raw.githubusercontent.com/Fercvz/WashFlow/main/infra/prod/setup-server.sh -o setup.sh
   sudo bash setup.sh
   ```
3. Responda o endereço (`brilho.duckdns.org`) e seu e-mail. O script instala tudo, gera as
   senhas e sobe o sistema.
4. **Guarde a `BACKUP_PASSPHRASE`** que o script mostra (num gerenciador de senhas ou papel em
   lugar seguro). Sem ela, nenhum backup pode ser aberto.
5. Responda `s` para criar o lava-rápido e o login do dono.
6. Abra `https://brilho.duckdns.org` no celular e entre.

As configurações ficam em `/opt/washflow/infra/prod/.env`. Para mudar algo depois:
`sudo nano /opt/washflow/infra/prod/.env` e então
`sudo docker compose -f /opt/washflow/infra/prod/docker-compose.yml --env-file /opt/washflow/infra/prod/.env up -d`.

## 4. Backup no Cloudflare R2

1. Crie a conta em <https://dash.cloudflare.com>, vá em **R2** e ative (pede cartão).
2. Crie o bucket `washflow-backup`.
3. *Manage R2 API Tokens* → *Create API Token* → permissão **Object Read & Write** só nesse
   bucket. Anote *Access Key ID*, *Secret Access Key* e o *endpoint* (`https://<id>.r2.cloudflarestorage.com`).
4. No `.env` do servidor, preencha `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
   `R2_ENDPOINT` e suba de novo (comando acima).
5. Em <https://healthchecks.io>, crie um *check* diário (período 1 dia, tolerância 2 horas) e
   cole a URL dele em `BACKUP_PING_URL`. Se um dia o backup não rodar, você recebe e-mail.

O backup roda todo dia às 3h: 7 cópias ficam no servidor e 30 dias no R2, todas
criptografadas. Para restaurar, veja [restaurar-backup.md](restaurar-backup.md).
**Teste a restauração uma vez** logo depois de configurar.

## 5. Publicação automática pelo GitHub

Toda mudança aprovada no `main` passa pelos testes e, depois do seu clique de aprovação,
vai para o servidor.

1. No seu computador (PowerShell), crie uma chave só para publicar:
   ```
   ssh-keygen -t ed25519 -f washflow-deploy -N '""'
   ```
2. Copie o conteúdo de `washflow-deploy.pub` para o servidor:
   ```
   ssh -i C:\caminho\da\chave-privada.key ubuntu@IP "echo 'COLE-AQUI-O-.pub' >> ~/.ssh/authorized_keys"
   ```
3. No GitHub: *Settings* → *Environments* → **New environment** `producao` →
   marque **Required reviewers** e coloque você. (Faça isso **antes** do passo 4.)
4. Ainda em `producao`, *Environment secrets*:
   - `DEPLOY_HOST`: IP do servidor
   - `DEPLOY_USER`: `ubuntu`
   - `DEPLOY_SSH_KEY`: conteúdo de `washflow-deploy` (a privada)
   - `DEPLOY_KNOWN_HOSTS`: a linha que o `setup.sh` mostrou no final
5. Em *Environment variables*, crie `PUBLIC_URL` = `https://brilho.duckdns.org`.

Para testar: *Actions* → **Publicar** → *Run workflow*, e aprove.

## 6. Avisos de queda e de erro

- **UptimeRobot** (<https://uptimerobot.com>): monitor HTTP(s) de
  `https://brilho.duckdns.org/api/health`, a cada 5 minutos. Ele também avisa quando o disco
  passa de 90% (a página responde erro).
- **Sentry** (opcional, <https://sentry.io>): crie dois projetos (*Python/FastAPI* e
  *React*) e cole os DSN em `SENTRY_DSN` e `SENTRY_DSN_FRONTEND`. Nenhum dado pessoal do
  cliente é enviado.

## 7. E-mail (opcional)

Sem configurar, o sistema funciona normalmente e só não envia o e-mail de boas-vindas.

1. Crie a conta em <https://resend.com> e verifique um domínio próprio (o DuckDNS não serve
   para e-mail; isso pode esperar até ter um domínio .com.br).
2. No `.env`: `SMTP_HOST=smtp.resend.com`, `SMTP_USER=resend`, `SMTP_PASSWORD=<chave da API>`,
   `MAIL_FROM=Lava Rápido Brilho <nao-responda@seudominio.com.br>`.

## Notificações no tablet e no celular

As chaves são geradas pelo `setup.sh`. Em cada aparelho, toque no **sininho** da barra
superior e aceite. No iPhone, primeiro instale o app na tela inicial (Compartilhar →
Adicionar à Tela de Início) e abra por lá.

## Ver os dados e as fotos

O banco não tem porta aberta para a internet. Para olhar as tabelas, use um túnel SSH:

1. Instale o **DBeaver Community** (grátis) e crie uma conexão **PostgreSQL**.
2. Aba **SSH**: marque *Use SSH Tunnel*, host = IP do servidor, porta 22, usuário `root`
   (ou `ubuntu`), autenticação pela chave (`washflow-deploy`) ou pela senha.
3. Aba **Main**: host `localhost`, porta `5432`, banco `washflow`, usuário `postgres`, senha =
   `POSTGRES_PASSWORD` (`grep POSTGRES_PASSWORD /opt/washflow/infra/prod/.env` no servidor).
4. Em **General**, marque **Read-only connection**: é só para olhar. Mudança feita direto no
   banco pula as regras do sistema (histórico, auditoria, separação por lava-rápido).

As fotos ficam no servidor em `/var/lib/docker/volumes/washflow_storage/_data`. Para ver, use
o **WinSCP** (grátis, protocolo SFTP, mesmo IP e login) e abra essa pasta. Só olhe: apagar ou
renomear quebra as ordens de serviço que apontam para elas.

## Problemas comuns

| Sintoma | O que fazer |
| --- | --- |
| O site não abre | Confira as portas 80/443 na *Security List* (passo 1.5) e o IP no DuckDNS. |
| "Certificado inválido" | Espere 1 minuto após subir. Se continuar, o DuckDNS não aponta para o IP certo. |
| Servidor parou sozinho | A conta não foi convertida para Pay As You Go (passo 1.2). Ligue o servidor no painel. |
| Ver o que está acontecendo | `sudo docker compose -f /opt/washflow/infra/prod/docker-compose.yml logs --tail 100 api` |
