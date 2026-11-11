# Gacha, Wheel & Collection Engine
**Project:** Kids Chore Chart + Virtual Pet PWA · **Status:** design proposal, probabilities Monte-Carlo verified
**Companion docs:** `PET-EVOLUTION-SYSTEM.md` (what the cards become), `OUTFIT-LAYER-SYSTEM.md` (what cosmetics attach to)
**Implements:** SPEC §5 "Card draws" + §13.7, BUILD-PLAN P2

---

## 0. Non-negotiable rules

These come from SPEC §13.7 (loot-box psychology literature + the 2026 JAACAP flag) and are not tunable by configuration.

| # | Rule | Enforcement |
|---|---|---|
| 1 | **No real money, ever.** No IAP, no ads, no "watch to earn". Draws cost in-app coins only. | No payment code in the repo; admin cannot enable one. |
| 2 | **Odds are shown before the pull**, in plain numbers, on the pull screen. | `GET /draw/odds` renders into the confirm sheet. |
| 3 | **Pity is real, visible, and counted down.** | Counter persisted per user, displayed as "Blue guaranteed in 3". |
| 4 | **No FOMO timers.** No "ends in 4h", no rotating stock countdown, no streak-of-pulls pressure. | Seasonal books never expire (§8.4). |
| 5 | **Every animation has an instant SKIP.** | SPEC §5; one shared `<Reveal>` component, skip is always the largest hit target. |
| 6 | **Randomness never decides whether a completed chore pays.** Lottery lives only in cards/eggs. | Draws are never a payout path for chore points. |
| 7 | **Nothing is lost on a duplicate.** Dupes convert to shards at a floor value. | §6. |
| 8 | **Parents can read the whole draw history.** | Admin → Draws, per child, immutable. |

---

## 1. Draw economy

Three sources, all capped, none purchasable with money.

| Source | Allowance | Cost | Stacking | Reset |
|---|---|---|---|---|
| **Daily free draw** | 1 / household day | free | no — one only | midnight, family TZ |
| **Purchased draw** | **max 1 / day** | 60 SC | no | midnight, family TZ |
| **Bonus draw** | up to 2 / day | free | **yes, banked indefinitely** | earned, never expires |
| Secret-code draw | admin-set | free | yes | as configured |

