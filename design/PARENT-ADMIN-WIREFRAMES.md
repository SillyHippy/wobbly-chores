# Parent Admin — Wireframes & Interaction Spec

**Date:** 2026-11-11 · **Scope:** Joseph + Kimberly (co-admins, shared queue)
**Design system:** `UI-DESIGN-SYSTEM.md` · **Kid screens:** `KID-UX-WIREFRAMES.md`
**Principle:** the review queue is an **assembly line**, not a dashboard. Every screen here is judged by "how fast can a parent clear 12 claims at 9pm on a phone, one-handed, half-asleep."

---

## 0. Admin design language (deliberately different from the kid app)

| | Kid app | Admin |
|---|---|---|
| Radius | 24 everywhere | 16 for cards, 8 for table cells, 24 only for top-level containers |
| Type | Baloo 2 / Fredoka | system-ui for data, Baloo 2 only for page titles |
| Density | 3–6 items/screen | 8–14 rows/screen |
| Motion | springs + confetti | 160ms fades only — **no confetti, ever** |
| Colour | candy everywhere | neutrals + one status colour per state |
| Sound | full palette | `tap_soft` + `soft_notify` only |
| Primary target | 72px one action | 44px, and the *destructive* action is never adjacent to the common one |

Admins still see the family's warmth (avatars, pet thumbnails, kid copy in previews), but the chrome is quiet so photographs and numbers are the loudest things on screen.

### 0.1 Entry: parental gate

```
tap "Admin" (long-press on the avatar in "Me")
   ▼
┌────────────────────────────────────┐
│         Grown-ups only             │
│                                    │
│      ╭──────────────────╮          │  72 circle
│      │   hold  1.2s     │          │  progress ring fills
│      ╰──────────────────╯          │
│                                    │
│      7 × 4 = ?                     │  math challenge, big keys
│      [ 24 ] [ 28 ] [ 32 ]          │  3 choices, 44pt
└────────────────────────────────────┘
   ▼ pass → admin shell, `data-theme` unchanged, no sound, no celebration
```
Hold-to-confirm + a 3-choice math question. Failure: one gentle shake, back to hold. No lockout, no logging the child's attempt as a security event, no "you're not allowed" copy.

**Step-up on mutations** (SPEC §2 / BUILD-PLAN M2): after the gate, each *mutating* admin action raises a one-tap confirm sheet — no second math challenge — showing exactly what will change ("Approve 7 claims → +385 points total"), with a 12s auto-timeout. Remote approval (push from Joseph's phone when he's not in the app) uses the same payload shape via the notification action.

---

## 1. Admin shell

```
≥1024 DESKTOP                                    <1024 PHONE / TABLET
┌────────┬──────────────────────────────────┐    ┌──────────────────────────┐
│ WOBBLY │  Review          7 waiting  [🔍] │    │ ☰  Review        7  [🔍] │
│ ADMIN  ├──────────────────────────────────┤    ├──────────────────────────┤
│        │                                  │    │                          │
│ ●Review│                                  │    │  (content)               │
│  Chores│                                  │    │                          │
│  Codes │                                  │    │                          │
│  Store │                                  │    │                          │
│  Users │                                  │    │                          │
│  Audit │                                  │    │                          │
│        │                                  │    ├──────────────────────────┤
│ ─────  │                                  │    │ Review Chores Codes More │
│ Izzy ▾ │                                  │    └──────────────────────────┘
└────────┴──────────────────────────────────┘    5 tabs + "More" sheet
```

Nav items: **Review** (badge = pending count), **Chores**, **Codes**, **Store**, **Users**, **Audit**, **Settings**.
Phone: 4 tabs + More. Badge only on Review, max "9+".

Global: pending count polls every 30s while the tab is visible; a Web Push with `approve/deny` actions deep-links straight to the specific claim card, focused.

---

## 2. A1 — Photo Verification Queue (the hero screen)

**Purpose:** decide 12 claims in 90 seconds with enough evidence to be fair and enough context to catch a lie.
**Entry:** nav Review · push notification · Home badge.

### 2.1 Phone layout (390×844) — one claim at a time, stacked evidence

