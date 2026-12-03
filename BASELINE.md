# Wobbly Chores baseline

Captured from the public GitHub `master` branch on 2026-12-01.

- Commit: `1da9c5a` (`chore: add world-art test/sample scripts, client tests, ignore client/.tmp`)
- Tracked files: 234
- Repository size after shallow clone: 4.8 MB

## Original checkout verification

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

## Power-mode verification — 2026-12-01

The client dependency blocker was resolved for this workspace by installing
current tooling with Replit's package installer, rather than bypassing the
package firewall. The original-checkout results above remain historical.

| Check | Current result |
|---|---|
| Server unit/integration suite | 255 pass, 0 fail |
| Client suite | 295 pass, 0 fail; test effects now unmount deterministically |
| Client TypeScript | Pass |
| Production bundle | Pass; main JS approximately 775 KB minified / 232 KB gzip |
| Isolated existing browser suite | 40 checks pass, 0 fail |
| New modernization browser regression suite | 15 checks pass, 0 fail |
| New palette contrast check | 26 core light/dark text/surface pairs meet 4.5:1 |

The browser suites used real headless Chromium and disposable SQLite databases.
They did not access the family's live accounts or database.

### Browser coverage

- Owner setup, invite signup, starter adoption and welcome dialog.
- Security headers, self-hosted fonts, CSP, manifest, service worker registration.
- Admin room pickers, labeled transport fallback, and prize copy.
- Daily draw available/reveal/used flow and paid-draw controls.
- Online claim celebration, offline queue, automatic replay after reconnect.
- Hat + glasses + cape preserved across category tabs and reload.
- Taking off glasses preserves the hat and cape.
- Moving a hat to the avatar clears the pet's worn state while preserving its cape.
- Non-turnable species remain visible at 180 degrees.
- New UI defaults off and activates only through its rollout flag.
- Gallery layout at 320, 390, 768 and 1200 pixels; equal row heights, aligned buttons,
  no horizontal overflow, and reduced-motion button behavior.
- Member accounts cannot open the admin component gallery.
- The new navigation has exactly five tabs; More reaches member screens, hides
  adult controls from members, and restores keyboard focus after Escape.
- House opens the persisted room editor. Settings theme and sound survive reload.
- Collection actions clear the tab bar at 360×640 and 430×932.
- Adult accounts retain the Grown-ups destination.

### Clean-install verification

The repository now uses pnpm 10.26.1, one workspace lockfile, Vite 8.4.0 and
TypeScript 7.0.2. The incompatible old Bun dependency lockfiles were replaced;
Bun still runs the server and test files.

A separate copy under `/tmp`, outside this workspace's dependency ancestry,
successfully installed with `pnpm install --frozen-lockfile`. With its own
dependencies it passed TypeScript, the production build, all 255 server tests,
all 295 client tests, both browser suites and the 26 contrast pairs.
Node 24, Bun 1.3.6 and system Chromium 138 were used. Registry-approved packages
were reused from pnpm's verified content-addressed store; this was a fresh
node_modules installation, not a claim of an empty download cache.

The existing client DOM suites replace process-global browser objects and import
singleton modules. A clean filesystem order exposed cross-file lifecycle leakage.
`pnpm test` now runs all 33 client test files in separate processes with timeouts;
assertion failures, uncaught errors and timeouts fail the command. No tests are
excluded. The raw single-process `bun test src` command is not the supported
whole-client runner.

### Remaining verification

The main bundle still produces a >500 KB chunk warning. It builds successfully,
but lazy-loading and performance work remain. These browser checks do not certify
every screen/action, push delivery, real 3D, APK packaging, or performance on family
phones. Off-site Restic backup, VPS staging, production deployment and the family
trial remain unverified.

## Continuous verification

`.github/workflows/verify.yml` runs frozen installation, TypeScript, all tests,
build, contrast checks and both Chromium browser suites on pull requests and
master updates. Actions are pinned to their resolved commit SHAs and receive
read-only repository permissions. Adding this file is not proof that a hosted
run passed; inspect its actual GitHub result before claiming CI success.

## Living 3D continuation: pinned dependencies

P2-T01 installed Three.js `0.187.0`, Rapier compatibility `0.21.0`,
Three.js types `0.187.0`, and glTF Transform CLI/core `4.5.1` with exact
versions in the workspace lockfile. The production build passed. Before the
engine integration, the main JavaScript chunk is 790.65 kB minified / 238.36 kB
gzip. Installing the packages alone does not import them into the application.
The scene wrapper must use a dynamic import; subsequent build evidence must
show a separate engine chunk. No 3D, phone-performance, or deployment gate is
accepted by this dependency checkpoint.
