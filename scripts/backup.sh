#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
# shellcheck source=backup-env.sh
source "$SCRIPT_DIR/backup-env.sh"
DB_PATH="${DB_PATH:-$PROJECT_ROOT/data/chores.db}"
BACKUP_DIR="${BACKUP_DIR:-$PROJECT_ROOT/backups}"

if [ "${1:-}" = "--dry-run" ]; then
  echo "DRY RUN: would snapshot the database at the configured DB_PATH into BACKUP_DIR"
  if [ -n "${RESTIC_REPOSITORY:-}" ]; then
    if [ -n "${RESTIC_PASSWORD:-}" ]; then
      echo "DRY RUN: an encrypted off-server copy is configured (repository and password are set; values are not printed)"
    else
      echo "DRY RUN: RESTIC repository is set but the password is missing; a real run would fail"
    fi
  else
    echo "DRY RUN: no off-server repository is configured; a real run would stay on this machine"
  fi
  exit 0
fi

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

# Optional encrypted off-server copy. Restic encrypts before uploading; its
# repository and password must be configured in the service environment.
if [ -n "${RESTIC_REPOSITORY:-}" ]; then
  if [ -z "${RESTIC_PASSWORD:-}" ]; then
    echo "FAIL: RESTIC_REPOSITORY is set but RESTIC_PASSWORD is missing" >&2
    exit 1
  fi
  if ! command -v restic >/dev/null 2>&1; then
    echo "FAIL: RESTIC_REPOSITORY is set but restic is not installed" >&2
    exit 1
  fi
  restic -r "$RESTIC_REPOSITORY" backup "$DEST" --tag wobbly-chores --quiet
  echo "OK: encrypted off-server copy completed"
else
  echo "WARN: RESTIC_REPOSITORY is unset; this backup is local only" >&2
fi

# Keep newest 14 backups
ls -1t "$BACKUP_DIR"/chores-*.db 2>/dev/null | tail -n +15 | xargs -r rm -f
echo "OK: backed up $DB_PATH -> $DEST (integrity=ok)"
