# Kids Chore Chart + Virtual Pet PWA — Build Spec v1
**Date:** 2026-11-11 · **Owner:** Joseph · **Status:** PRE-BUILD (research complete, pending red/blue review)

## 1. Product summary

A household chore app for 5 users where completed chores feed a virtual pet and an in-app economy.
Working name: **Wobbly Chores** (placeholder — final name TBD).

- Complete chores → earn points → level up tiers (Bronze → Diamond, monthly reset)
- Points feed two currencies: **Evolution Points** (grow the pet) and **Store Coins** (cosmetics + real-life rewards)
- Pet: layered SVG creature (8 starters + card-draw pool + mythics), 4 evolution stages, costumes, skeleton mode on neglect
- Avatar: Wobbly-Life-style ragdoll character per user, dress-up with the same cosmetics
- AI pet chat: kids can talk to their pet via Dialagram router (per-child profile)
- Offline-first PWA on iPhone; same codebase wrapped to a sideloaded Android APK

## 2. Users & roles

| User | Age | Role |
|---|---|---|
| Joseph | adult | Admin |
| Kimberly | 34 | **Co-admin from launch** (review queue shared with Joseph) + does chores |
| Tristan | 15→16 | User · AP student, artistic & loves books; gets overstimulated by task walls → needs **micro-step focus mode** (1 step at a time) |
| Jackson | 11 | User · loves YouTube & Wobbly Life → YouTube ad-free month prize, Wobbly characters |
| Isabella | 10 | User |

- Everyone can do chores and earn points, including admins.
- Individual logins (username + PIN, not email — kid-friendly), **no device binding**: one signed
  session per user on any device; session auto-locks on app background so a sibling can't ride
  another's session.
