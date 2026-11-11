# Wobbly Chores — UI Design System v1

**Date:** 2026-11-11 · **Companion to:** `SPEC.md`, `DESIGN-ANNEX.md`, `BUILD-PLAN.md`
**Token source of truth:** `design/tokens.css` (240 tokens; validated: CSS parses with 0 errors across 335 declarations, 0 undefined `var()` refs, 50/50 contrast pairs ≥ 4.5:1 — minimum 4.57)
**Stack assumption:** Vite + Preact, CSS custom properties + Tailwind (optional), one stylesheet, no component library.

---

## 0. How to use this document

| If you are… | Read |
|---|---|
| Implementing a screen | §4 tokens → §5 type → §9 motion → §12 components, then the matching wireframe doc |
| Reviewing a design | §2 principles → §14 accessibility gate |
| Adding a color | §4.6 governance (you probably need a semantic alias, not a new hex) |
| Building the celebration layer | §9.4 confetti + §10 audio |

**Hard rule:** components reference `--kc-*` semantic or component tokens. Raw hex values inside a component file are a review reject. CI check in §16.4.

---

## 1. Design intent in one paragraph

Wobbly Chores should feel like a **sticker-covered lunchbox that pays out**: bright candy fills on warm paper (light) or deep plum with glowing pets (dark), everything oversized and rounded, every tap answered instantly with squash-and-stretch. It is a *household utility a 10-year-old wants to open*, not a productivity tool with a mascot bolted on. The pet is the loudest thing on screen; the chore list is the second; the numbers are third. Parents get the same visual language but **denser, quieter, and faster** — the review queue is an assembly line, not a playground.

Adjectives: **squishy, loud, warm, springy, legible, never babyish.** Teens get the same components with a "Neon" skin variant (§15.3) rather than a separate design language.

---

## 2. Non-negotiable principles

1. **The pet is the reward surface.** Every earn event must visibly move the pet (hunger up, happiness up, a hop, a heart). Points are the receipt; the pet is the prize.
2. **One big action per screen.** Exactly one `--kc-hit-kid-xl` (72px) control on any kid screen. Everything else is secondary or navigational.
3. **Reward first, ask second.** Approval → coins → pet reacts → jingle → *then* "next chore?" Never the reverse (SPEC §13.1).
4. **Colour is never the only signal.** Rarity, tier, and status always pair hue with a shape, icon, or word (colour-blind + sunlight-on-a-phone safe).
5. **Nothing punishes.** Send-back, hunger, skeleton mode all use soft language, no red-alarm screens, no countdown clocks, no sad-pet guilt. Red is reserved for destructive admin actions and errors.
6. **Touch before pixels.** 44pt floor, 56pt default, 8pt minimum gap between targets, and the bottom 40% of the viewport is where the thumbs live.
7. **Skip is always available.** Every animation sequence ≥400ms has a visible SKIP affordance (SPEC §5). This is a token-level contract, not a per-screen decision.

---

## 3. Colour system — "Candy on Paper"

### 3.1 The two-theme model

| | Light ("Paper") | Dark ("Night Arcade") |
|---|---|---|
| Mood | warm cream paper, candy stickers | deep plum arcade, glowing pets |
| Default | yes, follows `prefers-color-scheme` | auto or manual toggle, day one |
| Elevation | soft plum-tinted drop shadows | near-black shadows **+ 1px inner top hairline + coloured glow** |
| Accent role | accents are **fills**; text uses `-text` variants | accents are **text/glow**; fills stay the 500 primitives |
| Pet rendering | full colour, slight drop shadow | + `drop-shadow(0 0 12px currentColor)` at 35% so pets glow |
| Surface count | 4 (bg, surface, surface-2, surface-3) | 4, inverted staircase |

Dark mode is **not** a filter or an inversion. Surfaces are plum (`#14101E`), never `#000`; text is `#F7F1FF`, never `#FFF` (pure white on near-black vibrates on OLED at night, and this app is used at 8pm).

### 3.2 Semantic surface roles

```
LIGHT                                  DARK
bg        #FFF7F0  app background      #14101E
surface   #FFFFFF  cards, sheets        #1F1830
surface-2 #FFF3E9  nested rows, inputs  #2A2140
surface-3 #FBE0CE  pressed/track fills  #3A2E55
border    #F0DFCF  2px hairline         #2E2545
```

Cards are **2px bordered, not shadow-separated**. On a cream background shadows read as dirt; borders read as stickers. Shadows are reserved for floating layers (sheets, toasts, the big CTA).

### 3.3 Accent ladder — fill / text / soft

Every accent ships as a triple. Using the wrong member is the single most common contrast bug.

| Accent | `-fill` (bg of chip) | text on that fill | `-text` (on surface) | `-soft` (tinted bg) |
|---|---|---|---|---|
| Brand "Citrus" | `#FF6B3D` | `--kc-text-on-candy` #241533 → **6.03:1** | `#B23A0B` → **5.99:1** | `#FFE4D8` |
| Grape | `#6C5CE7` | `--kc-text-on-deep` #FFF → **4.86:1** | `#4B3BC7` → **7.64:1** | `#E7E3FF` |
| Mint | `#2FD3B4` | ink → 9.02 | `#087F6B` → 4.93:1 | `#D8FBF3` |
| Sky | `#49A6FF` | ink → 6.65 | `#1565C0` → 5.75:1 | `#DFEFFF` |
| Lemon | `#FFC93C` | ink → 11.11 | `#8A5A00` → 5.93:1 | `#FFF3CE` |
| Bubble | `#FF7BB0` | ink → 7.08 | `#B8265F` → 6.03:1 | `#FFE3EE` |
| Mythic | `#C04BFF` | ink → 4.63 | `#8A2BE2` → 5.96:1 | `#F4E3FF` |
| Success | `#35C26B` | ink → 7.38 | `#0B7A43` → 4.77 (on soft) | `#DCF7E6` |
| Danger | `#FF4D6D` | ink → 5.31 | `#C4123A` → 4.88 (on soft) | `#FFE0E6` |