```
┌────────────────────────────────────────────────┐
│  ☰  Review · 7 waiting                  [🔍]   │  header 56 sticky
│  [ All ] [ Izzy ] [ Jack ] [ Tris ] [ 🔥 3rd ] │  child filter chips 40
├────────────────────────────────────────────────┤
│                                                │
│  ┌──────────────────────────────────────────┐  │  claim card, radius 24
│  │ (Izzy) Isabella · 10          🕐 4:12pm  │  │  avatar 32
│  │ 🧹 Vacuum living room        +25 🪙      │  │  h3 + points
│  │ 2nd send-back today · no penalty yet     │  │  ⚠️ history line
│  ├──────────────────────────────────────────┤  │
│  │                                          │  │
│  │                                          │  │
│  │            [ CLAIM PHOTO ]               │  │  3:4, radius 16
│  │               tap to zoom                │  │  pinch / double-tap
│  │                                          │  │
│  │   ┌────┐┌────┐                           │  │  2 more photos, 48
│  │   │    ││    │                           │  │
│  │   └────┘└────┘                           │  │
│  │   ⚠️ dark photo · 📚 from library         │  │  auto flags
│  ├──────────────────────────────────────────┤  │
│  │  KID SAYS THEY DID                       │  │  micro caps
│  │  ☑ Floor clear, no crumbs               │  │  3 verified lines
│  │  ☑ Couch moved out, floor visible       │  │  (the review contract)
│  │  ☑ Trash emptied                         │  │
│  │  ☐ Deep clean: moved the table  (+15)   │  │  unticked = not claimed
│  ├──────────────────────────────────────────┤  │
│  │  ┌────────────────────────────────────┐  │  │
│  │  │        ✓  APPROVE  ·  +25          │  │  │  64, mint, full width
│  │  └────────────────────────────────────┘  │  │
│  │  ┌───────────────┐ ┌───────────────────┐ │  │
│  │  │  ↩ Send back  │ │  🔁 Recheck       │ │  │  52 each
│  │  └───────────────┘ └───────────────────┘ │  │
│  └──────────────────────────────────────────┘  │
│                                                │
│           ← swipe →      ← swipe →             │  hint, first 3 only
│         approve            send back           │
└────────────────────────────────────────────────┘
```

### 2.2 Desktop / tablet (≥1024) — true side-by-side inspection

```
┌──────────┬────────────────────────────────────┬──────────────────────────────┐
│ QUEUE 7  │  PHOTO                             │  VERIFY                      │
│          │                                    │                              │
│ ● Izzy   │  ┌──────────────────────────────┐  │  Isabella · age 10           │
│   Vacuum │  │                              │  │  🧹 Vacuum living room       │
│   4:12pm │  │                              │  │  submitted 4:12pm · 12m ago  │
│ ─────    │  │        [ PHOTO 4:3 ]         │  │  ─────────────────────────   │
│ ○ Jack   │  │                              │  │  CHECKLIST                   │
│   Dishes │  │        zoom 1.0×  [+] [−]    │  │  ☑ Floor clear, no crumbs    │
│   4:20pm │  │                              │  │  ☑ Couch moved out           │
│ ─────    │  └──────────────────────────────┘  │  ☑ Trash emptied             │
│ ○ Tris   │  [1] [2] [3]      ⚠ dark photo     │  ☐ Deep clean (+15)          │
│   Trash  │  ────────────────────────────────  │  ─────────────────────────   │
│   4:31pm │  [ Compare with last approved ▸ ]  │  HISTORY (this chore)        │
│          │  ┌──────────────┬───────────────┐  │  11/09 approved 4:02pm       │
│          │  │ THIS 4:12pm  │ LAST 11/09    │  │  11/08 sent back · floor     │
│          │  │   [photo]    │   [photo]     │  │  11/08 approved (2nd try)    │
│          │  └──────────────┴───────────────┘  │  ─────────────────────────   │
│          │                                    │  ⚠ 2nd send-back · no        │
│          │                                    │    penalty yet               │
│          │                                    │  ┌────────────────────────┐  │
│          │                                    │  │  ✓ APPROVE  ·  +25     │  │
│          │                                    │  └────────────────────────┘  │
│          │                                    │  [↩ Send back] [🔁 Recheck]  │
└──────────┴────────────────────────────────────┴──────────────────────────────┘
   queue rail    evidence (photo ↔ compare)          decision + context
```

Three panes: **queue** (240) · **evidence** (flex) · **verify + decide** (360). The photo is the biggest object on screen; the checklist sits next to it at the same visual weight so the parent compares evidence to claim, not claim to memory.

### 2.3 The three decisions

| Action | Semantics | Effect | Keyboard |
|---|---|---|---|
| **Approve** | work is done to the checklist | points land instantly, kid gets celebration, streak/bundle counters update | `A` / `Enter` / swipe right |
| **Send back** | not done, or partially done | opens the reason sheet, claim returns to the kid, penalty logic evaluates | `S` / swipe left |
| **Recheck** | *"I can't tell from this photo — ask for another"* | claim stays **pending**, kid is asked for a fresh photo of a specific spot, **no penalty**, no points movement, parent is re-notified when the new photo lands | `R` |

