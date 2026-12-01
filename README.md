# Wobbly Chores

Family chores PWA: Bun/SQLite server and Preact/Vite client.
See `SPEC.md`, `design/`, `AGENTS.md` and `NOTES-FOR-JOSEPH.md` for the product,
contributor rules and modernization status.

## Toolchain

- Bun 1.3.6 or compatible newer runtime.
- Node 22.12+ (verified with Node 24).
- pnpm 10.26.1, pinned by the root `packageManager`.

Install from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm build
DB_PATH=./data/dev.db PORT=3188 pnpm start
```

The server serves the built client and API together. For client hot reload, run
`pnpm --filter wobbly-chores-client dev` in a second terminal; the dev server
proxies API requests to port 3188.

On an unclaimed database, the server writes a one-use owner setup code to a
private file beside the database. Use that file locally to claim the household.
Never commit or share setup codes, PINs, API keys, environment files or databases.

Do not point development or tests at the production SQLite database.

## Verify

```sh
pnpm test
pnpm typecheck
pnpm build
pnpm test:contrast
pnpm exec playwright install chromium
pnpm test:browser
pnpm test:hardening
```

The browser suites run against disposable databases. If the Playwright browser
cannot run on the host, use an installed compatible browser:

```sh
CHROME="$(command -v chromium)" pnpm test:browser
CHROME="$(command -v chromium)" pnpm test:hardening
```

The client runner executes every test file in a fresh process so simulated
browser globals and singleton state cannot leak between files. Individual files
can still be run with `cd client && bun test src/path/to/file.test.ts`.

## Rollout

New feature flags default **off**. Only implemented features should be enabled
in the owner's Settings → Labs. `ui.v2` currently enables the initial design
foundation and five-tab navigation, not the complete screen redesign. `ui.gallery` permits adult accounts
to inspect `/#/dev/gallery`. Real 3D and other planned features remain unfinished.

Before deployment, back up the actual database and run the restore drill.
See `docs/OPS.md`. Build/restart procedures must match the host's existing service
and reverse-proxy configuration; do not guess production paths or replace data.
