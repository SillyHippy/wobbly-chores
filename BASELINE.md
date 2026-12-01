# Wobbly Chores baseline

Captured from the public GitHub `master` branch on 2026-12-01.

- Commit: `1da9c5a` (`chore: add world-art test/sample scripts, client tests, ignore client/.tmp`)
- Tracked files: 234
- Repository size after shallow clone: 4.8 MB

## Verification

| Check | Result | Notes |
|---|---|---|
| `bun test server` | **253 pass, 0 fail** | 17 files, 3,398 assertions |
| `cd client && bun test src` | **Blocked by missing dependencies** | 108 pass, 18 fail, 13 errors; failures shown were missing `preact`, `happy-dom`, and `fake-indexeddb`, not asserted behavior |
| `cd client && bun run build` | **Blocked by missing Vite** | `vite: command not found` |
| `cd client && bun install` | **Blocked** | Replit package firewall returned HTTP 403 for Vite; repository's `bun.lock` also reports an unsupported lockfile version to Bun 1.3.6 |
| UI screenshots / interactive smoke test | **Not run** | Client dependencies could not be installed, and no VPS or staging environment is attached |

The earlier reported baseline of 290 client tests is not confirmed against this checkout. Treat the counts above as the verified baseline for commit `1da9c5a`, with client verification pending a working package install.

## Scope boundary

This is a fresh local clone. No production database, VPS, backup bucket, domain, or staging host was accessed or changed.
