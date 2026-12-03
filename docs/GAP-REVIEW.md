# Family-app gap review

Status words: **exists**, **partial**, **missing**. Nothing here is a phase-gate acceptance.

| Topic | Status | What is true now |
| --- | --- | --- |
| Parent PIN on approvals | exists | Login PIN is 6–12 digits. Approving, sending back, creating a chore, inviting someone, and changing settings need a fresh step-up PIN plus a hold. A recent PIN can be reused for a short window on some actions. |
| No auto-approve | exists | A kid claim stays `pending`. `POST /claims/:id/approve` as a kid returns 403. The browser pass confirmed this. |
| Parent and kid accounts | exists | `admin` and `coadmin` are parents. `member` is a kid. Parents get the kid tabs plus the admin dashboard. A kid hash for admin stays on Home, and admin APIs return 403. |
| Same points for every kid | exists | `points_base` is on the chore. No per-age multiplier. |
| Restrict who may claim a chore | missing | A chore is first-come or shared. There is no "Jackson cannot claim this" list. Splitting into two chores is the only tool today. |
| Steps and definition of done | partial | Ordered steps and a visible checklist exist, including seeded "Wipe the windows." The wording is not Joseph's exact Windex script. Focus Mode is one step at a time. Reload does not resume the step. |
| Redo, then deduct | partial | Free send-backs and a percent exist and are parent-editable. Shipped default is 2 free passes, then 10 percent. Joseph wants the default to be 1 free pass. Not changed this run. Deductions go through the ledger and an audit row. Kids cannot deduct. |
| Several chores add up | exists | Each approval is its own ledger credit. |
| Household signup and a second parent | partial | One install is one household. The owner claims it and can invite kids and another grown-up. There is no multi-family signup on one server. |
| Calendar of chores | missing | The job list and `repeat_policy` are the schedule. No month/week claim calendar. |
| Offline chore and pet actions | partial | Claims, check-in, snack/feed, codes, and store can queue and replay. Pet and Play attention are local only and are not saved. |
| Secret codes hidden in the house | partial | Parents can create a code with a hiding spot, hint, points, one-time or per-child use, expiry, rate limit, audit, and a printable slip. No QR. No outfit/furniture/room prize. The hint is not returned on a wrong guess. Browser create was flaky in this run. |
| Read-aloud | partial | Focus Mode has Hear it, using the device voice, offline, and mute wins. The rest of the app is not read aloud. |
| Age tone for a 13-year-old | missing | Light, dark, and match-device only. No older-kid theme. |
| COPPA-style consent record | partial | Private parent-gated household, no ads, no kid external links found, no stranger chat. No verifiable-consent record, no child data export, no age-based experience. Birth year can be stored. |
| Streak forgiveness | missing | Streaks exist. A forgiveness control was not found. |
| Allowance / payout limits | partial | Cash prizes, points-per-dollar, and fulfillment exist. A household payout cap was not verified as a single setting in this pass. |
| Sibling fairness / jealousy | partial | First-come vs shared, and send-back reasons, exist. No jealousy or equal-earnings tool. |
| Quiet hours | partial | `quiet_hours.start` and `quiet_hours.end` are in Settings. Push delivery is not built, so they do not send or block notifications yet. |
| Multiple caregivers | partial | Owner plus co-admin invites. Co-admin cannot change economy config. |
| Lost device | partial | Recovery codes at owner setup, and a replace-device invite. Not exercised on a real phone. |
| Data export / backup | partial | Local SQLite backup and a restic-shaped off-server script exist. No real off-server restore has been run. No parent-facing export button. |
| Profile switching on one phone | missing | Each person signs in. There is no kid switcher on a shared tablet. |
| 3D pet on Home | missing | Engine stays unloaded while flags are off. Gallery prototype only. |
| Real phone, staging, encrypted restore | missing | Needs Joseph. |
