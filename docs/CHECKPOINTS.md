# Continuation checkpoints

## 2026-12-03 living-pet continuation — local, not a gate

Branch `feat/living-pet-engine`, PR #4, still unmerged. No production data, no deploy, no flag turned on.

- Hosted Actions had no run on `965a790`. The workflow only started on pushes to `master`, and the pull request's only issue event was `ready_for_review`, which the workflow did not list. The workflow now also runs on branch pushes, `ready_for_review`, and manual dispatch.
- Hosted run on `e9e0023` failed visual comparison: https://github.com/SillyHippy/wobbly-chores/actions/runs/47007090496
- Hosted run on `a19052c` failed one image: https://github.com/SillyHippy/wobbly-chores/actions/runs/47007911205 — `jobs-430.png` changed 0.8928% under Playwright Chrome 159. The same file is 0.0000% locally. The 0.5% threshold was not raised.
- Hosted run on `da8f56e` is green, including visual and hardening: https://github.com/SillyHippy/wobbly-chores/actions/runs/47014658047. `jobs-430.png` is 0.0000% there. Tag `checkpoint/2026-12-03-hosted-green`. A pull_request run of the same SHA timed out once waiting for the bathroom-mirror sheet to close; the push run's browser step passed.
- Local `pnpm test` and `pnpm typecheck` on `e9e0023`: 256 server + 392 client = 648, typecheck passed. Not a hosted result.
- Engine chunk before: 719.34 kB minified / 185.34 kB gzip. After: glue 22.25 kB, WebGL 303.45 kB, shaders 229.49 kB, glTF 82.11 kB, meshopt 26.48 kB (not used by the current pets). Main app chunk was about 798 kB and is now 496.54 kB minified / 150.28 kB gzip, because admin, shop, closet, world, house, collection, and gallery load on demand.
- `jobs-430.png` at 0.8928% on hosted Playwright Chrome 159 was the bounty bolt, not a layout change. The same browser and the same Noto Color Emoji 2.047 bytes still missed, because U+26A1 is a text glyph and Ubuntu 26.04 measures it differently from 24.04. The snapshot now draws a fixed bolt, and the three jobs baselines were refreshed. The 0.5% threshold was not raised. See `tests/visual/README.md`.
- Browser matrix on local Chrome: `docs/E2E-STATUS.md` (36 pass, 0 fail, 18 gaps). The redo walk sent Dishes back once (free, then approve at 40) and sent Clear the table back three times (third accrues 2, approve pays 18). Flags off. Home did not request the engine.
- Redo default left at 2 free send-backs. Joseph asked for 1. See `docs/CHORES-V2-NOTES.md`. No per-kid chore allow-list.
- P0/P1 gates remain open.



## Home v2 — browser and hosted CI verified, release acceptance incomplete

Upstream starting point: `cf91263673d974ec60a6aea00aba77c8fe9a1325`.
Task: P1-T05 in `MODERNIZATION-PLAN.md`. No production or family data accessed.

### Implemented

- Added a feature-gated Home v2 layout with the existing pet stage, three status
  meters, four main care actions, and one suggested next chore.
- Reused the existing Home controller rather than duplicating or replacing the
  earlier outfit, house, offline, check-in, daily draw, and reward logic.
- Start opens the existing chore details; it does not submit a claim.
- Excluded completed, pending, unavailable, sibling-owned, penalty-blocked, and
  already-queued chores from the suggestion. Preferred small known-duration jobs.
- Added equal daily cards, compact next-two reminders, pet parade, secret codes,
  and retained access to growth, chat, houses, rename, inbox, and reward progress.
- Added 15 unit tests and expanded the existing browser suite.
- An expanded browser test exposed a balance-only care update overwriting the
  server-confirmed hunger state. Patched this to update pet and balance together.
  The expanded browser suite subsequently confirmed this fix.

### Evidence already obtained

- Initial upstream test run: 255 server tests and 295 client tests passed.
- New Home v2 unit tests: 15 passed, 0 failed.
- Client TypeScript and production build passed before the final care-state patch.
- The original 15-check modernization browser suite passed using the environment's
  supported Chromium executable.
- All 20 expanded browser checks passed after the care-state fix, including
  server-confirmed FULL state, flag rollback, keyboard focus, safe-area clearance,
  role access, and no browser JavaScript errors.
- Phone-width screenshots were captured at 360, 390, and 430 px, in light and dark,
  under `docs/checkpoints/home-v2/`. The 390 px light screenshot was inspected.
- On resuming, 255 server tests and 310 client tests passed (34 isolated client
  files). TypeScript, production build, and contrast checks also passed.
- Hardening was attempted but timed out using the wrong Chromium binary; it is
  not a passing check. Rerun explicitly with the supported browser below.
- A disposable synthetic database passed the local backup and restore drill:
  `integrity=ok`, users=5, points_ledger=0, pets=0. This is local-only evidence,
  not an encrypted off-host restore or a production-data check.
- The final expanded modernization browser suite completed all 22 checks after
  limiting simultaneous account contexts. Updated screenshots include the
  corrected white primary-button text in both themes.
- Hosted GitHub verification passed on review commit
  `4d8fbb20a282a28bce043075f1fe6f3a7af78718`, including install, TypeScript, the
  complete unit suites, build, contrast, browser, and hardening:
  https://github.com/SillyHippy/wobbly-chores/actions/runs/46806982244