**The ink-on-candy rule:** bright fills always carry `#241533`, never white. White-on-citrus is 2.83:1 and looks like a discount flyer; dark-plum-on-citrus is 6:1 and looks like a sticker. Only *deep* fills (grape `#6C5CE7`, `--kc-ep-fill` `#6D28D9`) take white.

### 3.4 Currency colours (never interchangeable, never similar)

| Token | Colour | Where |
|---|---|---|
| `--kc-ep` | violet `#8B5CF6` | Evolution Points bar, EP icon, pet growth ring |
| `--kc-ep-fill` | deep violet `#6D28D9` | solid EP badges (white text) |
| `--kc-sc` | coin gold `#FFC53D` | Store Coins, coin pill, store prices |
| `--kc-streak` | citrus `#FF6B3D` | streak flame |
| `--kc-pending` | muted plum | held/pending points |

Shape differs too: EP is an **upward chevron-in-circle**, SC is a **coin with a star**. Kids read the shape before the colour.

### 3.5 Tier & rarity

Tier badges are **metallic gradients with ink text** — never white, never flat.

```css
--kc-tier-bronze-grad:  linear-gradient(160deg,#F0C08A 0%,#D9A066 45%,#B4703C 100%);
--kc-tier-silver-grad:  linear-gradient(160deg,#F4F8FF 0%,#DCE4F0 45%,#9AA9BF 100%);
--kc-tier-gold-grad:    linear-gradient(160deg,#FFE9A8 0%,#FFC53D 45%,#D9A000 100%);
--kc-tier-platinum-grad:linear-gradient(160deg,#E4FCFF 0%,#B7F0F5 45%,#74CBD6 100%);
--kc-tier-diamond-grad: linear-gradient(160deg,#E3F4FF 0%,#A9D8FF 45%,#6FB5F0 100%);
/* each carries --kc-text-on-candy (#241533) — measured 7.5:1 to 13.7:1 on the mid-stop */
```
Plate colours are **desaturated 8%** from the digital swatch (they read as metal, not plastic). Tier *text* on a light surface uses the matching engraving token (`--kc-tier-bronze-text`, `--kc-tier-silver-text`, … — all ≥ 6.4:1); on dark surfaces use the bright plate colour (all ≥ 6.4:1 there too). Never put tier text in the plate colour on a light surface — silver on cream is 1.44:1.

Rarity ladder (fixed across both themes, in `tokens.css`):

| Rarity | Hex | Signal | Card treatment |
|---|---|---|---|
| White | `#E9E4F5` | plain border, no glow | flat card |
| Blue | `#4EA8FF` | 2px border + star | soft glow |
| Gold | `#FFC53D` | 2px border + 2 stars + shimmer sweep | animated sheen |
| Purple | `#C04BFF` | 3px border + crown + particles | animated sheen + slow pulse |

Rarity colours are **never used alone**: every rarity chip spells the word (`RARE`, `EPIC`, `MYTHIC`) in 12–14px caps with `--kc-font-data`. This is the kid-gambling guardrail in pixels (SPEC §13.7).

### 3.6 Contrast verification (measured, not asserted)

Computed from the shipped token values with the WCAG 2.1 relative-luminance formula. 50 pairs tested, 50 pass, minimum 4.57:1.

| Pair | Light | Dark |
|---|---|---|
| `text` / `bg` | 16.11 | 16.91 |
| `text` / `surface` | 17.07 | 15.41 |
| `text-muted` / `surface` | 10.20 | 7.83 |
| `text-subtle` / `surface` | 5.94 | 4.57 |
| `brand-text` / `surface` | 5.99 | 8.22 |
| `brand-text` / `brand-soft` | 4.95 | 7.18 |
| `ep-text` / `surface` | 7.10 | 7.43 |
| `sc-text` / `surface` | 6.92 | 12.23 |
| `success-text` / `success-soft` | 4.77 | 9.18 |
| `danger-text` / `danger-soft` | 4.88 | 7.66 |
| `accent-mint/sky/lemon/bubble/mythic-text` / `surface` | 4.93–6.03 | 7.21–12.55 |
| `text-on-candy` / brand fill | 6.03 | 6.03 |
| `text-on-deep` / grape fill | 4.86 | 4.86 |

`text-subtle` at 4.57:1 (dark) is the floor and is **only** used for ≥14px non-essential labels (timestamps, helper text). Anything a kid must read uses `text` or `text-muted`.

### 3.7 Colour governance

- A new hex value requires a new primitive **and** a semantic alias. Reviewers ask "which semantic role does this play?" — "it's a slightly different orange" is not a role.
- Max 3 accent hues per screen. The home screen budget is: citrus (CTA), gold (coins), violet (EP). Mint/sky/bubble are for *state*, not decoration.
- Never place two `-fill` colours adjacent as equals; one must dominate or be outlined.
- Dark mode check before merge: screenshot both themes at 375px.

---

## 4. Typography

### 4.1 Families and jobs

| Role | Family | Weights | Why |
|---|---|---|---|
| Display / celebration | **Baloo 2** | 700, 800 | chunky rounded terminals, huge personality in numbers and headings, excellent at 36px+ |
| UI / labels / buttons | **Fredoka** | 500, 600 | geometric-rounded, stays legible down to 14px where Baloo 2 goes gummy |
| Body / instructions | **Nunito** | 400, 600 | rounded humanist with real x-height — long chore instructions and send-back notes are actually readable |
| Admin data | **system-ui / Inter** | 400, 600 | tabular clarity, zero download cost inside the admin shell |

**Never** use Baloo 2 below 18px, and never for paragraph text. **Never** use Fredoka for a 200-word instruction block — its wide apertures slow reading at length.

```css
--kc-font-display: "Baloo 2", "Fredoka", ui-rounded, system-ui, sans-serif;
--kc-font-ui:      "Fredoka", "Baloo 2", ui-rounded, system-ui, sans-serif;
--kc-font-body:    "Nunito", -apple-system, system-ui, sans-serif;
--kc-font-data:    ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif;
```

