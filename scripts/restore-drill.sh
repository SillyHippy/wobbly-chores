#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
# shellcheck source=backup-env.sh
source "$SCRIPT_DIR/backup-env.sh"
BACKUP_DIR="${BACKUP_DIR:-$PROJECT_ROOT/backups}"

if [ "${1:-}" = "--dry-run" ]; then
  echo "DRY RUN: would restore the newest backup into a temporary directory, check integrity, print row counts, then delete that temporary copy"
  if [ -n "${RESTIC_REPOSITORY:-}" ]; then
    echo "DRY RUN: source would be the newest tagged off-server snapshot (repository value is not printed)"
  else
    echo "DRY RUN: source would be the newest local snapshot in BACKUP_DIR"
  fi
  echo "DRY RUN: this does not touch a live database"
  exit 0
fi
RESTORE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/wobbly-restore.XXXXXX")"
trap 'rm -rf "$RESTORE_DIR"' EXIT

if [ -n "${RESTIC_REPOSITORY:-}" ]; then
  if [ -z "${RESTIC_PASSWORD:-}" ]; then
    echo "FAIL: RESTIC_REPOSITORY is set but RESTIC_PASSWORD is missing" >&2
    exit 1
  fi
  if ! command -v restic >/dev/null 2>&1; then
    echo "FAIL: RESTIC_REPOSITORY is set but restic is not installed" >&2
    exit 1
  fi
  restic -r "$RESTIC_REPOSITORY" restore latest --target "$RESTORE_DIR" --tag wobbly-chores --quiet
  BACKUP_FILE="$(find "$RESTORE_DIR" -type f -name 'chores-*.db' -print -quit)"
else
  BACKUP_FILE="$(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'chores-*.db' -printf '%T@ %p\n' 2>/dev/null | sort -nr | head -n 1 | cut -d' ' -f2-)"
fi

if [ -z "${BACKUP_FILE:-}" ] || [ ! -f "$BACKUP_FILE" ]; then
  echo "FAIL: no restorable Wobbly Chores backup found" >&2
  exit 1
fi

INTEGRITY="$(sqlite3 "$BACKUP_FILE" 'PRAGMA integrity_check;')"
if [ "$INTEGRITY" != "ok" ]; then
  echo "FAIL: restore integrity check failed: $INTEGRITY" >&2
  exit 1
fi

USERS="$(sqlite3 "$BACKUP_FILE" 'SELECT COUNT(*) FROM users;')"
LEDGER="$(sqlite3 "$BACKUP_FILE" 'SELECT COUNT(*) FROM points_ledger;')"
PETS="$(sqlite3 "$BACKUP_FILE" 'SELECT COUNT(*) FROM pets;')"

echo "OK: restore drill passed (integrity=ok)"
echo "rows: users=$USERS points_ledger=$LEDGER pets=$PETS"
