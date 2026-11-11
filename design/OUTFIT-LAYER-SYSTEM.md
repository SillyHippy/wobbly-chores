# Outfit & Cosmetic Layer System
**Project:** Kids Chore Chart + Virtual Pet PWA · **Status:** design proposal, with a working rig proof
**Companion docs:** `PET-EVOLUTION-SYSTEM.md` (§1 roster and body archetypes), `GACHA-AND-REWARDS.md` (§7 duplicates/shaders)
**Implements:** SPEC §6 "art approach", DESIGN-ANNEX §B, BUILD-PLAN P3

---

## 0. The claim, in one sentence

> **One accessory SVG, authored once in a 100-unit "slot space", fits every creature — because the transform that places it is derived from anchors that each creature declares about its own body.**

Everything in this document exists to make that sentence true and keep it true as the roster grows from 36 creatures to 60. The economic consequence matters as much as the technical one: a new hat is **one drawing session**, not 36. That is the only reason a big catalogue is affordable (DESIGN-ANNEX §B).

**Status: verified.** A working renderer (`proof/rig-proof.html`) applies this exact math to three body archetypes (blob / biped / quadruped) with all six primary slots and renders correctly. §14 records what the proof showed, including three failures it caught.

---

## 1. Coordinate spaces

There are exactly three, and mixing them up is the main source of bugs. Name them in code.

| Space | Units | Origin | Who authors it |
|---|---|---|---|
| **Canvas space** | 200 × 200, `viewBox="0 0 200 200"` | top-left, y down | nobody — it is fixed |
| **Creature space** | same as canvas | the creature's own anchor set | the character artist |
| **Slot space** | 100 × 100, `viewBox="0 0 100 100"` | per-slot grip point | the cosmetic artist |

### 1.1 Canvas rules

- `viewBox="0 0 200 200"`, `width/height` set by CSS, never by attribute.
- **Ground line `y = 178`.** Every creature's feet rest on it, every shadow ellipse is centred at `cy = 182`. This makes the home-screen parade row align without per-pet nudging.
- Horizontal centre `x = 100`.
- Safe area for hats/auras: `y ∈ [4, 196]`. The validator rejects any accessory whose transformed bounding box leaves the safe area at the largest body class.
- Creatures are drawn **facing the viewer**, symmetric about `x = 100`. Asymmetric poses (tail, wing sweep) are allowed but the *rig* stays symmetric — asymmetric anchors make hat placement drift.
- No `<filter>`, no `<image>`, no external refs. Gradients allowed. Everything must survive `svgo` and inline `<symbol>` embedding.

### 1.2 Why 200 and not 1024

The pet is displayed at 96–220 CSS px. A 200-unit canvas gives ~1.7× headroom at retina on the largest display, keeps path data short, and makes all the anchor numbers small enough to reason about by hand. `viewBox` handles any display size.

---

## 2. Slot space and grip conventions

Each cosmetic is authored in a **100 × 100 box**, with a declared **grip point** — the single point that lands on the slot's anchor. The grip is what makes one artwork portable.

| Slot | Local unit = | Grip point | Extent | Anchor source | Fit class |
|---|---|---|---|---|---|
| `hat` | **head width** | `(50, 70)` = brim line | y 0→70 above the brim | `head.cx`, `head.cy − 0.80r` | head-sized |
| `eyewear` | **head width** | `(50, 50)` = inter-pupil centre | x 4→96, y 32→68 | `eyes` midpoint | head-sized |
| `body` | **torso width × torso length** | `(50, 0)` = collar centre | x 0→100, y 0→100 | `torso.top`, `torso.topW`, `torso.bottom` | torso |
| `held` | **creature height** | `(50, 50)` = hand grip | full prop | `handR` (or `handL`) | prop |
| `back` | **body width × creature height** | `(50, 50)` = spine mount | must exceed body silhouette | `back`, `bodyW` | prop |
| `aura` | **creature height** | `(50, 50)` = body centre | full ring | `aura` | prop |

Three conventions that prevent 90% of misplacement:

