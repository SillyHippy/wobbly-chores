# Pet Evolution, Hunger & Skeleton System
**Project:** Kids Chore Chart + Virtual Pet PWA · **Status:** design proposal for Joseph's sign-off
**Companion docs:** `OUTFIT-LAYER-SYSTEM.md` (how creatures are drawn and dressed), `GACHA-AND-REWARDS.md` (how creatures are obtained)
**Supersedes:** none · **Implements:** SPEC §6, DESIGN-ANNEX §A, BUILD-PLAN M6

---

## 0. Design invariants

These are load-bearing. Every rule below is downstream of them.

| # | Invariant | Why |
|---|---|---|
| 1 | **EP is a meter, never a wallet.** Cumulative EP only ever goes up. Nothing is ever purchased with EP. | A kid can't "waste" progress, so there is no punishing choice to regret. Spending lives in SC only. |
| 2 | **No death, no loss, no decay of progress.** Hunger, happiness and skeleton mode affect *presentation and powers*, never earned EP/SC/items. | SPEC §13.6 — "suffers but recovers", never a death spiral. |
| 3 | **One active pet per user.** Powers never stack. | SPEC §6 red #9. |
| 4 | **Decay is computed lazily on read**, never by a ticking cron. | Offline-first PWA; a phone that was off for 3 days must produce the same state as one that was open. |
| 5 | **Server time is authoritative.** Client clocks can't fast-forward or rewind a pet. | Prevents "set phone clock to 2030" exploits and makes offline replay deterministic. |
| 6 | **Every number here is a config row**, seeded from this doc, editable in admin. | Joseph will want to tune after two weeks of real kid data. |

---

## 1. Roster — 36 creatures

Three acquisition classes map 1:1 to the gacha rarity ladder, so "where do I get it" is always answerable in one sentence.

| Class | Rarity | Count | How you get it | Role in the economy |
|---|---|---|---|---|
| **Starters** | White | 12 | Pick 1 free at onboarding; also the White draw pool | Every kid finds "their" creature on day one. Zero waiting. |
| **Card-draw pool** | Blue | 13 | Blue draws, seasonal books | The steady drip. Most of the collection. |
| **Mythics** | Gold + Purple | 11 | Gold/Purple draws, pity, milestone bundles | The hype pulls and the long grind. |

Counts are load-bearing: **12 White / 13 Blue / 6 Gold / 5 Purple = 36**, which is exactly the pool each rarity divides into in `GACHA-AND-REWARDS.md` §3. Adding a creature means adding it to a tier pool *and* updating the odds table.

Body archetype (`blob` / `biped` / `quad`) is what the outfit rig keys off — see `OUTFIT-LAYER-SYSTEM.md` §3. Distribution: 19 blob, 9 biped, 8 quad.

### 1.1 Starters — White (12)

| Creature | Body | Passive perk | Effect |
|---|---|---|---|
| **Capybara** | blob | Chill Boss | +5% SC on any approved room-bundle chore |
| **Axolotl** | blob | Regenerate | Restore points lost to one recheck penalty, or repair the streak _(1/wk)_ |
| **Frog** | blob | Lucky Leap | One draw per week resolves one rarity tier higher (caps at Gold) _(1/wk)_ |
| **Cat** | blob | Nine Lives | Free streak repair, once per week _(1/wk)_ |
| **Corgi** | blob | Herder | +5% on room-bundle completion bonus |
| **Penguin** | biped | Slippery | One missed check-in per week does not break the streak _(1/wk)_ |
| **Bunny** | blob | Quick Hop | +5% EP on the first approved chore of each day |
| **Sneaker Shark** | biped | Feeding Frenzy | 3+ approved chores in a day spawns a frenzy chest (15–40 SC) |
| **Ballerina Mocha** | biped | Pirouette | Check-in also grants +10 SC |
| **Bananzi Chimp** | biped | Peel Out | +8% SC on deep-clean chores |
| **Ugly Pug** | blob | Underbite Charm | First send-back of the day does not count toward the recheck penalty _(1/day)_ |
| **T-Rex** | biped | Stomp | +10% EP on deep-clean chores |

### 1.2 Card-draw pool — Blue (13)

