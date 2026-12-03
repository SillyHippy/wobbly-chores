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
- A separate, unmerged 3D continuation now adds a lazy Three.js/Rapier engine
  foundation, resource-safe renderer and loader, pointer gestures, eight
  generated/validated animated GLB pet prototypes, pet behavior/actor code, and
  a dev Gallery browser test. It is available on the review branch named in the
  continuation PR, not on `master` and not in a live deployment.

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

## 2026-12-03 art and build

The pet files are original prototypes. They are not a polished Roblox or Adopt Me style, and code cannot make them that. See `docs/ART-DIRECTION.md`. No Finch, Pocket Love, Adopt Me, or Roblox art was copied. No paid pack was added. Furniture may be a licensed pack. None was imported. The free sets that fit a cozy room are KayKit Furniture Bits and Tiny Treats Playful Bedroom, both CC0. They are cute and still short of a polished Adopt Me room. The paid shortlist is in `docs/ATTRIBUTION.md`: Synty POLYGON Town Pack (about $49.99, sometimes $24.99 on sale) is the one to approve if you want the strongest commercial set. POLYGON Office is the interior-heavy alternative and looks like an office. KayKit’s extra files are only a few dollars and do not raise the ceiling much. I did not buy anything.

Parents can type a code or print a batch of random one-time slips and set the coins on each. There is no QR code. A one-letter miss shows the hint, not the hiding spot. Chore templates and Renew are on the Chores screen. Pet, Play, and Rest save on the server. Focus remembers the step on this phone. Backup encryption is not required. The first host is Zo Computer, then maybe DartNode. Nothing was deployed. The free-send-back default is still 2.

## 2026-12-03 continuation

Read `docs/TASK-BOARD.md`, `docs/E2E-STATUS.md`, `docs/GAP-REVIEW.md`, and `docs/CHORES-V2-NOTES.md`. PR #4 is still open and unmerged. No gate is accepted.

The redo control already exists. Free send-backs default to **2**, then 10 percent. You asked for **1** free pass so the second inspection deducts. That default was not changed, because it changes when points come off. You can set Free send-backs to 1 in Settings today. There is still no way to block one kid from claiming one chore.

A browser pass now walks both redo cases on a throwaway household. The first send-back is free. The kid fixes the chore and sends it again. Approval pays the full points. A second chore is sent back past the free limit, and the deduction shows up in the points ledger when it is approved. See `docs/E2E-STATUS.md`.

The main app file was about 798 kB. Shop, Closet, the parent screens, and the world screens now download when you open them. The first file is 496.54 kB.

Hosted checks on `da8f56e` passed, including the picture comparison and the hardening pass: https://github.com/SillyHippy/wobbly-chores/actions/runs/47014658047. The jobs picture that was 0.8928% off is 0.0000% on that run. The 0.5% limit was not raised.

## Remaining work — detailed handoff, not complete

**Current release state:** PR #3 is merged to `master` and its post-merge hosted
CI passed, but that is the Phase 1 interface checkpoint only. The new 3D work
is a separate review branch/PR; do not merge it, enable its flags, or deploy it
as a finished feature until the original plan's gates below are satisfied.
There is no verified VPS deployment, isolated staging deployment, real-device
acceptance, encrypted off-server restore, or production rollout in this report.

Use `MODERNIZATION-PLAN.md` as the acceptance source of truth. Work in phase
order; a later phase cannot substitute for a missing earlier gate. The
implementation handoff in `IMPLEMENTATION-HANDOFF.md` remains binding: synthetic
fixtures for development, preserve family data and reward/economy rules, keep
new flags off, and never claim a deployment without live evidence.

### P0 — Safety net: gate OPEN

- [ ] **P0-T02: encrypted off-server backup and restore.** Have the VPS owner
  configure the approved backup repository/password through secure environment
  configuration (never chat or Git). Run a real backup, verify the encrypted
  object exists off-server, restore that exact backup into an isolated temporary
  database, run SQLite integrity check, and compare users/ledger/pet row counts.
  Record timestamps and redacted command results in `docs/OPS.md`; do not copy
  production data into local development or public staging.
- [ ] **P0-T03: isolated protected staging.** Create the separate staging
  checkout/service, database path, port, and subdomain as specified in the plan.
  Require proxy-level authentication; verify staging writes do not affect
  production; record the commit SHA, health result, and rollback procedure.