Recheck exists because the honest middle case ("the photo is dark / doesn't show under the couch") is neither approval nor punishment. Without it, parents send back and the kid gets a penalty for a camera problem.

**Send-back sheet**

```
┌────────────────────────────────────────────────┐
│  Send back · Vacuum living room                │
│                                                │
│  What was missed?  (tap all that apply)        │
│  [🧹 Floor missed] [🛋️ Couch not moved]        │  40h chips, multi
│  [🗑️ Trash not emptied] [🪟 Streaks left]      │
│  [✨ Still dusty] [📷 Photo unclear] [Other]    │
│                                                │
│  Add a note (optional)                         │
│  ┌──────────────────────────────────────────┐  │
│  │ Check under the couch please             │  │
│  └──────────────────────────────────────────┘  │
│                                                │
│  ┌──────────────────────────────────────────┐  │
│  │ 🛡️ No penalty for this one      [ ON ]   │  │  default ON for
│  └──────────────────────────────────────────┘  │  1st & 2nd send-back
│                                                │
│  This is the 2nd send-back today.              │  context line
│  A 3rd would deduct 10% (2.5 pts).             │  (gray, not alarm)
│                                                │
│  ┌──────────────┐  ┌────────────────────────┐  │
│  │    CANCEL    │  │      SEND BACK         │  │
│  └──────────────┘  └────────────────────────┘  │
└────────────────────────────────────────────────┘
```

- Reason chips are the **same vocabulary** the kid sees in the send-back card and the same lines as the checklist — one language across three screens.
- "No penalty" defaults **ON** for send-backs 1 and 2 (matches SPEC §4.5: penalty only beyond the 2nd). Parent can flip it to absorb the penalty deliberately.
- After 3 send-backs the sheet offers "Cancel this claim" (danger, left-aligned, 44) and blocks re-claim until settled.

### 2.4 Interaction details

