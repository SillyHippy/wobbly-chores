# Kid UX — Screen Wireframes & Interaction Spec

**Date:** 2026-11-11 · **Scope:** all child-facing screens (age 10–16)
**Design system:** `UI-DESIGN-SYSTEM.md` (tokens, motion, audio, components)
**Target:** iPhone 375×812 logical px (primary), 390/430 variants noted. All measurements in CSS px.

---

## 0. Read this first — two conflicts in the source docs

I designed to the spec, but two required elements contradict `SPEC.md`. Both are resolved **without deleting anything**, by gating:

| # | Requested | SPEC says | Resolution in this doc |
|---|---|---|---|
| 1 | **Photo Claim submission** camera modal + parent photo-verification queue | §4: *"no photo proof; adult inspection"*, and the locked decision list says **no photos** | Designed fully in K5/K6 and `PARENT-ADMIN-WIREFRAMES.md` A1, but behind the shippable config flag `claims.photo_proof_enabled` (bool, **default `0`**, matching `SCHEMA.sql` and `API-ROUTES.md`). **Default ships as checklist-only** per SPEC. If Joseph sets it to `1`, these wireframes are implementation-ready with zero redesign. (If photos should be *optional* rather than *required*, add `claims.photo_proof_mode = checklist \| photo \| checklist+photo` as a companion key — one enum, not a redesign.) |
| 2 | Skeleton timing | §6 says ≥3 days / 72h; §15 adjudication says **"N=4 pinned"**; locked decisions say ≥4 days | Uses **96h (4 days)** — §15's pin and the locked decision supersede the §6 prose. One constant: `skeleton_after_hours = 96`. |

Nothing else in the requested feature list conflicts. Flag both to Joseph rather than silently choosing.

---

## 1. Screen map & navigation

```
                    ┌────────────┐
                    │ K1  Login  │
                    └─────┬──────┘
                          ▼
   ┌────────────────────────────────────────────┐
   │ K2  HOME  (pet HUD)                        │
   │   ├─ K3  Job Board                         │
   │   │    └─ K4  Chore detail                 │
   │   │         ├─ K5  Claim + photo           │
   │   │         └─ K6  Pending                 │
   │   ├─ K7  Celebration (approval)            │
   │   ├─ K8  Secret Code                       │
   │   ├─ K9  Pet Closet                        │
   │   ├─ K10 Gacha Spin Wheel                  │
   │   └─ K11 Collection / Tier                 │
   └────────────────────────────────────────────┘
        bottom nav: Home · Jobs · Pet · Store · Me
```

**Navigation rules**
- 5 tabs, always visible except inside a full-screen modal (K5 camera, K4 focus mode, K10 spin).
- Max depth from Home to any kid task = **3 taps** (Home → Board → Chore → Claim).
- Back is always top-left, 44pt, `chevron-left`, labelled "Back" for screen readers.
- Session auto-locks on app background (SPEC §2) → returns to K1 with the same kid pre-selected and a 1-tap PIN pad.

---

## 2. K2 — HOME (Pet HUD)

**Purpose:** the reason to open the app. Pet first, next action second, numbers third.
**Entry:** post-login, daily open, push tap.

```
┌────────────────────────────────────────────────┐  ← safe-top
│  🪙 120   ✨ 340   🔥 6      [🔊] [👤 Izzy]     │  header 64, sticky blur
├────────────────────────────────────────────────┤
│                                                │
│   ╭────────────────────────────────────────╮   │
│   │  "Mochi"  ✏️            ┌──────────┐   │   │  hero card, radius 28
│   │                         │  stage   │   │   │  surface, shadow-2
│   │        ╭─────────╮      │  chip    │   │   │  height 340
│   │        │         │      │  TEEN    │   │   │
│   │        │  PET    │      └──────────┘   │   │
│   │        │  240px  │    ✨ ▓▓▓▓▓▓░░░░ 68%│   │  EP ring behind pet
│   │        │  wobble │                     │   │
│   │        ╰─────────╯      💬 "You're 3   │   │
│   │      (idle, 1.8s)        jobs from     │   │
│   │                          GOLD!"         │   │
│   │  🍖  ▓▓▓▓▓▓▓▓▓░░░  "Full"              │   │  hunger meter 14px
│   │  💛  ▓▓▓▓▓▓▓▓▓▓▓░  "Happy"             │   │  happiness meter
│   ╰────────────────────────────────────────╯   │
│                                                │
│   ╭────────────────────────────────────────╮   │
│   │   ✅  CHECK IN  ·  +10 🪙  +25 🍖       │   │  PRIMARY 72px
│   ╰────────────────────────────────────────╯   │  (becomes "Checked in ✓")
│                                                │
│   TODAY FOR YOU                         See all│
│   ┌──────────┐ ┌──────────┐ ┌──────────┐      │  carousel, snap
│   │ 🧹 +25   │ │ 🗑️ +15   │ │ 🧽 +40   │      │  168w cards
│   │ Living   │ │ Kitchen  │ │ Bathroom │      │
│   │ ~15 min  │ │ ~5 min   │ │ ~20 min  │      │
│   └──────────┘ └──────────┘ └──────────┘      │
│                                                │
│   ┌────────────────────────────────────────┐   │
│   │ 🎁  Found a Secret Code?           →   │   │  tinted card
│   └────────────────────────────────────────┘   │  (only if codes active)
│                                                │
│   🐾 PET PARADE                                 │
│   ( Izzy ) ( Jack ) ( Tris ) ( Mom ) ( Dad )   │  48px avatars + state dot
│                                                │
├────────────────────────────────────────────────┤
│   🏠 Home    📋 Jobs   🐾 Pet   🛍️ Store  👤 Me │  nav 72 + safe
└────────────────────────────────────────────────┘
```

### 2.1 Anatomy

