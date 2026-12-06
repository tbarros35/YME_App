# Operações — YME APP (produção)

Guia técnico para quem gere o servidor. O resumo para a passagem de pasta está em
[`MANUAL_PASSAGEM_DE_PASTA.md`](../MANUAL_PASSAGEM_DE_PASTA.md).

Arquitetura: Cloudflare (DNS + proxy + TLS) → VM Oracle Cloud Always Free → Docker Compose
(`frontend` nginx, `backend` Node/Express/Prisma, `postgres` 16, `backup`).

---

## 1. Primeira instalação / migração para esta versão

> Guia passo a passo completo, com testes e plano para voltar atrás: [`DEPLOY.md`](DEPLOY.md).

> Esta versão muda a forma de login (palavras-passe definidas pelo próprio membro através de link),
> passa a usar migrações Prisma e endurece o nginx. Seguir os passos **por esta ordem**.

1. **Backup manual antes de atualizar** (a versão antiga não tinha backups automáticos):
   ```bash
   cd ~/yme-app
   mkdir -p backups
   docker exec yme_postgres_prod pg_dump -U yme_admin -Fc yme_portal_prod_db > backups/pre-upgrade.dump
   ```
2. **Atualizar o código:** `git pull origin main`
3. **Atualizar o `.env`** a partir de `.env.production.example`. Atenção:
   - `JWT_SECRET` e `JWT_REFRESH_SECRET` têm de ter **≥ 32 caracteres e ser diferentes**;
     caso contrário o backend não arranca. Gerar com `openssl rand -hex 32`.
   - `APP_URL=https://app.yme.pt` (usado nos links enviados por email).
   - `SMTP_*`: sem email configurado, os links de ativação/redefinição aparecem no backoffice para
     o admin partilhar manualmente.
   - `VAPID_*` para notificações push: `npx web-push generate-vapid-keys` (uma vez; não voltar a mudar).
4. **Certificado de origem do Cloudflare** (ver secção 2) em `./certs/`.
5. **Arrancar:** `docker compose -f docker-compose.prod.yml up -d --build`
   - O backend deteta a base de dados antiga (criada com `prisma db push`), marca-a como baseline
     (`0_init`) e aplica as migrações novas automaticamente (`scripts/migrate.ts`).
   - Ver os logs: `docker logs -f yme_backend_prod`
6. **Invalidar as palavras-passe temporárias antigas** e enviar links de ativação aos membros que
   ainda não mudaram a palavra-passe:
   ```bash
   # simulação (não altera nada; mostra quem seria afetado)
   docker exec yme_backend_prod npx tsx scripts/reissue_activation_links.ts
   # executar
   docker exec yme_backend_prod npx tsx scripts/reissue_activation_links.ts --send
   ```
   Se o SMTP não estiver configurado, o script imprime os links: enviá-los a cada membro por canal privado.
7. **Verificar contas de teste/demonstração** em produção (backoffice → Membros) e eliminá-las.

---

## 2. Cloudflare e firewall (obrigatório)

O servidor só deve receber tráfego do Cloudflare. Hoje o IP da VM responde diretamente, o que permite
contornar o Cloudflare (e a proteção DDoS/WAF).

### 2.1 SSL "Full (strict)" com certificado de origem
1. Cloudflare → `yme.pt` → **SSL/TLS → Overview** → modo **Full (strict)**.
2. **SSL/TLS → Origin Server → Create Certificate** (RSA, `app.yme.pt`, 15 anos).
3. No servidor, guardar como:
   ```
   ~/yme-app/certs/origin.pem        (certificado)
   ~/yme-app/certs/origin-key.pem    (chave privada; chmod 600)
   ```
4. `docker compose -f docker-compose.prod.yml up -d frontend` — o log mostra
   `Certificado de origem encontrado: HTTPS ativo na porta 443`.
5. **SSL/TLS → Edge Certificates:** ativar **Always Use HTTPS** e **HSTS** (max-age 12 meses,
   sem preload) e **Minimum TLS 1.2**.

### 2.2 Firewall da Oracle Cloud (Security List / NSG)
Na VCN da VM → Security List → Ingress Rules:
- **Remover** as regras `0.0.0.0/0` para as portas 80 e 443.
- **Adicionar** regras TCP 443 (e 80, opcional) para cada intervalo em <https://www.cloudflare.com/ips-v4>
  (e IPv6 se a VCN tiver IPv6).
- Manter a porta 22 (SSH), idealmente restrita ao IP de quem administra.

O nginx já recusa (código 444) pedidos que não venham de IPs do Cloudflare, mas a firewall evita que
esses pedidos cheguem sequer ao servidor. Se o Cloudflare alterar os seus IPs, atualizar
`frontend/nginx/cloudflare-realip.conf` e a firewall.

### 2.3 Regras úteis no Cloudflare (plano grátis)
- **Security → WAF → Rate limiting rules:** `/api/auth/*`, 20 pedidos/min por IP → Block 10 min.
- **Caching → Cache Rules:** *Bypass cache* para `/api/*` e `/uploads/*` (o backend já envia
  `Cache-Control: no-store`, isto é só uma salvaguarda).

