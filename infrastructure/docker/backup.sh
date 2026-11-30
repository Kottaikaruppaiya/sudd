#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${1:-./backups}"
STAMP="$(date +%Y%m%d_%H%M%S)"
mkdir -p "$BACKUP_DIR"

echo "[ORVEXA] Dumping PostgreSQL + PostGIS database..."
docker exec orvexa_postgres pg_dump -U orvexa -Fc orvexa_architect > "$BACKUP_DIR/orvexa_pg_$STAMP.dump"

echo "[ORVEXA] Archiving private drawing & export storage..."
docker run --rm -v orvexa_private_storage:/data:ro -v "$PWD/$BACKUP_DIR":/backup alpine \
  tar czf "/backup/orvexa_storage_$STAMP.tar.gz" -C /data .

echo "[ORVEXA] Backup complete: $BACKUP_DIR/orvexa_pg_$STAMP.dump and orvexa_storage_$STAMP.tar.gz"
