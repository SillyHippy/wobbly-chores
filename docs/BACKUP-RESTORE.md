# Backup and restore runbook

Not a completed drill. Do not paste passwords, repository URLs, or row contents from the family database into git or chat.

## Environment

Set these in the service environment, never in the repo:

- `DB_PATH` — SQLite file for this instance
- `BACKUP_DIR` — local snapshot directory
- `BACKUP_REPO` or `RESTIC_REPOSITORY` — off-server restic repo
- `BACKUP_PASSWORD` or `RESTIC_PASSWORD` — restic password

If both names for the same setting are set, they must match or the script stops.

## Commands

```bash
./scripts/backup.sh --dry-run
./scripts/restore-drill.sh --dry-run
./scripts/backup.sh
./scripts/restore-drill.sh
```

A real run with the repository set copies an encrypted snapshot off the machine and the drill restores that snapshot into a temporary directory, checks `PRAGMA integrity_check`, prints `users`, `points_ledger`, and `pets` counts, then deletes only the temporary copy.

Record the UTC time, the commit SHA, `integrity=ok`, and the three counts. Do not copy the family database into a laptop or a public staging host.

`scripts/backup-self-check.sh` uses a throwaway database. A pass there is not the P0 gate.