| Creature | Body | Passive perk | Effect |
|---|---|---|---|
| **Sloth** | blob | Slow & Steady | Freeze the streak for up to 2 days per month _(2/mo)_ |
| **Hamster** | blob | Hoarder | +2% SC interest on balance, paid weekly |
| **Starfish** | blob | Sea Star | +3 flat EP per approved chore |
| **Snail** | blob | Homebody | Pet houses cost 15% less |
| **Snake** | biped | Cold Blood | +10% EP on Sundays |
| **Blobfish** | blob | Deep Sea | +15% EP on chores approved on the last day of the month |
| **Googly Ghost** | blob | Boo Boost | Once a week, a sent-back claim keeps 50% of its held points _(1/wk)_ |
| **Slime Monster** | blob | Absorb | +1 shard on every duplicate draw |
| **Top Hat With Legs** | biped | Formal Event | +10% SC on any chore approved on a day the pet wears a hat |
| **Triceratops** | quad | Shield | Absorbs one recheck penalty per week _(1/wk)_ |
| **Stegosaurus** | quad | Thorns | One normal chore per week earns the deep-clean bonus _(1/wk)_ |
| **Pufferfish** | blob | Inflate | Happiness decays 25% slower |
| **Hermit Crab** | blob | Shell Swap | Swap any owned cosmetic for another of equal rarity, once per week _(1/wk)_ |

### 1.3 Mythics — Gold (6)

| Creature | Body | Passive perk | Effect |
|---|---|---|---|
| **Phoenix** | biped | Rebirth | Instant skeleton revive with the streak intact |
| **Kraken** | blob | Eight Arms | +2 claim slots in review (up to 4 open claims) |
| **Void Axolotl** | blob | Between Worlds | 20% of check-ins spawn a mystery chest |
| **Golden Capybara** | blob | Pure Aura | +5% on all SC earned |
| **Kitsune Fox** | quad | Sly Saver | All store prices −10% on Sundays |
| **Skele-T-Rex** | biped | Bone Rattle | Skeleton mode never disables your power |

### 1.4 Mythics — Purple (5)

| Creature | Body | Passive perk | Effect |
|---|---|---|---|
| **Dragon** | quad | Hoard Fire | Bonus SC on the single highest-point chore of the day (+12%) |
| **Shadow Dragon** | quad | Umbral Cache | 10% of approvals also drop a bonus card draw |
| **Frost Dragon** | quad | Cold Storage | Hunger decays 35% slower |
| **Gold Dragon** | quad | Midas | +8% EP and +8% SC on everything |
| **Dire Wolf** | quad | Pack Leader | +10% on all earnings on days every household member completes their dailies |

**Variant reskins.** Shadow/Frost/Gold Dragon share Dragon's body and rig, differ in palette layer + perk. That is the Adopt Me mechanic SPEC §6 cites, and it costs one palette swap per variant.

### 1.5 Power scaling rules

One active pet, so no stacking is possible by construction. Within that pet:

| Stage | Numeric perks | Charge perks |
|---|---|---|
| Egg → Baby | **dormant** (perk shown, greyed, "wakes up at Teen") | dormant |
| Teen | base value | base charges |
| Adult | base value | base charges |
| Elite | ×1.5 | +1 charge |
| Mega | ×2.0 | +2 charges |

Rules:
- Multiplication applies to the **bonus portion only**, never the base award. `Stomp` at Elite = +15% EP on deep cleans, not 150% of everything.
- All perk multipliers are applied **after** the streak multiplier and are **capped at +50% combined** (§4.4) — a Mega Gold Dragon with a 60-day streak must not become an economy leak.
- Flat perks (`Sea Star`) scale as `flat × stageFactor` where stageFactor is 1 / 1.5 / 2.
- Perk dormancy is the only "consequence" of a young pet, and it is a *promise*, not a punishment.

### 1.6 Multi-pet

- One pet until the first pet reaches **Adult**. Then the collection unlocks.
- Up to 3 hatched pets; exactly **one is `active`** at a time.
- **Swapping is limited to once per household day.** Without this, a kid rotates pets to farm three perk procs in one afternoon; with it, swapping is a strategy you plan, not a slot machine you pull.
- Inactive pets keep their stage and EP but decay **at 40% rate** and cannot enter skeleton mode. They're "resting", not neglected.
- Hatched pets are permanent. There is no release/trade/delete. (Trading between siblings invites conflict; SPEC never asks for it.)

---

## 2. Evolution stages

### 2.1 The six stages

SPEC §1 says "4 evolution stages" and §6 says "Baby → Teen → Adult → Elite/Mega"; the brief for this doc says Egg → Baby → Teen → Adult → Elite → Mega. Resolving: **six stages, of which four are the visible growth arc** (Baby, Teen, Adult, Elite) and two are bookends — Egg is the 40-EP onboarding moment, Mega is the long tail. Nothing in the spec contradicts this; the "4" refers to the art passes.

| # | Stage | Enters at cumulative EP | Art pass | What changes | Unlocks |
|---|---|---|---|---|---|
| 0 | **Egg** | 0 | shared egg shell + species tint | wobbles, cracks at 30 EP | daily check-in, feeding |
| 1 | **Baby** | **40** | chibi: 1.35× head, 0.8× body | hatch animation, first name prompt | tap-to-pet, chat |
| 2 | **Teen** | **850** | 1.15× head | perk wakes up, idle wander | perks live, 1 extra accessory slot |
| 3 | **Adult** | **2,650** | 1.00× (canonical) | full silhouette, second pose | **multi-pet unlock**, pet houses, pet-to-pet visits |
| 4 | **Elite** | **6,500** | +aura ring, +size 1.08× | aura layer, Elite badge | perk ×1.5, seasonal elite skins |
| 5 | **Mega** | **14,000** | +crown/aura, size 1.12× | Mega aura, nameplate | perk ×2.0, Mega prestige ranks |

