#!/usr/bin/env bash
# Isolated dual-reward E2E: throwaway DB + own port + the deployed client build. Never touches live data.
set -u
TREE=/home/workspace/Projects/kids-chore-chart
T=$(mktemp -d /tmp/dualreward-iso-XXXX)
PORT=${ISO_PORT:-3979}
SHOTS=/home/workspace/kids-chore-chart-fleet/reports/screens-dualreward
mkdir -p "$SHOTS"
cd $TREE
DB_PATH=$T/iso.db HOST=127.0.0.1 PORT=$PORT NODE_ENV=production CLIENT_DIST_DIR=$TREE/client/dist nohup bun server/src/index.ts > $T/server.log 2>&1 &
SRV=$!
for i in $(seq 1 40); do curl -sf http://127.0.0.1:$PORT/api/v1/health >/dev/null && break; sleep 0.5; done
BASE=http://127.0.0.1:$PORT SETUP_FILE=$T/HOUSEHOLD-BOOTSTRAP.txt SHOTS=$SHOTS node scripts/e2e-dual-reward.mjs
RC=$?
kill $SRV 2>/dev/null; sleep 1
rm -rf "$T"
echo "ISOLATED_EXIT=$RC"
