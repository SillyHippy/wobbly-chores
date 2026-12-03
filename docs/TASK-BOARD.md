# Task board

Source of truth for acceptance remains `MODERNIZATION-PLAN.md`. This board is the status against that plan as of the living-pet branch. **No phase gate is accepted.**

PR #4 stays open: https://github.com/SillyHippy/wobbly-chores/pull/4

## Gates that need Joseph

| Gate | Why it is blocked |
| --- | --- |
| P0 encrypted off-server restore | Needs the VPS, a restic repository, and `RESTIC_PASSWORD` or `BACKUP_PASSWORD` in the service environment. Scripts are in the repo. They have not been run against a real backup. |
| P0 isolated staging | Needs a host, a hostname, and a basic-auth secret. `deploy/` and `scripts/deploy-staging.sh` are dry-run templates. |
| P1 phone review | Needs Joseph's phone. Checklist: `docs/PHONE-REVIEW.md`. |
| P1 one-day staging trial | After the two P0 items. |
| P2 phone FPS | Software WebGL does not count. Target is at least 50 FPS on his Android phone. |
| Redo default of 1 free pass | The control exists. The shipped default is 2. Changing it changes when points are deducted. Do not change it until he says to, and not before the gates allow an economy edit. |

## Phase 0

| Card | Status | Evidence | Blocker |
| --- | --- | --- | --- |
| P0-T01 Baseline | partial | `BASELINE.md` exists. Counts have moved since the first capture. | Not a release baseline. |
| P0-T02 Off-server backup | partial | `scripts/backup.sh`, `scripts/restore-drill.sh`, `docs/BACKUP-RESTORE.md`. Synthetic local self-check only. | Joseph's VPS and secrets. |
| P0-T03 Staging | partial | `deploy/wobbly-staging.service`, `deploy/staging.Caddyfile.example`, `scripts/deploy-staging.sh`, `docs/STAGING.md`, `docs/ROLLBACK.md`. Not provisioned. | Joseph's host. |
| P0-T04 Flags | implemented, gate open | Defaults off. `server/src/flags.test.ts` covers owner step-up and an audit row. Boot does not overwrite a saved value. | P0 gate still needs restore and staging. |

## Phase 1

| Card | Status | Evidence | Blocker |
| --- | --- | --- | --- |
| P1-T01–T07 | merged on master | PR #3 and Actions run https://github.com/SillyHippy/wobbly-chores/actions/runs/46921221178 | Phone review and one-day trial. |
| P1-T03 visuals | in this branch's CI target | 33 captures, 0.5 percent threshold unchanged. | Hosted run on this head was not green at the time of writing. |

## Phase 2 and 3

Engine code is on this branch behind flags. Home does not load it when the flags are off (browser check). Chunks after the split: engine glue 22 kB, WebGL 303 kB, shaders 229 kB, glTF loader 82 kB, meshopt 26 kB and not fetched for the current pets. Before: one 719 kB engine chunk. The main app chunk is still about 798 kB. Phone FPS is not measured. Pet art is prototype. P3 Home wiring is not done.

## Phase 4–7

Outfits are a gallery socket prototype. Closet still uses the server equip flow and a 2D preview. Multi-pet, ragdoll, and the 3D house are not started.

## Phase 8 chores

See `docs/CHORES-V2-NOTES.md`.

| Need | Status |
| --- | --- |
| Same points for every kid | exists |
| Split chores instead of easier standards | exists as separate chores; no eligibility list |
| Restrict who may claim one chore | missing |
| Steps plus a visible definition of done | partial |
| Wipe the windows seed | partial; four steps, not the exact Windex script |
| First inspection free, second deducts | partial; default is two free inspections |
| Parent can set free passes and percent | exists; owner, PIN, audit |
| Templates and Renew | code-ready. 25 templates, Add from template, Renew. Joseph’s living-room words are in the library. |
| Calendar | code-ready. A 14-day list on the Chores screen, not a wall calendar. |
| Reload resumes Focus | code-ready. The step is stored on this phone and restored when the chore opens. |

## Phase 9–13

Push, economy polish, AI, town, and release are not accepted. Quiet-hour fields exist. Web push does not. Secret-code gaps are in `docs/GAP-REVIEW.md`.

## This branch's browser matrix

`docs/E2E-STATUS.md`: 27 passed, 3 failed, 18 gaps, local Chrome, flags off. Failures: secret-code composer click, redemption depending on it, Shop buy click. Not a phone test.