1. **The grip is the contact point, not the bounding-box centre.** A hat's grip is where the brim meets the skull, so a tall crown doesn't push the brim down into the eyes.
2. **Art extends in only one direction from a grip where it can.** Hats live entirely *above* y=70. Body garments live entirely *below* y=0. This means a body garment never needs to know how tall the head is.
3. **The slot unit is a body measurement, never a pixel size.** `hat` is in head-widths, so the same file is 0.94× on a capybara and 0.53× on a dragon and both look right.

### 2.1 Extension slots (P4+, same mechanics)

| Slot | Local unit | Anchor | Typical items |
|---|---|---|---|
| `face` | head width | `head.cy + 0.15r` | mustache, blush, face paint, freckles |
| `neck` | torso width | `torso.top` | scarf, bow tie, collar, medal |
| `feet` | creature height | `footL`/`footR` | sneakers, moon boots, roller skates |
| `hand_l` | creature height | `handL` | shield, second prop, balloon |

Ship the six primary slots first. Ten slots is 10× the art surface for maybe 15% more delight; the extension slots are designed but not seeded.

---

## 3. Rig manifest

Per `(species, stage)`. Stage changes proportions (chibi head at Baby), so **a Baby T-Rex has different anchors than an Adult T-Rex** — the manifest is keyed by both.

```ts
type Vec2 = [number, number];

interface RigManifest {
  species: string;                 // 'capybara'
  stage: 'egg'|'baby'|'teen'|'adult'|'elite'|'mega';
  bodyClass: 'blob'|'biped'|'quad'; // picks default fit overrides
  h: number;                        // creature height in canvas units
  bodyW: number;                    // widest body span, for back-item clearance
  head: { cx: number; cy: number; r: number };
  eyes: [number, number, number, number];   // x1,y1,x2,y2  (pupil centres)
  torso: { top: Vec2; topW: number; bottom: Vec2; bottomW: number };
  handL: Vec2; handR: Vec2;
  footL?: Vec2; footR?: Vec2;
  back: Vec2;                       // spine mount for capes/wings/packs
  aura: Vec2;                       // ring centre
  ears?: { x: number; y: number; r: number }[];
  overrides?: Partial<Record<Slot, { dx?: number; dy?: number; sx?: number; sy?: number; rot?: number }>>;
}
```

Real manifest, the one from the proof:

```json
{
  "species": "capybara", "stage": "adult", "bodyClass": "blob",
  "h": 150, "bodyW": 104,
  "head": { "cx": 100, "cy": 96, "r": 46 },
  "eyes": [84, 94, 116, 94],
  "torso": { "top": [100, 124], "topW": 80, "bottom": [100, 174], "bottomW": 100 },
  "handL": [56, 158], "handR": [144, 158],
  "back": [100, 132], "aura": [100, 130],
  "ears": [{ "x": 63, "y": 62, "r": 9 }, { "x": 137, "y": 62, "r": 9 }]
}
```

`overrides` is the escape hatch. If a creature has an unusual skull (a hammerhead, a long snout) the artist nudges one slot without forking the system: `{"hat": {"dy": -6, "rot": -4}}`.

---

## 4. Transform math

### 4.1 The five formulas

Uniform scale where a single measurement defines the size; non-uniform only where the body genuinely differs in two axes.

```
hat                 k   = (2r / 100) × 1.02
                    T   = translate(cx, cy − 0.80r) · scale(k) · translate(−50, −70)

eyewear             k   = (2r / 100) × 1.00
                    T   = translate(ex, ey) · scale(k) · translate(−50, −50)

body                sx  = topW / 100
                    sy  = (bottom.y − top.y) / 100
                    T   = translate(top.x, top.y) · scale(sx, sy) · translate(−50, 0)

held                k   = (h / 100) × 0.55
                    T   = translate(hand.x, hand.y) · scale(k) · translate(−50, −50)

back                sx  = (bodyW / 100) × 1.25      ← clearance, see §14.2
                    sy  = (h / 100) × 0.62
                    T   = translate(back.x, back.y) · scale(sx, sy) · translate(−50, −50)

aura                k   = (h / 100) × 0.92
                    T   = translate(aura.x, aura.y) · scale(k) · translate(−50, −50)
```

### 4.2 Reference implementation

This is the function that rendered the proof sheet. It is the contract:

