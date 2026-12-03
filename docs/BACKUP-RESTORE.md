# Backup and restore runbook

Not a completed drill. Do not paste passwords, repository URLs, or row contents from the family database into git or chat. Do not deploy from this document.

Joseph’s direction on 3 December 2026: encryption of the backup is **not** required. The app will run on Zo Computer for now, and may move to DartNode later. A copy of the SQLite file, checked with `PRAGMA integrity_check`, is the backup. An encrypted restic copy is optional, not the gate.

## Zo Computer, then maybe DartNode

1. On Zo, keep the live database only on that machine. Set `DB_PATH` in the service environment.
2. `./scripts/backup.sh` writes a timestamped SQLite snapshot under `BACKUP_DIR` and checks integrity. Copy that snapshot off Zo to a place Joseph controls (another disk he owns). Do not commit it.
3. Restore by stopping the app, replacing `DB_PATH` with a snapshot that passed `integrity_check`, and starting again. Practice that on a copy, not on the live file, the first time.
4. A later move to DartNode is the same file copy: stop Zo, copy the latest good snapshot, start on DartNode with a new `DB_PATH`. Do not run both copies as the live app at once.
5. Leave `RESTIC_*` unset unless Joseph later asks for an encrypted off-server copy. The script still supports it. It is not required.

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