| Zone | Component | Spec |
|---|---|---|
| Header | coin pill + EP pill + streak | `h3` numbers, tabular; pills 32h, gap 8 |
| Header right | mute toggle + avatar | avatar 36, ring = tier plate |
| Hero card | pet stage | 240×240 SVG, `radius-xl`, `surface`, `shadow-2`, 24 pad |
| Hero card | pet name | `h1` 30 Baloo 2; pencil affordance 44pt in the corner, opens rename sheet |
| Hero card | stage chip | top-right, `caption` caps, tier-plate gradient, ink text |
| Hero card | EP ring | 4px arc behind pet bbox, violet, `aria-label="68% to Adult"` |
| Hero card | speech bubble | max 2 lines `body`, appears max 1×/90s, tap to dismiss, never blocks taps |
| Meters | hunger + happiness | 14px bar, icon 20 left, qualitative label right (`caption`), no number |
| CTA | check-in | 72px, `primary` + candy lip, full-width minus 40 gutter |
| Carousel | today's chores | 3 visible-peek cards 168w, `scroll-snap-type: x mandatory`, 12 gap |
| Secret code | entry card | `tinted` (brand-soft), icon 🎁, always below the carousel |
| Parade | 5 pets | 48 avatars, state dot (mint=done today, amber=hungry, grey=skeleton), tier chip under |

### 2.2 Hunger & happiness — the living HUD

Both are 0–100, server-owned, decayed server-side against family timezone (never client clock).

**Hunger** (`--kc-sc` bar, 🍖 icon)

| Range | Label | Visual state |
|---|---|---|
| 80–100 | "Full" | pet bouncy, tail/ear amplitude 1.0, blink every 3s |
| 50–79 | "Happy" | normal idle, blink 4s |
| 30–49 | "A little hungry" | idle slows to 2.6s, occasional look at the food bowl, 🍖 icon gets a 2s pulse |
| 15–29 | "Hungry" | 3.4s idle, pet sits, speech bubble "Any snacks? 🍖" max 1×/10min |
| 0–14 | "Really hungry" | 4s sway, bubble "I'm starving! 🥺" — **never** a sad/dead pose, never red, never a countdown |

Floor is **15**, not 0: the meter never empties, because an empty bar is a guilt device (SPEC §6 "never guilt-tripping"). Feeding sources: check-in +25, approved chore +6 each, free daily snack +15, SC food +20–40.

**Happiness** (`--kc-streak`/bubble heart bar, 💛)

Derived, serviced:
```
happiness = clamp(20, 100, 0.45*hunger + 0.35*activity_7d + 0.20*interaction_7d)
```
- Drives idle amplitude, blink rate, bubble frequency, and the pet's pose set.
- Tapping the pet: +1 interaction, hearts burst, cooldown 3s per burst, max 30/day counted (no cap on fun, just on scoring).
- Floor 20 → the pet is *droopy*, never miserable.

**Skeleton (≥96h zero chores AND zero pet care)**

| Aspect | Spec |
|---|---|
| Trigger | `now - max(last_chore_at, last_pet_interaction_at) ≥ 96h`, computed server-side |
| Visual | cartoon bones (body layer swap), X eyes, 4s sway, dust puff on idle |
| Copy | goofy, never accusatory: "I'm all bones! Got a chore for me? 💀" — rotate 6 lines |
| Recovery | any chore claim OR any pet interaction → lightning flash (300ms) + confetti + `evolve` bite |
| Escape hatch | never blocks the app; skeleton pet still gives check-in rewards |

**Animation rules for the hero**
- Idle = CSS `transform: rotate(±1.5deg) translateY(±2px)` on `transform-box: fill-box`, loop 1.8s `ease-in-out`. Slower = worse mood.
- Blink = 120ms eyelid path swap, randomized 3–7s.
- React poses: `tap` (hop 8px + hearts), `feed` (lean + chew 600ms), `celebrate` (spin + sparkles), `sleepy` (z-bubble).
- **One** looping animation at a time on the hero. Meter pulses and the bubble are separate, tiny, and stop when the bubble is dismissed.
- Reduced motion: static pose, no wobble, meters still update, bubble still appears (it carries the information).

### 2.3 Check-in interaction

```
tap  → button squashes, label crossfades to a 3-dot bounce (400ms max)
     → server ack
     → coins count up + "+10", hearts burst from the pet (12 particles)
     → hunger bar fills 25 points over 500ms with a bite mark at the old value
     → streak flame does a 1.2× pop, number swaps with `pop`
     → `checkin` bite (600ms)
     → button becomes "✓ Checked in" (disabled, surface-2, no countdown text)
```
Already checked in today → button is `✓ Checked in` with `--kc-surface-2`, not disabled-looking-grey, and a subtitle "Come back tomorrow". **No timer, no "in 14h 22m".**

### 2.4 States