### 4.2 Loading (iPhone-first, offline-capable)

- Self-host **woff2** in `/fonts`, subset to `latin` + the emoji we actually ship as images (not glyphs).
- Preload exactly two files: `baloo2-800.woff2` (display) and `fredoka-600.woff2` (primary CTA). Everything else `font-display: swap`.
- Total font budget **≤ 120 KB** (4 files). If it exceeds, drop Fredoka 500 and let 600 serve both.
- Fallback metrics: set `size-adjust: 96%` / `ascent-override: 92%` on the system-ui fallback for Baloo 2 so the first paint doesn't jump.
- The app must be fully usable with fonts blocked (airplane mode first install): `ui-rounded` on iOS 16+ is a genuinely decent fallback.

### 4.3 Scale

| Token | px | Line | Weight / family | Use |
|---|---|---|---|---|
| `display-xl` | 56 | 1.02 | 800 Baloo 2, −0.02em | celebration payoff only ("+45") |
| `display-l` | 44 | 1.05 | 800 Baloo 2 | coin/point totals, pet name on hero |
| `display-m` | 36 | 1.08 | 700 Baloo 2 | screen titles on kid screens |
| `h1` | 30 | 1.15 | 700 Baloo 2 | sheet titles, chore title detail |
| `h2` | 24 | 1.18 | 700 Baloo 2 | card group headers |
| `h3` | 20 | 1.25 | 600 Fredoka | row titles, chore card titles |
| `body-l` | 18 | 1.5 | 400 Nunito | chore instructions, send-back note |
| `body` | 16 | 1.55 | 400 Nunito | default |
| `label` | 15 | 1.3 | 600 Fredoka | buttons, tabs, chips |
| `caption` | 14 | 1.35 | 600 Fredoka / 400 Nunito | helper text, meta (kid minimum) |
| `micro` | 12 | 1.3 | 500 system-ui, `0.08em` caps | **admin only** — rarity tags, table headers |

**Kid floor is 14px.** Nothing a child reads renders at 12px. Admin may use 12px in tables and audit rows where density beats comfort.

### 4.4 Numbers

All quantities use `.kc-num` (`font-variant-numeric: tabular-nums`), Baloo 2 800, and animate by **count-up** (never instant swap) over `--kc-dur-slow` with `spring.pop`. Coin pills are `display-l`; inline balances are `h3`; a change is drawn as a floating `+45` chip that rises 24px and fades over 900ms.

### 4.5 Rules

- Sentence case everywhere. No ALL CAPS except `micro` caps tags (rarity, table headers) and never for a full sentence.
- Max **2 lines** of heading on any kid screen; 3 lines of body before a "Show more" affordance (BUILD-PLAN M3).
- Emoji are **icons**, not letters — never inside a sentence where meaning depends on the glyph, and always paired with a word or `aria-label`.
- Dynamic Type: respect browser text scaling to **200%**; layouts use `rem` and wrap rather than clip. Test at 375px + 130% zoom.

### 4.6 Focus Mode typography (Tristan)

The anti-overwhelm mode swaps the type system, not just the layout:

| Token | Standard | Focus Mode |
|---|---|---|
| Step text | `h2` 24 Baloo 2 | `display-m` 36 **Nunito 600** (no quirky letterforms) |
| Step counter | `caption` | `body` 16, "Step 2 of 4" |
| Progress | 14px bar | 8px **calm** bar, mint → no gradient, no animation beyond width |
| Background | full wallpaper | `--kc-bg` flat, no pattern, no pet wander |
| Contrast | `text` on `surface` | `text` on `bg` (max contrast, least depth) |

Rationale: the overwhelm trigger is visual *density and novelty*, so Focus Mode removes gradients, patterned backgrounds, secondary cards, and all non-essential motion. It is still the same product, at a lower volume.

---

## 5. Space, radius, borders, elevation

### 5.1 Spacing (4px base)

`--kc-space-1..11` = 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80.

Standard recipes:

| Recipe | Value |
|---|---|
| Screen gutter | 20px (16px on ≤375px) |
| Card padding | 20px (24px for the hero/pet card) |
| Gap between cards | 12px |
| Gap between sections | 24px |
| Icon → label | 8px |
| Button internal (vertical) | 14px |
| Bottom nav clearance | `--kc-nav-height` + `--kc-safe-bottom` + 16px |

### 5.2 Radius

| Token | px | Applies to |
|---|---|---|
| `radius-xs` | 8 | tags, keycaps |
| `radius-sm` | 12 | inputs inner, small thumbs, focus ring shape |
| `radius-md` | 16 | toasts, list thumbnails, photo tiles |
| `radius-lg` | 20 | nested cards, modals on tablet |
| **`radius-card`** | **24** | **every card, chore tile, sheet section, photo frame** |
| `radius-xl` | 28 | hero pet card, big CTA blocks |
| `radius-sheet` | 32 | bottom sheets (top corners only) |
| `radius-pill` | 999 | buttons, chips, progress bars, coin pills |

24px is a brand constant (DESIGN-ANNEX §C). Do not "improve" it to 16 for admin density — admin cards use 16px *only* inside table rows, never for a top-level container.

**Squircle note:** apply `border-radius: 24px` and, for the hero/pet card only, iOS-style continuous corners via `mask-image` or a 24px `Squircle` SVG path — flat radii on a 340px card look slightly cheap next to native iOS.

### 5.3 Borders

- Cards: `2px solid var(--kc-border)`.
- Selected/active card: `2px solid var(--kc-brand)` + `--kc-shadow-2` + 2% scale.
- Focus: `--kc-focus-ring` (3px theme-colored gap + 3px violet ring) — never remove outlines without a replacement.
- Dividers: `1px var(--kc-border)` and only inside a card, never as a full-bleed line.

### 5.4 Elevation

