# Continuation checkpoints

## Home v2 — implemented and browser-verified, release acceptance incomplete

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

## Jobs / Shop / Closet v2 — implementation under verification

Task: P1-T06. Extended the existing v2 grid styles rather than replacing the
previous account's work or duplicating purchase, claim, and equip handlers.

- Jobs: added All / Daily / Deep clean / Quick < 10 min filters, accessible pressed
  states, fixed 64 px art, and calm empty states. Quick filters exclude unknown
  estimates and jobs taking ten minutes or longer.
- Shop: retained the existing 150 px responsive shelves, aligned card heights,
  and prices. Made the balance header and tabs sticky with measured header height.
- Closet: retained the existing four-column v2 grid and moved slot chips above
  the preview through v2-only styling.
- Six filter unit tests passed. TypeScript and production build passed before the
  final sticky-header measurement change. Browser acceptance is still running.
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
| Phase 1 UI | Earlier tokens/navigation retained; Home browser-verified; list layouts under verification; visual diff baselines and remaining polish pending |
| Phases 2–7 3D engine / pets / outfits / avatar / social / house | Not completed; legacy features are not evidence of 3D completion |
| Phases 8–11 chores / push / economy acceptance / AI | Not completed against the modernization task cards |
| Phase 12 Town and final release | Not completed |
| Public deployment | Not performed; requires approval and all release gates |

The earlier mission was cancelled. Continued implementation was requested in chat.
The agent cannot see the user's remaining Replit credit balance and will not
purchase credits, services, or assets.

## Motion and feedback — local implementation, final verification pending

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