```ts
const SLOT_SPEC = {
  hat:     { grip: [50, 70], kind: 'head'  },
  eyewear: { grip: [50, 50], kind: 'head'  },
  body:    { grip: [50,  0], kind: 'torso' },
  held:    { grip: [50, 50], kind: 'prop'  },
  back:    { grip: [50, 50], kind: 'prop'  },
  aura:    { grip: [50, 50], kind: 'prop'  },
} as const;

function transformFor(rig: RigManifest, slot: Slot): string {
  const [gx, gy] = SLOT_SPEC[slot].grip;
  const { cx, cy, r } = rig.head;
  const o = rig.overrides?.[slot] ?? {};
  const dx = o.dx ?? 0, dy = o.dy ?? 0;
  const rot = o.rot ?? 0;
  const f = (n: number) => +n.toFixed(4);

  switch (slot) {
    case 'hat': {
      const k = ((2 * r) / 100) * 1.02 * (o.sx ?? 1);
      return `translate(${f(cx + dx)},${f(cy - 0.80 * r + dy)}) rotate(${rot}) ` +
             `scale(${f(k)}) translate(${-gx},${-gy})`;
    }
    case 'eyewear': {
      const k = ((2 * r) / 100) * (o.sx ?? 1);
      const ex = (rig.eyes[0] + rig.eyes[2]) / 2;
      const ey = (rig.eyes[1] + rig.eyes[3]) / 2;
      return `translate(${f(ex + dx)},${f(ey + dy)}) rotate(${rot}) ` +
             `scale(${f(k)}) translate(${-gx},${-gy})`;
    }
    case 'body': {
      const sx = (rig.torso.topW / 100) * (o.sx ?? 1);
      const sy = ((rig.torso.bottom[1] - rig.torso.top[1]) / 100) * (o.sy ?? 1);
      return `translate(${f(rig.torso.top[0] + dx)},${f(rig.torso.top[1] + dy)}) rotate(${rot}) ` +
             `scale(${f(sx)},${f(sy)}) translate(${-gx},${-gy})`;
    }
    case 'held': {
      const k = (rig.h / 100) * 0.55 * (o.sx ?? 1);
      return `translate(${f(rig.handR[0] + dx)},${f(rig.handR[1] + dy)}) rotate(${rot}) ` +
             `scale(${f(k)}) translate(${-gx},${-gy})`;
    }
    case 'back': {
      const sx = (rig.bodyW / 100) * 1.25 * (o.sx ?? 1);
      const sy = (rig.h / 100) * 0.62 * (o.sy ?? 1);
      return `translate(${f(rig.back[0] + dx)},${f(rig.back[1] + dy)}) rotate(${rot}) ` +
             `scale(${f(sx)},${f(sy)}) translate(${-gx},${-gy})`;
    }
    case 'aura': {
      const k = (rig.h / 100) * 0.92 * (o.sx ?? 1);
      return `translate(${f(rig.aura[0] + dx)},${f(rig.aura[1] + dy)}) rotate(${rot}) ` +
             `scale(${f(k)}) translate(${-gx},${-gy})`;
    }
  }
}
```

### 4.3 Verified scale table

Derived from the three proof manifests — this is what "one file, every body" means numerically:

| Slot | Formula | Capybara (r46, h150) | T-Rex (r30, h180) | Dragon (r26, h140) |
|---|---|---|---|---|
| hat | `2r/100×1.02` | **0.938** | **0.612** | **0.530** |
| eyewear | `2r/100` | 0.920 | 0.600 | 0.520 |
| body | `sx, sy` | 0.80, 0.50 | 0.54, 0.64 | 0.50, 0.36 |
| held | `h/100×0.55` | 0.825 | 0.990 | 0.770 |
| back | `bodyW/100×1.25, h/100×0.62` | 1.30, 0.93 | 0.75, 1.12 | 1.15, 0.87 |
| aura | `h/100×0.92` | 1.38 | 1.66 | 1.29 |

A 1.77× spread on the hat scale is exactly the behaviour required: one cowboy-hat file, correct relative size on a round 150-unit plush and a lanky 180-unit dinosaur.

---

## 5. Paint order