| State | Behaviour |
|---|---|
| Fresh install / day 1 | Guided first run: 4-panel comic strip (BUILD-PLAN M8), then a coach mark pointing at the first chore card |
| Offline | Header shows "Saved offline" chip; check-in queues; button shows `✓ Queued` with a cloud-slash icon |
| No chores today | Carousel replaced by an empty state "All clear! 🎉 New jobs drop tomorrow" + pet gets a bonus idle animation |
| Hungry + no chores | Bubble prioritises food, but the CTA stays check-in (never two competing primary actions) |
| Skeleton | Hero card border becomes dashed, a small "Revive" chip appears (tapping it starts a chore, doesn't cost anything) |
| New approval arrives while on Home | Coin pill bursts, toast slides up "Vacuum approved! +25", pet celebrates — **without** leaving Home |

### 2.5 Acceptance

- [ ] Pet visible above the fold on 375×667 without scrolling.
- [ ] Hunger and happiness distinguishable without colour (icon + label).
- [ ] Exactly one 72px primary action.
- [ ] Check-in updates coins, hunger, streak, and sound within 400ms of server ack.
- [ ] No text implying the pet will die, leave, or be sad at the child.
- [ ] All five pets reachable from the parade row in one tap.

---

## 3. K3 — Job Board / Bounty Board

**Purpose:** ownership by choice (SPEC §13.4). Kids pick, they aren't assigned.
**Entry:** nav tab "Jobs", "See all" on Home, bounty push.

```
┌────────────────────────────────────────────────┐
│  ←  Job Board                        🪙 120    │
│  ┌──────────┬──────────┬──────────┐            │  segmented, 44h
│  │ For you  │ All jobs │ Bounty ⚡│            │  active = brand pill
│  └──────────┴──────────┴──────────┘            │
│  [🛋️ Living] [🍽️ Kitchen] [🛏️ Bed] [🚿 Bath] …│  room chips, scroll-x
│                                                │
│  ┌────────────────────────────────────────┐   │
│  │ 🧹  Vacuum living room          +25 🪙 │   │  tile h=112
│  │     🛋️ Living · ~15 min · daily        │   │
│  │     ▸ 3 steps · 2 photos shown         │   │
│  └────────────────────────────────────────┘   │
│  ┌────────────────────────────────────────┐   │
│  │ ⚡ BOUNTY                               │   │  3px mythic border
│  │ 🧽  Scrub the bathtub            +80 🪙 │   │  shimmer sweep 4s
│  │     🚿 Bathroom · ~30 min · 1 left     │   │  scarcity chip
│  │     ┌──────────┐                       │   │
│  │     │ GRAB IT  │  2 kids watching      │   │  inline 44h button
│  │     └──────────┘                       │   │
│  └────────────────────────────────────────┘   │
│  ┌────────────────────────────────────────┐   │
│  │ 🧦  Fold laundry                 +20   │   │
│  │     🧺 Laundry · ~10 min               │   │
│  │     ┌───────────────┐                  │   │
│  │     │  TAKEN · Bella │  (grayscale)    │   │  not tappable
│  │     └───────────────┘                  │   │
│  └────────────────────────────────────────┘   │
│                                                │
│  ┌────────────────────────────────────────┐   │
│  │  5 small chores today → 🃏 bonus draw   │   │  sticky progress
│  │  ▓▓▓▓▓▓▓░░░░░░░░  3 / 5                │   │  surface-glass
│  └────────────────────────────────────────┘   │
├────────────────────────────────────────────────┤
│   🏠      📋●      🐾      🛍️      👤          │  badge dot on Jobs
└────────────────────────────────────────────────┘
```

### 3.1 Anatomy

| Element | Spec |
|---|---|
| Segments | 3-up, 44h, radius pill, active = `--kc-brand-fill` + ink; inactive = surface-2 + muted |
| Room chips | 40h, icon + label, scroll-x with edge fade; "All" first |
| Tile | 112h min, `radius-card`, 2px border, 20 pad, whole tile tappable |
| Points | right-aligned pill, `h3` gold; **never** the only differentiator between tiles |
| Meta line | `caption` 14, `text-subtle`, dot separators |
| Bounty tag | micro caps on mythic-soft, `⚡ BOUNTY`, appears only when `points_base ≥ 60` or `big_chore` |
| Scarcity chip | "1 left" / "2 kids watching" — server-driven, only when true (never fake urgency) |
| Grab button | 44h inline `primary`; on tiles too narrow, the whole tile opens the peek sheet |
| Sticky bonus bar | appears after 2 completions, `surface-glass`, shows 5-chore draw progress |

### 3.2 Grab flow (concurrency-safe, SPEC §4.9)

```
tap tile → peek sheet (60% height)
   ├─ chore photo/emoji header, points, est time
   ├─ 3-line summary + "Show full instructions"
   ├─ "Grab it" (primary 72)  /  "Not now" (ghost)
   ▼
Grab it → optimistic UI: tile flies to "My jobs" with `settle` spring
        → POST /claims with idempotency key (client uuid)
        ├─ 201 → tile appears in "My jobs" section at top, `pop` + coin tick
        ├─ 409 (already taken) → tile shakes (3× 4px, 220ms), toast
        │    "Bella grabbed this one — here are 3 similar jobs" + auto-filter
        └─ offline → queued, tile marked "Saved · will send", retried on reconnect
```

**Hold window:** server reserves the chore for 10s on `POST /claims` with `status=reserved`, confirmed by the checklist submit. Abandoned reservations auto-expire and return to the board (no kid ever sees "you lost it because you were slow" — expiry is silent).

### 3.3 Filters & sort

- "For you" = server-ranked: room-bundle-in-progress > streak-at-risk chores > unclaimed high points > shortest. It is a **recommendation, not an assignment**; the kid can always switch to "All jobs".
- Sort control is a single 44pt icon button opening a sheet (Points high→low / Quickest / Room). Never a dropdown.
- Filter state persists per child for the session; resets daily.

### 3.4 States

| State | Behaviour |
|---|---|
| Empty (all taken) | "Board's clear — everyone's grinding 🔥" + next-drop time *without* a countdown clock ("new jobs at 4pm") |
| All jobs taken by me | Segment switches to a "My jobs" view with pending/approved status |
| Bounty drop (push) | Deep-link opens Board with the bounty tile scaled 1.06 + one 600ms shimmer; if grabbed already, shows the taker |
| Offline | Board renders from IndexedDB cache, tiles show a cloud-slash, grab is queued and clearly labelled |
| Deep clean window closed | Deep-clean chores simply absent from the board (SPEC §4.8) — no locked/teased cards |

### 3.5 Acceptance

- [ ] Two devices grabbing the same tile: exactly one wins, loser gets a friendly 409 path, no dead tile.
- [ ] No score is visible that a kid can compare themselves against on this screen (it's a board, not a leaderboard).
- [ ] Bounty pushes reach all devices within 5s.
- [ ] Filters are icon-first (emoji + label), usable by a non-reader.

---

## 4. K4 — Chore Detail (+ Focus Mode)

**Purpose:** tell the kid exactly what "done" means, without a wall of text.
**Entry:** tile tap → peek sheet → "Show full instructions", or direct from "My jobs".

```
┌────────────────────────────────────────────────┐
│  ←   Vacuum living room                  ⋯     │
│                                                │
│   ┌────────────────────────────────────────┐   │
│   │ 🛋️  LIVING ROOM · DAILY · ~15 MIN      │   │  meta row
│   │                                        │   │
│   │  +25 🪙      +25 ✨      +15 bonus     │   │  reward row
│   └────────────────────────────────────────┘   │
│                                                │
│   WHAT DONE LOOKS LIKE                         │  h2
│   ┌────────────────────────────────────────┐   │
│   │ 1  🧹  Floor clear, no crumbs or pet   │   │  checklist preview
│   │       hair in the corners              │   │  1:1 with review
│   │ 2  🛋️  Couch moved out, floor visible  │   │  (SPEC §4.7)
│   │       underneath                      │   │
│   │ 3  🪣  Trash bin emptied, bag replaced │   │
│   └────────────────────────────────────────┘   │
│                                                │
│   ▸ How to do it perfectly   (collapsed)       │  disclosure
│   ▸ Extras this week: baseboards (deep clean)  │  only if special active
│                                                │
│   ┌──────────────┐  ┌────────────────────────┐ │
│   │  🌙 Focus    │  │      CLAIM  ·  +25     │ │  focus toggle 44
│   └──────────────┘  └────────────────────────┘ │  primary 56 here
├────────────────────────────────────────────────┤
```

> **Note on the primary CTA:** Chore Detail uses a 56px CTA, not 72, because the *screen's* single big action is intentionally the Claim at the bottom of a short page. Where a 72 is required (Home check-in, camera shutter, code submit, spin), it is used.

**Layout rules**
- "What done looks like" is the first content block — the observable checklist, 1:1 with what the parent spot-checks. Each line = emoji + one sentence, ≤10 words.
- Full prose ("detailed_instructions") is collapsed behind "How to do it perfectly". Disclosure is a 44pt row with a rotating chevron, `settle` spring.
- Deep-clean extras appear only when the admin has enabled that window, with a 🧼 tag and their bonus points.

### 4.1 Focus Mode (Tristan / anti-overwhelm)

Toggle in the bottom bar (moon icon) **and** remembered per chore per child. Entering it is a full-screen takeover, nav hidden.

```
┌────────────────────────────────────────────────┐
│  Exit focus                              ✕     │  44pt chip, top-left
│                                                │
│  ▓▓▓▓▓▓░░░░░░░░░░░░  Step 2 of 3               │  8px calm bar, mint
│                                                │
│                                                │
│              🛋️                                │  72 icon
│                                                │
│         Move the couch out                     │  display-m 36
│                                                │  Nunito 600
│                                                │
│      Check the floor is visible                │  body-l 18
│         underneath it                          │  no gradients
│                                                │
│                                                │
│                                                │
│   ┌────────────────────────────────────────┐   │
│   │            DONE  →                     │   │  PRIMARY 72
│   └────────────────────────────────────────┘   │
│                                                │
│              ← Back a step                     │  32h ghost
└────────────────────────────────────────────────┘
```

| Aspect | Standard | Focus Mode |
|---|---|---|
| Background | wallpaper / gradient | flat `--kc-bg`, **no pattern** |
| Motion | springs, pet idle | `calm` only (overdamped, 267ms), no wobble, no confetti |
| Chrome | header + nav | none; one "Exit focus" chip |
| Text | Baloo 2 headings | Nunito 600 at 36px (no decorative letterforms) |
| Progress | 14px gradient bar | 8px flat mint bar, width-only animation |
| Copy | "Step 2 of 3: Move the couch out" | same words, larger, fewer |
| Sound | full palettes | `tap_soft` only, at 40% gain |
| Advance | slide | 12px fade-up, 200ms, `calm` |

- One step per screen. No preview of the next step (that's the whole point).
- "Back a step" is always available; no step is ever locked.
- Finishing the last step → gentle check → returns to Chore Detail with the checklist pre-ticked → Claim.
- **Escape hatch:** long-press "Exit focus" (600ms) exits without leaving the chore; a single tap asks "Leave focus?" with two big buttons.

### 4.2 States

| State | Behaviour |
|---|---|
| Already claimed today | CTA replaced by status chip "🕐 Waiting for a grown-up" + "View" |
| Taken by someone else | Screen is read-only, CTA removed, banner "Bella has this one" |
| Offline | CTA reads "Claim (saved offline)", queues |
| Deep-clean window closed | Extras block absent entirely |

### 4.3 Acceptance

- [ ] Checklist lines are ≤10 words and describe something visible.
- [ ] Focus Mode reaches step 1 in one tap from Detail.
- [ ] Focus Mode has exactly one action per screen.
- [ ] With `prefers-reduced-motion`, step advance is a 120ms fade with no movement.

---

## 5. K5 — Claim: checklist + Photo submission

**Purpose:** prove the work in ≤20 seconds, offline-tolerant.
**Entry:** Chore Detail → Claim.

### 5.1 Checklist sheet (the P1 default, `claims.photo_proof_enabled = 0`)

```
┌────────────────────────────────────────────────┐
│  ▁▁▁▁▁▁▁▁▁▁          (drag handle)             │
│                                                │
│   ✅  Before you claim                         │  h1
│   Tap each one you actually did.               │  body, muted
│                                                │
│   ┌────────────────────────────────────────┐   │
│   │ ☑  Floor clear, no crumbs              │   │  64h rows
│   └────────────────────────────────────────┘   │  24px checkbox
│   ┌────────────────────────────────────────┐   │  tap anywhere
│   │ ☐  Couch moved out, floor visible under│   │
│   └────────────────────────────────────────┘   │
│   ┌────────────────────────────────────────┐   │
│   │ ☐  Trash emptied and bag replaced      │   │
│   └────────────────────────────────────────┘   │
│                                                │
│   ┌────────────────────────────────────────┐   │
│   │  +15 deep clean?  ☐  I moved the table │   │  only if applicable
│   └────────────────────────────────────────┘   │
│                                                │
│   ┌────────────────────────────────────────┐   │
│   │        SUBMIT  ·  +25                  │   │  72, disabled until
│   └────────────────────────────────────────┘   │  all ticked
│      Changes send instantly. No waiting.       │
└────────────────────────────────────────────────┘
```

- Submit is **disabled** (45% opacity, no ripple) until every line is ticked — no scolding copy, the button just isn't ready. Tapping a disabled button shakes it once and highlights the first unticked row (never a red error banner).
- Row tap toggles: checkbox scales 1→1.15→1 (`pop`), row gets a mint-soft tint, 120ms.
- Optimistic submit → sheet collapses → tile moves to "Waiting" with a **paper-plane** animation.

### 5.2 Photo proof sheet (`claims.photo_proof_enabled = 1`)

Full-screen modal. Camera is the only chrome.

```
┌────────────────────────────────────────────────┐
│  ✕                                     🔦  🔄  │  44pt each, on scrim
│                                                │
│      ┌──────────────────────────────────┐      │
│      │ ┌┐                              ┌┐│      │  3:4 live preview
│      │                                  │      │  corner brackets
│      │          [ live camera ]          │      │  4px white 70%
│      │                                  │      │
│      │      ╭──────────────────╮        │      │  framing hint pill
│      │      │ Show the whole   │        │      │  "Fill the frame"
│      │      │ area, floor lit  │        │      │
│      │      ╰──────────────────╯        │      │
│      │ └┘                              └┘│      │
│      └──────────────────────────────────┘      │
│                                                │
│   💡 Crouch down so the camera sees            │  helper, 2 lines max
│      under the couch                           │
│                                                │
│         ╭────╮                                 │
│         │ ◉  │         [🖼️]                    │  shutter 72
│         ╰────╯                                 │  last-thumb 56
│                                                │
└────────────────────────────────────────────────┘
```

**Flow**

```
Claim tapped (photo mode)
  ├─ first ever use → permission primer sheet: "We need the camera to see
  │   your work. Photos stay in your family." [Allow camera] [Not now]
  │     ├─ Allow → getUserMedia({video:{facingMode:'environment'}})
  │     ├─ Denied → fallback screen: checklist-only + "Ask a grown-up to
  │     │            turn on camera for this app" + [Continue without photo]
  │     └─ No camera (desktop) → file input, same downstream flow
  ├─ live preview, ≤1s to first frame, no shutter until `readyState>=2`
  ├─ capture → freeze frame 250ms (shutter bite) → review screen
  │     ├─ ✕ Retake (44, top-left)   ├─ ✓ Use photo (primary 56)
  │     ├─ pinch-to-zoom review, double-tap to zoom to a corner
  │     └─ "This doesn't show the floor" hint if the frame's mean luminance
  │        is < 35% (dark photo warning, heuristic, dismissible)
  ├─ back to checklist sheet with a 72×96 thumbnail chip "1 photo ✓"
  └─ Submit → photo Blob → IndexedDB → upload on connect → claim pending
```

**Photo handling (non-negotiable)**

| Concern | Rule |
|---|---|
| Format | client re-encodes to JPEG, long edge 1600, quality 0.8, target ≤ 600KB (canvas). Server ceiling is 15MB and accepts jpeg/png/webp/heic (`POST /claims/{id}/photos`), so 600KB is a client budget, not an API limit |
| EXIF | **stripped entirely** (GPS especially) before it leaves the device |
| Storage | server keeps the photo until 30 days after approval, then purges; kids see it in the claim history |
| Visibility | only the family's admins + the claiming kid. Never in the store, never in chat |
| Offline | Blob queued in IndexedDB with the claim; "Queued" badge on the thumbnail; retried with the same idempotency key |
| Gallery upload | allowed but marked "from library" in the review queue (integrity signal for the parent) |
| Multiple photos | max 3 (deep-clean chores only) |
| Retake after send-back | allowed; old photo kept in the claim history for the parent |

**Why the camera modal looks like this:** a kid photographing under a couch needs (a) a big shutter, (b) a hint about *where* to point, (c) an obvious retake, and (d) zero navigation. Every other control is on the scrim edge at 44pt.

### 5.3 Pending state (K6)

```
┌────────────────────────────────────────────────┐
│                                                │
│                  🕐                            │  64 icon
│                                                │
│         Waiting for a grown-up                 │  h1
│                                                │
│   Your 25 🪙 are on hold until it's checked.   │  body
│   Most jobs get checked in about 2 hours.      │  (real median, from data)
│                                                │
│   ┌────────────────────────────────────────┐   │
│   │ 🧹 Vacuum living room      +25 on hold │   │
│   │    submitted 4:12pm · photo ✓          │   │
│   └────────────────────────────────────────┘   │
│                                                │
│   ┌────────────────────────────────────────┐   │
│   │        Find another job  →             │   │  primary 56
│   └────────────────────────────────────────┘   │
│                                                │
│   Sent back? You'll see a note here.           │  caption, muted
└────────────────────────────────────────────────┘
```

- **Never** a spinner-only waiting screen; always a state, an amount, and an exit.
- Send-back replaces this with a soft card: emoji reason chips the parent chose ("🧹 floor missed") + free text + "Fix it & resubmit" (56). No red, no "FAILED", no penalty language until the 3rd send-back — then a plain sentence: "This one's been sent back 3 times. Ask a grown-up to check it with you." The 10% penalty (SPEC §4.5) is shown as "points held: 22 of 25" — a number changing, not a scolding.

### 5.4 Acceptance

- [ ] Photo path works with camera denied, offline, and on desktop.
- [ ] No photo ever uploads with GPS EXIF.
- [ ] Checklist submit cannot fire twice (idempotency key reused on retry).
- [ ] Pending screen is reachable in 1 tap from Home and always offers an exit.
- [ ] Zero red UI in the send-back path.

---

## 6. K7 — Celebration (approval arrives)

**Purpose:** the payoff. This screen is the product's retention engine (SPEC §13.1).

```
        (confetti canvas, z-900, 900ms)
┌────────────────────────────────────────────────┐
│                                                │
│                  ✅                            │  96, scales in bouncy
│                                                │
│              Approved!                         │  display-l 44
│                                                │
│         ╭────────────────────╮                 │
│         │      +25 🪙        │                 │  display-xl 56
│         │      +25 ✨        │                 │  count up 300ms
│         ╰────────────────────╯                 │
│                                                │
│              ╭──────────╮                      │
│              │   PET    │  hearts ↑            │  160, celebrate pose
│              ╰──────────╯                      │
│                                                │
│   🔥 Streak 6 → 7        🏆 120 to Silver      │  chips tick
│                                                │
│   ┌────────────────────────────────────────┐   │
│   │           Nice. Next one?  →           │   │  appears AFTER 1.2s
│   └────────────────────────────────────────┘   │
│                                                │
│                    Skip                        │  44 ghost, top-right
└────────────────────────────────────────────────┘
```

**Sequence (hard-coded order, SPEC §13.1)**
```
t=0     check icon scales in (bouncy) + confetti 80 particles
t=120   coins count up 0→25 (300ms, tabular, spring.pop)
t=420   "+25 🪙" floats up 24px and fades; EP does the same 80ms later
t=520   pet hops + hearts (600ms)
t=700   jingle (approval_fanfare, 900ms)
t=900   streak chip ticks; tier chip updates
t=1200  "Next one?" button fades in
```
- **SKIP at t=0**, top-right, 44pt. Skipping jumps to t=1200 state, still plays one soft bite, still credits (credit happens at t=0 in state, animation is decoration).
- Auto-dismiss after 6s of inactivity → returns to whatever screen the kid was on, with the coin pill already updated.
- If 3+ approvals land within 10s (batch approval by a parent), they **coalesce**: "+75 across 3 jobs" with three small cards, one confetti burst. Never queue three full-screen celebrations — that's a slot machine.

**Never on this screen:** a countdown, an upsell, a "spend it now" push, or a second CTA competing with "Next one?".

---

## 7. K8 — Secret Code ("Found a Secret Code? 🎁")

**Purpose:** physical proof of deep cleaning → instant reward, zero review delay (SPEC §5).
**Entry:** Home card, Job Board footer, and a persistent 🎁 icon in the Job Board header.

```
┌────────────────────────────────────────────────┐
│  ✕                                             │
│                                                │
│                  🎁                            │  72, gentle bob 3s
│                                                │
│           Found a secret code?                 │  h1 30
│                                                │
│   Type the letters from the paper slip.        │  body, muted
│                                                │
│   ┌────┐┌────┐┌────┐┌────┐┌────┐┌────┐         │  6 cells, 48×56
│   │ C  ││ A  ││ P  ││ Y  ││    ││    │         │  auto-advance
│   └────┘└────┘└────┘└────┘└────┘└────┘         │  brand underline
│                                                │
│              ┌──────────────┐                  │  custom keypad
│              │   A B C D    │                  │  (not the OS keyboard)
│              │   E F G H    │                  │  56h keys
│              │   ...        │                  │  only valid letters
│              └──────────────┘                  │
│                                                │
│   ┌────────────────────────────────────────┐   │
│   │              UNLOCK  →                 │   │  72, enabled at 6
│   └────────────────────────────────────────┘   │
│                                                │
│              Where do I find one?              │  ghost link 44
└────────────────────────────────────────────────┘
```

**Design decisions**

| Decision | Why |
|---|---|
| 6 characters from an unambiguous alphabet (`ABCDEFGHJKMNPQRSTUVWXYZ23456789` — no O/0, I/1/L) | kids misread 0/O on a handwritten slip |
| Custom letter keypad, not the OS keyboard | 56pt keys, no autocorrect, no predictive text eating the code, no keyboard covering the cells |
| Cells auto-advance, backspace deletes, paste fills | one-handed, no precision tapping between boxes |
| Auto-submit at 6 chars **only if** the code validates; otherwise wait for UNLOCK | avoids a "wrong code" flash on every keystroke |
| No code format hint beyond length | never leak the alphabet's structure to a guesser |

**States**

| State | Behaviour |
|---|---|
| Success | full-takeover: 🎁 bursts open → 140-particle cannon → "+50 🪙 +50 ✨" → pet celebrates → `code_found` bite → **SKIP** available. Text: "You found it! That spot is *actually* clean." |
| Wrong code | cells shake 3×4px, gentle `soft_notify`, one line: "That code isn't active. Check the letters — some look alike!" **No strike count shown.** |
| Rate limited (5 fails / 30 min) | cells lock, calm copy: "Too many tries. Take a break and try again in a bit." Timer hidden from the kid, enforced server-side. Never accusatory. |
| Expired code | "That code expired — nice try though!" + offers the current active hunt if any |
| Already used by this kid | "You already used this one! Find another 🕵️" (does not reveal whether other kids can use it) |
| Offline | disabled with "Needs internet — codes check with the family server" (must be server-validated; never cache codes) |

**Anti-guessing surface:** no "reward preview", no hints, no autocomplete, no code suggestions, no leaderboard of found codes. The paper slip is the only oracle.

---

## 8. K9 — Pet Closet / Wardrobe

**Purpose:** spend Store Coins on identity. The pet is the mannequin.
**Entry:** nav "Pet" → "Closet" tab, or the pet card's hanger icon.

```
┌────────────────────────────────────────────────┐
│  ←  Mochi's Closet                    🪙 120    │
│                                                │
│   ┌────────────────────────────────────────┐   │
│   │                                        │   │  LIVE PREVIEW
│   │            ╭──────────╮                │   │  36% viewport
│   │            │   PET    │  ← try-on      │   │  gradient bg by tier
│   │            │  180px   │     updates    │   │  pinch to rotate
│   │            ╰──────────╯     instantly  │   │
│   │        [🎩] [🕶️] [🧥] [🎒]  slots      │   │  equipped chips
│   └────────────────────────────────────────┘   │
│                                                │
│  [ All ] [ Hats ] [ Face ] [ Outfits ] [ Back ]│  tabs, scroll-x
│  [ Skins ] [ Auras ] [ Rooms ]                 │
│                                                │
│   ┌────────┐ ┌────────┐ ┌────────┐             │  3-col grid
│   │  🎩    │ │  👑    │ │  🧢    │             │  1:1 tiles
│   │ Cowboy │ │ Crown  │ │Propellr│             │  name 12–14
│   │ 40 🪙  │ │ 250 🪙 │ │ 🔒 Lvl │             │  price / lock
│   └────────┘ └────────┘ └────────┘             │
│   ┌────────┐ ┌────────┐ ┌────────┐             │
│   │  🕶️ ✓  │ │  🥽    │ │  🎀    │             │  ✓ = owned
│   │ Wearing│ │ 90 🪙  │ │  Free  │             │
│   └────────┘ └────────┘ └────────┘             │
│                                                │
│   ┌────────────────────────────────────────┐   │
│   │   WEAR  ·  Cowboy Hat                  │   │  primary 56
│   └────────────────────────────────────────┘   │  or "BUY · 40 🪙"
├────────────────────────────────────────────────┤
```

### 8.1 Anatomy & behaviour

| Element | Spec |
|---|---|
| Preview | 36% of viewport height, `radius-xl` top card, pet centred at 180, outfit layers apply with a 180ms `pop` per slot |
| Slot chips | 4 equipped slots under the pet; tap to jump to that tab; empty slot = dashed outline |
| Tabs | scroll-x, 44h, icon + label, active = brand underline 3px |
| Tile | square, `radius-md`, item rendered on a soft radial (not white — white kills a white hat), rarity ring if from a draw |
| Owned tile | ✓ badge top-right, mint |
| Locked tile | lock icon + requirement text ("Silver", "Level 3", "Mythic draw") — never a price it can't pay |
| Price | 🪙 + number, gold, `label` 600; "Free" for starter items |
| Action bar | sticky, 56: `WEAR` (owned) / `BUY · 40 🪙` (affordable) / `NEED 30 MORE` (disabled, shows gap, no nag) |
| Try-on | **every** tile previews on the pet on tap; nothing is worn until WEAR/BUY |

### 8.2 Rules

- **Trying on is free and instant.** Kids compare hats for two minutes; charging or confirming for a preview kills the fun.
- Purchase confirm is a sheet only above 100 SC ("Crown costs 250 🪙 — that's about 2 weeks of chores. Wear it?"). Under 100 it's a single tap with an undo toast (5s) — cheap items shouldn't need ceremony.
- "Surprise me" button: randomises a full outfit from owned items, 600ms reveal, `pop` per layer. This is the cheapest delight in the app.
- Room decor tab uses the same grid but the preview becomes the pet's room background.
- Empty category (nothing owned): shows 3 store teasers + "Earn coins on the Job Board" — never a locked grid with no explanation.

### 8.3 Acceptance

- [ ] Any owned item is wearable in ≤2 taps from Closet entry.
- [ ] Outfit layers never clip the pet's face at any evolution stage (per-creature anchor JSON).
- [ ] Try-on does not mutate state (closing the screen reverts).
- [ ] Purchase has undo under 100 SC; over 100 SC has a confirm sheet with real cost context.

---

## 9. K10 — Gacha Spin Wheel

**Purpose:** the variable-reward hook — deliberately quarantined from chore pay (SPEC §13.3).
**Entry:** Store → "Card Machine", or the daily-free-draw badge on Home.

```
┌────────────────────────────────────────────────┐
│  ✕   Card Machine                     ⓘ odds   │
│                                                │
│              ╭──────────────╮                  │
│              │  FREE DRAW   │                  │  daily free, mint
│              │   available  │                  │
│              ╰──────────────╯                  │
│                                                │
│         ╭──────────────────────╮               │
│         │      ╭────────╮      │               │  wheel 300
│         │    ╱  W  B  G  ╲     │               │  8 segments
│         │   │  P  ●  W  │     │               │  rarity colours
│         │    ╲  G  B  W  ╱     │               │  pointer at top
│         │      ╰────────╯      │               │
│         ╰──────────────────────╯               │
│                                                │
│         ┌────────────────────────┐             │
│         │    SPIN  ·  FREE       │             │  PRIMARY 72
│         └────────────────────────┘             │
│         ┌────────────────────────┐             │
│         │  SPIN  ·  100 🪙       │             │  secondary 56
│         └────────────────────────┘             │  1 per day
│                                                │
│   🃏 Pity: 7 / 10 to a guaranteed Blue+        │  honest counter
│   Chances:  W 60% · B 28% · G 10% · P 2%       │  always visible
│                                                │
│   Your tickets: 🎟️ 2                           │  chore-earned
└────────────────────────────────────────────────┘
```

### 9.1 Spin sequence

```
tap SPIN → button disables (no double-spin) → POST /draw (server RNG)
  → wheel accelerates 0→720°/s over 400ms, ticks on each peg (wheel_tick)
  → decelerates 2200ms to the pre-determined segment (ease-out, 3 full turns)
  → card back rises from the wheel, 400ms `bouncy`
  → flip: 600ms 3D rotateY (perspective 900px)
  → reveal: rarity burst (white/blue = small, gold/purple = full §9.1 confetti)
  → card name + rarity word + power line
  → [ Add to collection ]  /  [ Draw again ] (if tickets)
```

| Rule | Implementation |
|---|---|
| **SKIP** | top-right, visible from t=0, jumps to the reveal instantly (600ms max) |
| No FOMO timer | there is no countdown; the daily free draw simply resets at family-timezone midnight |
| Odds visible | the ⓘ opens a plain-language sheet with the exact table, plus "you can't buy draws with real money" |
| Pity | "7 / 10 to a guaranteed Blue or better" always on screen; resets visibly on trigger |
| Duplicate | converts to EP bonus or cosmetic shards, shown plainly: "You already have Sloth → +40 ✨" |
| Reduced motion | no wheel rotation; a 240ms crossfade to the card, still with the rarity sound |
| Offline | disabled: "Card draws need to be online" (server RNG only, never client) |
| Result determinism | the client never picks the result; it animates to whatever the server returned |

**Wheel visual spec**
- 300px diameter, 8 segments, 3px gap, segment colours at 85% opacity of the rarity hex with ink labels, 12px outer ring `--kc-surface-3`, 24px hub with the pet's face.
- Pointer: 24px triangle at top, brand fill, 2px ink outline, does a 4° nudge on each peg pass.
- Card: 220×308, `radius-card`, rarity border, 2:3 portrait, name in `h2`, rarity word in micro caps, power in `caption`.

### 9.2 Acceptance

- [ ] Wheel never shows a result the server didn't return.
- [ ] Skip is present, 44pt, and functional from the first frame.
- [ ] Odds + pity are readable before the first spin, not buried.
- [ ] No purchase path involves real money or a parent's card.

---

## 10. K11 — Collection & Tier (compact spec)

```
┌────────────────────────────────────────────────┐
│  ←  Collection                      34 / 52    │  completion %
│  ▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░  65%                     │
│                                                │
│  [ Pets 12 ] [ Cards 28 ] [ Stickers 6 ] [ Tiers ]│
│   ┌────┐┌────┐┌────┐┌────┐                     │  grid 4-col
│   │ 🦫 ││ 🐸 ││ 🐱 ││ ?  │                     │  owned vs silhouette
│   └────┘└────┘└────┘└────┘                     │  ? = not discovered
│                                                │
│  TIER · GOLD                                   │
│  Bronze ─ Silver ─ ●GOLD─ Platinum ─ Diamond   │  ladder, current raised
│  1,240 pts this month · 260 to Platinum        │
│  120 pts to Silver unlock: ✓ already have      │
└────────────────────────────────────────────────┘
```
- Undiscovered slots are **silhouettes with a "?"**, not grey boxes — mystery is the hook, not shame.
- Completion % counts *discovered* items only; it never decreases.
- Tier ladder shows the soft-reset rule in one plain line at the bottom: "On the 1st you drop at most one tier. Your store perks stick around for a month."

---

## 11. Kid ergonomics — the rules behind every screen

### 11.1 Touch

| Rule | Value |
|---|---|
| Absolute minimum target | 44×44 (WCAG 2.5.5 / Apple HIG) |
| Default kid control | 56 tall |
| The one big action per screen | 72 tall, full-width minus gutter |
| Gap between adjacent targets | ≥ 8 (≥ 12 for destructive-adjacent) |
| Thumb zone | bottom 30% — primary CTA, nav, check-in |
| Destructive/rare | top-right, deliberately out of casual reach |
| Gesture-only actions | **none** — every gesture has a button equivalent (drag-to-dismiss also has ✕) |

### 11.2 Reading

- Sentence case, active voice, ≤ 10 words per line of instruction.
- Grade-3 reading level for the 10-year-old; the 16-year-old gets the same words, fewer of them (density preset, not different copy).
- Numbers always come with a unit glyph: `+25 🪙`, never a bare `25`.
- No ALL CAPS sentences. Caps only for micro tags (`BOUNTY`, `MYTHIC`, `STEP 2 OF 3`).

### 11.3 Feedback

Every tap must produce a visible change within **120ms**, even if the network is slow:
1. press (squash 90ms) → 2. optimistic state → 3. sound (if enabled) → 4. server truth reconciles or rolls back with a soft toast.

### 11.4 Failure copy (never blame the child)

| Situation | Copy |
|---|---|
| Send back | "Almost! A grown-up spotted something: 🧹 floor missed" |
| Wrong code | "That code isn't active. Check the letters!" |
| Offline | "Saved! It'll send when you're back online." |
| Already taken | "Bella grabbed this one — here are 3 similar jobs." |
| Rate limited | "Too many tries. Take a break and try again in a bit." |
| Locked item | "Silver unlock — you're 260 points away." |

Forbidden words: *failed, invalid, denied, error, you must, you didn't, penalty* (in kid copy).

### 11.5 Teen layer (Tristan, 15→16)

- `data-skin="neon"`: grape brand, near-black surfaces, 1px neon outlines, no paper texture, motion scale 0.5.
- Hero pet shrinks to 160; the board gets 6 visible cards and a sort control.
- Copy is deadpan: "Approved. 25 in." / "Taken." — no exclamation marks, no "Yay!".
- Collection and tier views become the default landing tab for teens (they care about progress, not the pet cuddle loop) — a per-user `home_variant` setting, not a fork.

### 11.6 Screen-reader script (Home)

```
"Home. Mochi, Teen stage. Happy. Hunger 72 percent.
 Check in button. Today's jobs, 3 items.
 Vacuum living room, 25 coins, about 15 minutes.
 Found a secret code, button."
```
Icon-only controls announce the **action**, never the glyph ("Claim vacuum", not "broom emoji").

---

## 12. Motion & audio map (kid screens)

| Moment | Motion | Sound | Skip? |
|---|---|---|---|
| Tab change | 180ms crossfade, no slide | `tap_soft` | n/a |
| Card open (peek sheet) | `settle` up, 380ms | `tap_soft` | drag down |
| Grab job | tile flies to My jobs, `settle` 320ms | `coin_land` (soft) | no |
| Claim submitted | paper plane arc 500ms | `whoosh` (priority 4) | no |
| Check-in | button squash → coin count → hunger fill | `checkin` 600ms | no |
| Approval | full §6 sequence | `approval_fanfare` | **yes** |
| Secret code success | cannon confetti + gift burst | `code_found` | **yes** |
| Gacha spin | wheel 2600ms + flip | `draw_spin`, `wheel_tick`, `draw_reveal_*` | **yes** |
| Evolution | 3-wave confetti + scale | `evolve` | **yes** |
| Send back | soft card slide-up 240ms, no particles | `soft_notify` | no |
| Error / wrong code | 3×4px shake | `soft_notify` | no |

Max **one** celebration ≥700ms per 10s; extras coalesce. Never two sounds above priority 5 in the same 200ms.

---

## 13. Build order for these screens (maps to BUILD-PLAN M1–M8)

| Milestone | Screens |
|---|---|
| M2 | K1 login (PIN pad) |
| M3 | K4 chore detail (summary + disclosure) |
| M4 | K3 board (list only), K5 checklist, K6 pending |
| M5 | K8 secret code, tier strip in K11 |
| M6 | K2 home + pet HUD + parade, K7 celebration |
| M7 | Store/prize shelf (not spec'd here), inbox |
| M8 | Dark mode pass, 44pt audit, confetti/jingle, guided first run |
| P2 | K9 closet, K10 gacha, skeleton state visuals |
| P3 | K11 collection, avatar dress-up, neon skin |