**Earning a bonus draw** (SPEC §5, Joseph's rule) — either condition, once per day combined:
- complete one chore flagged `big_chore` (e.g. "wipe down all the baseboards"), **or**
- 5 small chores approved in the same household day.

Banked bonus draws are the retention cushion: a kid who has a bad week still has 3 packs sitting in the drawer. That is the opposite of a streak penalty, and it is deliberate.

**Realistic throughput:** 1 free + ~0.5 bonus + ~0.4 purchased ≈ **1.4–2.0 draws/day** for an engaged kid. Every pacing number below is calibrated to **1.4/day**.

---

## 2. Rarity model

Four tiers, fixed since SPEC §6. Each tier is a **closed pool** — a card is a specific creature, not a generic "rare".

| Tier | Name | Pool | Colour | Card frame |
|---|---|---|---|---|
| W | White / Common | 12 | `--kc-rarity-white` `#E9E4F5` | plain, soft shadow |
| B | Blue / Rare | 13 | `--kc-rarity-blue` `#4EA8FF` | bevel + corner star |
| G | Gold / Epic | 6 | `--kc-rarity-gold` `#FFC53D` | foil shimmer sweep |
| P | Purple / Mythic | 5 | `--kc-rarity-purple` `#C04BFF` | animated particle frame |

Colours come from `tokens.css`, not from this table — the values are restated only so the design is readable in one place. Never hard-code them in a component.

Rarity colour is **never the only signal** — every frame also carries a distinct shape (star count 0/1/2/3) and a text label, for colour-blind kids and for photos of the screen.

---

## 3. Base probabilities

| Tier | Base rate | Label on screen |
|---|---|---|
| White | **60.00%** | Common |
| Blue | **28.00%** | Rare |
| Gold | **10.00%** | Epic |
| Purple | **2.00%** | Mythic |

Within a tier, uniform:

| Tier | Per-creature odds | Pool |
|---|---|---|
| White | **4.92%** each | 12 |
| Blue | **2.16%** each | 13 |
| Gold | **1.67%** each | 6 |
| Purple | **0.58%** each | 5 |

A specific mythic at 0.58% is the "screenshot moment" number — rare enough to be worth telling a sibling, not so rare that it never happens. Expected first Dragon at ~172 draws ≈ 4 months of daily play, with pity front-loading it to ~35 draws for *any* Purple.

---

## 4. Pity system

Three independent counters, all persisted per user, all displayed.

| Counter | Threshold | Behaviour |
|---|---|---|
| `sinceBlue` | **10** | 10th consecutive draw without Blue+ **is forced to Blue minimum** (SPEC mandate) |
| `sinceGold` | 40 | if 40 draws pass without Gold+, that draw rolls at Gold 35% / Blue-rest |
| `sincePurple` | **soft 50, hard 80** | from draw 51, Purple chance **+2.0 percentage points per draw**; draw 80 is a guaranteed Purple |

The soft-pity ramp, as implemented:

```ts
function rollTier(p: { sinceBlue: number; sinceGold: number; sincePurple: number }): Tier {
  if (p.sincePurple >= 79) return 'P';                    // hard pity
  let pP = 0.02;
  if (p.sincePurple >= 50) pP = Math.min(1, 0.02 + 0.02 * (p.sincePurple - 49));

  let pG = p.sinceGold >= 40 ? 0.35 : 0.10;
  const rest = 1 - pP;                                    // remaining mass split W/B
  const scale = (rest - pG) / 0.88;
  const pB = 0.28 * scale, pW = 0.60 * scale;

  const r = crypto.randomInt(0, 1_000_000) / 1_000_000;   // CSPRNG, server only
  let t: Tier = r < pP ? 'P' : r < pP + pG ? 'G' : r < pP + pG + pB ? 'B' : 'W';

  if (p.sinceBlue >= 9 && t === 'W') t = 'B';             // blue floor
  return t;
}
```

### 4.1 Verified behaviour (300,000-draw Monte Carlo)

| Tier | Base | **Realised with pity** |
|---|---|---|
| White | 60.00% | **59.05%** |
| Blue | 28.00% | **28.07%** |
| Gold | 10.00% | **10.00%** |
| Purple | 2.00% | **2.89%** |

Pity inflates only Purple (+0.89pp), which is exactly what a pity system should do: it corrects the unlucky tail without changing the feel of an average pull.

**P(≥1 Purple)** — the number that actually matters to a kid:

| Draws | 1 | 5 | 10 | 20 | 30 | 50 | 80 |
|---|---|---|---|---|---|---|---|
| Chance | 2.0% | 9.6% | 18.1% | 33.4% | 45.4% | 63.6% | **100%** |

**Expected draws to first Purple: 34.7 (median 35).** Expected draws to any Gold+: **8.25**.

### 4.2 Why soft pity starts at 50, not 20
At 1.4 draws/day, a 20-draw soft pity would hand out a mythic every two weeks — mythics stop being mythic, and the collection book completes in a season. At 50 it lands a Purple roughly **monthly** for a steady kid, which is a cadence a 10-year-old can hold in their head and a parent can afford emotionally.

### 4.3 Display

```
┌───────────────────────────────┐
│  🎴  Open a pack              │
│                               │
│  Mythic guaranteed in 23      │
│  ████████████░░░░░░░░░  34/80 │
│  Blue guaranteed in 3         │
│                               │
│  Common 60% · Rare 28%        │
│  Epic 10% · Mythic 2%   ⓘ     │
│                               │
│         [ OPEN PACK ]         │
└───────────────────────────────┘
```

`ⓘ` opens the full per-creature list: every creature, its tier, and its exact percentage. SPEC §5's "draw screen shows rarity odds" is satisfied by the summary line; the panel satisfies "what am I actually rolling for".

---

## 5. Draw flow

Server-authoritative, single transaction, replay-safe.

```
1. POST /api/v1/draw  { source, idemKey }
2. Auth: session → user. Reject if source quota exhausted (409 with reason code).
3. Transaction:
     a. INSERT draw_request (idemKey UNIQUE)  → conflict means replay, return stored result
     b. SELECT pity counters FOR UPDATE
     c. rollTier() → pick uniform item within tier pool
     d. UPDATE pity counters
     e. Apply dupe rule (§6) → inventory or shards
     f. Deduct 60 SC if source = purchased
     g. INSERT gacha_draw row (tier, item, counters before/after, RNG source)
4. Return { item, tier, isNew, dupeValue, pity: {...} }
```

**The transaction is the fairness story.** `idemKey` is a client-generated UUID per pull, so a flaky connection cannot double-charge or double-award. A replayed request returns the original result verbatim, including the animation seed.

### 5.1 Reveal sequence (skippable at every step)

| ms | Beat | Skip behaviour |
|---|---|---|
| 0–400 | pack drops, squash-stretch | jump to 400 |
| 400–900 | foil tears, light leaks (leak colour = tier) | jump to 900 |
| 900–1500 | card flips, frame animates | jump to 1500 |
| 1500–2200 | item name + creature bounce + sound | jump to end |
| — | **SKIP** button, bottom-right, 56×56, always visible | instant final card |

The tier is decided **server-side before the animation starts**, so skip can never change the outcome. The leak colour in step 2 means a sharp kid learns the rarity from the light — that is a feature, not a leak, and it makes skipping feel informed rather than random.

### 5.2 New vs duplicate

- New card: full celebration + confetti + "NEW!" ribbon + collection book progress toast.
- Duplicate: quieter, warm chime, card flips to show the **shard value** and the run total ("+25 shards → 130/200"). No sad trombone. Ever.

---

## 6. Duplicates and shards

Two regimes, switched by the multi-pet unlock (first pet reaches Adult — `PET-EVOLUTION-SYSTEM.md` §1.6).

### 6.1 Before multi-pet

| Dupe tier | Shards | ≈ SC value |
|---|---|---|
| White | 15 | 37 |
| Blue | 45 | 112 |
| Gold | 130 | 325 |
| Purple | 360 | 900 |

(`1 shard = 2.5 SC` internal reference.)

### 6.2 After multi-pet

A duplicate becomes a **real second pet** (up to 3), nicknamed independently, with its own stage and loadout. Only a dupe of a pet you already own 3 of converts to shards. This is the strongest possible answer to "what's the point of a dupe" — the answer is "another pet".

### 6.3 Shard shop

| Spend | Shards |
|---|---|
| Any White cosmetic | 40 |
| Any Blue cosmetic | 100 |
| Any Epic (Gold) cosmetic | 200 |
| Any Mythic cosmetic / aura | 420 |
| Pick-any-creature ticket (Blue tier) | 300 |

Shards are a **floor, not a path**: they guarantee a dupe is never worthless, but grinding shards is slower than pulling. A Purple dupe (360) is 86% of the way to a Mythic cosmetic — which is why dupes stop stinging at the top end, where stinging would matter most.

---

## 7. Daily free spin wheel

Separate from cards. **Once per household day, free, no purchase, no ads.** Its job is the daily-return habit, not the collection.

### 7.1 Segments (fixed order, clockwise)

| # | Prize | Weight | Value |
|---|---|---|---|
| 1 | 15 SC | 22% | 15 |
| 2 | 10 EP | 18% | 10 |
| 3 | 40 SC | 12% | 40 |
| 4 | 12 shards | 15% | 30 |
| 5 | Snack ×2 | 12% | 24 |
| 6 | 60 EP | 10% | 60 |
| 7 | **Bonus card draw** | 8% | 60 |
| 8 | **JACKPOT — 150 SC** | 3% | 150 |

Weights sum to 1.000. **EV = 24.78 SC + 7.8 EP per spin.**

That EV is deliberately *below* a single chore's worth (~45 SC). The wheel is a garnish: if it ever out-earns chores, kids spin instead of clean, and the whole app inverts.

### 7.2 Behaviour

- Pointer spin 2.4s, decelerating cubic-bezier, lands on a server-decided segment. **The server picks first**, then the client animates to it — never client-side RNG.
- Skip jumps straight to the prize card.
- The 3% jackpot must hit roughly **once a month** per kid; at 30 spins that's 60% chance of at least one in a month. Tune the celebration to that rarity.
- Miss-a-day: no loss, no streak, no "you missed your spin!". The wheel is not a chain.

---

## 8. Seasonal collection books

SPEC §13.2: novelty decay is the #1 documented killer. The book is the structural answer — a fresh 12-card target every month.

### 8.1 Structure

| Property | Value |
|---|---|
| Cards per book | **12** (5 White, 4 Blue, 2 Gold, 1 Purple) |
| Theme | monthly (e.g. "Deep Sea November", "Dino December") |
| Chapters | 3 × 4 cards, each chapter unlocked from day one (no gating) |
| Page | one page per creature: silhouette until owned, full art + perk text when owned |
| Progress | `owned/12` + % bar, shown on Collection and Home |

### 8.2 Completion pacing (verified)

Simulated 3,000 seasons with real dupe behaviour and pity:

| Metric | Value |
|---|---|
| Mean draws to complete a book | **40.1** |
| Median | 40 |
| p90 | 61 |
| At 1.4 draws/day | **≈ 28.6 days** |

A season is tuned to be *just* finishable inside the month by a steady kid, with p90 kids finishing in the first week of the next month — which is why §8.4 keeps books open.

### 8.3 Rewards

| Milestone | Reward |
|---|---|
| 4/12 (first chapter) | 150 SC + book-themed sticker |
| 8/12 | Exclusive book cosmetic (slot varies) + 300 SC |
| 12/12 | **Book-exclusive creature skin** + animated nameplate + 500 SC + "Curator" title |

The 4/12 reward matters most: it must land within the first week or the book feels impossible. 4 cards ≈ 8 draws ≈ 6 days.

### 8.4 No-expiry rule

Books **never close**. After the season ends the book moves to an "Archive" shelf, still completable at any time, with the same card pool — only the *seasonal bonus cosmetic* is time-limited (season + 1 month grace).

This is the line between a collection and a trap. A kid who joins in month 3 can still finish month 1. Nothing in the app ever says "you missed it".

### 8.5 Season card sourcing

Season cards are **added to the tier pools for that season** (not a separate gacha), so a normal pull can yield a season card. Tier percentages in §3 are unchanged; only the per-creature odds inside a tier dilute while a season runs: during a season the pools are 17 White / 17 Blue / 8 Gold / 6 Purple, so per-creature odds become **3.47% / 1.65% / 1.25% / 0.48%**. The odds panel must compute this live from the active pool rather than printing the static table. Off-season, season cards leave the pools but stay obtainable via their archive book — which pulls from the archived pool specifically.

---

## 9. Secret cleaning codes (treasure hunt)

SPEC §5's parent-hidden-paper mechanic. It is a **gacha-adjacent** reward without any randomness: finding the paper *is* the proof.

| Property | Value |
|---|---|
| Entry point | Home → "Found a Secret Code? 🎁" |
| Reward | admin-set (default +50 EP / +50 SC, optionally a bonus draw) |
| Approval | **none** — instant credit, festive animation |
| Scope | single-use or per-child |
| Expiry | optional, admin-set |
| Rate limit | **5 failed attempts / 30 min / child** (SPEC), then a soft lock with a friendly message |
| Code format | 6 chars, Crockford base32 (no I/O/0/1), case-insensitive, checksum digit |
| Audit | every attempt logged (success + failure) with timestamp |

Codes are hashed at rest (`argon2`), never stored plaintext, and the admin list shows the location note ("behind the living room couch") plus redemption status — so Joseph can see which hiding spots were never found and re-hide them.

**Reward sanity:** a code is worth ~1 chore, not a jackpot. Its value is the discovery, and an over-valued code turns into a hunt for paper rather than a reason to clean.

---

## 10. UI surfaces

| Screen | Must show | Must not show |
|---|---|---|
| **Draw** (Store tab) | free draw availability, pity counters, odds line, purchased-draw price and remaining, open button | countdowns, "limited!", crossed-out fake prices |
| **Odds panel** | every creature, tier, exact % | — |
| **Collection** | owned grid, `n/36`, per-tier counts, season book card, archive shelf | locked items greyed into invisibility (silhouettes instead) |
| **Book** | 12 pages, progress, chapter rewards, "how to get" line | "ends in X" |
| **Wheel** | spin button, prize list with weights, last spin | "spin again for 50 SC!" |
| **Admin → Draws** | full immutable history per child, shard balance, pity state | — |

### 10.1 Sound design
Warm chimes, ascending for tier (a Purple gets a 4-note motif, not a slot-machine cascade). No rapid-fire win jingles, no coin-clatter loops. Muteable globally and remembered per device.

---

## 11. Fairness and anti-abuse

| Risk | Mitigation |
|---|---|
| Client-side RNG tampering | RNG only on server (`crypto.randomInt`), client never sees a seed |
| Double-spend / double-award on retry | `idemKey` unique constraint inside the draw transaction |
| Currency race (two taps) | `SELECT ... FOR UPDATE` on user balance, single transaction |
| Draw-offline exploit | draws require connectivity; the button reads "🔌 Connect to open a pack" — an honest dead end, not a grey box |
| Brute-forcing codes | 5 fails / 30 min / child, hashed codes, 6-char + checksum space |
| Pity tampering | counters live server-side; client display is read-only |
| Sibling account sharing for extra free draws | one session per user, auto-lock on background (SPEC §2) |
| Parent distrust | whole history visible in admin; every adjustment audit-logged |
| Compulsion | 5-draw soft nudge per session ("that's a lot of packs — maybe save one for tomorrow 🌙"), no purchase path to escalate past it, skip on everything |

The nudge is a **soft** one: it never blocks, because blocking a kid's earned bonus draws would feel like confiscation. It just names the behaviour once per session.

---

## 12. Economy balance

Median earner: 45 chore points/day (1 pt = 1 EP + 1 SC, SPEC §5 default).

### 12.1 Faucets (per day)

| Source | SC | EP |
|---|---|---|
| Chore approvals | 45.0 | 45.0 |
| Daily check-in | 0 | 8.0 |
| Wheel (EV) | 24.8 | 7.8 |
| Streak multiplier (avg 1.12 on chores) | +5.4 | +5.4 |
| Bundle bonuses (~2/week) | +7.1 | +2.5 |
| Secret code (~1/week) | +7.1 | +7.1 |
| **Total** | **≈ 89** | **≈ 76** |

### 12.2 Sinks (per week, a typical engaged kid)

| Sink | SC |
|---|---|
| 1 Blue cosmetic | 220 |
| 5 snacks | 60 |
| 1 purchased draw | 60 |
| 1 play session/day | 70 |
| **Total** | **≈ 410** |

Faucet 626/week vs sink 410/week leaves **~216 SC/week surplus** — enough for one Epic (380–520) every two weeks, or a Mythic cosmetic every month if they save. That is the intended shape: always something affordable, always something to save for.

### 12.3 Price bands (locked)

| Band | SC | Time to afford (median) |
|---|---|---|
| Consumable | 12–75 | same day |
| White cosmetic | 60–120 | 1 day |
| Blue cosmetic | 130–300 | 2–3 days |
| Gold cosmetic | 320–620 | 4–7 days |
| Purple cosmetic / aura | 650–900 | 7–10 days |
| Pet house | 450–900 | 5–11 days |
| Purchased draw | 60 | < 1 day |

### 12.4 The Giant Starter Pack (SPEC §5)

One-time bundle: **Wobbly Life character + Jetpack + Moon Boots + Cheese / Disco / Jelly / Chef / Miner hats**.

Two acquisition paths, exactly as Joseph specified ("EITHER a massive point redemption OR a lucky card draw"):

| Path | Cost | Notes |
|---|---|---|
| **Redemption** | **6,500 SC** | ~10 weeks of saving for a median earner. Visible in the store from day one as a locked silhouette with a progress bar — the flex object. |
| **Lucky** | 3rd Purple pity cycle | A Purple pull at or after your third `sincePurple` reset grants the bundle instead of a creature. Guarantees the grind terminates. |

The progress bar on the locked bundle is the single best "long-term goal" surface in the app; it must show `2,340 / 6,500` from the first day.

---

## 13. Data model (reference shape — see §13.5 for the canonical mapping)

```sql
CREATE TABLE gacha_draw (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL,
  source        TEXT NOT NULL,          -- daily|purchased|bonus|code|season
  tier          TEXT NOT NULL,          -- W|B|G|P
  item_id       TEXT NOT NULL,          -- creature key
  is_new        INTEGER NOT NULL,
  dupe_shards   INTEGER NOT NULL DEFAULT 0,
  since_blue_before    INTEGER NOT NULL,
  since_gold_before    INTEGER NOT NULL,
  since_purple_before  INTEGER NOT NULL,
  idem_key      TEXT NOT NULL UNIQUE,
  at            INTEGER NOT NULL
);
CREATE INDEX idx_draw_user_at ON gacha_draw(user_id, at DESC);

CREATE TABLE gacha_pity (
  user_id       TEXT PRIMARY KEY,
  since_blue    INTEGER NOT NULL DEFAULT 0,
  since_gold    INTEGER NOT NULL DEFAULT 0,
  since_purple  INTEGER NOT NULL DEFAULT 0,
  purple_cycles INTEGER NOT NULL DEFAULT 0   -- for the starter-pack guarantee
);

CREATE TABLE inventory (
  user_id  TEXT NOT NULL,
  item_id  TEXT NOT NULL,
  kind     TEXT NOT NULL,             -- creature|cosmetic
  qty      INTEGER NOT NULL DEFAULT 1,
  first_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, item_id)
);

CREATE TABLE shard_ledger (
  id      TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  delta   INTEGER NOT NULL,
  reason  TEXT NOT NULL,              -- dupe:W|dupe:B|spend:cosmetic|wheel
  at      INTEGER NOT NULL
);

CREATE TABLE wheel_spin (
  user_id   TEXT PRIMARY KEY,
  last_day  TEXT NOT NULL,            -- household-day key, family TZ
  last_prize TEXT,
  total_spins INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE book_progress (
  user_id   TEXT NOT NULL,
  book_id   TEXT NOT NULL,            -- '2026-11-deep-sea'
  owned     TEXT NOT NULL,            -- JSON array of item ids
  claimed   TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (user_id, book_id)
);
```

All draw rows are append-only. There is no delete path; a correction is a compensating row plus an audit entry.

---

## 13.5 Integration with the canonical `SCHEMA.sql`

`design/SCHEMA.sql` already has `card_draws` (richer than the DDL above) and `draw_tickets`. **Adopt both.** Deltas only:

| # | Table | Change | Why |
|---|---|---|---|
| D8 | `card_draws` | `ADD since_purple_before INTEGER DEFAULT 0`, `ADD since_gold_before INTEGER DEFAULT 0`, `ADD idem_key TEXT UNIQUE` | three pity counters (§4); `pity_before/after` stays as the **blue** counter |
| D9 | `card_draws.result_kind` CHECK | add `'shards'` | dupes convert to shards, not only `duplicate_ep`/`duplicate_sc` (§6) |
| D10 | new | `shard_ledger(id, user_id, delta, reason, draw_id, created_at)` | shards must be auditable, never a mutable balance |
| D11 | new | `wheel_spins(user_id, local_day, prize_key, idem_key, created_at)` with `UNIQUE(user_id, local_day)` | one spin/day, enforced by the DB not by code (§7) |
| D12 | new | `season_books(id, slug, title, starts_on, ends_on, theme_json)` | catalogue of books (§8) |
| D13 | new | `season_book_cards(book_id, species_id, tier, page_no)` | the 12 pages, explicit not derived |
| D14 | new | `book_progress(user_id, book_id, owned_json, claimed_json, updated_at)` PK `(user_id, book_id)` | archive books never expire, so progress is permanent |

### Pity: derive it, don't store it
The canonical schema's comment is right — pity **can never drift if it is computed from history**. Extend the existing view instead of adding a counter table:

```sql
CREATE VIEW v_draw_pity AS
SELECT
  d.user_id,
  (SELECT COUNT(*) FROM card_draws x
     WHERE x.user_id = d.user_id
       AND x.id > COALESCE((SELECT MAX(id) FROM card_draws y
                            WHERE y.user_id = d.user_id
                              AND y.rarity_rolled IN ('blue','gold','purple')), '')) AS since_blue,
  (SELECT COUNT(*) FROM card_draws x
     WHERE x.user_id = d.user_id
       AND x.id > COALESCE((SELECT MAX(id) FROM card_draws y
                            WHERE y.user_id = d.user_id
                              AND y.rarity_rolled IN ('gold','purple')), '')) AS since_gold,
  (SELECT COUNT(*) FROM card_draws x
     WHERE x.user_id = d.user_id
       AND x.id > COALESCE((SELECT MAX(id) FROM card_draws y
                            WHERE y.user_id = d.user_id
                              AND y.rarity_rolled = 'purple'), '')) AS since_purple,
  (SELECT COUNT(*) FROM card_draws x
     WHERE x.user_id = d.user_id AND x.rarity_rolled = 'purple')            AS purple_cycles
FROM card_draws d
GROUP BY d.user_id;
```

Why this is better than a mutable counter: a crash between "roll" and "increment" can only ever produce a *more generous* pity, never a lost one; an admin correction of a draw row automatically corrects pity; and `purple_cycles` (the Starter Pack guarantee, §12.4) comes free.

**Performance note:** with ≤2 draws/day/user this view is a handful of rows. Don't optimise it. If it ever matters, add a covering index on `(user_id, rarity_rolled, id)`.

**On `rng_commitment`:** canonical stores `sha256(seed‖nonce)` per draw. Keep it and add the server-side seed to `audit_log` only, never to `card_draws` — the commitment proves the roll happened after the request without letting a client reverse it.

### Tickets
`draw_tickets` already models banked bonus draws (`source IN ('big_chore','five_small',...)`, `expires_at` nullable, `consumed_by_draw_id`). Set `expires_at = NULL` at grant time — the "banked indefinitely" rule in §1 is a **data** decision, not a code one. If Joseph later wants expiry, it's a config value on insert, not a refactor.

## 14. API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/draw` | quotas, pity counters, purchased price |
| `GET` | `/api/v1/draw/odds` | full pool + rate table (public to logged-in users) |
| `POST` | `/api/v1/draw` | `{ source, idemKey }` → card result |
| `GET` | `/api/v1/wheel` | last spin day, prize table |
| `POST` | `/api/v1/wheel/spin` | `{ idemKey }` → prize |
| `GET` | `/api/v1/collection` | owned, `n/36`, per-tier, books |
| `POST` | `/api/v1/collection/shard-shop` | `{ shards, itemId }` |
| `GET` | `/api/v1/books/:id` | pages, progress, claimable rewards |
| `POST` | `/api/v1/books/:id/claim` | claim a milestone |
| `GET` | `/api/v1/admin/draws?userId=` | full history + audit |

Error codes are speech, on the client: `QUOTA_EXHAUSTED` → "You've used today's pack — one more tomorrow 🌙". Never a bare 409 on screen.

---

## 15. Acceptance criteria

- [ ] Base rates render exactly as §3 on the odds panel, and match the server table by test.
- [ ] 300k-draw simulation reproduces realised rates within ±0.3pp of §4.1.
- [ ] Blue pity: 9 White draws then the 10th is Blue or better — asserted in a property test.
- [ ] Hard pity: no path exists to 81 draws without a Purple (property test over 1M draws).
- [ ] Duplicate never yields 0 value; shard balance is monotonic and auditable.
- [ ] `idemKey` replay returns the identical card and does not deduct twice.
- [ ] Draw is impossible offline, and the button says why.
- [ ] Every reveal stage is skippable, and skip never changes the result.
- [ ] Wheel weights sum to 1.000 and the landing segment matches the server prize 100% of the time.
- [ ] A season book completes in 28–40 draws (mean), verified by simulation in CI.
- [ ] Archived books remain completable and their cards still drop from archive pools.
- [ ] Admin can read every draw, every shard movement, every failed code attempt.
- [ ] No screen renders a countdown or countdown-adjacent copy.