One fixed list. Slots are **interleaved with body parts**, not stacked on top — a cape must be behind the body, eyewear must be in front of the eyes.

| z | Layer | Owner |
|---|---|---|
| 5 | `shadow` | system |
| 20 | `aura_back` | aura (back half of ring) |
| 30 | `back_item` | back slot — capes, wings, jetpacks, packs |
| 40 | `tail_back` | creature |
| 50 | `body_base` | creature |
| 54 | `body_markings` | creature (spots, stripes, belly patch) |
| 58 | `body_clothes` | body slot |
| 60 | `arm_back` | creature (the far arm) |
| 65 | `legs` | creature |
| 68 | `body_shading` | creature (soft inner shadow) |
| 70 | `head_base` | creature |
| 72 | `ears` | creature |
| 74 | `muzzle` | creature |
| 76 | `eyes` | creature / X-eyes in skeleton mode |
| 78 | `mouth` | creature |
| 80 | `eyewear` | eyewear slot |
| 82 | `face` | face slot (extension) |
| 84 | `hat` | hat slot |
| 86 | `arm_front` | creature (the near arm) |
| 88 | `held_item` | held slot |
| 90 | `aura_front` | aura (front half) |
| 92 | `fx` | particles, sparkles, fire trail |
| 95 | `ui` | speech-bubble anchor, name plate, status chips |

Rules:
- **`arm_front` is above `hat`** deliberately: a raised arm should occlude the hat brim, not the reverse.
- **`held_item` is above `arm_front`** so a sword reads as gripped rather than floating.
- The aura splits into two halves so it can pass both behind and in front of the body — that single trick is what makes a ring look like it surrounds the pet instead of sitting on it.
- Animations are applied to **wrapper `<g>` elements**, never to individual layers, so a wobble doesn't fight a z-order.

---

## 6. Multi-part garments

A garment can claim more than one slot. This is how capes attach at the shoulders *and* drape behind, and how a hoodie gets a hood behind the head.

```json
{
  "id": "hoodie_purple",
  "slot": "body",
  "parts": [
    { "slot": "body",      "z": 58, "svg": "<path d='M18 0 q32 10 64 0 l8 74 ...'/>" },
    { "slot": "back_item", "z": 30, "svg": "<path d='M50 0 q26 20 22 54 ...'/>" },
    { "slot": "hat",       "z": 84, "svg": "<path d='M22 40 q28 -34 56 0 ...'/>", "optional": true }
  ]
}
```

`optional: true` means the part is skipped if the slot is occupied (hood down when a crown is worn). Resolution order: primary slot wins, optional parts yield, required parts raise a conflict at equip time (§8).

Note the parts carry their own `z` — the hood is `hat`-slot but z84, so it renders above the brim line of a hat it doesn't conflict with.

---

## 7. Fit classes and auto-fit

Three size classes, derived from head width, chosen per creature:

| Class | Head width | Art detail | Example |
|---|---|---|---|
| **S** | < 52 | 2-tone, 1 highlight, no stitching | Frog, Penguin |
| **M** | 52–80 | 3-tone, 2 highlights | Capybara, Fox |
| **L** | > 80 | full detail, stitch lines, shading | Dragon, Dire Wolf |

Artists ship an `M` file; the pipeline auto-derives `S` by dropping the detail group (`<g data-detail>`). This is a *cheapness* mechanism, not a quality one — small creatures at 96px can't resolve stitch lines anyway, and dropping them saves ~40% of path data on the most-rendered creatures.

### 7.1 Ear clearance

Hats that sit at the crown line collide with ears. Handled automatically:

```ts
function needsNotch(rig: RigManifest, hat: HatArt): boolean {
  if (!rig.ears?.length) return false;
  const brimY = rig.head.cy - 0.80 * rig.head.r;
  return rig.ears.some(e => Math.abs(e.y - brimY) < e.r + 4);
}
```

When true, the renderer picks the `notch` symbol variant (`hat#notch`) instead of the plain one. Artists ship two variants only for hats that need it — a beanie never does.

### 7.2 Overrides vs. forking

Priority order, highest first: `rig.overrides[slot]` → `bodyClass` default → formula. Fork an accessory **only** when the shape itself is wrong (a saddle on a quadruped), never for a nudge. If a creature needs more than two overrides, the anchors are wrong — fix the manifest.

