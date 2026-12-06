#!/bin/sh
# Backup diário automático (corre no contentor "backup" do docker-compose.prod.yml).
#  - Base de dados: pg_dump em formato custom (comprimido), restaurável com pg_restore
#  - Ficheiros carregados (SAD, faturas, comprovativos, avatares): tar.gz
#  - Mantém os últimos BACKUP_RETENTION_DAYS dias em ./backups no servidor
# Para uma cópia fora do servidor (recomendado), ver ops/README-ops.md (rclone -> Oracle Object Storage).
set -eu

BACKUP_DIR=/backups
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
BACKUP_HOUR="${BACKUP_HOUR:-3}"

run_backup() {
  ts=$(date +%Y%m%d-%H%M)
  mkdir -p "$BACKUP_DIR"
  echo "[backup] $(date) a iniciar..."
  PGPASSWORD="$POSTGRES_PASSWORD" pg_dump -h postgres -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f "$BACKUP_DIR/db-$ts.dump.tmp"
  mv "$BACKUP_DIR/db-$ts.dump.tmp" "$BACKUP_DIR/db-$ts.dump"
  tar -czf "$BACKUP_DIR/uploads-$ts.tar.gz.tmp" -C /uploads .
  mv "$BACKUP_DIR/uploads-$ts.tar.gz.tmp" "$BACKUP_DIR/uploads-$ts.tar.gz"
  find "$BACKUP_DIR" -name 'db-*.dump' -mtime +"$RETENTION_DAYS" -delete
  find "$BACKUP_DIR" -name 'uploads-*.tar.gz' -mtime +"$RETENTION_DAYS" -delete
  echo "[backup] concluído: db-$ts.dump, uploads-$ts.tar.gz"
}

if [ "${1:-}" = "now" ]; then
  run_backup
  exit 0
fi

# Primeiro backup logo no arranque, depois todos os dias à hora BACKUP_HOUR (hora UTC do contentor)
run_backup || echo "[backup] ERRO no backup inicial"
while true; do
  now_h=$(date +%H | sed 's/^0//')
  now_m=$(date +%M | sed 's/^0//')
  sleep_s=$(( ((BACKUP_HOUR - now_h + 24) % 24) * 3600 - now_m * 60 ))
  [ "$sleep_s" -le 0 ] && sleep_s=$((sleep_s + 86400))
  sleep "$sleep_s"
  run_backup || echo "[backup] ERRO no backup"
done
