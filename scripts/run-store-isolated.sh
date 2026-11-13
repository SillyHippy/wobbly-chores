#!/usr/bin/env bash
# Isolated admin-parity E2E: throwaway DB + own port + candidate build (client/dist-next). Never touches live data.
set -u
TREE=/home/workspace/Projects/kids-chore-chart
T=$(mktemp -d /tmp/store-iso-XXXX)
PORT=${ISO_PORT:-3979}
FAKE=${FAKE_PORT:-3980}
SHOTS=${SHOTS:-/home/workspace/kids-chore-chart-fleet/reports/screens-jacob/store-batch}
mkdir -p "$SHOTS"
cd $TREE
DB_PATH=$T/iso.db HOST=127.0.0.1 PORT=$PORT NODE_ENV=production TREE=$TREE CLIENT_DIST_DIR=$TREE/client/dist-next AI_MODELS_ALLOW_PRIVATE=1 nohup bun server/src/index.ts > $T/server.log 2>&1 &
SRV=$!
for i in $(seq 1 40); do curl -sf http://127.0.0.1:$PORT/api/v1/health >/dev/null && break; sleep 0.5; done
DB_PATH=$T/iso.db bun scripts/household-invite.ts --role member --name QA-Kid --out $T/kid-invite.txt >/dev/null
DB_PATH=$T/iso.db TREE=$TREE MODE=isolated BASE=http://127.0.0.1:$PORT SETUP_FILE=$T/HOUSEHOLD-BOOTSTRAP.txt KID_INVITE_FILE=$T/kid-invite.txt FAKE_PORT=$FAKE SHOTS=$SHOTS ADMIN_PIN=864209 node scripts/e2e-store-batch.mjs
RC=$?
kill $SRV 2>/dev/null; sleep 1
rm -rf "$T"
echo "ISOLATED_EXIT=$RC"
