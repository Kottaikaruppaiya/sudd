#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 2 ]; then
  echo "Usage: $0 <pg_dump_file> <storage_tar_gz>"
  exit 1
fi

PG_DUMP="$1"
STORAGE_TAR="$2"

echo "[ORVEXA] Restoring PostgreSQL + PostGIS database from $PG_DUMP..."
docker exec -i orvexa_postgres pg_restore -U orvexa -d orvexa_architect --clean --if-exists < "$PG_DUMP"

echo "[ORVEXA] Restoring private storage from $STORAGE_TAR..."
docker run --rm -v orvexa_private_storage:/data -v "$PWD":/backup alpine \
  sh -c "rm -rf /data/* && tar xzf /backup/$STORAGE_TAR -C /data"

echo "[ORVEXA] Restore completed successfully."
