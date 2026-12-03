# Isolated staging

Staging is not provisioned. Do not point it at the production SQLite file.

## Required environment

- `STAGING_ROOT` — checkout, for example `/opt/wobbly-staging`
- `STAGING_DB_PATH` — a different file from production
- `STAGING_PORT` — default in the unit file is `3189`
- `STAGING_DOMAIN` — `staging-chores.<domain>`
- `STAGING_BASIC_AUTH_USER` and `STAGING_BASIC_AUTH_HASH` — proxy basic auth
- `PROD_DB_PATH` — used only as a guard so the script can refuse a matching path

Secrets stay in `/etc/wobbly-staging.env` on the host.

## Files

- `deploy/wobbly-staging.service`
- `deploy/staging.Caddyfile.example`
- `scripts/deploy-staging.sh` — prints the plan unless `--apply` and `STAGING_CONFIRM=apply-isolated-staging`

Applying is refused when the staging database path equals `PROD_DB_PATH`.
