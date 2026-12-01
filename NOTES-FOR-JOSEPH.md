# Modernization status

## Implemented locally

- Phase 0 safeguards, runtime flag defaults and owner Labs controls.
- Closet fixes for slot preservation, stale snapshots, preview state, exact target
  ownership and avatar/pet item transfers.
- Spin transparency fix for species with no painted back view.
- Initial `ui.v2` color/type/radius/shadow tokens and equal-height card primitives.
- Five-tab v2 navigation and More with role-safe adult access, a persisted-room
  House entry point, creature Collection and device-local appearance/sound settings.
- New grid/card/chip/button/header gallery, gated by `ui.gallery` and an adult role.
- Isolated browser regressions and portable final-hardening test launcher.

This document records code/readiness, not the current GitHub merge or deployment
state. A merge does not establish that the running production app was updated.

## Verification commands

Run from the repository root with dependencies installed:

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm typecheck
pnpm build
pnpm test:contrast
CHROME="$(command -v chromium)" pnpm test:browser
pnpm test:hardening
```

The browser scripts require Playwright and a working Chromium installation.
`CHROME` can select a system browser; otherwise Playwright uses its installed
browser. The launcher uses temporary test users/data, removes its database on
exit, and saves masked screenshots under ignored `client/.tmp/final-hardening/`.
See `BASELINE.md` for the exact environment and successful clean-install checks.

## Remaining work — not complete

- Finish the Phase 0 staging/off-site backup gate.
- Complete Phase 1 Home/Jobs/Shop/Closet redesigns and screenshot
  diff baselines. The current CSS/card foundation is not the full new UI.
- Build the real 3D engine, licensed/validated assets, true rotation, pet
  behaviors and interactions, outfit sockets, avatar ragdoll and expandable house.
- Complete ADHD chore steps/renew/templates and push reminder delivery.
- Complete remaining economy/codes and optional AI chat checks.
- Complete full release regression, staging soak, phone performance checks,
  user review and deployment approval. Optional town/APK remain separate.

Existing feature switches for unbuilt features do not mean those features work.
Keep them off. No claim of “100% done” or production readiness is warranted yet.