| Token | Use |
|---|---|
| `shadow-0` | flat, default for list rows |
| `shadow-1` | chips, small floating pills |
| `shadow-2` | cards, chore tiles, nav bar |
| `shadow-3` | bottom sheets, popovers, coach marks |
| `shadow-4` | modals, celebration card, camera overlay controls |
| `shadow-candy` | **primary CTA only** — a 6px solid lip that the button sinks into on press |

The "candy lip" is the signature interaction: un-pressed CTA sits 6px above its own shadow; on `:active` it translates `0 4px` and the lip shrinks to 2px. It reads as a physical arcade button and is the cheapest way to make a web app feel native.

---

## 6. Layout, grid, breakpoints

```
┌──────────────────────────────┐  ← safe-top
│ header 64px (sticky, blur)   │
├──────────────────────────────┤
│                              │
│  scroll region               │
│  max-width 480px, centered   │
│  gutter 20px                 │
│                              │
├──────────────────────────────┤
│ bottom nav 72px (5 tabs)     │
└──────────────────────────────┘  ← safe-bottom
```

| Breakpoint | Width | Behaviour |
|---|---|---|
| `xs` | 320–374 | gutter 16, single column, hero shrinks to 240px, hide pet parade labels |
| `sm` | 375–429 | **primary target** (iPhone SE → 15 Pro), gutter 20 |
| `md` | 430–767 | gutter 24, hero 300px, 2-col chore grid allowed |
| `lg` | 768+ | centered 720px column for admin; kid app stays 480px centered with decorative side art |

- Content column never exceeds `--kc-screen-max` (480) for kid screens even on iPad — the pet must stay one-handed.
- The **bottom nav is always present** on kid screens except inside a modal sheet or Focus Mode (where it is hidden to reduce escape routes and visual load; a single "Exit focus" chip sits top-left).
- Admin uses a **left rail at ≥900px**, bottom nav below that.

### 6.1 Thumb reach map

```
┌───────────────────┐
│ HARD (top 25%)    │  ← titles, back, coins/EP
│ title / status    │
├───────────────────┤
│ OK (middle 45%)   │  ← scrollable content, cards
│                   │
├───────────────────┤
│ EASY (bottom 30%) │  ← primary CTA, nav, check-in
└───────────────────┘
```
Primary CTA sits at the bottom of the scroll region, **above** the nav, never in the header. Destructive or rare actions (settings, parental gate) live top-right where a mis-tap is unlikely and a deliberate reach is expected.

---

## 7. Iconography & emoji

### 7.1 Icon system

- **Style:** 2px stroke, rounded caps, 24px grid, no filled/stroke mixing within one screen (except the active nav tab, which may fill).
- **Sizes:** 20 (`icon-sm`, inline in chips), 24 (`icon-md`, nav + rows), 32 (`icon-lg`, section headers), 48 (`icon-xl`, empty states and big actions).
- **Hit area ≠ icon size.** Every icon button wraps its 24px glyph in a `44×44` (kid: `56×56`) padded button.
- **Optical alignment:** emoji glyphs sit ~2px low; nudge `translateY(-1px)` inside circular containers.

### 7.2 Emoji as product icons

Chore icons are **emoji first** (zero art cost, instantly legible, kids already speak emoji), rasterised at build time via `twemoji`-style SVG sprite so they render identically on iOS/Android/desktop.

| Domain | Set |
|---|---|
| Rooms | 🛋️ living · 🍽️ kitchen · 🛏️ bedroom · 🚿 bathroom · 🧺 laundry · 🌳 yard · 🐕 pet care · 🚗 car |
| Chore verbs | 🧹 sweep · 🧽 wipe · 🗑️ trash · 🧼 scrub · 🪟 windows · 🧦 fold · 🍳 dishes · 🚪 tidy |
| Reward | 🪙 coins · ✨ EP · 🎁 gift · 🃏 card · 🏆 tier · 🔥 streak · 💎 diamond |
| State | 🕐 pending · ✅ done · ↩️ sent back · ⏳ waiting · 🔒 locked · 💀 skeleton · 🍖 hungry |

**Rule:** emoji carry *flavour*, text carries *meaning*. Every emoji icon has an adjacent label on kid screens (or an `aria-label` when the label is visually hidden by space). Never ship a screen a pre-reader must navigate on emoji alone without also having an image-like shape cue.

### 7.3 Custom SVG glyphs needed (12)

`pet-paw`, `ep-chevron`, `coin-star`, `streak-flame`, `card-stack`, `wheel`, `camera`, `check-badge`, `send-back-arrow`, `lock-parental`, `code-gift`, `skip-forward`. 24×24, currentColor, one `path` each where possible so they can be animated with `stroke-dashoffset`.

---

## 8. Motion system — springs, not durations

### 8.1 Spring tokens (JS, single source)

```ts
// design/motion.ts
export const spring = {
  snap:   { type: 'spring', stiffness: 700, damping: 32, mass: 0.6 }, // ζ0.78 · 2% over · ~150ms
  pop:    { type: 'spring', stiffness: 500, damping: 24, mass: 0.7 }, // ζ0.64 · 7% over · ~233ms
  bouncy: { type: 'spring', stiffness: 380, damping: 16, mass: 0.8 }, // ζ0.46 · 20% over · ~400ms
  settle: { type: 'spring', stiffness: 220, damping: 26, mass: 1.0 }, // ζ0.88 · 0.3% over · ~308ms
  calm:   { type: 'spring', stiffness: 140, damping: 30, mass: 1.0 }, // ζ1.27 · no overshoot · ~267ms
}
```

| Token | Character | Use |
|---|---|---|
| `snap` | instant, 2% overshoot | nav tab, toggle, chip select, keypad key |
| `pop` | quick, 7% overshoot | **default** — buttons, cards entering, badges, count-up finish |
| `bouncy` | 20% overshoot, playful | rewards, card reveal, chest, gacha wheel end, pet hop |
| `settle` | nearly no overshoot | bottom sheet, page transition, layout reflow |
| `calm` | overdamped, linear-ish | **Focus Mode only**, progress advance, reduced-stimulation contexts |