- [ ] **P0-T04: verify flags and access control.** Confirm all new feature flags
  default off in a clean database, are changed only through authorized admin
  step-up/audit paths, and are read consistently by the client. Never enable
  engine, house, social, push, or ragdoll flags to bypass unfinished gates.
- [ ] **P0 gate evidence:** current local baseline and synthetic backup evidence
  do not satisfy the real off-server restore or isolated staging acceptance.
  Obtain explicit, redacted evidence for every checkbox before starting rollout.

### P1 — Interface acceptance: gate OPEN

- [ ] **P1-T03 visual regression:** retain the 33 deterministic captures and
  rerun fresh visual comparison on the candidate; all 33 must pass at 360/390/
  430 px with the existing 0.5% threshold unchanged.
- [ ] **P1-T05/T06/T07 real-device acceptance:** Joseph reviews Home, Jobs, Shop,
  Closet, navigation, accessibility, reduced motion, and all critical actions
  on the actual target phone. Record device/OS/browser, findings, and fixes.
- [ ] **One-day isolated staging trial:** after P0 is passed, run the existing
  interface for a full day on protected staging, record errors/health and
  feedback, and verify rollback. Do not equate green CI with this trial.
- [ ] **P1 gate evidence:** attach the review result and one-day staging record
  to the project checkpoints. Do not mark the gate accepted until both exist.

### P2 — 3D engine: code foundation present; device gate OPEN

- [x] Dependencies, lazy-loaded renderer/wrapper, visibility/resize lifecycle,
  disposal, asset cache/clone path, toon materials, pointer gesture classifier,
  and validator are in the review branch.
- [x] Local checks already obtained on an earlier committed engine checkpoint:
  635 total unit tests passed, typecheck/build passed; the focused engine suite
  passed; browser proof exercised WebGL2, fallback, three phone viewport widths,
  and 20 mount/unmount cycles with zero remaining registered geometries or
  textures. See `docs/LIVING-WORLD-CHECKPOINT.md` for which run covered which
  files; these are local software-renderer checks, not phone performance.
- [ ] Re-run the full unit suite, typecheck, production build, validator on all
  eight current GLBs, contrast checks, and the browser suite on the exact PR
  head; capture results from hosted GitHub Actions. A previously green run does
  not verify later commits.
- [ ] Measure ≥50 FPS on Joseph's physical Android phone, with the documented
  debug overlay; check desktop target too. Software-rendered Chromium cannot
  satisfy this gate.
- [ ] Verify on device no scene/resource growth across 20 mount/unmount cycles
  and no disruption when switching tabs. Keep the engine lazy so existing Home
  does not fetch its chunk when the feature flag is off.
- [ ] Only then mark P2 accepted; current local passes do not prove the phone
  threshold.

### P3 — Living pets: partial prototype; not Home-ready

- [x] Eight original low-poly GLB prototypes and an asset validation/provenance
  path exist. The assets are project-generated, not licensed third-party art.
- [x] Prototype actor logic covers idle/wander/sit/sleep/eat/happy/play/
  pet-reaction/held/sad/skeleton states, a real drag yaw, Spin action, and
  long-press movement event. Gallery exercises all eight model loads and sample
  actions.
- [ ] **P3-T01 map all species IDs explicitly.** Validate IDs against the
  canonical seed/catalog; map unsupported variants to null, assert all eight
  approved base species, and verify `has3D` requires both the master flag and
  explicit allowlist. Keep unknown IDs on the legacy renderer.
- [ ] **P3-T02 art review and model acceptance.** Inspect all eight models and
  all named clips in the Gallery; correct proportions/materials/face/silhouette
  until Joseph approves the visual direction. Verify asset sockets, clip names,
  budgets, licensing/provenance, and fallback on a missing or corrupt GLB.
  Current procedural toy-like meshes are prototypes, not Pocket Love-quality
  finished art.
- [ ] **P3-T03 behavior fidelity.** Check every transition against the plan,
  including timing, hunger/happiness/bedtime, eye blink, head tracking, reduced
  motion, skeleton interaction restrictions, revival, and interrupted actions.
  Add pure tests for each state/transition and verify clip fallbacks on all
  eight species.
- [ ] **P3-T04 Spin acceptance.** Add exact-angle/timing unit tests, ensure
  drag/inertia/ease-back and two-finger orbit match the spec, and run the
  Playwright white-flash/frame continuity test plus physical-phone review.
