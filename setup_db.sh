#!/usr/bin/env bash
# Configura um PostgreSQL LOCAL para desenvolvimento (não usar em produção: aí a BD corre no Docker).
# Versão anterior abria a BD a toda a internet sem password (trust em 0.0.0.0/0) — removido.
set -euo pipefail

DB_USER="${DB_USER:-yme_user}"
DB_NAME="${DB_NAME:-yme_portal_db}"
DB_PASS="${DB_PASS:-$(openssl rand -hex 16)}"

sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${DB_USER}') THEN
    CREATE ROLE ${DB_USER} WITH LOGIN PASSWORD '${DB_PASS}' CREATEDB;
  ELSE
    ALTER ROLE ${DB_USER} WITH PASSWORD '${DB_PASS}';
  END IF;
END \$\$;
SQL

sudo -u postgres createdb -O "${DB_USER}" "${DB_NAME}" 2>/dev/null || true

echo "PostgreSQL local pronto (apenas localhost)."
echo "DATABASE_URL=postgresql://${DB_USER}:${DB_PASS}@localhost:5432/${DB_NAME}?schema=public"