---

## 8. Equip rules and conflicts

### 8.1 Slot exclusivity

One item per slot. `hand_l` is the exception that lets a pet hold two props.

### 8.2 Tag-based exclusions

Items declare `tags` and `excludes`; the equip resolver rejects a set that contains any pair of mutually-excluding tags.

| Conflict | Reason |
|---|---|
| `back:wings` ⟂ `back:jetpack` ⟂ `back:cape` | same volume, physics nonsense |
| `hat:helmet` ⟂ `eyewear:*` | helmet visor covers the eye line |
| `body:armor` ⟂ `body:hoodie` | same slot anyway; tagged to give a clear message |
| `aura:void` ⟂ `aura:fire` | two particle systems destroy legibility |
| `face:mask` ⟂ `eyewear` ∧ `face` | a full mask occupies both slots |
| `held:two_handed` ⟂ `hand_l:*` | can't hold a shield and a two-hander |

Error copy is a sentence, not a code: *"The wings need the whole back — pick one!"*

### 8.3 Set bonuses

Wearing a full themed set (e.g. all 3 `wobbly_*` items) grants a **cosmetic-only** flourish (a trail, a nameplate frame). Never a stat bonus — SPEC §6 red #9 forbids stacking gameplay effects, and cosmetics are the safe place for set-collecting.

### 8.4 Persistence and canonical mapping

`design/SCHEMA.sql` already owns `outfits` and `inventory`. **Use them; do not add a loadout table.** Equipping is a flag, not a row: `inventory.equipped = 1` with the canonical partial unique index enforcing one item per slot per target.

| This doc | `outfits` / `inventory` | Notes |
|---|---|---|
| `hat` | `category='hat'`, `layer_slot='head'` | |
| `eyewear` | `category='face'`, `layer_slot='eyes'` | **new `layer_slot` value required** (D7) |
| `body` | `category='outfit'`, `layer_slot='body'` | |
| `held` | `category='held'`, `layer_slot='held'` | **new category + slot required** (D7) |
| `back` | `category='back'`, `layer_slot='back'` | |
| `aura` | `category='aura'`, `layer_slot='aura'` | |
| `face` (ext.) | `category='face'`, `layer_slot='face'` | shared with eyewear at the DB level; see conflict note |
| `feet` (ext.) | `category='outfit'`, `layer_slot='body'` | shoes ride the body layer until a `feet` slot exists |
| — | `category='skin'`, `layer_slot='skin'` | palette skins (§11.1) |
| — | `category='house'`, `layer_slot='house'` | pet houses, `applies_to='house'` |

**Two CHECK-constraint additions (D7).** Canonical `outfits.category` and `inventory.slot` have no `held`, and `layer_slot` has no `eyes`. Without them, a sword cannot be inventoried and glasses collide with moustaches:

```sql
-- PRE-BUILD: edit SCHEMA.sql in place (no data to preserve).
-- SHIPPED: 12-step rebuild, because SQLite cannot ALTER a CHECK.
category    IN (..., 'held')
layer_slot  IN (..., 'eyes', 'held')
inventory.slot IN (..., 'eyes', 'held')
```

**Why `eyes` is worth the extra value:** with one shared `face` slot, "sunglasses + moustache" is impossible — and that combination is the single most-requested kid look. Two slots cost one enum value and one z-index (§5), and they keep the paint order honest.

**Item payload.** The `grip` point, tags, excludes and fit-class override live in `outfits.effect_json`:

```json
{ "grip": [50, 70], "tags": ["hat:helmet"], "excludes": ["eyewear:*"], "z": 84, "fitClass": "M" }
```

`svg_key` points at the symbol in the registry (§11.1). Nothing about placement is stored per-creature — that is the whole point of §4.

### 8.5 Reading the loadout

No join table. The loaded set is one indexed read:

```sql
SELECT o.layer_slot, o.svg_key, o.effect_json
FROM inventory i JOIN outfits o ON o.id = i.outfit_id
WHERE i.user_id = ? AND i.equipped = 1
  AND i.target_kind = ? AND i.target_id = ?;
```