- [ ] **P3-T05 Finch-style interactions.** Complete rub-session feedback and
  existing care endpoint semantics, projected speech bubble, hearts/sparkles,
  sound/mute, wake, tickle, toy arc/run/return, and drag-food-to-feed flow.
  Preserve idempotency and economy rules; cosmetic taps must not spend currency.
  Test every interaction from the plan, including response within 100 ms.
- [ ] **P3-T06 unified skeleton.** Review the newly started common skeleton
  visual; add the spec-required X eyes, floating marker, small rattle, outfit
  desaturation, reversible material transition and revive effects. Verify the
  server's existing skeleton/revive rules without changing them casually; add
  cross-species server tests and Gallery screenshots.
- [ ] **P3-T07 Home integration behind flags.** Replace the current Home hero
  pet only when the exact species is allowlisted and the engine flag is enabled;
  keep the current renderer as fallback. Wire tap/rub/feed/snack/play/reaction
  and fresh server stats through existing handlers only. Test both flag states,
  unsupported species, offline behavior, skeleton restrictions, tab changes,
  and ownership. No Home integration is claimed yet.
- [ ] **P3 gate:** validate all eight models and skeleton views, complete device
  interaction checklist on Android and iPhone, prove ≥50 FPS on target phone,
  no white flash/resource leak, all tests pass, and stage one species first.

### P4 — Outfit sockets and Closet: early local work, not accepted

- [ ] Finish server/client/socket slot mapping for every seeded outfit and
  unknown-key rejection. Preserve all currently equipped items across tab
  changes; test hat + glasses + cape end-to-end against both server response
  and subsequent reload.
- [ ] Build or approve 20 distinct 3D outfit pieces; validate each against
  outfit triangle/file budgets and show visibly distinct thumbnails. Procedural
  socket accessories recently started locally are not the finished 20-piece
  catalog.
- [ ] Fit-test all 20 pieces on all eight pets with socket gizmos, record fit
  offsets, and have Joseph review clipping/floating in the fit grid.
- [ ] Replace Closet preview with stable 3D scene while preserving existing
  closet filters, purchase/equip/unequip requests, target ownership and
  loadout persistence. Reopen Closet and verify the same three equipped slots.
- [ ] Add deterministic unique thumbnails for each outfit and furniture item;
  test that two different hats cannot silently share the same render/hash.
- [ ] **P4 gate:** persistence test, phone review, fit grid approved, distinct
  Shop/Closet thumbnails; only then enable a staging cohort.

### P5 — Multiple pets/social behavior: not started

- [ ] Read current schema and design additive migration for companion slots and
  friendship state. Prove idempotence/no duplicate rows and prevent adding
  another user's pet.
- [ ] Implement bounded/authorized APIs with tests for ownership, limits,
  idempotency, cooldowns and family membership.
- [ ] Add at least four social behaviors with distance/cooldown/friendship
  rules; demonstrate three pets visibly interacting within one minute.
- [ ] Implement family-house visits read-only; prove a visitor cannot move pets
  or furniture and test the specified Jackson/Isabella scenario with synthetic
  fixtures only.
- [ ] **P5 gate:** four pets max, four behaviors, access limits and read-only
  visits verified; ≥45 FPS on the target phone.

### P6 — Avatar/ragdoll: not started

- [ ] Create licensed/original avatar base and validator requirements (sockets
  and eight clips); validate provenance and budgets.
- [ ] Implement stable active ragdoll with finite transforms over 600 simulated
  steps and five consecutive fall/recover cycles; target ≥50 FPS with avatar
  plus two pets.
- [ ] Add creator save/reload and server rejection of unknown appearance keys.
- [ ] Place avatar in house and test on phone; verify shared outfit pieces fit
  both rigs.
- [ ] **P6 gate:** ragdoll reliability, persistence, cross-rig outfit test and
  staging flag checks all pass before production consideration.

### P7 — Expandable furnished house: not started

- [ ] Inventory every existing world/house data field and document old-to-new
  mapping before migration.
- [ ] Design additive server schema for rooms, dimensions, placements, rotations
  and ownership. Migration must preserve every old placement, be idempotent,
  enforce room-cell uniqueness and keep visitor access read-only.
- [ ] Implement APIs with at least 25 route tests covering fit, adjacency,
  overlap, ownership, balances, idempotency and visitor permissions. Avoid
  changing the economy or charging on preview/drag.
- [ ] Implement pure shared placement rules and run the same fixture cases on
  server and client.
