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
- Install dependencies from the repository root with `pnpm install --frozen-lockfile` (pnpm 10.26.1; Node >=22.12, Bun runtime required). Commit changes to `pnpm-lock.yaml`; do not reintroduce per-package Bun lockfiles.
- Run `pnpm test`, `pnpm typecheck`, and `pnpm build` before completing a task. The client test script isolates every file because the legacy DOM suites replace globals and import singleton modules. Never skip failing files or run only passing subsets.
- Run `pnpm test:contrast`, `pnpm test:browser` and `pnpm test:hardening` for UI changes when Chromium is available. Set `CHROME` to a working system Chromium binary if needed. Record blocked checks and their exact errors.
