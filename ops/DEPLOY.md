# Deploy — atualização de segurança (dezembro 2026)

Guia para levar a nova versão para `app.yme.pt`. Feito **uma vez**, por alguém com acesso SSH ao servidor.
Tempo estimado: 45–60 min. Fazer num horário calmo (os membros vão ter de voltar a fazer login).

Legenda: 💻 = no teu PC · 🖥️ = no servidor (SSH) · ☁️ = no site do Cloudflare/Oracle

---

## Passo 0 — Preparar no PC (antes de entrar no servidor)

💻 **Chaves das notificações push** (na pasta `backend` do projeto):
```powershell
npx web-push generate-vapid-keys
```
Guardar a *Public Key* e a *Private Key* no cofre de passwords.

💻 **Três segredos novos** (correr 3 vezes e guardar cada resultado):
```powershell
-join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) })
```
Servem para `JWT_SECRET`, `JWT_REFRESH_SECRET` e `FILE_URL_SECRET` (têm de ser diferentes).

☁️ **Certificado de origem do Cloudflare:** Cloudflare → `yme.pt` → SSL/TLS → Origin Server →
**Create Certificate** (RSA 2048, hostnames `app.yme.pt`, validade 15 anos) → copiar o
*Origin Certificate* e a *Private Key* para dois ficheiros de texto temporários.
**Ainda não mudar o modo SSL** (isso é no passo 6).

---

## Passo 1 — Entrar no servidor e fazer backup

🖥️
```bash
ssh -i "caminho/para/chave.key" opc@<IP_DO_SERVIDOR>
cd ~/yme-app
mkdir -p backups
docker exec yme_postgres_prod pg_dump -U yme_admin -Fc yme_portal_prod_db > backups/pre-upgrade.dump
sudo tar -czf backups/pre-upgrade-uploads.tar.gz -C /var/lib/docker/volumes/yme-app_backend_uploads_prod/_data .
ls -lh backups/   # os dois ficheiros têm de ter tamanho > 0
cp .env backups/env-antes-do-upgrade
```
> Se o utilizador/nome da base de dados for diferente, ver no `.env` (`POSTGRES_USER`, `POSTGRES_DB`).

## Passo 2 — Atualizar o código

O histórico do GitHub foi reescrito (remoção de dados pessoais), por isso **não usar `git pull`**:
```bash
git status                 # se mostrar ficheiros alterados à mão, guardar cópia antes
git fetch origin
git reset --hard origin/main
git log --oneline -1       # deve mostrar o commit mais recente do GitHub
```
(`.env`, `backups/` e `certs/` não são afetados — o git ignora-os.)

## Passo 3 — Atualizar o `.env`

```bash
nano .env
```
Manter `POSTGRES_*` e `DATABASE_URL` **exatamente como estão** (mudar a password aqui não muda a da base de dados
existente). Garantir/acrescentar:
```
JWT_SECRET=<segredo 1>
JWT_REFRESH_SECRET=<segredo 2>
FILE_URL_SECRET=<segredo 3>
CORS_ORIGIN=https://app.yme.pt
APP_URL=https://app.yme.pt

SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=geral@yme.pt
SMTP_PASS=<palavra-passe de aplicação Google, 16 letras>
SMTP_FROM="YME - Young Minho Enterprise" <geral@yme.pt>

VAPID_PUBLIC_KEY=<public key>
VAPID_PRIVATE_KEY=<private key>
VAPID_SUBJECT=mailto:geral@yme.pt

BACKUP_RETENTION_DAYS=14
BACKUP_HOUR=3
```
Guardar: `Ctrl+O`, `Enter`, `Ctrl+X`. Copiar o `.env` final para o cofre de passwords da YME.

> Sem SMTP a app funciona, mas os links de ativação/recuperação têm de ser partilhados à mão pelo admin.

## Passo 4 — Instalar o certificado de origem

```bash
mkdir -p certs
nano certs/origin.pem        # colar o Origin Certificate
nano certs/origin-key.pem    # colar a Private Key
chmod 600 certs/origin-key.pem
```

## Passo 5 — Arrancar a nova versão