- [ ] Build a cutaway 3D multi-room house with rotation-aware wall visibility,
  grid/build mode, furniture placement/rotation/move/store, room additions and
  server-confirmed state. Browser and phone tests must cover the complete flow.
- [ ] Create and validate the first furniture wave, have Joseph review style,
  map legacy houses (including castle ownership) to unlocked exterior style,
  and build the House tab with screenshots/device check.
- [ ] **P7 gate:** four-room rendering, build/edit/store/expand end-to-end,
  migration/permission/economy tests, visual review and phone performance
  (≥50 FPS; no <40 FPS during drag).

### P8–P11 — Remaining product phases: not implemented to plan acceptance

- [ ] **P8 Chore steps v2:** read current claim/checklist behavior; add validated
  step format without table changes; preserve step IDs in claim snapshot;
  implement resumable kid focus flow, parent builder in under 60 seconds,
  validated templates and audited/admin-only renew/version behavior. Validate
  with three real chores and parent review; all legacy claim tests must pass.
- [ ] **P9 Push/reminders:** implement server web-push (410 cleanup, quiet hours,
  urgent bypass), service worker navigation, opt-in and reminder scheduler;
  fake-clock tests must prove one send, restart idempotency, batching and quiet
  hours. Verify opted-in family phones on Android and iPhone; only then enable
  `push.enabled`.
- [ ] **P10 Economy/codes:** finish fairness UI and `freeRetriesLeft`, tier unlock
  map synchronized to admin, new secret-code reward types with replay/multi-use
  rules, and the economy guard test (<10 seconds). Do not modify points,
  balances, payouts or purchase rules outside plan-approved additive changes.
- [ ] **P11 Optional AI chat (owner required it in the handoff):** local model
  setup on the VPS, child-safe guardrails, abuse/refusal/privacy checks,
  timeouts/offline behavior and cost-free local operation. No external model,
  API key, paid service or data sharing without explicit approval.
- [ ] For each phase, attach exact test/build/phone evidence and do not advance
  until its gate is accepted.

### P12 / P13 — Optional Town, release, family trial

- [ ] **P12 Town:** keep separate and later/optional per plan; no 3D Town work
  is implied by the pet/house engine.
- [ ] **P13-T01 quality sweep:** performance and memory on physical devices,
  accessibility, reduced motion, low-end graphics fallback, offline/data
  integrity, logging and error handling.
- [ ] **P13-T02 staged rollout:** after all earlier phase gates, turn on one flag
  at a time, observe the plan's 2–3 day interval, define rollback thresholds,
  and stop/revert on failure.
- [ ] **P13 family trial and release:** gather actual family feedback, fix
  blocking issues, produce a tested rollback/release record and obtain the
  owner's explicit deployment approval. A local/browser pass is not a family
  trial, and a GitHub merge is not proof of deployment.
- [ ] Optional Android APK remains independent; do not claim it ships with web.

### Agent handoff / exact current branch boundaries

- Base currently verified on GitHub: `master` includes merged PR #3, commit
  `aa3eafd95c18cb62eee26e1b06e171528cae3655`; post-merge Actions run
  `46921221178` passed. This does not certify the new 3D branch.
- The 3D continuation is published on `feat/living-pet-engine` in draft PR #4:
  https://github.com/SillyHippy/wobbly-chores/pull/4. Do not re-create the work:
  check out that branch, read its commits and
  `docs/LIVING-WORLD-CHECKPOINT.md`, and continue from its current head.
- Latest local follow-up for species mapping, socket accessories, tint and
  skeleton visual passed typecheck, the full `pnpm test` suite (255 server +
  391 client = 646; 44 isolated client files; zero failed files), 35 focused
  tests, production build, and 10 engine browser checks. The browser checks
  validate pet loading/interactions and lifecycle, not live Closet persistence
  or visual fit of accessories. Hosted CI and physical-phone review remain
  outstanding for this branch.
- `HANDOFF-3D-CONTINUATION.json` lists the local commits, latest verification
  scope, all affected paths, exact remaining phase tasks and non-goals. It is a
  machine-readable engineering handoff, not a verbatim chat export.
- The engine is currently a one-pet prototype. There is no completed Home
  wiring, Closet 3D persistence, multi-pet/social system, avatar, or 3D house.
- Keep feature flags off. Do not merge/deploy the 3D branch or change production
  data while P0/P1 and applicable device gates remain open.

The feature switches for unbuilt features do not mean those features work.
There is no “100% done” or production-readiness claim until every required gate
and the real release checks above have evidence.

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
