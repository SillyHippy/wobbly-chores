# Shared backup environment mapping. Source this; do not execute it.
# Plan names (BACKUP_REPO, BACKUP_PASSWORD) and restic names both work.
# This file never prints a repository URL or a password.

if [ -n "${BACKUP_REPO:-}" ]; then
  if [ -n "${RESTIC_REPOSITORY:-}" ] && [ "$RESTIC_REPOSITORY" != "$BACKUP_REPO" ]; then
    echo "FAIL: BACKUP_REPO and RESTIC_REPOSITORY are both set and do not match" >&2
    exit 1
  fi
  RESTIC_REPOSITORY="$BACKUP_REPO"
  export RESTIC_REPOSITORY
fi

if [ -n "${BACKUP_PASSWORD:-}" ]; then
  if [ -n "${RESTIC_PASSWORD:-}" ] && [ "$RESTIC_PASSWORD" != "$BACKUP_PASSWORD" ]; then
    echo "FAIL: BACKUP_PASSWORD and RESTIC_PASSWORD are both set and do not match" >&2
    exit 1
  fi
  RESTIC_PASSWORD="$BACKUP_PASSWORD"
  export RESTIC_PASSWORD
fi
