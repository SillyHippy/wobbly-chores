# Rollback

Use this before any staging or production change. This file does not mean a deployment exists.

1. Record `git rev-parse HEAD`.
2. Run `./scripts/backup.sh` and keep that snapshot.
3. To return the app, check out the previous SHA, install, build, and restart that instance's service.
4. To return the data, restore the snapshot from step 2 into that instance's own `DB_PATH`. Never restore production data onto a laptop, and never restore a staging file over production.
5. Turn new flags back to `0` through Settings. That writes an audit row.
6. Write the SHA you returned to, the UTC time, and `integrity=ok` in the ops notes. Do not include secrets.