Memoised per `(target_kind, target_id, MAX(inventory.updated_at))`, which is the cache key in §11.2. The avatar and each pet read the same query with a different `target_id`, which is why one catalogue serves both.

Loadouts are validated **server-side on write** (the client can be stale or hostile). A rejected item is dropped silently and the response returns the corrected loadout — never an error screen for a kid.

---

## 9. Auras, trails and particles

Auras are the one slot where SVG alone isn't enough.

| Effect | Technique | Budget |
|---|---|---|
| Sparkles | 6 `<circle>`, staggered CSS `opacity`/`translate` keyframes | ≤ 8 nodes |
| Fire trail | 4 layered flame paths, `filter: blur(2px)` on one, 1.4s loop | ≤ 6 nodes |
| Lightning | 1 polyline, `stroke-dasharray` draw-in, 0.9s, 3s pause | ≤ 3 nodes |
| Snow | 10 `<circle>` drifting on 2 speeds | ≤ 12 nodes |
| Void | 1 dashed ellipse rotating + 5 orbiting dots | ≤ 8 nodes |

Hard rules:
- **No canvas, no WebGL, no rAF loop.** Pure CSS so it survives a backgrounded tab and costs nothing when off-screen.
- `prefers-reduced-motion: reduce` → static snapshot (the first frame of each animation) and drop particle count to 2.
- Max **2 simultaneous animated cosmetics** per pet (aura + one trail). More and a 96px pet becomes noise.
- Effects are `aria-hidden` and never the only signal of anything.

---

## 10. The Wobbly avatar rig

Same system, one humanoid manifest. The avatar is the reason the catalogue pays for itself twice.

```json
{
  "species": "wobbly_avatar", "stage": "adult", "bodyClass": "biped",
  "h": 176, "bodyW": 56,
  "head": { "cx": 100, "cy": 54, "r": 30 },
  "eyes": [90, 50, 110, 50],
  "torso": { "top": [100, 88], "topW": 54, "bottom": [100, 148], "bottomW": 60 },
  "handL": [66, 130], "handR": [134, 130],
  "footL": [86, 178], "footR": [114, 178],
  "back": [100, 110], "aura": [100, 120]
}
```

Differences from pets:
- The avatar has **legs and feet**, so `feet` and `body` (trousers vs top) are separate garments. Pets only get `body`.
- Noodle limbs are **separate groups** (`arm_l`, `arm_r`, `leg_l`, `leg_r`) so the idle wobble can lag each limb by 80ms — that lag is the entire Wobbly Life feel.
- Hair is a `hat`-slot item with `layer: 'under'`, so a cap replaces it and a halo sits above it.

```css
@keyframes wobble { 0%,100%{transform:rotate(-1.4deg)} 50%{transform:rotate(1.4deg)} }
.avatar .limb-l { animation: wobble 2.2s ease-in-out infinite; }
.avatar .limb-r { animation: wobble 2.2s ease-in-out infinite; animation-delay: -80ms; }
```

---

## 11. Asset pipeline and performance

### 11.1 Authoring → shipping

```
Figma frame 100×100 per item
  → export SVG (outline strokes, no effects)
  → palette-token pass: fills become CSS vars (`--kc-item-a` / `-b` / `-c`)
  → svgo --multipass (target ≤ 1.4 KB per item)
  → registry JSON: { id, slot, grip, tags, rarity, price, svg }
  → served as one spritesheet JSON per season, cached immutable
```

Palette tokens are what make **colour skins** free: a `galaxy` skin is `<g style="--kc-item-a:#6b4fd8;--kc-item-b:#a78bfa">` wrapped around the same paths. Item-local vars are prefixed `--kc-item-*` to match `tokens.css` and to guarantee they never shadow a global token. Ten skins, zero new art.

### 11.2 Render performance

| Concern | Mitigation |
|---|---|
| Re-parse on every state change | memoise the composed SVG string per `(species, stage, mood, loadoutHash)`; 40-entry LRU |
| Layout thrash on the parade row | `contain: layout paint` on each pet card |
| Animation cost | animate `transform`/`opacity` only; never `d` or `filter` per frame |
| Node count | hard cap ~150 nodes/pet, enforced by the validator |
| Dark mode | pets use `--kc-glow-brand` box-shadow, not a second asset set |

