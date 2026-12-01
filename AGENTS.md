# Wobbly Chores contributor rules

- Read `MODERNIZATION-PLAN.md` and the exact task card before changing files.
- Work on one task at a time. Keep changes additive and leave production untouched.
- Stack: Bun + SQLite server (`server/`), Preact + Vite client (`client/`).
- Never edit `design/SCHEMA.sql` for a live database change. Use an idempotent migration and register it in `server/src/db.ts`.
- Never drop or rename data-bearing tables or columns.
- All points and Store Coin mutations go through existing ledger helpers. Never edit balances directly.
- All mutating routes follow the existing idempotency-key pattern.
- New feature flags default off, and existing user data or admin settings must not be overwritten on boot.
- Admin configuration changes must use the existing step-up and audit path.
- No secrets in source, logs, commits, or generated docs. Use environment variables and Replit Secrets.
- Engine code must not import Preact or call the API. It emits events for the UI.
- Dispose Three.js resources when scenes unmount.
- Kid-facing copy is short, kind, and non-shaming.
- Run `bun test server`, `cd client && bun test src`, `cd client && bunx tsc --noEmit`, and `cd client && bun run build` before completing a task when dependencies are available. Record blocked checks and their exact error when they are not.
