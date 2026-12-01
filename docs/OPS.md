# Operations: backups and staging

## Backups

`scripts/backup.sh` creates a consistent SQLite snapshot with SQLite's online
backup command, checks `PRAGMA integrity_check`, and keeps the 14 newest local
snapshots. Set `DB_PATH` and `BACKUP_DIR` in the service environment if the
default project-relative locations are not correct.

For an encrypted off-server copy, install `restic` on the VPS and configure the
following environment variables in the service or backup job (never in this
repository):

- `RESTIC_REPOSITORY`: the restic repository location supported by your backend.
- `RESTIC_PASSWORD`: the repository encryption password.
- Any backend-specific credentials required by the chosen storage provider.

With `RESTIC_REPOSITORY` set, a missing password or `restic` binary makes the
backup job fail rather than claiming success. Without it, the script warns that
the snapshot is local only. The script does not prune remote backups.

Example cron schedule (adjust the repository path and environment loading to
match the VPS):

```cron
10 3 * * * cd /path/to/wobbly-chores && ./scripts/backup.sh >> /var/log/wobbly-backup.log 2>&1
```

Run a restore drill monthly:

```bash
cd /path/to/wobbly-chores
./scripts/restore-drill.sh
```

When the restic environment is configured, the drill restores the latest tagged
off-server snapshot into a temporary directory, checks integrity, reports row
counts, and deletes only that temporary restore after the check. Otherwise it
checks the newest local backup.

## Staging

Staging has not been provisioned. It must be a separate checkout and database,
behind authentication, on a different port from production. Before provisioning,
confirm the VPS deployment method, staging hostname, reverse proxy, and how the
operator wants the staging database seeded. Never point staging at production's
live SQLite file.
