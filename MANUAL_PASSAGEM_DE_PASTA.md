# 📋 Manual de Passagem de Pasta e Gestão do YME Portal (Produção)

> **Destinatários:** Direção da YME, Executive Board, Departamento de Digital Development / TI  
> **Objetivo:** Garantir a continuidade do YME Portal ano após ano, detalhando como aceder ao servidor, aplicar atualizações, realizar backups da base de dados e passar a gestão para a próxima equipa sem perda de dados.

---

## 📌 1. Arquitetura em Produção

O **YME Portal** está alojado na **Oracle Cloud Infrastructure (OCI)** na região **Spain Central (Madrid)** ao abrigo do plano **Always Free (0€/mês vitalício)**.

A aplicação corre de forma contentorizada e isolada com **Docker Compose**:
* **`yme_frontend_prod` (Nginx):** Serve a interface React/Vite compilada e atua como Reverse Proxy seguro para a API interna e ficheiros anexos. Portas expostas: `80` (HTTP) e `443` (HTTPS).
* **`yme_backend_prod` (Node.js + Prisma):** API REST em Express. Não está exposta diretamente para a internet, comunicando apenas com a rede interna do Docker.
* **`yme_postgres_prod` (PostgreSQL 16):** Base de dados relacional oficial da associação (membros, avaliações SAD, saldos, tickets). Porta 5432 não exposta ao exterior.
* **`yme_backup_prod`:** Faz todos os dias um backup da base de dados e dos ficheiros para `~/yme-app/backups` (ver `ops/README-ops.md`).
* **Volumes Persistentes:**
  * `yme-app_postgres_data_prod`: Guarda os ficheiros físicos da base de dados.
  * `yme-app_backend_uploads_prod`: Guarda os comprovativos e relatórios PDF enviados pelos membros.

---

## 🔑 2. Acessos Oficiais

| Recurso | Detalhes |
|---|---|
| **Endereço Web Oficial** | `https://app.yme.pt` |
| **Gestor de DNS & SSL** | Cloudflare (conta institucional da YME — credenciais no gestor de passwords da Direção) |
| **Utilizador Admin Inicial** | `admin@yme.pt` |
| **Utilizador SSH do Servidor** | `opc` |
| **IP do Servidor** | Ver Oracle Cloud Console → Compute → Instances (não publicar no repositório) |
| **Localização do Código no Servidor** | `/home/opc/yme-app` |

### Como aceder ao servidor via terminal (SSH):
Com o ficheiro da chave privada (`.key` descarregado na criação da máquina):
```powershell
ssh -i "caminho\para\ssh-key.key" opc@<IP_DO_SERVIDOR>
```

---

## 🔄 3. Passagem de Pasta para o Próximo Mandato

Como a conta da Oracle Cloud foi criada com o **email geral da associação**, a passagem de pasta é extremamente simples e não requer recriar o servidor do zero:

### Método A: Transferência de Acesso (Recomendado e Imediato)
1. **Email Institucional:** A nova direção assume o acesso ao email geral da YME.
2. **Oracle Cloud Console:** 
   * A nova direção acede a [cloud.oracle.com](https://cloud.oracle.com) com o nome da conta (`yme`) e o email institucional.
   * Alternativamente, o responsável cessante pode ir a **Identity & Security ➔ Domains ➔ Users ➔ Create User** e adicionar o email do novo responsável de TI como Administrador da conta.
3. **Chave SSH:** Entregar à nova equipa o ficheiro da chave SSH privada (`.key`) por um canal privado (nunca por email/Drive partilhado). Idealmente, a nova equipa gera a sua própria chave e adiciona-a a `~/.ssh/authorized_keys`, removendo a antiga.
4. **Segredos:** Entregar também o ficheiro `.env` do servidor (palavras-passe da base de dados, SMTP, chaves). Não é preciso mudá-los, mas se alguém sair em más condições, rodar `JWT_SECRET`/`JWT_REFRESH_SECRET` (termina todas as sessões) e a palavra-passe SMTP.
5. **Admin da app:** Promover a nova Direção a `ADMIN` no backoffice e retirar o acesso de quem sai (desativar a conta).
6. **Pronto!** O servidor continua a correr ininterruptamente, sem custos e sem migrações de dados.

---

## 💾 4. Backups da Base de Dados e Ficheiros

Os backups são **automáticos e diários** (contentor `yme_backup_prod`), guardados em `~/yme-app/backups` durante 14 dias:
* `db-AAAAMMDD-HHMM.dump` — base de dados
* `uploads-AAAAMMDD-HHMM.tar.gz` — relatórios SAD, faturas, comprovativos e fotos

**Responsabilidade da equipa de TI:** garantir que existe uma cópia **fora do servidor** (Oracle Object Storage com `rclone`, ou download periódico para o Google Drive institucional) e testar o restauro uma vez por semestre.

Comandos de backup imediato, cópia externa e restauro: ver [`ops/README-ops.md`](ops/README-ops.md) (secção 3).

---
## 🚀 5. Como Atualizar o Código em Produção

Sempre que a equipa de Digital Development fizer melhorias ou correções no repositório GitHub (`main`):

1. Ligar ao servidor via SSH:
   ```bash
   ssh -i "caminho/para/chave.key" opc@<IP_DO_SERVIDOR>
   ```
2. Puxar as novidades do Git e reconstruir os contentores:
   ```bash
   cd ~/yme-app
   git pull origin main
   docker compose -f docker-compose.prod.yml up -d --build
   ```
O Docker faz o build apenas das alterações, corre migrações do Prisma automaticamente e reinicia a app em segundos, sem perder quaisquer dados da base de dados.

---

## 🌐 6. Domínio, HTTPS e Firewall

O domínio `app.yme.pt` é gerido no Cloudflare (registo `A` com proxy ativo, nuvem laranja). O HTTPS é feito pelo Cloudflare e, entre o Cloudflare e o servidor, por um **certificado de origem do Cloudflare** (válido 15 anos — não é preciso Certbot nem renovações).

Configuração obrigatória (detalhes em [`ops/README-ops.md`](ops/README-ops.md), secção 2):
1. Cloudflare em modo **SSL Full (strict)** + **Always Use HTTPS**.
2. Certificado de origem em `~/yme-app/certs/origin.pem` e `origin-key.pem`.
3. Firewall da Oracle (Security List) a aceitar as portas 80/443 **apenas dos IPs do Cloudflare**.