- The local hardening run completed with 24 passes and two failures (room picker
  timing and starter welcome-panel timeout). These did not reproduce in hosted
  CI. After adding an explicit room-data wait and single-account context
  sequence, the room checks and starter adoption passed locally, along with
  daily draw/reveal checks. An online celebration wait still failed and that
  run reached its 300-second safety timeout. Retries were stopped under the
  plan's two-attempt rule; see `NOTES-FOR-JOSEPH.md`. Do not call it passing.
- System Chromium 138 caused inconsistent browser hangs. Use the supported
  `REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE`, not that older system binary.

### Not yet accepted

- Inspect the remaining phone-width/light/dark screenshots.
- Rerun full unit regression, TypeScript, build, contrast, and hardening checks on
  the final candidate. Do not describe an earlier passing run as final verification.
- Publish a review branch/PR and inspect hosted CI before merging.
- Real phone review, staging, encrypted off-host restore, and deployment remain
  unverified. No public release is authorized by this local checkpoint.

The full modernization goal is unchanged. No Phase 0/1 gate or P1-T05 completion
checkbox has been marked done based on this partial checkpoint.

## Jobs / Shop / Closet v2 — browser and hosted CI verified

Task: P1-T06. Extended the existing v2 grid styles rather than replacing the
previous account's work or duplicating purchase, claim, and equip handlers.

- Jobs: added All / Daily / Deep clean / Quick < 10 min filters, accessible pressed
  states, fixed 64 px art, and calm empty states. Quick filters exclude unknown
  estimates and jobs taking ten minutes or longer.
- Shop: retained the existing 150 px responsive shelves, aligned card heights,
  and prices. Made the balance header and tabs sticky with measured header height.
- Closet: retained the existing four-column v2 grid and moved slot chips above
  the preview through v2-only styling.
- Six filter unit tests passed. The expanded browser suite confirmed layout,
  sticky header, price alignment, filters, and four-column Closet at all three
  phone widths. TypeScript and production build also passed in hosted CI.
- The first expanded list run reached Shop but Chromium could not capture its
  extremely tall full-page image. List evidence now uses phone-viewport captures;
  geometry assertions still inspect every shelf and card. No failed check was
  removed to make the run pass.
- Browser scripts now prefer the supported environment Chromium automatically
  when `CHROME` is not explicitly set, avoiding the older hanging system binary.
- The next list run passed all new list assertions and existing role/navigation
  assertions up to the final member-role recheck, but did not finish. The sandbox
  recorded an OOM kill. The harness now closes each account's browser context
  before opening the next; final browser acceptance must still complete.
- No economy, reward mode, purchase rules, ledger, or server data changes.

## Original checklist status

| Area | Status |
| --- | --- |
| Phase 0 safety net | Flags and local baseline exist; Zo staging and off-box restore remain unverified |
| Phase 1 UI | Initial interface passed hosted CI; 33 final local visual comparisons passed with containment checks; phone review and staging trial remain pending |
| Phases 2–7 3D engine / pets / outfits / avatar / social / house | Not completed; legacy features are not evidence of 3D completion |
| Phases 8–11 chores / push / economy acceptance / AI | Not completed against the modernization task cards |
| Phase 12 Town and final release | Not completed |
| Public deployment | Not performed; requires approval and all release gates |

The earlier mission was cancelled. Continued implementation was requested in chat.
The agent cannot see the user's remaining Replit credit balance and will not
purchase credits, services, or assets.

## Motion and feedback — unit and initial hosted verification passed

Task: P1-T07.

- Added 120 ms v2-only press feedback and best-effort 10 ms haptics. Unsupported
  or blocked vibration cannot prevent a button action. Disabled controls and
  reduced-motion preferences suppress haptics; delegation is cleaned up when
  the flag changes or App unmounts.
- Added a reusable dismissible toast and accessible skeleton loaders for Jobs,
  Shop, and Closet. The gallery demonstrates loading and feedback components.
- Reduced-motion mode disables v2 CSS animations and press transforms.
- Visual review found primary buttons using legacy dark text on purple. Fixed
  the v2 foreground and shadow, and changed the contrast test to check the real
  foreground token instead of assuming white.
- Six haptic unit tests and five component/delegation tests passed.
- The broader regression passed 255 server + 322 client tests before the five
  component/delegation tests were added. TypeScript, build, and contrast passed
  at that checkpoint. A final run on the complete candidate is still required.
- No phase gate, phone review, one-day staging trial, or deployment is claimed.

## Visual regression — all 33 final captures verified

Task: P1-T03.

- Added `node scripts/screens.mjs --update` and `node scripts/screens.mjs`.
- Captured 33 phone-viewport baselines across eleven screens/sheets and three
  widths. An independent second render passed all 33 with 0.0000% changed pixels.
- The first comparison correctly detected different pet speech. The fixture now
  has a stable pet ID and fixed clock; the 0.5% failure threshold was not relaxed.
- Reviewing the captured Closet image exposed an old square-card constraint
  letting labels spill into the next row. Removed the v2 square constraint,
  retained four columns, kept unaffordable-item labels readable, and added
  label-containment assertions. The corrected cards passed at all three widths;
  a fresh second render matched all 33 final screenshots with 0.0000% changes.
- The complete unit regression now passed 255 server + 327 client tests across
  37 isolated client files (582 total), plus TypeScript. The earlier passing
  hosted workflow remains the initial remote verification reference; the
  follow-up changes require their own hosted verification result.

## Remote checkpoint

Review: https://github.com/SillyHippy/wobbly-chores/pull/3 (draft).

The GitHub branch is based on merged master and preserves every upstream file,
including documentation absent from the earlier local reconstruction. Source
file content was checked against the uploaded tree before the branch was created.
Upstream executable script modes were also preserved. Master was not modified.