Stage is **derived**, never stored as a mutable field: `stage = highest threshold ≤ lifetime_ep`. That makes it impossible to desync, and a re-computation bug can only ever be a display bug.

### 2.2 Pacing check

EP/day for three modelled earners (chore points × 1.0 EP share, plus check-in 8 EP, plus their streak band):

| Earner | Profile | EP/day | Baby | Teen | Adult | Elite | Mega |
|---|---|---|---|---|---|---|---|
| **Light** | Tristan, focus mode, 2–3 chores | ~39 | day 1 | day 22 | day 68 | day 167 | day 359 |
| **Median** | Isabella, 4–5 chores + a bundle | ~59 | day 1 | day 14 | day 45 | day 110 | day 237 |
| **Heavy** | Jackson, grinding the board | ~106 | day 1 | day 8 | day 25 | day 61 | day 132 |

Design intent: **first evolution inside 24 hours** (the hook), Teen inside two weeks (before novelty decays), Adult around six weeks, Elite ~4 months, Mega ~8 months. A light earner reaching Mega in a year is correct — Mega is the flex, not the finish line.

### 2.3 Mega prestige

Past 14,000 EP, Mega ranks M1→M5 at **+4,000 EP each** (18k, 22k, 26k, 30k, 34k). Each rank: a Mega aura tier + one exclusive cosmetic + a nameplate star. Cosmetic only, no stat gain — the ladder must not turn into a power ladder or the five kids diverge permanently.

### 2.4 What each stage does *not* change

Stage never changes: hunger rate, happiness rate, skeleton threshold, draw odds, claim limits, or store access. Stage gates **powers and cosmetics only.** Otherwise a 15-year-old's head start becomes an advantage in shared household systems (bundles, bounties), which is exactly the resentment the roster was designed to prevent.

---

## 3. EP accrual

### 3.1 Sources

| Source | EP | Notes |
|---|---|---|
| Approved chore | `points_base` (+ `deep_clean_bonus` if verified) × 1.0 | Held at 0 until approval — matches the SC ledger |
| Daily check-in | 8 | One per household day; the same event that feeds the pet |
| Room bundle completion | `bundle_bonus_points` × 0.5 EP | Bundles pay more SC than EP by design — bundles are the "big" gesture |
| Secret code found | admin-set (default 50) | Instant, no review |
| Skeleton revive | 5 | Welcome back, not a reward to farm |
| Streak milestone (7/30/60/120) | 25 / 100 / 250 / 500 | One-time per milestone per streak run |

EP is credited **only on the approval transaction**, in the same DB transaction as the SC credit, from one append-only ledger. `GACHA` reads EP but never writes it.

### 3.2 Streak multiplier

One streak (`streak_days`), fed by the daily check-in. Bands rather than a continuous curve so a kid can see the next rung.

| Streak days | Multiplier | Label shown |
|---|---|---|
| 0–2 | 1.00 | — |
| 3–6 | 1.05 | 🔥 Warming up |
| 7–13 | 1.10 | 🔥 On a roll |
| 14–29 | 1.15 | 🔥🔥 Consistent |
| 30–59 | 1.20 | 🔥🔥 Locked in |
| 60–119 | 1.25 | 🔥🔥🔥 Unstoppable |
| 120+ | 1.30 | 🔥🔥🔥 Legend |

Applies to EP **and** SC from chore approvals. Does not apply to secret codes, revive bonuses, or bundle bonuses (those are already the "bonus" moment).

**Recovery, not punishment** (SPEC §13.5): a missed day burns a **freeze token** if one is held (earned every 7 streak days, max 2 banked), otherwise the streak resets to 0 but the **multiplier drops one band, not to 1.00**, with a floor of 1.00 decaying back over 7 days. A kid who loses a 90-day streak sees 1.30 → 1.25 and a "repair" button, not a cliff. `Cat`, `Penguin`, `Sloth` and `Axolotl` all interact here — that's deliberate, streak protection is the most-wanted perk class.

### 3.3 Order of operations

```
raw_ep   = base_points + deep_clean_bonus
powered  = raw_ep * (1 + min(power_bonus, 0.50))          # cap combined perks at +50%
streaked = powered * streak_mult                           # 1.00 - 1.30
awarded  = round_half_up(streaked)                         # single rounding, at the end
```

One rounding step, at award time, on integers. Never round intermediate values — drift across 300 awards is visible on a progress bar.

### 3.4 Anti-farm guards