CSS fallbacks (for non-JS surfaces): `--kc-ease-spring` `cubic-bezier(.22,1.35,.36,1)` ≈ `pop`; `--kc-ease-spring-soft` `cubic-bezier(.25,1.08,.4,1)` ≈ `settle`.

**Why springs, not durations:** a spring is interruptible. A kid double-taps or grabs the sheet mid-animation constantly; duration-based tweens either snap or queue, springs re-target from current velocity. This is the difference between "native" and "web app".

### 8.2 The press primitive (every tappable thing)

```css
.kc-pressable { transition: transform 140ms var(--kc-ease-spring); }
.kc-pressable:active { transform: scale(0.94, 0.90); }  /* squash: wider than tall */
```
Release overshoots back through `pop`. Nothing in the app should be tappable without this — no exceptions for text links or chips.

### 8.3 Motion budget & rules

| Element | Duration ceiling | Notes |
|---|---|---|
| Tap feedback | 120ms to visible change | never wait for a network call |
| Card enter | 260ms, 40ms stagger, max 6 items | rest appear instantly |
| Sheet open | 380ms `settle` + scrim 200ms fade | drag-to-dismiss with velocity handoff |
| Page transition | 220ms cross-fade + 8px slide | kid screens never slide horizontally (feels like a deck, disorients) |
| Celebration | 700ms core + 1600ms confetti tail | **must** expose SKIP at t=0 |
| Loop animations | ≤ 3 simultaneously on screen | pet idle, hunger pulse, coin shimmer = 3; a 4th must wait |

- Transform + opacity only. Never animate `width`, `top`, `box-shadow`, or `filter` in a loop.
- `will-change: transform` on ≤6 elements at a time; remove after animation.
- **Skeleton-mode idle** = slow 4s sway (±2deg) — deliberately slower than healthy idle (1.8s) so an inactive pet reads as "low energy" not "broken".
- `prefers-reduced-motion: reduce` → all durations collapse to 1ms via tokens, springs become linear, particles/confetti replaced by a static badge + single 120ms fade, pet idle becomes a static pose with a 3s opacity pulse on the speech bubble. **The reward still lands; it just doesn't move.**

---

## 9. Celebration layer

### 9.1 Confetti triggers

| Trigger | Particles | Colours | Duration | Sound | Notes |
|---|---|---|---|---|---|
| Chore approved | 80 | brand, sc-gold, mint | 900ms | `approval_fanfare` | from the chore card's position, not screen centre |
| Secret code found | 140, 2 cannons | gold, mythic, bubble | 1400ms | `code_found` | + full-screen radial flash at 12% opacity |
| Tier up | 180 | tier plate + gold + white | 1600ms | `tier_up` | + badge flies to the tier bar |
| Mythic card pull | 220 + screen flash | mythic, gold, white | 2000ms | `draw_mythic` | screen flash 1 frame @ 18%, then settle |
| Evolution | 300, staggered 3 waves | creature palette + white | 2200ms | `evolve` | pet scales 1 → 1.15 → 1 with `bouncy` |
| Streak milestone (7/30/100) | 60 | streak citrus | 800ms | `streak` | small, frequent, cheap |
| Daily check-in | 24 (tiny) | mint + gold | 500ms | `checkin` | must not feel like a jackpot |
| Send-back / error | **0** | — | — | `soft_notify` | **never celebrate a negative event** |
| Reward while muted/reduced-motion | 0 | — | — | muted | static `+45` badge, 300ms, holds 800ms |

### 9.2 Implementation contract

- **One** `<canvas>` fixed at `z-index: var(--kc-z-confetti)`, `pointer-events: none`, DPR capped at 2, rAF loop that self-terminates when the particle array empties.
- Lottie only for the four hero sequences (chest, wheel, evolution, card flip) with a **canvas or CSS fallback** if `lottie-web` fails to load — the reward must never depend on a 200KB JSON arriving.
- Particle cap 300 concurrent; if a second trigger fires within 400ms, queue it and merge colour sets rather than stacking loops.
- `prefers-reduced-motion` → skip the canvas entirely (`matchMedia` check at trigger time, not at mount — the OS setting can change mid-session).

### 9.3 The SKIP contract

Every sequence ≥400ms renders a SKIP pill, `44×44` minimum, top-right, visible **within 1 frame** of the sequence starting, labelled "Skip" not "✕". Tapping it:
1. jumps the animation to its final frame,
2. still plays the *result* sound (one bite, no fanfare tail),
3. still writes the reward to state before the reveal (so a skip can never lose points),
4. is not recorded as "skipped" anywhere the kid can see.

### 9.4 Reward sequencing (SPEC §13.1, enforced in UI)

```
approve arrives
  → points counter counts up (300ms, spring.pop)
  → coin pill pulses + "+45" floats up
  → pet plays happy pose + hearts (600ms)
  → jingle (1 bite)
  → streak flame ticks (if applicable)
  → THEN the "What's next?" card slides in
```
Nothing may ask the kid a question before step 6.

---

## 10. Audio bites — queue architecture

### 10.1 Why a queue

Five kids on five devices, approval pings arriving in bursts, iOS refusing to play until a gesture. A naive `new Audio().play()` per event produces clipped, overlapping, silent-in-Safari bugs. So: **one AudioContext, one priority queue, max 2 voices.**

### 10.2 Architecture

```
event bus ──▶ BiteQueue.enqueue(id, {priority, cooldownMs, duck:boolean})
                 │
                 ├─ muted? (localStorage kc.audio=off) → drop, keep UI feedback
                 ├─ same id within cooldown (250ms) → drop
                 ├─ voice slots full → drop lowest priority (unless priority ≥ 8)
                 └─ play via pooled HTMLAudioElement (iOS) / AudioBufferSourceNode (elsewhere)
```