```bash
docker compose -f docker-compose.prod.yml up -d --build
docker logs -f yme_backend_prod      # Ctrl+C para sair
```
No log deve aparecer, por esta ordem:
- `Base de dados existente sem histórico de migrações: a registar baseline 0_init...` (só da primeira vez)
- `All migrations have been successfully applied` / `1 migration ... applied`
- `Conta de administrador inicial já existe` ou `Já existe um administrador ativo`
- `YME Portal Backend API listening on port 3001` e `Notificações push: ativas`, sem erros a seguir

```bash
docker logs yme_frontend_prod | grep yme   # "Certificado de origem encontrado: HTTPS ativo na porta 443"
docker ps                                  # 4 contentores "Up" (postgres, backend, frontend, backup)
ls backups/                                # já deve existir um db-*.dump novo (backup automático)
```

Se o firewall do próprio Linux estiver ativo, abrir a porta 443:
```bash
sudo firewall-cmd --state && sudo firewall-cmd --permanent --add-service=https && sudo firewall-cmd --reload
```

## Passo 6 — Cloudflare e firewall da Oracle

☁️ **Oracle Cloud** → Networking → Virtual Cloud Networks → (VCN da máquina) → Security Lists →
Default Security List → **Ingress Rules**:
1. Adicionar uma regra *TCP, porta 443* para **cada** intervalo de <https://www.cloudflare.com/ips-v4>
   (Source CIDR = o intervalo). Opcional: o mesmo para a porta 80.
2. Só depois **apagar** as regras `0.0.0.0/0` das portas 80 e 443. Manter a da porta 22 (SSH).

☁️ **Cloudflare** → `yme.pt`:
1. SSL/TLS → Overview → **Full (strict)**.
2. SSL/TLS → Edge Certificates → **Always Use HTTPS: On**, **Minimum TLS: 1.2**.
3. DNS: o registo `app` tem de estar com a **nuvem laranja** (Proxied).

## Passo 7 — Testar (5 minutos)

No telemóvel e no PC, em `https://app.yme.pt`:
- [ ] Login com a tua conta → dashboard, carteira, SAD (abrir um PDF), calendário.
- [ ] Perfil → Notificações → Ativar → chega a notificação de teste.
- [ ] Logout → "Esqueci-me da palavra-passe" → chega o email com o link.
- [ ] Backoffice → Membros → aparece "Registo de auditoria".
- [ ] Abrir `http://<IP_DO_SERVIDOR>` diretamente → **não** deve abrir (bloqueado).

## Passo 8 — Contas com palavra-passe temporária antiga

```bash
docker exec yme_backend_prod npx tsx scripts/reissue_activation_links.ts          # simulação: lista quem é afetado
docker exec yme_backend_prod npx tsx scripts/reissue_activation_links.ts --send   # executa e envia os emails
```
Avisar os membros (grupo da YME) de que vão receber um email para definir a palavra-passe e que todos
têm de voltar a fazer login.

## Passo 9 — Limpeza

- Apagar os ficheiros temporários com o certificado no PC.
- Rever no backoffice contas de teste/demonstração e eliminá-las.
- Ao fim de 1–2 semanas sem problemas: `rm backups/env-antes-do-upgrade` (tem segredos antigos).

---

## Se algo correr mal (voltar atrás)

Os dados não se perdem: a atualização da base de dados só **acrescenta** colunas e tabelas.

1. Ver o erro: `docker logs --tail 100 yme_backend_prod` (enviar este texto a quem estiver a ajudar).
2. Erro típico `JWT_SECRET ... 32 caracteres` / `valor de exemplo` → corrigir o `.env` e repetir o passo 5.
3. Para voltar à versão anterior:
   ```bash
   cd ~/yme-app
   git reset --hard 1bb893d            # versão anterior (equivalente ao antigo 7579b5f)
   cp backups/env-antes-do-upgrade .env
   docker compose -f docker-compose.prod.yml up -d --build
   docker compose -f docker-compose.prod.yml stop backend
   docker exec -i yme_postgres_prod pg_restore -U yme_admin -d yme_portal_prod_db --clean --if-exists < backups/pre-upgrade.dump
   docker compose -f docker-compose.prod.yml start backend
   ```
   Se já mudaste o Cloudflare para *Full (strict)*, voltar ao modo anterior (*Flexible*), porque a versão
   antiga não tem HTTPS no servidor.