- Bundles only count once per `(user, room, household_day)`.
- `Feeding Frenzy` / `Pack Leader` / `Morning` style perks fire at most once per household day.
- Perk charge counters reset on the **household-day boundary in the family timezone** (SPEC §4.10), not UTC and not on a rolling 24h window — otherwise the reset time drifts and kids notice.

---

## 4. Hunger & happiness

Two state variables, both integers stored in **tenths** (0–1000) to avoid float drift:

| Var | Symbol | Range | Meaning |
|---|---|---|---|
| Satiety | `S` | 0–100 | "fed" |
| Happiness | `H` | 0–100 | "loved" |

### 4.1 Decay constants (the whole model)

```
rS = 100 / 48       = 2.08333  points/hour   # full -> empty in 48h
rH = 100 / 72       = 1.38889  points/hour   # full -> empty in 72h, if never hungry

hunger_factor(S)    = clamp((40 - S) / 40, 0, 1)
dH/dt               = rH * (1 + 0.5 * hunger_factor(S))
```

The coupling is the whole trick: **a starving pet gets sad faster.** It makes feeding feel causal rather than like two unrelated bars, and it produces the exact timeline below.

### 4.2 Verified decay timeline (S=H=100 at t=0, no care)

| Hours | Satiety | Happiness | Pet looks |
|---|---|---|---|
| 0 | 100.00 | 100.00 | 😊 content |
| 12 | 75.00 | 83.33 | 😊 content |
| 24 | 50.00 | 66.67 | 😐 peckish |
| 28.8 | 40.00 | 60.00 | 😐 peckish (hunger coupling kicks in) |
| 36 | 25.00 | 49.06 | 😟 hungry |
| **48.0** | **0.00** | 26.67 | 😟 hungry, bowl empty |
| **60.8** | 0.00 | **0.00** | 😢 miserable |
| 96.0 | 0.00 | 0.00 | 💀 **skeleton** |

Two numbers matter for push notifications: **"your pet is hungry" at ~30h** (S crosses 40), and **"your pet is sad" at ~61h**. The 35-hour gap between "sad" and "skeleton" is the entire grace window — long enough that one nudge recovers it, short enough that ignoring it is a choice.

Verified two ways: the closed form in §4.3 and a 1-minute-step simulation agree to within **0.03 points** at every sample above.

### 4.3 Lazy projection (the implementation)

Never run a background job. On read, project from `last_projected_at` to `now`:

```ts
function project(S0: number, H0: number, hours: number) {
  const rS = 100 / 48, rH = 100 / 72;
  const h1 = S0 > 40 ? (S0 - 40) / rS : 0;   // hours until hunger coupling starts
  const h2 = S0 / rS;                        // hours until satiety hits 0
  let dH = rH * Math.min(hours, h1);         // phase 1: not hungry yet

  if (hours > h1) {                          // phase 2: coupling ramps 0 -> 0.5
    const b = Math.min(hours, h2);
    dH += rH * ((b - h1) + (1 / 80) * ((40 - S0) * (b - h1) + (rS * (b * b - h1 * h1)) / 2));
  }
  if (hours > h2) dH += 1.5 * rH * (hours - h2);   // phase 3: starving, max sadness rate

  return { S: clamp(S0 - rS * hours, 0, 100), H: clamp(H0 - dH, 0, 100) };
}
```

This exact function is the unit-test oracle. In production, prefer the event-stepped version below because it also handles feeds landing mid-gap:

```ts
function projectWithEvents(state, events, nowTs) {
  let cursor = state.lastProjectedAt;
  for (const e of events.filter(e => e.ts > cursor).sort(byTs)) {
    state = applyDecay(state, hoursBetween(cursor, e.ts));   // same math, <=96h
    state = applyCare(state, e);                             // S/H deltas
    cursor = e.ts;
  }
  state = applyDecay(state, hoursBetween(cursor, nowTs));
  state.skeleton = neglectHours(state, nowTs) >= CFG.skeletonAfterHours;
  state.lastProjectedAt = nowTs;
  return state;
}
```

**Bounded work:** decay stops mattering after 96h because S and H are floored and the pet is already a skeleton. So `applyDecay` clamps `hours` to 96 and everything is O(events since last read), not O(wall-clock age). A phone offline for six months projects in microseconds.

### 4.4 Floors and caps

| Rule | Value | Why |
|---|---|---|
| `S` floor while not skeleton | 0 | empty bowl is a state, not a death |
| `H` floor while not skeleton | 0 | — |
| `S` floor while skeleton | 20 | a skeleton shouldn't also read "starving"; one problem at a time |
| `H` floor while skeleton | 12 | ditto |
| Tap-to-pet happiness | max **+10 H/day** | prevents tap-spam from trivialising the meter |
| Single feed cap | `S` ≤ 100 | no overfeeding bank |
| Decay pauses while pet is `Egg` | yes | a day-one kid must not meet a starving pet before they've learned the loop |