- **Unlock:** first `pointerdown` anywhere calls `ctx.resume()` and plays a silent 1-frame buffer. Store `kc.audio.unlocked=1`.
- **Pool:** 6 `HTMLAudioElement`s, preloaded with `preload="auto"`, reused round-robin. iOS is far more reliable with elements than with raw buffers for short SFX.
- **Ducking:** when a VO/celebration bite ≥700ms plays, ambient music bed drops to 35% for its duration + 120ms release.
- **Stagger:** two bites fired in the same tick get a 60ms offset so they read as a chord, not a clip.
- **Mute:** persistent pill toggle in the header (speaker icon), respects `prefers-reduced-motion` only for *visuals* — audio mute is explicit and separate. Default: **on**, at 60% gain. Never autoplay audio on load (iOS blocks it and it scares parents).

### 10.3 Event → bite table

| Bite | Event | Priority | Cooldown | Length | Duck |
|---|---|---|---|---|---|
| `tap_soft` | any press | 1 | 40ms | 40ms | no |
| `coin_land` | SC/EP credited | 5 | 250ms | 180ms | no |
| `checkin` | daily check-in | 6 | — | 600ms | no |
| `approval_fanfare` | claim approved | 8 | 1s | 900ms | yes |
| `code_found` | secret code redeemed | 9 | — | 1100ms | yes |
| `draw_spin` | wheel starts | 4 | — | loopable | no |
| `wheel_tick` | wheel passes a peg | 2 | 60ms | 30ms | no |
| `draw_reveal_white/blue` | card reveal | 7 | 500ms | 500ms | no |
| `draw_reveal_gold/purple` | card reveal | 9 | — | 1200ms | yes |
| `evolve` | stage up | 9 | — | 1400ms | yes |
| `tier_up` | tier crossed | 9 | — | 1200ms | yes |
| `streak` | streak milestone | 6 | 2s | 700ms | no |
| `soft_notify` | send-back, gentle error | 4 | 1s | 300ms | no |
| `hungry_nudge` | hunger < 30% on open | 3 | 6h | 400ms | no |

### 10.4 Asset spec

- Format: **AAC `.m4a` mono 44.1kHz @ 96–128kbps** (iOS-safe, smallest). Optional `.ogg` fallback for Android/desktop via `<source>`.
- Budget: 15 bites ≤ **180KB total**, each ≤ 1.4s.
- Master at −16 LUFS, peak ≤ −1dBFS, no sub-bass below 80Hz on phone speakers (it just clips).
- Files: `/audio/{id}.m4a`, manifest in `/audio/manifest.json` with `{id, src, duration, priority, cooldown}`.
- All bites must be **original or licensed** — no pulled game SFX (branded audio is a real takedown risk even in a private build).

---

## 11. Component library

Every component below is a single Preact function + a CSS module using tokens only. Anatomy is specified so two developers build the same thing.

### 11.1 Button

| Variant | Fill | Text | Border | Use |
|---|---|---|---|---|
| `primary` | `--kc-brand-fill` + `shadow-candy` | `--kc-text-on-candy` | none | one per screen: Claim, Check in, Submit |
| `secondary` | `--kc-surface` | `--kc-text` | 2px `--kc-border-strong` | Cancel, Show more, filter |
| `deep` | `--kc-accent-grape-fill` | white | none | gacha / special actions |
| `soft` | `--kc-brand-soft` | `--kc-brand-text` | none | tertiary in-card actions |
| `ghost` | transparent | `--kc-text-muted` | none | dismiss, back, skip |
| `danger` | `--kc-danger-fill` | ink | none | admin destructive (delete, cancel claim) |

- Heights: kid `56` default, `72` for the one big action, `44` for admin/inline.
- Padding: 24px horizontal; radius pill; min-width 120px (kid) / 88px (admin).
- Label: `label` 15/600 Fredoka, sentence case, ≤3 words. Icon 20px left, gap 8px, label always present (icon-only only for nav/utility).
- States: default / pressed (translate 4px + lip 2px) / disabled (`opacity .45`, `pointer-events:none`, never grey-on-grey) / loading (label swaps to a 3-dot bounce, width locked so no reflow) / success (brief mint check, 600ms, then revert).
- Long-press on primary (600ms) = optional secondary action on some screens (e.g. "claim for later"), shown with a filling progress ring around the button.

### 11.2 Card (`.kc-card`)

```
┌───────────────────────────────┐  2px border #F0DFCF
│ [icon]  Title            [→]  │  radius 24
│         subtitle / meta       │  padding 20
└───────────────────────────────┘  shadow-2
```
- `padding: var(--kc-card-pad)`, `gap: 12`, `border-radius: var(--kc-card-radius)`.
- Entire card is one tap target on kid screens (the trailing chevron is decorative, not a separate hit area).
- Variants: `default` (surface), `tinted` (brand-soft, for "today's focus"), `locked` (60% opacity + lock chip + still tappable to show *why*), `pending` (dashed 2px border, muted), `selected` (brand border + 2% scale).

### 11.3 Chore tile (job board)

```
┌─────────────────────────────────┐
│ 🧹  Vacuum living room     +25  │   ← points pill top-right, gold
│     🛋️ Living room · ~15 min    │
│  ┌─────────┐                    │
│  │ 2 left  │  claimed by Bella  │   ← scarcity/ownership signal
│  └─────────┘                    │
└─────────────────────────────────┘
```
- Icon 40px emoji in a `--kc-surface-2` 56px rounded square.
- Points pill: `--kc-sc` text on `--kc-surface-2` (never gold-on-gold).
- Bounty (high value) variant: 3px mythic border + `⚡ BOUNTY` micro-caps tag + subtle shimmer sweep every 4s.
- Taken state: grayscale 60%, avatar of claimer, no tap.

### 11.4 Stat pill / coin pill

`[🪙 120]` — 32px tall, surface-2 bg, radius pill, icon 20, number `h3` tabular. On change: pill scales 1.08 (`pop`) and a `+N` floats out. EP pill mirrors it with the chevron icon and violet text.

### 11.5 Progress

