#!/usr/bin/env bash
set -euo pipefail

DB_PATH="${DB_PATH:-/home/workspace/Projects/kids-chore-chart/data/chores.db}"
BACKUP_DIR="${BACKUP_DIR:-/home/workspace/Projects/kids-chore-chart/backups}"
mkdir -p "$BACKUP_DIR"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DEST="$BACKUP_DIR/chores-$STAMP.db"

if [ ! -f "$DB_PATH" ]; then
  echo "SKIP: DB not yet initialized at $DB_PATH"
  exit 0
fi

sqlite3 "$DB_PATH" ".backup '$DEST'"
INTEGRITY="$(sqlite3 "$DEST" "PRAGMA integrity_check;")"
if [ "$INTEGRITY" != "ok" ]; then
  echo "FAIL: backup integrity check failed: $INTEGRITY" >&2
  exit 1
fi

# Keep newest 14 backups
ls -1t "$BACKUP_DIR"/chores-*.db 2>/dev/null | tail -n +15 | xargs -r rm -f
echo "OK: backed up $DB_PATH -> $DEST (integrity=ok)"