Pause conditions: app-wide `pauseDecay` admin flag (vacation mode), and per-pet pause while a household member is hospitalised/away — Joseph flips it, no code.

### 4.5 State bands → pose

`mood = worst(band(S), band(H))` — one of six poses per SPEC §6 (idle, happy, hungry, celebrating, sad, skeleton).

| Band | Satiety | Happiness |
|---|---|---|
| 3 | 70–100 Content | 70–100 Happy |
| 2 | 40–69 Peckish | 40–69 Okay |
| 1 | 15–39 Hungry | 15–39 Glum |
| 0 | 0–14 Starving | 0–14 Miserable |

Pose is `min` of the two bands so one neglected meter can't be hidden by a full one.

### 4.6 Care actions

| Action | Cost | ΔS | ΔH | Limit | Notes |
|---|---|---|---|---|---|
| Tap to pet | free | 0 | +2 | 10 H/day | hearts animation, sound |
| **Daily check-in** | free | +10 | +12 | 1/household day | also streak + 8 EP — the single most important button |
| Free daily snack | free | +35 | +5 | 1/day | BUILD-PLAN M6 requirement |
| Snack | 12 SC | +35 | +5 | — | |
| Meal | 30 SC | +60 | +10 | — | |
| Feast | 75 SC | +100 | +20 | — | best SC→H rate, the "treat" |
| Play | 10 SC | 0 | +15 | 3/day | triggers a 3s play animation |
| Pet-to-pet visit | free | 0 | +8 both | 1/pair/day | needs both pets at Adult |

Feeding is the SC sink that keeps the store honest: a kid who spends everything on hats has a hungry pet, and the fix costs ~30 SC, not a purchase.

### 4.7 Feed animation

`eat` keyframes: pet leans toward the bowl (`rotate(-6deg)` on the head group), three chomp cycles at 180ms, satiety bar fills with a spring, +2 bounce. Total 900ms, always skippable (§6.6 of the gacha doc applies app-wide).

---

## 5. Neglect & Skeleton Mode

### 5.1 Trigger

```ts
const choreIdle  = now - lastChoreApprovedAt;   // any approved chore by this user
const careIdle   = now - lastCareEventAt;       // tap, check-in, feed, play
skeleton = choreIdle >= T && careIdle >= T;     // BOTH, per SPEC §6
```

**`T = 96 hours` by default.** Note the spec conflict: §6 says "≥3 consecutive days / 72h", §15 pins "skeleton keyed to chore inactivity, **N=4**". The adjudicated value wins → 96h, exposed as `CFG.skeletonAfterHours` so 72 is a one-line change.

Why 96 and not 72: a weekend at a grandparent's is 60 hours. At 72h a kid comes home Sunday night to a skeleton and feels punished for having a life. At 96h the first weekday evening is the trigger — which is exactly when nobody did chores. **The threshold should fire on ordinary neglect, never on ordinary childhood.**

`BOTH` conditions matter: a kid who does chores but never opens the pet screen is busy, not neglectful; a kid who pets the pet daily but dodged chores for four days is dodging. The second case is the one this mode exists for, and it still fires.

### 5.2 What skeleton mode does

| Effect | Value |
|---|---|
| Body | bone layer swap (§5.3) — hat/glasses/outfit **stay on** |
| Idle animation | slow 2.6s sway + occasional rattle, replaced by a fast 0.8s rattle every 9s |
| Power | **dormant** (greyed in the pet sheet, "💀 bones can't concentrate") — except `Skele-T-Rex`, whose whole perk is ignoring this |
| Happiness floor | 12, satiety floor 20 |
| Chat persona | goofy bone jokes, still an AI, still task-scoped |
| EP / SC earning | **completely unaffected** |
| Streak | **unaffected** |
| Speech bubble | one of the lines in §5.5, rotated, max 1 per session |

The economy does not touch the skeleton. A kid in a rough week still earns normally — the pet just looks like a goofy idiot about it. That is the Yu-kai Chou "suffers but recovers" sweet spot SPEC §13.6 cites, and it is the difference between a nudge and a guilt trip.

### 5.3 The bone layer

**Recolor alone is not skeleton mode.** This was verified the hard way while building the rig proof: replacing body fills with bone-white produced something that read as a *white animal*, not a skeleton. A real bone layer needs discrete skeletal shapes on a transparent body:

| Layer | Contents | Anchor source |
|---|---|---|
| `body_bone` | skull (with eye sockets), jaw, cervical spine, 4–5 rib pairs, sternum, pelvis, 2× limb bones, tail vertebrae | **must reuse the live body's `head` + `torso` anchors** |
| `body_fill` | omitted entirely (`fill:none`) — no silhouette | — |
| `eyes` | X-eyes, stroke `#1B1D27`, 3px, round caps | `eyes` anchor |