- **Admin step-up auth (red #1):** PIN alone does NOT authorize admin actions — admin mutations emit a
  push to Joseph's phone with one-tap approve/deny, and every admin mutation writes an audit log.
- Admin: add/edit chores, approve/reject claims, adjust points, manage store/prizes, view chat logs.
- Admin areas behind a parental gate (hold-to-confirm + math challenge).

## 3. Chore model

```
Chore {
  id, title, emoji/icon, room_tag, points_base,
  deep_clean_bonus,            // extra points if deep-clean tasks done
  deep_clean_tasks[],          // e.g. "vacuum under couch", "move table and vacuum beneath"
  detailed_instructions,       // full "how to do it to the fullest extent" text
  steps[],                     // ordered micro-steps: ["Clear items off table", "Wipe top with spray", "Put chairs back"]
  is_daily (bool),             // resets each day, feeds daily-chore bonus
  active (bool)
}
RoomBundle {
  room_tag, member_chores[],   // e.g. living room: vacuum(floor+cat tree), couch, dust, TV, baseboards, windows
  bundle_bonus_points,         // awarded when ALL member chores approved same day
  bundle_reward,               // achievement + sticker + cosmetic/power drop
}
```

- **Open Job Board / Bounty System (Joseph rule 2026-11-11):** Chores live on a shared household job board. Anyone can grab any open job. When high-value bounties/chores drop, a push notification alerts all devices so all kids have an equal shot at grabbing the high-point tasks.
- **Anti-Overwhelm Focus Mode (Tristan-friendly):** When viewing/claiming a chore, users can toggle "Focus Mode" (one-step-at-a-time). Instead of a wall of instructions/checklists that causes anxiety or sensory overload, the screen displays ONLY current step 1 with a calm progress bar ("Step 1 of 3: Clear the table"). Tapping done slides smoothly to Step 2.
- **Daily check-in** bonus: opening the app + tapping check-in (small points, gentle streak — Finch-style with repairs, no punishment ladder).
- **Daily chores bonus:** completing ALL daily-flagged chores in one day = bonus.

## 4. Claim & review flow (no photo proof; adult inspection)

1. Kid taps a chore → sees detailed instructions → taps **Claim**.
2. Forced checklist modal: "Did you …? Did you …? Did you …?" — must confirm each line to submit.
3. Submission → **pending review**, points HELD (not spendable).
4. Admin sees review queue → **Approve** (points land) or **Send back** (claim returns to kid with a note).
5. **Recheck penalty:** if the same claim is sent back **more than twice**, each further send-back
   deducts a portion (default 10%) of the held points. Penalty is keyed to **(user, chore, day)** in an
   append-only ledger — NOT the claim row — so cancelling and re-claiming the same chore the same day
   does NOT reset the penalty, and re-claim is blocked until the penalty is paid or admin absorbs it.
   After 3 send-backs the claim can be cancelled by admin.
6. Deep-clean checkbox on the claim (only for chores that define deep_clean_tasks) — admin verifies before approving.
7. **Checklists are chore-specific and observable (red #7):** each line names something the reviewer
   can see in one glance ("couch moved out, floor visible under it"), 1:1 with what admin spot-checks —
   no generic yes/no lines.
8. **Deep cleans are admin-scheduled specials (red #8):** Joseph enables deep-clean tasks per weekend/
   window; they're not always-available self-report checkboxes.
9. **Claim rules (red #10):** one open claim per chore per user; idempotent offline replay keys on the
   API contract; no double-pay for the same chore.
10. **Timezone (red #11):** family IANA timezone stored in the config table; ALL day/month boundaries
    (dailies, streaks, monthly reset) compute against it — never UTC.

## 5. Economy

**Two currencies (never interchangeable):**
- **Evolution Points (EP)** — feed pet growth. Fraction of chore points.
- **Store Coins (SC)** — spend in store. Fraction of chore points.
- Conversion set at launch (default: 1 chore point = 1 EP + 1 SC, tuned in phase 2).

**Tier ladder (soft monthly reset, red #5):**
Bronze → Silver → Gold → Platinum → Diamond. Tier = cumulative chore points earned THIS month.
**Soft reset on the 1st:** a user drops at most ONE tier per month (never straight to Bronze), and
real-life store access earned via Gold+ is grandfathered for one month after dropping — no motivation
cliff, no end-of-month claim stuffing. Higher tiers gate the real-life store section. Pet growth and
store coins are NEVER reset (pets persist forever). *(Joseph's call: hard monthly reset to Bronze was
the original ask — soft reset is the red-team fix; hard reset available as a config flag.)*

**Card draws (pet gacha) — Joseph rules 2026-11-11:**
- **1 card draw per day** (daily cap). Extra/purchased draws: they may spend points on a draw, max
  1 purchased draw per day on top of the daily.
- **Chore-earned bonus draws:** completing ONE marked big chore (flagged `big_chore`, e.g. "wipe down
  all the baseboards") OR five small chores in a day earns a bonus card draw (usable anytime, stacks).
- **Secret Cleaning Codes / "Treasure Hunt" Redemption (Joseph rule 2026-11-11):**
  - **Concept:** Parents write a secret code on a physical slip of paper and hide it in an area that needs deep/thorough cleaning (e.g. under couch cushions, behind the TV console, under a bed, inside a wiped cabinet).
  - **Redemption:** When the kid cleans that area thoroughly and finds the slip, they tap **"Found a Secret Code? 🎁"** in the app and type it in.
  - **Instant Reward:** Finding the physical paper IS proof of cleaning — points/coins credit immediately (no review wait) with a festive celebration, sound chime, and celebratory pet animation.
  - **Admin Setup:** Parents create codes with custom point rewards (e.g. +50 EP / +50 SC), optional location label (for parent tracking: *"Behind living room couch"*), single-use or per-child, and optional expiry.
  - **Anti-Guessing Guard:** Rate-limited to max 5 failed attempts per 30 minutes per child to prevent brute-force guessing.
- Card = **character card OR pet card** (random from the pool, rarity ladder White/Blue/Gold/Purple).
- **GIANT STARTER PACK (premium tier):** the **Wobbly Life-style character + signature accessories**
  — verified real Wobbly item names: **Jetpack, Moon Boots** (the actual in-game jump boots — there
  is no "bouncy boots"), **Cheese Hat, Disco Hat, Jelly Hat, Chef Hat, Miner Hat** — locked behind
  EITHER a massive point redemption OR a lucky card draw — the flex item kids grind for.
  "Some items have effects when worn… changing player movement through flight" (Wobbly wiki) —
  worn accessories give visible effects/powers in our app too.
- Bronze-tier earners can only spend on digital items + pet card draws.
- Duplicates convert to EP bonus or cosmetic shards — until multi-pet unlock (Adult), then they
  become real second pets.
- **Odds transparency + pity (kid-gambling research):** draw screen shows rarity odds; guaranteed
  blue-or-better within 10 draws without one (pity counter). No countdown/FOMO timers on draws.
- **Kids name their own pets** (Joseph-confirmed — no name approval).
- **Instant "Skip" Button (Joseph rule 2026-11-11):** All card draws, chest reveals, and level-up animations MUST have a prominent, instant "SKIP" button. Tapping Skip immediately halts the visual sequence and shows the final card/reward with zero wait time.

**Store (single store, two sections):**
- Digital (Zero-cost & fun): costumes, stickers, room decor, custom titles, privileges (e.g. choose dinner, +30 min gaming).
- **Real-life prizes & subscriptions:** 
  - Jackson: 1 month of YouTube Premium (ad-free) for completing a full room bundle or milestone target.
  - Tristan: Book store / art supply allowances & credits.
- **Real-life money — Silver tier and above** (Joseph-confirmed 2026-11-11): real-life store unlocks at Silver+ for **ALL accounts, adults included** (admins redeem too). **Cash conversion is admin-configured, default 100 pts = $1** (Joseph-confirmed). Payout is Joseph handing real money on redemption, logged like a prize fulfillment.
  - **Payout Schedule & Tier Perks (Joseph rule 2026-11-11):** 
    - **Base / Standard:** Weekly cashout settlement (batches out once a week).
    - **Silver / Gold Perk:** Unlocks the option for **Daily Cashout** — kids who hit Silver+ can request redemption daily on demand instead of waiting for the weekly batch.

**Level-up rewards:** reaching a tier announces reward slots (configurable; TBD until Joseph fills them).

## 6. Pet system

**Roster (research-verified 2026-11-11 — ORIGINAL creatures in proven kid-appeal styles; NEVER clone
branded/meme characters: Squishmallow™/Fuggler™ are trademarks and the Italian-brainrot characters
have active litigation + problematic original lore, so all brainrot-style creatures get ORIGINAL
names and designs):**
- **Squishy-plush starters (round, minimal face, pastel — Squishmallow aesthetic, verified traits):**
  Capybara, Axolotl (Minecraft-famous), Frog, Cat, Corgi, Penguin, Bunny
- **Brainrot-style starters (hybrid absurdity — animal+object, original names):** Sneaker Shark
  (shark in sneakers), Ballerina Mocha (latte-headed ballerina), Bananzi Chimp (banana-bodied chimp)
- **Funny-ugly starter (Fuggler aesthetic — denture grin, googly eyes):** Ugly Pug
- **Cool-factor starter (15yo):** T-Rex
- **= 12 starters** — each kid finds "their" creature.
- **Card-draw pool:** Sloth, Hamster, Starfish, Snail, Snake, Blobfish, Googly Ghost, Slime Monster,
  Toppy-style Top Hat With Legs (Wobbly Life fan-favorite, original version)
- **Mythics (Adopt Me logic — dragons + variant reskins are the proven legendary mechanic):** Dragon
  (with Shadow/Frost/Gold variants), Phoenix, Kraken, Dire Wolf, Void Axolotl, Golden Capybara,
  Kitsune Fox, Skele-T-Rex
- **Card-draw rarity ladder stays:** White (common) / Blue (rare) / Gold (epic) / Purple (mythic).

**Evolution stages:** Baby → Teen → Adult → Elite/Mega. Stages unlock by cumulative EP (soft unlocks, Finch-style — no hard death).

**Art approach (engineering decision):** pets are **layered parametric SVGs** (body layer + color layer + eye layer + accessory slots + outfit slots).
- Evolution = body layer swap + scale + palette shift.
- Costumes/cosmetics = accessory/outfit layer swaps (same system as avatar dress-up).
- **Skeleton mode (goofy & chatty, Joseph rule 2026-11-11):** keyed to **chore AND pet inactivity** (≥3 consecutive
  days / 72h with zero chores claimed AND zero pet care). **No perma-death and not scary:** the pet turns into a silly cartoon skeleton that still talks in speech bubbles (*"You forgot about me! I need more attention! 💀🦴"*). Returning and interacting or completing any chore immediately revives it with a bounce-back animation.
- **Wobbly Life Assets (100% Private Home Use):** Since this is an unlisted internal family PWA / sideloaded APK with zero commercial distribution or app store listing, official Wobbly Life character models, textures, and items (which Jackson loves) are directly utilized.
- **Multiple pets (Joseph rule):** ONE active pet until it reaches Adult stage — then the user can
  keep/hatch many pets (collection). Card-draw duplicates stop converting to shards once multi-pet is
  unlocked; they become real second pets.
- This makes costume content cheap: one outfit SVG = fits all 20+ creatures via per-creature anchor points.
- **Powers (red #9 fix):** ONE active pet per user at a time; powers never stack; bonus triggers key to
  POINTS EARNED, not chore count. Powers ship in P3+ (blue cut — see phases).

**Wobbly avatar:** Wobbly-Life-style ragdoll humanoid per user (rounded, noodle-limbed, 2D SVG with a gentle CSS wobble idle animation). Dress-up uses the same accessory layer system. The avatar stands next to the pet on the home screen.

**Pet interactions:** tap to pet (hearts animation), feed with SC, daily check-in feeds pet, pet reacts with poses (Finch pattern: one pose per state — idle, happy, hungry, skeleton, celebrating).

**Pet life sim (Joseph-confirmed, ships P2/P3):** pets are alive on screen — idle wander animation in
their room, hunger meter fed by check-ins/chores, eat animation with food bought from the store,
**buyable pet houses** (decor layers: castle/spaceship/treehouse/gamer setup), and **pet-to-pet
interaction** — two kids' pets can visit each other's rooms (play/emote animation). All achievable in
the browser with the SVG layer system + CSS animations; no game engine needed. Each kid can pick a
different species — the roster exists precisely so Tristan/Jackson/Isabella have different pets.

**Nudge notifications (Joseph feature, confirmed 2026-11-11):** the ADMIN can send custom nudges to
any user — quick-pick templates ("Your pet misses you 🦎", "Chores close at 8!", "You're 12 pts from
Gold!") or free-text, plus scheduled nudges (daily reminder at a chosen time). Delivered as push
(P2+, when push lands) and as an in-app inbox badge from P1. Quiet hours enforced (default 8pm–8am
per the research rule — no bedtime urgency pushes); admin can override for a one-off.

## 7. AI pet chat (provider-agnostic, admin-configured — NO key needed to build)

- Chat endpoint is **BYO-provider**: the admin (Joseph) configures everything in the admin UI —
  **Base URL, API key, model selector** (populated by fetching the provider's `/v1/models`),
  enable toggle, per-child opt-in. Stored in a D1 `config` table; nothing is hard-coded.
- Works with any OpenAI-compatible router (e.g. Dialagram `https://dialagram.me/router/v1`,
  quantized unlimited model) — or stays dormant until a provider is entered.
- **Per-child profile file** (server-side): name, age, pet name/species/stage, current tier, streak,
  recent chores, likes. Injected into the system prompt so the pet "knows" the child.
- Guardrails (2026-11-11 engagement research — Common Sense Media / FTC / OpenAI/Anthropic policies):
  **the pet must always disclose it is an AI and must NEVER claim to be real, alive, or sentient**;
  chat is task-scoped (pets, chores, check-ins, encouragement — no free-form companion mode);
  no external links, no personal-info requests, no purchases, message length caps;
  **parent chat-log visibility is default-ON**; opt-in per child, Joseph approves enabling.
- **PII minimization (red #13):** the per-child profile sent to the provider uses **pet-side nicknames,
  omits real age**, keeps a log retention window, and the AI-disclosure rule is enforced server-side in
  the response pipeline (not just a system prompt). Joseph documents the chosen router's data policy
  before enabling.

## 8. Tech stack (verified against vendor docs by research agents)

| Layer | Choice | Why |
|---|---|---|
| Frontend | **Vite + React (or Preact)** | Static build → `dist/` = exact Capacitor input; PWA served at domain |
| APK | **Capacitor** | Ships assets inside APK; works offline regardless of browser; one codebase both targets |
| Backend | **Self-hosted on the Zo VPS: Bun static server + SQLite** (Joseph-confirmed 2026-11-11: stay FREE, don't touch the Cloudflare accounts) | ~100-200 MB RAM, near-zero CPU for 5 users; PWA + APK both talk to it; HTTPS via existing daemoncloud.party proxy pattern. Zero CF quota consumed. (Cloudflare Workers+D1 remains a documented drop-in alternative if he ever changes his mind — adding D1 to an existing CF account does NOT consume paid tier.) |
| Auth | Custom: PIN logins + signed session tokens in Worker | 5 users; no third-party auth SDK needed |
| Push | **Web Push (iOS home-screen PWA, 16.4+)** + FCM/Web Push (Android) | "chore pending approval", "approved — points landed", "pet is getting hungry", **admin nudge messages** |
| Offline | IndexedDB (Dexie) queue; replay on reconnect | Background Sync does NOT exist on iOS Safari — own queue is the cross-platform baseline |
| AI | Dialagram router (OpenAI-compatible) | Joe's unlimited plan |

## 9. API (all under `/api/v1`, Worker routes, Bearer keys per role)

- `POST /api/v1/chores:batch` — **Hermes/admin batch-add**: POST a JSON list of chores (title, room, points, instructions, deep-clean tasks) → creates all in one call. Same shape accepts RoomBundles.
- `POST /api/v1/claims` / `GET /claims?status=pending` / `POST /claims/:id:approve|:sendback`
- `GET /api/v1/me` — user, points, tier, pet, streak
- `POST /api/v1/store/redeem` / admin prize management routes
- `POST /api/v1/codes/redeem` — kid enters secret cleaning code → checks rate limit, awards points instantly, logs activity
- `GET /api/v1/admin/codes` / `POST /api/v1/admin/codes` — admin creates secret codes with point values, location notes, and tracks redemption status
- `POST /api/v1/chat` — proxied Dialagram call with per-child system prompt + logging
- `POST /api/v1/draw` — card draw (server-side RNG, rarity table)

## 10. Screens

1. Login (pick user icon, PIN)
2. Home — pet + avatar stage, check-in button, today's chores carousel
3. Chore detail — instructions, deep-clean toggle, claim checklist
4. My pet — evolution stage, EP bar, feed/interact, chat button
5. Store — digital / real-life tabs, card draw machine
6. Collection — owned pets, stickers, achievements, room bundles
7. Profile/dress-up — avatar + pet cosmetics
8. Admin — review queue, chore editor, store editor, prize pool, chat logs, user points
9. Tier progress — monthly ladder visualization

## 11. Build phases (red/blue adjudicated 2026-11-11)

1. **P1 — Core loop (ship first, kids get the hook fast):** auth (PIN + admin step-up + audit log),
   chores CRUD + `chores:batch` API, claim flow (chore-specific checklists, recheck-penalty ledger,
   idempotent replay, family timezone), single points ledger with EP/SC as derived counters,
   5-tier ladder with soft reset, **ONE pet** (pick 1 of 3 starters, baby→teen EP unlock, tap-to-pet,
   "hungry" state — the pet IS the motive, blue #1), check-in → streak + pet feed (one event),
   minimal real-life prize shelf (~5 prizes, request → admin fulfills), confetti + jingle on approval,
   PWA install + IndexedDB offline queue, admin (**Joseph + Kimberly co-admins, shared review queue**,
   chore editor, prize list, points adjust + audit log, timezone config). **Mandatory inspection on
   everything in P1; trust ladder arrives gradually in P2** (Joseph-confirmed 2026-11-11).
2. **P2 — Economy depth:** RoomBundle bonus engine, deep-clean specials, card draws/gacha + digital
   cosmetics store, skeleton mode, parent-side push (pending-approval pings), optional trust-ladder
   auto-approve with 10% spot-audit.
3. **P3 — Characters:** Wobbly avatar + dress-up, full 20+ pet roster + powers (one active, no stack),
   evolution Adult/Elite-Mega, seasonal monthly themes, collection book + stickers.
4. **P4 — AI chat:** BYO-provider config UI + chat + per-child profiles + guardrails pipeline.
5. **P5 — Capacitor APK build + polish + QA** (APK ships only after the PWA has real kid usage).

## 12. Difficulty ratings (per Joseph's ask)

| Component | Difficulty | Notes |
|---|---|---|
| Chore/points/tier/review system | 2/5 | Standard CRUD + rules; the batch-add API makes admin easy |
| PWA (iPhone install) + offline queue | 2/5 | Proven pattern; iOS quirks known from research |
| Capacitor sideloaded APK | 2/5 | Toolchain already proven on this machine (previous APK builds) |
| Workers/D1/R2 backend + push | 3/5 | Web Push on iOS needs the strict manifest/permission choreography |
| **Characters & designs (pets)** | **3/5 eng / art is the risk** | SVG layer system is straightforward; art quality/consistency across 20 creatures × 4 stages × costumes is the real cost. Mitigation: parametric layers + AI-generated base art flattened into SVG layers, one art pass per creature family |
| **Wobbly Life character + dress-up** | **3/5** | Same layer system + CSS wobble animation; simpler than pets (1 body shape) |
| Skeleton/neglect mode | 2/5 | Just a body-layer swap + rule |
| AI pet chat + per-child profiles | 2/5 wiring, 3/5 safety | Wiring trivial; guardrails + topic-bounding + logging is the care area |
| **Overall** | **3/5** | Nothing blocked; the risk mass is art content, not code |

## 13. Research-backed design rules (2026-11-11 engagement research)

1. **Instant feedback sequence on EVERY approval:** coins land → pet state visibly changes → jingle →
   streak flame updates → THEN ask for the next action (reward-then-invest, Duolingo's documented
   sequencing). Never make a kid wait for points.
2. **Novelty decay is the #1 documented killer** (Pokémon Go abandonment study): objectives must evolve —
   monthly seasonal theme rotates the store highlight, event chores, and pet-home decor each month.
3. **Rewards must feel effort-linked and predictable**, not outcome-lottery, for chores themselves —
   randomness lives ONLY in the card draws/pet eggs (documented variable-ratio hook: Finch's 7-completion
   mystery egg), never in whether a completed chore pays.
4. **Ownership:** kids PICK which chores to claim from a board (documented ownership driver), admin
   doesn't assign silently.
5. **Streak-at-risk push:** "🔥 streak at risk — check in before midnight" (Duolingo: streak reminder is
   hugely valuable; but streak loss must be recoverable — skeleton mode + revival covers it).
6. **Skeleton = suffers but recovers** (Yu-kai Chou documented sweet spot) — never a death spiral.
7. **Gacha safety:** no real money, odds shown, pity counter, no FOMO timers (loot-box psychology
   literature + JAACAP 2026 flag).

## 14. Open items

- [x] AI provider = admin-configurable (base URL / key / model picker in admin UI; dormant until set)
- [ ] **Joseph call #1: tier reset — soft reset (red-team fix, default in spec) vs hard monthly reset to Bronze (original ask). Config flag either way.**
- [ ] **Joseph call #2: review model — mandatory inspection on everything (original ask) vs trust ladder (N clean approvals → auto-approve + 10% random spot-audit) for repeat chores. Both are live options in P2.**
- [ ] Recheck penalty % (default 10% per failed recheck after the 2nd — confirm)
- [ ] EP/SC conversion split (default 1:1 both — confirm)
- [ ] App name
- [ ] Platinum/Diamond reward list (TBD slots reserved)
- [ ] Art style direction (toon-flat vs Wobbly-chibi) — final call after engagement research lands
- [ ] Points budget (daily earn target per kid, item price bands, prize costs) — written before P1 store

## 15. Red/blue adjudication (2026-11-11)

**ACCEPTED (red):** #1 admin step-up auth + audit log · #2 no device binding + session auto-lock ·
#4 penalty keyed to (user,chore,day) ledger · #5 soft tier reset (pending Joseph call #1) ·
#6 skeleton keyed to chore inactivity, N=4 pinned · #7 chore-specific observable checklists ·
#8 deep cleans = admin-scheduled specials · #9 one active pet, no stacking, bonuses key to points ·
#10 claim concurrency/idempotency rules · #11 family timezone config · #12 points budget + visible
adjustment log · #13 chat PII minimization (nicknames, no age, retention window, server-enforced
disclosure) · #14 streak deadline 8pm, late-afternoon push · #15 Wolf bonus additive per member.

**ACCEPTED (blue):** #1 one pet in P1 · #2 gacha → P2 · #3 powers → P3 · #4 single ledger w/ EP/SC
derived · #6 Wobbly avatar → P3 · #7 skeleton → P2 · #8 push → P2 (parent-side first) ·
#9 BYO config UI → P4 · #10 RoomBundle engine → P2 (room tag stays P1) · #12 one check-in event +
batch-seed endpoint reuse.

**REJECTED (with reason):**
- Blue #5 "collapse tier ladder to a plain monthly total" — tiers are core to Joseph's stated vision;
  a threshold lookup is cheap, and red's soft reset already fixes the actual cliff.
- Blue #11 "cut the recheck penalty" — Joseph explicitly designed the >2-recheck penalty; kept, with
  red's ledger fix so it can't be bypassed by claim churn.
- Blue "cut push entirely from P1" partially adopted: kid push waits, but parent-side approval pings
  are operationally required (Joseph is the sole reviewer) — P2, not later.
- Red #3 hard cap of 2-3 claims/kid/day — rejected as a hard rule (punishes Tristan's grind);
  the trust ladder + batch-review ritual cover the same admin-burden problem without it.