A full home screen (5 pets + 5 avatars + bubbles) budgets **under 900 DOM nodes and 0 rAF loops**.

### 11.3 Caching

Loadout changes invalidate one memo key. Cosmetics are immutable by id, so the registry can be `Cache-Control: immutable` and versioned by season. A kid changing a hat must feel instant — under 16ms — which memoisation delivers because only one group's transform changes.

---

## 12. Authoring checklist

Give this to whoever draws. Every line is a real failure the system can't fix in code.

- [ ] Canvas 200×200, feet on `y = 178`, centred on `x = 100`.
- [ ] No `<image>`, `<filter>`, external hrefs, or embedded raster.
- [ ] Body drawn in **separate named layers** matching §5 (`body_base`, `body_markings`, `head_base`, `ears`, `muzzle`, `eyes`, `mouth`, `arm_back`, `arm_front`, `legs`, `tail_back`).
- [ ] Manifest emitted with `head`, `eyes`, `torso`, `hands`, `back`, `aura`, `h`, `bodyW`.
- [ ] **Skeleton variant keeps the skull inside the head bounding circle** — otherwise hats float (see §14.3).
- [ ] Bone palette is `#EFE7D4` / `#C9BFA6` / `#8D8577`; never pure white.
- [ ] Eyes are symmetric about `x = 100` and level within 1 unit.
- [ ] Ears declared in `ears[]` so hats can notch around them.
- [ ] Both a `hood-up` and `hood-down` variant if the creature wears hats by default.
- [ ] `data-detail` marks optional stitching/highlight groups for the S-class derive.

### 12.1 Validator (`validate-rig.ts`, run in CI)

Fails the build on:
1. Any anchor outside `[0,200]` or missing required keys.
2. `head.r < 8` or `> 70` (surely a typo).
3. `torso.bottom.y − torso.top.y < 12` (garments would collapse).
4. `bodyW < 2 × head.r × 0.8` (back items will be occluded — §14.2).
5. Any accessory's transformed bbox leaving the safe area at class L.
6. Node count > 150 for the default loadout.
7. `eyes` midpoint more than 4 units from `head.cy` (hat/glasses misregistration).
8. Skeleton layer missing `skull` or `ribs` group ids.

---

## 13. Catalogue

Prices in SC. Source: `S` store · `D` draw-only · `B` bundle/milestone · `W` Wobbly signature (SPEC §5).

### Hats

| Item | Rarity | Price | Source | Note |
|---|---|---|---|---|
| Backwards Cap | W | 70 | S | |
| Propeller Cap | W | 90 | S | propeller spins on idle |
| Chef Hat | W | 110 | S | W |
| Miner Hat | W | 130 | S | lamp glows in dark mode |
| Cowboy Hat | B | 120 | S | |
| Wizard Hat | B | 140 | S | |
| Headphones | B | 160 | S | muted notes float |
| Jelly Hat | B | 220 | D | wobbles 2× amplitude |
| Cheese Hat | B | 260 | S | W |
| Disco Hat | B | 300 | D | W, sparkle burst on tap |
| Halo | G | 480 | B | 7-day streak reward |
| Crown | G | 520 | S | nameplate frame |

### Eyewear

| Item | Rarity | Price | Source |
|---|---|---|---|
| Eye Patch | W | 60 | S |
| Nerd Glasses | W | 70 | S |
| Sunglasses | W | 90 | S |
| 3D Glasses | W | 100 | S |
| Star Shades | B | 180 | S |
| Ski Goggles | B | 200 | S |

### Body

| Item | Rarity | Price | Source |
|---|---|---|---|
| Pajamas | W | 120 | S |
| Hoodie | B | 150 | S |
| Lab Coat | B | 180 | S |
| Karate Gi | B | 200 | S |
| Ninja Suit | B | 230 | S |
| Jersey (custom number) | B | 240 | S |
| Superhero Suit | B | 260 | S |
| Tuxedo | G | 320 | S |
| Astronaut Suit | G | 420 | S |

### Held

