# Chore steps, standards, and redo — what exists

Read of the current chore model. This is not a Phase 8 acceptance.

## Same standard

`chores.points_base` is one number for the chore. Whoever claims it is paid that number (plus a deep-clean bonus only when the parent verifies it). There is no per-kid or per-age reward. There is no automatic age scaling.

A kid who finishes several chores is paid the sum. Each approval posts its own ledger row.

## Who may claim

There is no per-kid eligibility list. A chore is either:

- first-come: the first kid to take it holds it for that pay period, or
- shared: every kid can do it and each is paid.

Parents cannot yet say "Jackson cannot claim weed eating." That restriction is missing. The safe way to express capability today is to make two chores with different points and steps. A real allow-list is a later task and was not built in this run.

## Steps and what done looks like

Each chore stores `steps_json` (ordered strings) and `chore_checklist_items` (what a parent can see). A claim copies the checklist into `checklist_snapshot_json` and stores `steps_total` / `steps_seen`.

Seeded `wipe_windows` ("Wipe the windows") is weekly, 25 points, and has four steps:

1. Spray the glass lightly
2. Wipe top to bottom
3. Buff the streaks with a dry cloth
4. Wipe the sill

Checklist: glass is streak-free, window sill dust-free, no smudges at the corners.

That is the same idea as Joseph's window example. It is not his exact wording (no "Windex", no "side-to-side", no "inside and outside windowsills" as its own line).

Focus Mode shows one step at a time and can say the step with the device voice. Leaving Focus and opening it again keeps the step while the chore sheet stays open. Closing the app forgets the step. There is no template library and no Renew button. Daily and weekly chores come back on the next pay period because of `repeat_policy`.

## Redo and deductions

Settings already has:

| Key | Shipped default | Parent control |
| --- | --- | --- |
| `penalty.free_sendbacks` | 2 | Settings stepper, 1 to 4, owner step-up, audit |
| `penalty.recheck_pct` | 10 | Settings stepper, 0 to 50 percent |
| `penalty.max_sendbacks` | 3 | Config value. The fourth send-back is refused |

With the shipped default, send-backs 1 and 2 point out the issue and deduct nothing. Send-back 3 accrues 10 percent of that claim. The amount is posted through the ledger when the claim is approved or cancelled, not by editing a balance. A kid cannot send a claim back. `server/src/server.test.ts` covers "send-backs 1 and 2 are free; the 3rd accrues 10%."

Joseph asked for a default of **1** free pass, so the second inspection deducts. That default was **not** changed. Changing it would change when points are deducted, and the phase gates are still open. A parent can set Free send-backs to 1 today. There is no separate point cap besides the percent and the max send-back count.

## Not accepted

P8 is not accepted. No phase gate is accepted.
