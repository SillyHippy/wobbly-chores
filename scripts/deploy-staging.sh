#!/usr/bin/env bash
# Prints the staging plan. Applies only with --apply and STAGING_CONFIRM.
# Never contains secrets. Refuses to use the production database path.
set -euo pipefail

ROOT="${STAGING_ROOT:-/opt/wobbly-staging}"
DB="${STAGING_DB_PATH:-/var/lib/wobbly-staging/chores.db}"
PORT="${STAGING_PORT:-3189}"
REF="${STAGING_REF:-master}"

echo "STAGING_ROOT=$ROOT"
echo "STAGING_PORT=$PORT"
echo "STAGING_REF=$REF"
echo "STAGING_DB_PATH is set: $([ -n "${STAGING_DB_PATH:-}" ] && echo yes || echo no)"
echo "STAGING_DOMAIN is set: $([ -n "${STAGING_DOMAIN:-}" ] && echo yes || echo no)"

if [ "${1:-}" != "--apply" ]; then
  echo "DRY RUN: checkout, install, build, and restart were not performed"
  exit 0
fi

if [ "${STAGING_CONFIRM:-}" != "apply-isolated-staging" ]; then
  echo "FAIL: set STAGING_CONFIRM=apply-isolated-staging to apply" >&2
  exit 1
fi
if [ -n "${PROD_DB_PATH:-}" ] && [ "$DB" = "$PROD_DB_PATH" ]; then
  echo "FAIL: staging database path matches PROD_DB_PATH" >&2
  exit 1
fi

echo "FAIL: apply is intentionally not implemented in this checkout. Provision from docs/STAGING.md on the host." >&2
exit 1
