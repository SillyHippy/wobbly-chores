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
- Home v2 next-step/care/reminder layout; responsive Jobs filters and Shop/Closet
  geometry; accessible feedback, reduced-motion behavior and best-effort haptics.
- Deterministic 33-capture visual regression harness at three phone widths.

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
pnpm test:browser
pnpm test:hardening
pnpm test:visual
```

The browser scripts require Playwright and a working Chromium installation.
The supported `REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE` is preferred automatically;
`CHROME` can explicitly select another working browser. The launcher uses
temporary test users/data, removes its database on
exit, and saves masked screenshots under ignored `client/.tmp/final-hardening/`.
See `BASELINE.md` for the exact environment and successful clean-install checks.

## Remaining work — not complete

- Finish the Phase 0 staging/off-site backup gate.
- Finish acceptance of the implemented Phase 1 interface, including real-phone
  review and the one-day staging trial. See `docs/CHECKPOINTS.md` for the separate
  local and hosted verification outcomes.
- Build the real 3D engine, licensed/validated assets, true rotation, pet
  behaviors and interactions, outfit sockets, avatar ragdoll and expandable house.
- Complete ADHD chore steps/renew/templates and push reminder delivery.
- Complete remaining economy/codes and optional AI chat checks.
- Complete full release regression, staging soak, phone performance checks,
  user review and deployment approval. Optional town/APK remain separate.

Existing feature switches for unbuilt features do not mean those features work.
Keep them off. No claim of “100% done” or production readiness is warranted yet.

## Local hardening — retries stopped under the plan's two-attempt rule

The initial remote interface commit passed every hosted verification step,
including hardening:
https://github.com/SillyHippy/wobbly-chores/actions/runs/46806982244

Local checks were not uniformly green:

1. One run completed 24 checks and failed the code-composer room option check
   (`ui=0`, API had six rooms) and the starter welcome-panel wait.
2. The follow-up replaced fixed room sleeps with an exact async option wait,
   waited for the adoption HTTP response, closed the owner context before opening
   the child context, and used the supported Chromium executable. Room checks,
   starter adoption, free-draw accounting and reveal checks then passed. The
   online check-off celebration wait failed; the offline claim still queued and
   celebrated. The entire run reached its 300-second safety timeout.

These results do not prove an application cause or a machine-resource cause.
No additional speculative application change or repeated local retry was made.
The follow-up remote verification must be reported separately from the initial
green commit.

The VPS connection was reattached, but its tools remain “not mounted yet”; no Zo
command or staging/off-host restore could be verified. Hermes was not available
as a callable integration. No production service or family database was touched.