| Type | Spec |
|---|---|
| Bar | 14px tall, radius pill, track `--kc-surface-3`, fill gradient of the relevant currency, 200ms `spring.pop` on change, optional shimmer sweep for "almost there" |
| Ring | 96–140px, 12px stroke, rotates −90°, used for pet growth on the hero |
| Steps | 4 dots + connecting line; active dot 1.3× and brand-filled; completed = mint check |
| Tier ladder | 5 stacked plates, current one raised 8px with glow, locked ones desaturated |

Always show the **number** next to the bar ("120 / 300"), never a bare visual — kids (and adults) misjudge unlabelled fills badly.

### 11.6 Sheet / modal

- Bottom sheet: radius 32 top only, drag handle 40×4 pill at top-centre, scrim `--kc-scrim`, `settle` spring, dismiss on 35% drag or scrim tap, `overscroll-behavior: contain`.
- Full-screen modal (camera, focus mode, gacha): own header with a single ✕ (44pt), `--kc-bg` background, no nav.
- Max height `92dvh`; content scrolls inside; the action bar is pinned with `padding-bottom: calc(16px + var(--kc-safe-bottom))`.
- Focus trap + `aria-modal` + restore focus on close. Flutter/kid note: **never nest a sheet inside a sheet** — replace content instead.

### 11.7 Toast

Bottom, above nav, radius 16, `--kc-surface` + `shadow-3`, icon + one line + optional action, auto-dismiss 3.5s (5s if it has an action), swipe-down to dismiss, max 1 visible (new replaces old). Never a toast for something the kid must act on — that's a sheet.

### 11.8 Empty & loading states

- Empty: 48px icon in a soft circle, `h3` line, one-sentence `body`, one `soft` button. Tone: encouraging, never "You have no chores" (reads as scolding) → "All clear! New jobs drop tomorrow 🎉".
- Loading: **skeletons that match the real layout** (same card heights), `--kc-surface-2` blocks with a 1.4s shimmer; never a spinner for content (spinners are for actions only).
- Offline: persistent 32px bar under the header, `--kc-pending` bg, "Offline — your claim is saved and will send." Badge on the submit button changes to "Saved".

### 11.9 Keypad / PIN

12-key grid (1–9, 0, delete, biometric slot), keys `72×64`, radius 20, `snap` spring on press, dots 16px that fill with a bounce. No keyboard input on mobile, no visible digits. 3 failed attempts = 30s cooldown with a calm countdown, never a lockout message that implies wrongdoing.

### 11.10 Avatar / pet frame

Circular 56 (row) / 96 (parade) / hero 240. Ring colour = tier plate gradient, 3px. Presence dot bottom-right (mint = checked in today, muted = not). Pet frames add a soft radial glow in dark mode only.

### 11.11 Nav bar

5 tabs: Home · Jobs · Pet · Store · Me. Height 72 + safe area, `--kc-surface-glass` + `backdrop-filter: blur(18px)` + 1px top border. Active tab: filled icon + 2px indicator bar 24px wide + label `caption` 600. Inactive: 24px stroke icon + label at 70% opacity. Badge (mint dot, max "9+") on the tab that needs attention — only one badge at a time, ever.

### 11.12 Parental gate

Hold-to-confirm (1200ms) ring on a 72px button, then a 2-digit math challenge with large keys. Failure returns to the hold screen, no lockout, no logging of the child's attempt as a security event. Visual language shifts to admin tokens (less rounded, denser, no confetti) the moment the gate opens — kids should *feel* they've left their area.

---

## 12. Dark mode, day one

- Toggle: `data-theme="dark"` on `<html>`, three states `system | light | dark` in `localStorage['kc.theme']`, default `system`.
- No-FOUC: 8-line inline script in `index.html` `<head>` sets the attribute before first paint.
- Persist per device, **not** per user (two kids share an iPad; theme is a device preference, not an identity).
- Dark-specific rules:
  1. Cards get `inset 0 1px 0 rgba(255,255,255,.05)` — a top hairline replaces the lighter border's job of separating surfaces.
  2. Pets and avatars get `drop-shadow(0 0 12px rgb(from currentColor r g b / .35))` so they read as backlit.
  3. Charts/bars keep the **500** primitive as fill; only text swaps to the **400**.
  4. No pure `#000` anywhere; no `opacity < .6` on text (it turns to mud on OLED).
  5. Photography (claim photos) gets a 6% white overlay in dark mode — thumbnails of a dim hallway become unreadable otherwise.
- Test matrix: light/dark × 375/430 × 100%/130% text.

---

## 13. Responsive & platform behaviour