| Item | Rarity | Price | Source |
|---|---|---|---|
| Balloon | W | 60 | S |
| Giant Lollipop | B | 140 | S |
| Sword | B | 170 | S |
| Skateboard | B | 190 | S |
| Wand | B | 210 | S |
| Fishing Rod | B | 230 | S |
| Boombox | B | 280 | D |

### Back / feet

| Item | Slot | Rarity | Price | Source |
|---|---|---|---|---|
| Backpack | back | B | 160 | S |
| Wings | back | G | 480 | S |
| Jetpack | back | G | 620 | B · W |
| Sneakers | feet | B | 130 | S |
| Roller Skates | feet | B | 240 | S |
| **Moon Boots** | feet | G | 600 | B · W |

### Auras & skins

| Item | Slot | Rarity | Price | Source |
|---|---|---|---|---|
| Sparkles | aura | G | 380 | S |
| Snow | aura | G | 420 | S |
| Lightning | aura | G | 460 | D |
| Fire Trail | aura | G | 520 | D |
| Void | aura | P | 900 | D |
| Neon skin | skin | G | 300 | S |
| Glitch skin | skin | G | 550 | D |
| Rainbow skin | skin | P | 650 | D |
| Galaxy skin | skin | P | 700 | D |
| Gold skin | skin | P | 800 | D |

50 items across 8 categories, all fitting all 36 creatures and the 5 avatars. At the median earning rate (`GACHA-AND-REWARDS.md` §12) a kid buys a Blue item roughly every 3 days and a Gold every 2–3 weeks.

---

## 14. Proof results

Built and rendered: `proof/rig-proof.html`. Three body archetypes × bare/fitted, plus skeleton mode. All six primary slots, one shared accessory set.

**What it confirmed:** hats register on the crown line on all three bodies; eyewear lands on the eye line; body garments cover the torso; held props sit in the hand; aura rings centre on the body. The scale spread (§4.3) is visually correct at both extremes.

**Three failures it caught — each is now a rule above:**

### 14.1 Two-point similarity distorts garments
The first implementation scaled the body garment uniformly from `dist(shoulder, hip)`. A capybara torso is 34 units long but 80 wide, so the shirt rendered **34 units wide** — a scarf, not a shirt. Fixed by splitting into `sx = topW/100`, `sy = length/100` (§4.1). **Rule: garments deform non-uniformly.**

### 14.2 Back items vanish on wide bodies
A cape at `0.72 × height` sat entirely inside the capybara's 104-unit silhouette and was **completely invisible** — not a layering bug, a sizing bug. Fixed by driving back-item width from `bodyW` with **1.25× clearance**, so edges always peek out. **Rule: a back item must be scaled to the creature's body width, never to creature height alone.**

### 14.3 A recoloured body is not a skeleton
Recolouring the live body bone-white produced something that read as a **white animal**. Worse, deleting the body group to draw bones removed the *head silhouette*, so hats floated in empty space above the skull. Fixed by (a) a dedicated bone layer with ribs/spine/skull paths, and (b) requiring the skull to occupy the head bounding circle. **Rule: skeleton mode is a separate layer set that must preserve head and torso anchors** (`PET-EVOLUTION-SYSTEM.md` §5.3).

These three are why the checklist in §12 exists. Each cost one render iteration to find and would have cost a full art pass to find after 36 creatures were drawn.

---

## 15. Acceptance criteria

- [ ] One hat file renders correctly on all three body classes with no per-creature art.
- [ ] `validate-rig.ts` fails on a manifest missing `torso` or with `bodyW` too small for back items.
- [ ] A body garment on a 34-unit torso covers the torso (non-uniform scale, not a scarf).
- [ ] A cape is visible on the widest body class (clearance rule).
- [ ] Layering: eyewear in front of eyes, cape behind body, held prop in front of the near arm.
- [ ] Skeleton loadout keeps hat/glasses/outfit equipped and correctly positioned.
- [ ] Equipment change reflects on screen in < 16ms (memoised).
- [ ] Server rejects a conflicting loadout and returns a corrected one without an error screen.
- [ ] `prefers-reduced-motion` renders a legible static pet with no animation.
- [ ] Full home screen (5 pets + 5 avatars) stays under 900 DOM nodes and runs no rAF loop.
