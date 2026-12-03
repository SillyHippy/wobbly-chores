#!/usr/bin/env bash
# Synthetic local proof that backup.sh and restore-drill.sh round-trip a throwaway database.
# This is not an encrypted off-server restore and must never be pointed at family data.
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/wobbly-backup-self.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

DB="$WORK/chores.db"
unset RESTIC_REPOSITORY RESTIC_PASSWORD BACKUP_REPO BACKUP_PASSWORD
sqlite3 "$DB" <<'SQL'
CREATE TABLE users (id TEXT);
CREATE TABLE points_ledger (id TEXT);
CREATE TABLE pets (id TEXT);
INSERT INTO users (id) VALUES ('synthetic-user');
INSERT INTO points_ledger (id) VALUES ('synthetic-ledger');
INSERT INTO pets (id) VALUES ('synthetic-pet');
SQL

DB_PATH="$DB" BACKUP_DIR="$WORK/backups" "$SCRIPT_DIR/backup.sh" | tee "$WORK/backup.out"
grep -q 'integrity=ok' "$WORK/backup.out"
BACKUP_DIR="$WORK/backups" "$SCRIPT_DIR/restore-drill.sh" | tee "$WORK/restore.out"
grep -q 'integrity=ok' "$WORK/restore.out"
grep -q 'users=1' "$WORK/restore.out"
grep -q 'points_ledger=1' "$WORK/restore.out"
grep -q 'pets=1' "$WORK/restore.out"
echo "OK: synthetic backup self-check passed (local only, not an off-server restore)"