Palette: bone `#EFE7D4`, shadow bone `#C9BFA6`, outline `#8D8577` (never pure white — pure white reads as fur). Bone stroke width 6 at 200-unit canvas, tapering to 4 at the extremities.

**Hard requirement:** the skull must occupy the same bounding circle as the live head. Verified failure mode — when the bone pass dropped the head shape, the hat anchor pointed at empty space and the hat floated above the skull. The rig's head anchor is independent of what is drawn there, so this is an *art* contract, not a code contract, and it belongs in the artist checklist (`OUTFIT-LAYER-SYSTEM.md` §12).

### 5.4 Funny wobble (CSS)

```css
/* closed-body sway: hips fixed, head counter-rotates for the "dumb bones" read */
@keyframes skele-sway {
  0%,100% { transform: rotate(-2.5deg) translateY(0); }
  35%     { transform: rotate(2.5deg)  translateY(-1.5px); }
  70%     { transform: rotate(-1deg)   translateY(0.5px); }
}
@keyframes skele-rattle {
  0%,100% { transform: translateX(0)    rotate(0); }
  20%     { transform: translateX(-2px) rotate(-4deg); }
  40%     { transform: translateX(2px)  rotate(4deg); }
  60%     { transform: translateX(-1px) rotate(-2deg); }
  80%     { transform: translateX(1px)  rotate(2deg); }
}
.pet.skeleton .pet-root { animation: skele-sway 2.6s ease-in-out infinite; transform-origin: 50% 92%; }
.pet.skeleton .pet-head { animation: skele-rattle 0.8s ease-in-out 9s infinite; transform-origin: 50% 85%; }

@media (prefers-reduced-motion: reduce) {
  .pet.skeleton .pet-root, .pet.skeleton .pet-head { animation: none; }
  .pet.skeleton .bone { opacity: .9; } /* static state still legible */
}
```

Transform origin at 92% height = the feet, so it sways like a standing skeleton rather than spinning around its middle. 2.6s period is deliberately slower than the 1.8s happy idle — "sluggish" reads as sad without any text.

### 5.5 Copy (kid-safe, funny, never guilt-tripping)

Rotate, max one per session, never in a push between 8pm–8am (SPEC quiet hours):

- "You forgot about me! I need more attention! 💀🦴"
- "I'm not dead, I'm *economising*. 🦴"
- "My bones are bored. Got a chore? 👀"
- "I rattled at the door but nobody heard me. 🚪💀"
- "This is my skeleton era. Very aesthetic. ✨🦴"
- "Feed me and I promise to grow skin again. 🤝"

Banned: anything about the kid being lazy, anything about loss, anything referencing streaks ending, "disappointed".

### 5.6 Revive