---

## 3. Backups

### 3.1 Automáticos (no servidor)
O contentor `yme_backup_prod` faz todos os dias (hora `BACKUP_HOUR`, UTC):
- `backups/db-AAAAMMDD-HHMM.dump` — base de dados (`pg_dump -Fc`)
- `backups/uploads-AAAAMMDD-HHMM.tar.gz` — PDFs, faturas, comprovativos e fotos

e apaga os que tenham mais de `BACKUP_RETENTION_DAYS` dias. Backup imediato:
```bash
docker exec yme_backup_prod sh /ops/backup.sh now
```

### 3.2 Cópia fora do servidor (recomendado)
Um backup que só existe na mesma VM não protege contra perda da VM ou da conta. Opção gratuita:
**OCI Object Storage** (Always Free inclui 20 GB) com `rclone`:
1. Oracle Cloud → Storage → Buckets → criar `yme-backups` (privado).
   Ativar **Object Versioning** e uma **Retention Rule**/lifecycle (ex.: apagar após 180 dias).
2. Perfil → **Customer Secret Keys** → gerar chave (compatível S3).
3. No servidor:
   ```bash
   sudo dnf install -y rclone
   rclone config   # tipo "s3", provider "Other",
                   # endpoint https://<namespace>.compat.objectstorage.<região>.oraclecloud.com
   ```
4. Cron diário (`crontab -e`), depois da hora do backup:
   ```
   30 4 * * * rclone copy /home/opc/yme-app/backups oci:yme-backups --max-age 48h >> /home/opc/rclone.log 2>&1
   ```
Alternativa: descarregar periodicamente `backups/` para o Google Drive institucional.

### 3.3 Restauro
```bash
cd ~/yme-app
docker compose -f docker-compose.prod.yml stop backend
# Base de dados (substitui o conteúdo atual)
docker exec -i yme_postgres_prod pg_restore -U yme_admin -d yme_portal_prod_db --clean --if-exists < backups/db-AAAAMMDD-HHMM.dump
# Ficheiros
docker run --rm -v yme-app_backend_uploads_prod:/uploads -v "$PWD/backups":/b alpine \
  sh -c "rm -rf /uploads/* && tar -xzf /b/uploads-AAAAMMDD-HHMM.tar.gz -C /uploads"
docker compose -f docker-compose.prod.yml start backend
```
**Testar o restauro uma vez por semestre** (ex.: num ambiente local com `docker-compose.yml`).

---

## 4. Atualizações de rotina
```bash
cd ~/yme-app
git pull origin main
docker compose -f docker-compose.prod.yml up -d --build
docker image prune -f
```
As migrações da base de dados correm sozinhas no arranque do backend. Alterações ao
`schema.prisma` têm de vir acompanhadas de uma migração (`npx prisma migrate dev --name ...` em
desenvolvimento); o CI falha se o schema e as migrações divergirem.

Atualizações do sistema da VM: `sudo dnf update -y` uma vez por mês (e reiniciar se o kernel mudar).

---

## 5. Base de dados: porquê PostgreSQL na própria VM (e não Supabase)

Para ≤ 75 membros a carga é mínima (centenas de pedidos por dia; mesmo 75 pessoas em simultâneo são
poucos pedidos por segundo). Um PostgreSQL 16 num contentor da VM Always Free chega com enorme folga:
- **Custo 0 €** e sem limites de pausa (o plano grátis do Supabase pausa projetos inativos e tem limites
  de armazenamento de ficheiros/egress).
- **Dados num só sítio** (RGPD mais simples: um subcontratante — Oracle — em vez de dois).
- O que o Supabase traria (backups geridos, painel) resolve-se aqui com o contentor de backup +
  cópia para Object Storage (secção 3).

Faria sentido reconsiderar (Supabase/Neon/OCI Autonomous DB) só se a VM deixar de existir ou se
ninguém na equipa conseguir manter o servidor.

---

## 6. Segurança — resumo do que está implementado
- Sessão: access token de 15 min **só em memória** + refresh token em cookie `httpOnly`,
  `SameSite=Strict`, `path=/api/auth`; "terminar sessão em todos os dispositivos" e revogação automática
  ao mudar/redefinir a palavra-passe ou desativar o membro.
- Palavras-passe: escolhidas pelo membro via link de uso único (ativação 72 h, recuperação 1 h);
  mínimo 10 caracteres; bcrypt custo 12; bloqueio de 15 min após 5 tentativas falhadas;
  rate limiting por IP. A Direção nunca vê nem define palavras-passe.
- Ficheiros: tipo validado pelo conteúdo (não pela extensão), nomes aleatórios, e acesso só com
  link assinado e temporário (2 h) gerado para quem tem permissão.
- Carteira: transações `SERIALIZABLE`, saldo reservado por pedidos pendentes, ninguém aprova pedidos
  nem regista movimentos na própria carteira, registo de auditoria (backoffice → Membros).
- nginx: CSP, HSTS, X-Frame-Options, IP real só a partir do Cloudflare, bloqueio de acesso direto.
- Contentores: backend corre como utilizador sem privilégios; Postgres não exposto.
