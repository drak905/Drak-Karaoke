#!/usr/bin/env bash
set -euo pipefail
umask 077

ENV_FILE="${ENV_FILE:-/opt/karaoke/.env}"
if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck source=/dev/null
  source "$ENV_FILE"
  set +a
fi

BACKUP_DIR="${BACKUP_DIR:-/opt/karaoke/backups}"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP_DIR"

docker exec karaoke-postgres pg_dump -U "${POSTGRES_USER:-karaoke}" "${POSTGRES_DB:-karaoke}" | gzip > "${BACKUP_DIR}/karaoke-${STAMP}.sql.gz"

find "$BACKUP_DIR" -name 'karaoke-*.sql.gz' -type f -mtime +7 -delete