| Interaction | Behaviour |
|---|---|
| Photo tap | full-screen pinch-zoom viewer, double-tap to 2×, swipe between photos, ✕ at 44 |
| Swipe right on card | approve → card exits right, next card rises (`settle` 260ms) |
| Swipe left | opens send-back sheet (does **not** auto-send — swipe alone can't punish) |
| Undo | 6s toast "Approved · Vacuum — Undo", restores claim to pending exactly (audit logs both events) |
| Batch mode | toolbar toggle → checkboxes on cards → "Approve 7 (+385)" with a single step-up sheet |
| Queue empty | "All clear. 12 done today, avg 8s each." + a small stat line, no confetti |
| New claim while reviewing | a 32px "1 new" pill appears at the top of the queue rail; the current card never jumps |
| Offline | queue is read-only from cache, approve/reject disabled with "Reconnect to decide" (never queue a decision — points must be authoritative) |

### 2.5 Evidence quality flags (computed, never accusatory)

| Flag | Trigger | Parent-facing copy |
|---|---|---|
| ⚠️ dark photo | mean luminance < 35% | "Dark — hard to see detail" |
| 📚 from library | no `captured_at` within 120s of `submitted_at` | "From photo library" |
| 🔁 repeat | same chore, same kid, >1 claim today | "2nd claim today" |
| 🧹 deep clean claimed | deep-clean box ticked | shows the +bonus line |
| 📷 no photo | `claims.photo_proof_enabled = 0` | "Checklist only" (neutral — this is the shipped default) |

Flags are **informational**. No automatic rejection, no score, no "suspicious" language — the parent decides, and the kid never learns they were flagged.

### 2.6 Acceptance

- [ ] Approving credits points in < 300ms and the kid's device reflects it within 2s (push or poll).
- [ ] Swipe-left can never send a claim back without an explicit confirm.
- [ ] Recheck never applies a penalty and never removes held points.
- [ ] Undo exists for both approve and send-back.
- [ ] The full decision loop (open → read → decide) is possible one-handed at 390px.
- [ ] Photo zoom works on a 12MP image without jank (use a 1600px derivative; keep the original for download).

---

## 3. A2 — Chore Batch Creator

**Purpose:** load a whole house in one sitting (BUILD-PLAN M3, `chores:batch`), without touching a JSON file if you don't want to.
**Entry:** Chores → "＋ Batch add".

```
┌──────────────────────────────────────────────────────────────┐
│  ←  New chores                         [Grid][Paste][Template]│
├──────────────────────────────────────────────────────────────┤
│  Room: [🛋️ Living ▾]   Points: [25]   ☑ Daily   [Apply to all]│  bulk bar
├──┬─────────────┬──────────────┬───────┬────────┬─────────────┤
│  │ Chore       │ Room         │ Pts   │ Daily  │ Deep clean  │
├──┼─────────────┼──────────────┼───────┼────────┼─────────────┤
│🧹│ Vacuum…     │ 🛋️ Living    │  25   │  ☑     │  +15  ✎     │  inline edit
│🛋️│ Couch deep… │ 🛋️ Living    │  30   │  ☐     │  +20  ✎     │
│🪟│ Windows     │ 🛋️ Living    │  35   │  ☐     │  —    ✎     │
│＋│ Add row                                            ⧉ dup  🗑 │
├──┴─────────────┴──────────────┴───────┴────────┴─────────────┤
│  ⚠ 1 issue: "Windows" has no steps yet — kids will see an    │
│    empty checklist. [Add steps]                              │
├──────────────────────────────────────────────────────────────┤
│  PREVIEW (what kids see)          │  4 chores · 115 pts total │
│  ┌────────┐┌────────┐┌────────┐   │  ≈ 1.2 days of chores     │
│  │ 🧹 +25 ││ 🛋️ +30 ││ 🪟 +35 │   │  for one kid at 95 pts/day│
│  └────────┘└────────┘└────────┘   │                           │
├──────────────────────────────────────────────────────────────┤
│              [ CANCEL ]      [  PUBLISH 4 CHORES  ]           │  56
└──────────────────────────────────────────────────────────────┘
```

### 3.1 Grid mode

| Element | Spec |
|---|---|
| Row height | 64, tap any cell to edit inline (no modal); `Enter` commits, `Esc` reverts |
| Chore cell | emoji picker (36pt button) + text input, max 40 chars |
| Room cell | select with the 8 room emojis + "Custom" |
| Points | numeric, 1–500, stepper ±5 on the trailing edge |
| Daily | 44×28 switch |
| Deep clean | shows bonus value + ✎ opens a 3-line step editor (the `deep_clean_tasks[]`) |
| Add row | last row is always an empty "＋ Add row"; typing creates a new one below |
| Duplicate | ⧉ copies the row beneath |
| Delete | 🗑 with undo toast, never a confirm dialog for a row |
| Bulk bar | room / points / daily applied to selected rows (checkbox column appears on row hover or long-press) |

**Editing steps.** Clicking ✎ on any row opens a compact right-side panel (desktop) or sheet (phone) for that chore: steps (drag-reorder, each ≤10 words), detailed instructions (textarea), deep-clean tasks, and the observable checklist — which is **auto-derived from steps** unless overridden. This is the only place a parent writes kid-facing copy, so it gets a live "kid preview" of the detail screen at 375px.

### 3.2 Paste mode (Hermes / power path)

```
┌──────────────────────────────────────────────────────────────┐
│  Paste JSON            POST /api/v1/chores:batch             │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ [                                                  ]   │  │  monospace
│  │ [{ "title":"Vacuum living room", "room":"living",      │  │  14px
│  │    "points":25, "daily":true,                          │  │
│  │    "steps":["Floor clear","Couch moved"], ... }]      │  │
│  └────────────────────────────────────────────────────────┘  │
│  [ Validate ]   ✓ 12 items valid · 0 warnings                │
│  ─────────────────────────────────────────────────────────   │
│  DIFF                                                        │
│  + 12 new chores        ~ 0 changed       ✕ 0 invalid        │
│  ⚠ duplicate title "Windows" already exists (kitchen) — will │
│    create a second one                                       │
├──────────────────────────────────────────────────────────────┤
│                        [  CREATE 12 CHORES  ]                │
└──────────────────────────────────────────────────────────────┘
```
- Validation is client-side *and* server-side; the client never enables submit on unvalidated JSON.
- Diff preview is mandatory before create (this is the "load the whole house" button — a typo'd point value compounds across 5 kids).
- The same screen accepts a RoomBundle array (`{room_tag, member_chores[], bundle_bonus_points}`).

### 3.3 Template mode

Three seeded templates: **Whole house starter (32 chores)**, **Weekend deep clean (8)**, **Bathroom bundle (6) + bonus**. Templates insert into the grid for editing — never a blind one-tap insert; the points get tuned against the family budget first.

### 3.4 Publish

Step-up sheet: "Publish 4 chores? They'll appear on the board immediately. Total 115 points across the family." Then a toast with Undo (30s, soft-deletes if no claims exist yet).

### 3.5 Acceptance

- [ ] A parent can create 10 chores in under 3 minutes without a keyboard-heavy flow.
- [ ] Nothing publishes with an empty steps array unless explicitly confirmed.
- [ ] Batch endpoint is one POST, one transaction, one audit event with the full payload.
- [ ] Point totals update live in the preview (that's the number that gets tuned).

---

## 4. A3 — Secret Code Generator

**Purpose:** create physical slips, know where they're hidden, see what's been found.
**Entry:** Codes.

```
┌──────────────────────────────────────────────────────────────┐
│  ←  Secret codes                    [+ New code]  [🖨 Print]  │
│                                                              │
│  4 of 10 found · 2 hidden 3+ weeks (maybe too hard)          │  stats line
│  ┌────────────────────────────────────────────────────────┐  │
│  │ CODE      REWARD          HIDDEN AT              STATUS │  │
│  ├────────────────────────────────────────────────────────┤  │
│  │ CAPY4K    +50🪙 +50✨     Behind living room couch  ●found│  │
│  │           👤 Izzy · 11/09 4:40pm                        │  │
│  │ ────────────────────────────────────────────────────── │  │
│  │ FROG7M    +30🪙           Under the bathroom sink   ○ live│  │
│  │           any kid · exp 11/30               [copy][revoke]│  │
│  │ ────────────────────────────────────────────────────── │  │
│  │ TREX9Q    +1 🃏           Inside the hall closet    ●found│  │
│  │           👤 Jack · 11/08                               │  │
│  └────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

### 4.1 New code sheet

```
┌────────────────────────────────────────────────┐
│  New secret code                        ✕      │
│                                                │
│  CODE                                          │
│  ┌──────┐                                      │
│  │CAPY4K│  [🎲 Shuffle]                        │  editable, 6 chars
│  └──────┘                                      │  no O/0/I/1/L
│  unambiguous alphabet: A-Z minus O,I,L + 2-9   │  caption
│                                                │
│  REWARD                                        │
│  ✨ EP  [ 50 ]      🪙 SC  [ 50 ]              │  number steppers
│  🃏 Card draw ticket  [ 0 ]                    │  0 = none
│  ≈ 100 points = $1 at your current rate        │  live conversion hint
│                                                │
│  WHERE DID YOU HIDE IT?  (parents only)        │
│  ┌──────────────────────────────────────────┐  │
│  │ Behind living room couch                  │  │  free text
│  └──────────────────────────────────────────┘  │
│  [🛋️ Behind couch] [🚿 Under sink] [🛏️ Under bed]│  quick picks
│  [🧺 Behind hamper] [🧽 Inside cabinet]         │
│                                                │
│  WHO CAN FIND IT?                              │
│  ( ● Anyone, once )  ( ○ One per kid )  ( ○ Only: [Izzy ▾] )│
│                                                │
│  EXPIRES                                       │
│  ( ○ Never )  ( ● In [ 30 ] days )             │
│                                                │
│  ┌────────────────────────────────────────┐    │
│  │        CREATE + ADD TO PRINT QUEUE     │    │  56
│  └────────────────────────────────────────┘    │
└────────────────────────────────────────────────┘
```

**Rules**
- Code is auto-generated but editable; validation rejects ambiguous characters and requires 6 chars.
- Location note is **never** returned by any kid-facing endpoint and never appears in `/api/v1/me`, the claim payload, or push copy. It exists for the parent's memory only.
- Reward is EP + SC + optional ticket; the sheet shows the real-world equivalent so a parent doesn't accidentally mint $5 of value for wiping a counter ("≈ 100 points = $1 at your current rate").
- Scope: `single-use` (first finder wins) / `per-child` (each kid can claim once — the default for a "everyone clean your room" hunt) / `only: <child>`.
- Expiry: never / N days / specific date. Expired codes stop validating but remain in the list, greyed.

### 4.2 Print sheet (the part that makes this feature real)

```
┌────────────────────────────────────────────────┐
│  🖨 Print slips · 6 per page                   │
│                                                │
│  ┌───────────────┐ ┌───────────────┐           │
│  │ WOBBLY CHORES │ │ WOBBLY CHORES │           │  A4/Letter
│  │ SECRET CODE   │ │ SECRET CODE   │           │  2×3 grid
│  │               │ │               │           │  dashed cut lines
│  │   C A P Y 4 K │ │   F R O G 7 M │           │  code 24pt+ mono
│  │               │ │               │           │
│  │ +50🪙 +50✨   │ │ +30🪙         │           │  reward teaser
│  │ hide: ________│ │ hide: ________│           │  write-in line
│  └───────────────┘ └───────────────┘           │
│                                                │
│  [ Print without rewards ]  [ Print 6 ]        │  rewards optional
└────────────────────────────────────────────────┘
```
Print CSS: black on white, no background colours (ink cost), 6 slips per page with cut guides, code at 28pt so a kid can retype it while holding the slip at an angle. "Print without rewards" exists because a slip that says "+50" tells the kid the value before they clean — parents may prefer the surprise.

### 4.3 Lifecycle & table actions

| Status | Meaning | Actions |
|---|---|---|
| ○ live | unredeemed, unexpired | copy, print, revoke |
| ● found | redeemed (shows by whom + when) | view claim context |
| ○ expired | past expiry, unredeemed | renew (extends 30d), delete |
| ⊘ revoked | parent cancelled | delete |

- Redeem events appear in the audit log **and** in the codes table with the child and timestamp.
- Rate limit is surfaced, not configured: "Kids can try 5 codes per 30 minutes" in the footer — it's a safety property, not a knob.
- "2 hidden 3+ weeks — maybe too hard" is a helpful nudge, not an alert.

### 4.4 Acceptance

- [ ] Location notes are absent from every kid-facing response (verify with a logged-in kid token).
- [ ] Codes are stored hashed; the plaintext is shown only in the creation response and the print sheet.
- [ ] Printing produces 6 correctly-cut slips with no background ink.
- [ ] A per-child code can be redeemed once by each child, once total by "anyone".

---

## 5. A4 — Store Prize Manager

**Purpose:** decide what points are worth, and actually deliver it.
**Entry:** Store.

```
┌──────────────────────────────────────────────────────────────┐
│  Store                    [Digital] [Real-life]   [+ Prize]   │
│                                                              │
│  5 pending redemptions → review                              │  amber bar
│                                                              │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ 🎬 YouTube Premium · 1 month         2,000 🪙  ● LIVE   │  │
│  │ real-life · Silver+ · stock 1 · parents fulfill         │  │
│  │ ≈ $20 at 100:1 · 2 requests waiting      [edit][pause]  │  │
│  ├────────────────────────────────────────────────────────┤  │
│  │ 🎩 Crown (hat)                          250 🪙  ● LIVE  │  │
│  │ digital · any tier · unlimited · auto-deliver           │  │
│  ├────────────────────────────────────────────────────────┤  │
│  │ 🍕 Choose Friday dinner                400 🪙  ○ PAUSED │  │
│  │ privilege · Bronze+ · 2/week · parents fulfill          │  │
│  └────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

### 5.1 Prize model (edit sheet)

| Field | Control | Notes |
|---|---|---|
| Name | text, 40 | |
| Emoji | picker | kid-facing identity |
| Type | digital / privilege / real-life / cash | drives the fulfilment flow |
| Cost (SC) | 1–100,000 + stepper | live "≈ $X" and "≈ N days of chores" helper |
| Tier gate | Bronze/Silver/Gold/Platinum/Diamond | real-life defaults to Silver+ (SPEC §5) |
| Stock | unlimited / N | "1 left" appears to kids only when true |
| Limit | per week / per month / one-time | prevents "choose dinner" every night |
| Fulfilment | auto / parent marks done / cash payout | |
| Cashout cadence | weekly / daily (Silver+) | only for `cash` |
| Active | switch | paused prizes vanish from the kid store without deleting history |

**Budget helper** (the thing that prevents economy drift):
```
Cost 2,000 🪙 · kids earn ≈ 95 🪙/day · ≈ 21 days of chores · ≈ $20 real
This month's prize liabilities: 3,400 🪙 outstanding
```
It appears at the top of the store list as one line, computed from the points ledger. A parent raising prices sees the days-of-work number move in real time.

### 5.2 Redemption queue

```
┌──────────────────────────────────────────────────────────────┐
│  Redemptions · 5 pending                                     │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ (Jack) Jackson · 🎬 YouTube Premium      2,000 🪙      │  │
│  │ requested 11/10 6:40pm · Silver · balance 2,140        │  │
│  │ [ ✓ Fulfil ]  [ ⏸ Hold ]  [ ✕ Decline ]                │  │
│  ├────────────────────────────────────────────────────────┤  │
│  │ (Tris) Tristan · 💵 Cash out $8.00          800 🪙     │  │
│  │ requested 11/11 9:02am · Gold · daily cashout available│  │
│  │ [ ✓ Mark paid ]  method: [cash ▾]  note: ___________   │  │
│  └────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
```
- **Fulfil** → points are already deducted at request time (hold), fulfilment just closes the loop; kid gets a push.
- **Decline** → points returned in full, with a reason the kid sees ("out of stock — back next month").
- **Mark paid** (cash) records amount, method, date, and who handed it over — this is the audit trail for "I already gave you that".
- Cash requests respect the tier cadence: weekly batch by default, daily for Silver+ (SPEC §5 payout schedule).

### 5.3 Acceptance

- [ ] Every real-life prize requires Silver+ by default and cannot be configured below it without an explicit warning.
- [ ] Declines always refund in full and always carry a kid-readable reason.
- [ ] Cash payouts record method + date + actor (auditable).
- [ ] Price edits never retroactively change pending redemptions.

---

## 6. A5 — Family Audit Log

**Purpose:** answer "who changed that, when, and what did it look like before" in under 10 seconds. Also the trust layer for the recheck-penalty ledger (SPEC §4.5).
**Entry:** Audit.

```
┌──────────────────────────────────────────────────────────────┐
│  Audit log                            [Export CSV]  [🔍]     │
│  [ All actors ▾ ] [ All actions ▾ ] [ Last 7 days ▾ ]        │  filter bar
│                                                              │
│  TIME            ACTOR     ACTION              TARGET    Δ    │
│  ──────────────────────────────────────────────────────────  │
│  11/11 4:40pm    Isabella  code.redeem         CAPY4K  +100  │
│  11/11 4:12pm    Isabella  claim.submit        Vacuum   —    │
│  11/11 4:15pm    Joseph    claim.approve       #4821   +25   │  ▸ expand
│  11/11 4:16pm    Joseph    claim.sendback      #4822   —     │
│  11/11 3:02pm    Kimberly  points.adjust       Jackson  −50  │
│  11/10 9:31pm    Joseph    chore.batch.create  (12)     —    │
│  11/10 8:04pm    Joseph    config.change       tz       —    │
└──────────────────────────────────────────────────────────────┘
```

**Expanded row (drawer, right side on desktop / sheet on phone)**

```
┌────────────────────────────────────────────────┐
│  claim.approve · #4821                      ✕  │
│  ────────────────────────────────────────────  │
│  actor      Joseph (admin) · step-up ✓         │
│  when       11/11/2026 4:15:02pm CDT           │
│  device     iPhone 15 · 172.16.x.x             │
│  target     claim #4821 · Isabella · Vacuum    │
│  ────────────────────────────────────────────  │
│  BEFORE                                 AFTER  │
│  status: pending              status: approved │
│  held: 25                              held: 0 │
│  balance: 340                     balance: 365 │
│  ────────────────────────────────────────────  │
│  ledger     #9921 · +25 · claim:4821           │
│  request_id 7f3a-…-9c2e     approval_id ap_188 │
│  fields     before_json / after_json           │
└────────────────────────────────────────────────┘
```

### 6.1 Event vocabulary (closed set — no free-text action names)

Column names below map 1:1 to `audit_log` in `SCHEMA.sql`: `action` (this list), `entity_type`/`entity_id` (the "target" column), `before_json`/`after_json` (the diff drawer), `request_id` (idempotency key), `approval_id` (the step-up row), `local_day` + `created_at` (the time column), `ip`/`user_agent` (device). Do not invent extra columns in the UI — if the drawer shows a field, it exists in that table.

| Group | Events |
|---|---|
| Claims | `claim.submit`, `claim.approve`, `claim.sendback`, `claim.recheck`, `claim.cancel` |
| Points | `points.adjust`, `points.hold`, `points.release`, `points.penalty` |
| Chores | `chore.create`, `chore.update`, `chore.archive`, `chore.batch.create` |
| Codes | `code.create`, `code.redeem`, `code.revoke`, `code.expire` |
| Store | `prize.create`, `prize.update`, `prize.redeem.request`, `prize.fulfil`, `prize.decline`, `prize.paid` |
| People | `user.create`, `user.pin_reset`, `user.tier_change`, `user.role_change` |
| System | `config.change`, `session.unlock`, `auth.fail`, `export.csv` |

### 6.2 Rules

- **Append-only.** No edit, no delete, no bulk purge from the UI. Retention is a config, not a button.
- Every admin mutation that moves points **must** carry `step_up: true` and an actor session id; a row missing either is a bug, not a variant.
- `Δ` shows the signed point change only (not a count of things touched) so scanning the column answers "where did the points go".
- Filters persist per admin; default range = last 7 days; "All time" requires a date picker (never an unbounded query).
- Export CSV mirrors the current filter exactly and writes its own `export.csv` audit row.
- **Points adjust** starts here: `+ Adjust points` → sheet (child, amount, reason [required, 3 presets], note) → step-up → ledger row + audit row. Reason is mandatory because "why" is the only thing the log can't reconstruct later.

### 6.3 Acceptance

- [ ] Any point balance is reconstructable by summing the ledger; the audit log never disagrees with it.
- [ ] Filter + search returns in < 500ms at 50k rows (index on `(ts, actor, action, target)`).
- [ ] A kid can never read this screen or its API.
- [ ] Export is byte-identical to what the filter shows (same query, same sort).

---

## 7. Users & points (supporting screen, compact)

```
┌──────────────────────────────────────────────────────────────┐
│  Users                                      [+ Add user]     │
│  (Izzy) Isabella · 10 · Silver · 340🪙 120✨ · 🔥6   [edit]  │
│  (Jack) Jackson · 11 · Bronze · 95🪙 88✨ · 🔥2     [edit]  │
│  (Tris) Tristan · 16 · Gold · 1,240🪙 900✨ · 🔥11  [edit]  │
│  (Kim)  Kimberly · admin · 420🪙 …                  [edit]  │
│                                                              │
│  [edit] → name, avatar, PIN reset (new PIN shown once),      │
│           role, quiet-hours override, per-child AI opt-in,    │
│           chat log access, "adjust points" (audited)          │
└──────────────────────────────────────────────────────────────┘
```
PIN reset generates a 6-digit PIN and shows it **once** with a copy button; never emails, never logs it.

---

## 8. Settings (compact)

| Group | Fields |
|---|---|
| Family | timezone (IANA select, server-derived day boundaries), week start, quiet hours 20:00–08:00 |
| Economy | points→cash rate (default 100:1), EP/SC split (1:1), tier reset mode (soft default / hard flag), recheck penalty % (10) |
| Claims | `claims.photo_proof_enabled` (**0** = checklist-only, the shipped default; 1 = photos required), mandatory inspection, trust ladder toggle (P2) |
| Rewards | daily draw cap, purchased draw cap, big-chore ticket rule |
| Codes | max failed attempts (5 / 30min), default expiry |
| Notifications | push enable, nudge templates, streak reminder time |
| AI | base URL, key, model picker (`/v1/models`), enable, per-child opt-in, log retention |
| Backup | last backup timestamp + "run backup now" (M1 gate) |

Every field change writes `config.change` with before/after. Dangerous ones (tier reset mode, proof mode) are two-step: edit → "This changes how claims are reviewed from now on" → step-up.

---

## 9. Admin ergonomics

| Rule | Value |
|---|---|
| Touch targets | 44 minimum, 52 for the primary decision buttons on phone |
| Destructive vs common | never adjacent; destructive is left-aligned and outlined, never a filled red block next to Approve |
| Thumb zone | decision bar pinned to the bottom third on phone |
| One-handed review | approve = bottom-right, send back = bottom-left, recheck = centre |
| Density | 8–14 rows visible on desktop, 1 claim per screen on phone |
| Keyboard (desktop) | `A` approve · `S` send back · `R` recheck · `J/K` next/prev · `Esc` close · `/` search |
| Latency | every decision optimistic-but-confirmed < 300ms; the next card preloads while the current one is on screen |
| Undo | every decision, 6s, in a toast with the action name |
| No dark patterns | no "approve all" without a confirmation listing the total; no auto-approve timer; no nagging badges |
| Copy tone | plain, adult, no emoji in system messages; emoji only inside prize/chore names |
| Accessibility | table headers as `<th scope>`, focus ring on every control, 4.5:1 on all data text, dark mode verified |

---

## 10. Build order

| Milestone | Admin surface |
|---|---|
| M2 | parental gate, step-up sheet, audit log skeleton, user list |
| M3 | chore grid + paste + publish (`chores:batch`) |
| M4 | **review queue (checklist-only), send-back reasons, undo** |
| M5 | points adjust, codes generator + print, audit filters |
| M6 | users, pet overrides (rename/skeleton reset) |
| M7 | prize manager + redemption queue + cash payouts |
| M8 | dark mode pass, keyboard shortcuts, CSV export |
| P2 | photo review (side-by-side), batch approve, trust ladder |

**Ship gate for A1:** Joseph approves 10 real claims on his phone in under 3 minutes, one-handed, and Kimberly does the same on hers from the shared queue — with no double-processing (both saw the same claim and only one decision commits).