- **PWA / iOS:** `viewport-fit=cover`, `env(safe-area-inset-*)` on all fixed bars; `100dvh` not `100vh`; disable double-tap zoom (`touch-action: manipulation`) but **never** `user-scalable=no` (accessibility violation, and iOS ignores it anyway).
- **Android APK (Capacitor):** same CSS; set status bar to transparent, handle hardware back (sheet dismiss before history back).
- **Landscape:** kid app shows a two-column layout (pet left 40%, jobs right 60%) rather than stretching; sheets become centred modals at ≥700px wide.
- **Hover:** only inside `@media (hover: hover)` — never let a hover state stick on touch after a tap.
- **Reduced data:** if `navigator.connection.saveData`, skip Lottie and use CSS sequences; confetti still runs (it's cheap) but at 50% particle count.

---

## 14. Accessibility & kid-ergonomics gate (PR checklist)

- [ ] Every interactive element ≥ 44×44 CSS px, ≥ 8px from its neighbour.
- [ ] One `72px` primary action per kid screen; it is in the bottom third.
- [ ] Text ≥ 14px on kid screens; body copy ≥ 16px.
- [ ] Contrast ≥ 4.5:1 for text, ≥ 3:1 for icons and UI boundaries, in **both** themes.
- [ ] Meaning never carried by colour alone (rarity, tier, status all have words/shapes).
- [ ] `aria-label` on every icon-only control, written as the *action* ("Claim vacuum", not "broom").
- [ ] Live regions: pending → approved announcements via `aria-live="polite"`; never interrupt typing.
- [ ] Focus visible everywhere (`--kc-focus-ring`), logical tab order, sheets trap and restore focus.
- [ ] `prefers-reduced-motion` honoured: no confetti canvas, no springs, no loops.
- [ ] Audio: mute control reachable in ≤2 taps from any screen; no audio required to understand an outcome.
- [ ] Works at 200% text zoom with no clipping of the primary action.
- [ ] Tap targets don't sit within 16px of a destructive action.
- [ ] No countdown timers on rewards; no "you'll lose it" copy anywhere.
- [ ] Time-of-day respect: after 20:00 the app switches to **calm palette** (§15.4) automatically.

---

## 15. Audience adaptation

### 15.1 The three kids are three design targets

| | Isabella, 10 | Jackson, 11 | Tristan, 15→16 |
|---|---|---|---|
| Literal need | icon-first, minimal text | game-like, collection | speed, density, no babyish art |
| Type scale | largest (+1 step) | standard | standard, tighter leading |
| Pet size | hero 240 | hero 200 | hero 160 (they want the *board*) |
| Density | 3 cards/screen | 4 | 6 + filters |
| Motion | max playfulness | high | fast, subtle, no bounce on every tap |
| Copy tone | "You did it!" | "Clean sweep. +25." | "Approved. 25 in." |

Same components, three **density presets**: `kid-young`, `kid-mid`, `teen`. Presets are a class on the app root that adjusts type steps, hero size, card count per row, and motion amplitude (`--kc-motion-scale: 1 | 0.85 | 0.5`). No forked components.

### 15.2 Icon-first rules (pre-readers / low-literacy)

- Every card: icon + label + number. A child who can't read "Vacuum living room" can still find 🧹 + 🛋️.
- Navigation: icon above a 12–14px label (labels help, icons carry).
- The primary action is never icon-only.
- Numbers are always rendered with their currency glyph *and* colour *and* a distinct shape.
- Icons do not change position between states (a card's icon stays top-left when pending/approved) so muscle memory holds.

### 15.3 Teen "Neon" skin (Tristan)

A token override, not a redesign: `[data-skin="neon"]` swaps brand → grape, surfaces to near-black, adds 1px neon outlines, removes the paper texture, drops motion amplitude to 0.5, and replaces confetti with a fast scanline flash. Typography stays (Baloo 2 numbers look great big), but the copy tone is deadpan. This is how the same app stops feeling like a preschool sticker chart.

### 15.4 Calm hours (20:00–08:00, from the nudge quiet-hours rule)

Automatic, reversible, non-blocking: saturation −25% on accents, confetti amplitude halved, pet idle slowed, no sound above priority 5, no red anywhere. It is a *dimming*, not a lockout — chores still work at 8:30pm, they're just quieter.

---

## 16. Implementation notes

### 16.1 File layout

```
src/
  styles/
    tokens.css        ← the file above, imported once in main.tsx
    base.css          ← .kc-app reset, focus ring, pressable primitive
    components/*.css  ← one per component, tokens only
  design/
    motion.ts         ← spring + easing exports, duration constants
    audio.ts          ← BiteQueue
    confetti.ts       ← single canvas controller
```

### 16.2 Theme boot (no flash)

```html
<script>
  (function () {
    var s = localStorage.getItem('kc.theme') || 'system';
    var d = s === 'dark' || (s === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = d ? 'dark' : 'light';
  })();
</script>
```

### 16.3 Tailwind mapping (if used)

```js
theme: { extend: {
  colors: {
    bg: 'var(--kc-bg)', surface: { DEFAULT: 'var(--kc-surface)', 2: 'var(--kc-surface-2)' },
    ink: { DEFAULT: 'var(--kc-text)', muted: 'var(--kc-text-muted)', subtle: 'var(--kc-text-subtle)' },
    brand: { DEFAULT: 'var(--kc-brand-fill)', text: 'var(--kc-brand-text)', soft: 'var(--kc-brand-soft)' },
    ep: 'var(--kc-ep)', sc: 'var(--kc-sc)',
  },
  borderRadius: { card: 'var(--kc-radius-card)', sheet: 'var(--kc-radius-sheet)', pill: '999px' },
  fontFamily: { display: 'var(--kc-font-display)', ui: 'var(--kc-font-ui)', body: 'var(--kc-font-body)' },
}}
```
Never extend with literal hex values — that's how a design system silently forks.

### 16.4 Governance check (CI)

```bash
# fails if a component ships a raw hex or an undefined token
! grep -rnE "#[0-9A-Fa-f]{6}\b" src/components src/screens --include="*.css" --include="*.tsx" \
  || { echo "raw hex in component — use a token"; exit 1; }
node scripts/check-tokens.mjs   # every var(--kc-*) used is defined in tokens.css
```
`check-tokens.mjs` is a 20-line script: parse `tokens.css` for `--kc-*` declarations, collect `var(--kc-*)` uses across `src/`, diff, exit non-zero on any miss. (The token file in this repo already passes: 14 rules / 335 declarations parse clean via `tinycss2`, 240 definitions, 0 undefined references.)

### 16.5 Performance budget

| Metric | Budget |
|---|---|
| First paint, cold, 4G | < 1.8s on an iPhone SE 2 |
| CSS (tokens + base + components) | < 40KB uncompressed |
| Fonts | < 120KB total, 2 preloaded |
| JS (excluding Lottie, lazy) | < 120KB gzip |
| Confetti frame time | < 4ms on A12 |
| Animation jank | zero long tasks > 50ms during a celebration |

---

## 17. What this system deliberately does *not* do

- No illustration style guide for pets — that's `DESIGN-ANNEX.md` §C and the SVG pipeline in BUILD-PLAN. This doc only governs **frames, fills, motion, type** around the art.
- No admin data-viz system beyond bars/rings — the audit log is a table, not a dashboard.
- No marketing/landing page tokens. The PWA is the product.
- No per-screen colour inventions. If a screen "needs" a new colour, it needs a new semantic role, and that's a design-system change reviewed here first.