Any one of: an approved chore, a check-in, a feed, a tap (hold 800ms so it isn't accidental), or a `Phoenix` proc.

Sequence (1120ms total, skippable):
1. **0–120ms** — screen flash `#FFF8D6` at 40% opacity, one frame.
2. **120–520ms** — lightning bolt SVG draws downward (`stroke-dasharray` 0→full), bone layer cross-fades to live body at 60% through.
3. **520–900ms** — squash to `scaleY(.86)` then spring overshoot to `1.06` then settle. Confetti burst, 24 particles.
4. **900–1120ms** — "+5 EP · WELCOME BACK" toast, satiety/happiness snap to `max(current, 45)`.

Post-revive buff: **"Clingy" for 24h** — +10% happiness gain from all care actions, plus a heart trail on idle. It rewards the return without paying for it.

Revive is free and always available. There is no revive cost, no timer, no "wait 4 hours". SPEC §13.6 is explicit: never a death spiral.

### 5.7 What skeleton mode is not

- Not a punishment: no EP/SC loss, no streak loss, no item loss, no stage regression.
- Not scary: no red, no blood, no shadows, no sound of bones cracking. X eyes + rattle only.
- Not permanent: any single interaction ends it.
- Not a wall: the pet still chats, still animates, still counts for the home-screen parade.

---

## 6. Persistence

### 6.1 Reference schema (SQLite, per SPEC §8 Bun + SQLite stack)

> **Read §6.4 first.** `design/SCHEMA.sql` owns the real tables. The DDL below is the *shape* this system needs, written standalone so the rules are legible; §6.4 maps it onto the canonical names and lists the exact deltas. Where they differ, `SCHEMA.sql` wins.

```sql
CREATE TABLE pet (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL,
  species           TEXT NOT NULL,              -- roster key, e.g. 'capybara'
  nickname          TEXT,
  rarity            TEXT NOT NULL,              -- 'W' | 'B' | 'G' | 'P'
  lifetime_ep       INTEGER NOT NULL DEFAULT 0, -- meter, never decremented
  is_active         INTEGER NOT NULL DEFAULT 1,
  satiety_x10       INTEGER NOT NULL DEFAULT 1000,
  happiness_x10     INTEGER NOT NULL DEFAULT 1000,
  last_projected_at INTEGER NOT NULL,           -- unix seconds, SERVER time
  last_care_at      INTEGER NOT NULL,
  last_chore_at     INTEGER NOT NULL,           -- last APPROVED chore, any user
  skeleton          INTEGER NOT NULL DEFAULT 0,
  revived_at        INTEGER,
  clingy_until      INTEGER,
  created_at        INTEGER NOT NULL
);

CREATE TABLE pet_event (            -- append-only; the source of truth for care
  id         TEXT PRIMARY KEY,
  pet_id     TEXT NOT NULL,
  kind       TEXT NOT NULL,         -- tap|checkin|snack|meal|feast|play|visit|revive|hatch|stage
  delta_s_x10 INTEGER NOT NULL DEFAULT 0,
  delta_h_x10 INTEGER NOT NULL DEFAULT 0,
  at         INTEGER NOT NULL,      -- server seconds
  client_at  INTEGER,               -- for offline replay forensics
  idem_key   TEXT UNIQUE            -- offline replay dedupe (SPEC §4.9)
);
CREATE INDEX idx_pet_event_pet_at ON pet_event(pet_id, at);
```

`lifetime_ep` is a cached projection of the points ledger (SPEC §15 blue #4: one ledger, EP/SC as derived counters). A nightly job recomputes it from the ledger and logs a warning on any mismatch > 0 — the ledger is the truth, the column is for cheap reads.

### 6.2 Clock rules

- All timestamps written by the server. `client_at` is stored for forensics only and **never** used in decay math.
- Request with `If-Modified-Since`-style `state.version`; the client renders optimistically but the server response wins.
- Clock-skew guard: if `now < last_projected_at`, do not project backwards; set `last_projected_at = now` and log. (Happens after a VPS clock jump; projecting backwards would *increase* satiety for free.)
- Family timezone from `config` (SPEC §4.10) decides "household day" for daily caps and check-in resets. Decay itself is elapsed-seconds and timezone-independent.

### 6.3 Offline behaviour

- Care actions made offline are queued in Dexie with `idem_key = sha256(petId|kind|localDay)` and replayed on reconnect. A replayed tap is idempotent — a kid who taps 40 times offline doesn't get 40 pets.
- **Cards cannot be drawn offline.** The draw button shows "🔌 Connect to open a pack" rather than a disabled grey box (see `GACHA-AND-REWARDS.md` §11.2). Server-side RNG is the whole fairness story.
- The pet's *appearance* renders fully offline because stage, palette and equipped cosmetics are all local. Only the meters may be stale by the length of the offline gap, and they self-correct on the next sync.

### 6.4 Integration with the canonical `SCHEMA.sql`

`design/SCHEMA.sql` already defines `pets`, `pet_evolutions`, `pet_care_events` and `species`. **Those are authoritative — this doc does not introduce parallel tables.** What follows is the exact delta needed, so the build has one schema, not two.

**Adopt as-is (already correct for this design):** `pets.owner_id`, `species_id`, `growth_ep`, `is_skeleton`, `last_care_at`, `last_chore_at`, `is_active`, `adult_at`; `pet_evolutions` audit trail; `pet_care_events` (`pet`/`feed`/`play`/`snack`/`revive`/`evolve`/`visit`).

**Required deltas:**

| # | Table | Change | Why |
|---|---|---|---|
| D1 | `pets` | `ADD satiety INTEGER NOT NULL DEFAULT 100`, `ADD happiness INTEGER NOT NULL DEFAULT 100`, `ADD last_projected_at TEXT`, `ADD clingy_until TEXT` | Canonical has a single `hunger`; this design needs the coupled pair (§4.1) and a projection cursor (§4.3) |
| D2 | `pets` | keep `hunger` as **deprecated derived** = `100 − satiety` | Don't break any UI already reading it |
| D3 | `pets.stage` CHECK | add `'egg'`, `'mega'` | six-stage ladder §2.1 |
| D4 | `pet_evolutions` from/to CHECK | add `'egg'`, `'mega'` | same |
| D5 | `species` | `ADD body_class TEXT CHECK (body_class IN ('blob','biped','quad'))`, `ADD perk_kind TEXT`, `ADD perk_value REAL`, `ADD perk_charges INTEGER`, `ADD stage_egg_ep INTEGER DEFAULT 0`, `ADD stage_mega_ep INTEGER DEFAULT 14000` | roster needs a rig key (§1, outfit doc §3) and machine-readable perks |
| D6 | `species` seeds | **replace** the `stage_*_ep` defaults (100/300/800) with §2.1 (40/850/2,650/6,500/14,000) | the prototype defaults put a kid at Teen on **day 2**; that is a novelty-burn number, not a hook |

**SQLite can't `ALTER` a CHECK constraint.** The project is PRE-BUILD, so the correct move is to **edit `SCHEMA.sql` in place** before the first migration runs — no data exists to preserve. If M1 has already shipped, use the 12-step table rebuild (`PRAGMA foreign_keys=off` → new table → copy → drop → rename → recreate indexes). Note this in the M6 ticket rather than silently diverging.

`species` seeding note: `family` already distinguishes `squishy`/`brainrot`/`funny_ugly`/`dino`/`draw_pool`/`mythic`, which is *orthogonal* to rarity. `family` is the art lineage (which artist, which style), `rarity` is the economy. Don't conflate them in the UI — a kid browses by rarity and identifies by family.

### 6.5 Migration of the spec's P1 scope

P1 (BUILD-PLAN M6) doesn't need stages past Teen or skeleton mode. Ship:

```
P1:  Sat/Hap + tap + check-in + free snack + Baby→Teen + hungry pose
P2:  skeleton + revive + full stage ladder + powers
P3:  Adult multi-pet + Elite/Mega + pet houses + visits
```

The schema above is P1-final so P2/P3 are pure code, no migration.

---

## 7. Tuning knobs (admin-editable, seeded from this doc)

| Key | Default | Range | Effect |
|---|---|---|---|
| `ep.hatch` / `.teen` / `.adult` / `.elite` / `.mega` | 40 / 850 / 2650 / 6500 / 14000 | — | stage thresholds |
| `ep.megaRankStep` | 4000 | 1000–20000 | Mega prestige spacing |
| `decay.satietyHours` | 48 | 12–168 | full→empty |
| `decay.happinessHours` | 72 | 12–240 | full→empty |
| `decay.hungerCoupling` | 0.5 | 0–1.5 | how much hunger accelerates sadness |
| `skeleton.afterHours` | 96 | 48–336 | neglect threshold |
| `skeleton.requireBoth` | true | bool | both chore+care idle vs either |
| `streak.maxMultiplier` | 1.30 | 1.0–2.0 | ceiling |
| `power.bonusCap` | 0.50 | 0–1.0 | combined perk cap |
| `care.tapHappinessPerDay` | 10 | 0–50 | tap-spam guard |
| `pet.swapPerDay` | 1 | 0–5 | multi-pet rotation guard |
| `decay.inactivePetRate` | 0.40 | 0–1 | resting pets decay slower |

Every knob is read through one `CFG` accessor with the DB value cached for 60s. No magic numbers in components.

---

## 8. Test vectors

Copy-paste for the test suite. All verified against the reference implementation.

**Decay** (`S0=100, H0=100, no events`, ±0.05 tolerance):

| hours | S | H |
|---|---|---|
| 6 | 87.50 | 91.67 |
| 12 | 75.00 | 83.33 |
| 24 | 50.00 | 66.67 |
| 28.8 | 40.00 | 60.00 |
| 36 | 25.00 | 49.06 |
| 48 | 0.00 | 26.67 |
| 60.8 | 0.00 | 0.00 |
| 96 | 0.00 | 0.00 (skeleton) |

**Stage derivation:** `849 → Baby`, `850 → Teen`; `2649 → Teen`, `2650 → Adult`; boundaries are inclusive of the lower bound.

**Skeleton:** `last_care=now-95h, last_chore=now-100h → false`; `=-96h/-96h → true`; `=-200h/-1h → false` (chores done, so not neglected, even though nobody pet it).

**Streak:** `streak=29 → 1.15`; `=30 → 1.20`; missed day with token → streak preserved, token−1; missed day without token → `streak=0`, multiplier drops one band.

**Award rounding:** `raw=13, power=+0.10, streak=1.05` → `13 × 1.10 × 1.05 = 15.015` → **15** (single round-half-up at the end).

**Floors:** skeleton pet fed a feast → `S = min(100, 20+100) = 100`, `H = min(100, 12+20) = 32`.

---

## 9. Acceptance criteria

- [ ] A new user hatches at 40 EP within one session, with the crack animation playing at 30.
- [ ] Stage never decreases, even if the ledger is recomputed.
- [ ] A pet untouched for 96h renders as a skeleton; one untouched for 95h does not.
- [ ] Skeleton mode changes zero currency values — assert EP/SC/streak before and after equal.
- [ ] Any single care action revives within 1200ms, and the revive is idempotent on offline replay.
- [ ] Decay after 6 months offline computes in <5ms and matches the 96h state exactly.
- [ ] Powers never stack: equipping a second pet is impossible while one is `active`.
- [ ] Skeleton bone layer keeps `head` and `torso` anchors valid — hats and glasses still fit (rig test).
- [ ] `prefers-reduced-motion` disables sway/rattle but the skeleton state stays legible.
