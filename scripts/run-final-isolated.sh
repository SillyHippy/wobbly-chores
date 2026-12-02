#!/usr/bin/env bash
# Isolated final-hardening E2E: throwaway DB + own port + candidate build (client/dist-next). Never touches live data.
set -euo pipefail
TREE=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
T=$(mktemp -d /tmp/final-iso-XXXX)
PORT=${ISO_PORT:-3981}
SHOTS=${SHOTS:-"$TREE/client/.tmp/final-hardening"}
mkdir -p "$SHOTS"
cd "$TREE"
DB_PATH="$T/iso.db" HOST=127.0.0.1 PORT="$PORT" NODE_ENV=production CLIENT_DIST_DIR="$TREE/client/dist" bun server/src/index.ts > "$T/server.log" 2>&1 &
SRV=$!
trap 'kill "$SRV" 2>/dev/null || true; wait "$SRV" 2>/dev/null || true; rm -rf "$T"' EXIT
READY=0
for _ in $(seq 1 40); do
  if curl -sf "http://127.0.0.1:$PORT/api/v1/health" >/dev/null; then READY=1; break; fi
  sleep 0.5
done
if [ "$READY" != 1 ]; then echo "Isolated server did not become ready" >&2; exit 1; fi
DB_PATH="$T/iso.db" bun scripts/household-invite.ts --role member --name QA-Kid --out "$T/kid-invite.txt" >/dev/null
CHROME="${CHROME:-${REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE:-$(command -v chromium || true)}}" DB_PATH="$T/iso.db" TREE="$TREE" MODE=isolated BASE="http://127.0.0.1:$PORT" SETUP_FILE="$T/HOUSEHOLD-BOOTSTRAP.txt" KID_INVITE_FILE="$T/kid-invite.txt" SHOTS="$SHOTS" node scripts/e2e-final-hardening.mjs
