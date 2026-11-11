# AI Photo Verification — Pre-Screening Pipeline
**Status:** DESIGN PROPOSAL · P2 optional module · **requires Joseph sign-off before any build**
**Date:** 2026-11-11 · Companion to `SPEC.md` v1 §4, §7, §11

---

## 0. Read this first — conflict with a locked decision

SPEC §4 is titled *"Claim & review flow (**no photo proof**; adult inspection)"*. The locked-decisions
record repeats it: *"no photos; kid claims via chore-specific observable checklist."* P1 is **mandatory
inspection on everything**.

This document therefore designs photo verification as a **separate, opt-in, additive evidence layer**,
not a replacement for the checklist and not a change to P1. Concretely:

| Rule | Enforcement |
|---|---|
| P1 ships with zero photo code | This module is P2+ only, behind `features.verification = false`. (The upload lane itself is `features.attachments = false` — OFFLINE-SYNC §9 — so the two flags are independent: you can have attachments without AI) |
| The checklist remains the contractual proof | A claim is still valid with checklist only; photos are *extra evidence* |
| Photos can be required per-chore, by admin | `chore.photo_policy ∈ {off, optional, required}` — default `off` |
| AI never gates the claim | Every claim reaches a human regardless of AI output (§7, §11) |
| AI never auto-approves | No vision-driven auto-approve path exists in code. Trust-ladder auto-approve (P2) is driven by **human** history only |
| Turning the module off is safe at any moment | Pipeline is strictly additive; disable → queue falls back to today's flow with zero data loss |

**Why this module exists anyway:** the reason P1 dropped photos is *admin burden*, not principle. A
parent reviewing 20 claims/day cannot afford 40 seconds each on photos. If AI can make photo review
*cheaper than checklist-only review*, the original objection disappears. That is the entire thesis, and
§10 defines the measurement that proves or kills it.

**Joseph's decision required:** (a) do we add photos at all, (b) default `photo_policy` per chore class,
(c) whether photos are retained or annotated-then-deleted (§15).

---

## 1. Goals / non-goals

### Goals
1. **Cut photo-review time**, measured: median seconds-per-claim from a no-AI photo baseline (~38s) to
   ≤ 7.5s. See §10 for why "5x" must be measured against *photo review*, not against P1's photo-free flow.
2. **Surface the 10% of claims that need a real look** — reject nothing, hide nothing, order everything.
3. **Catch the specific adversarial cases kids actually attempt** (reused photo, sibling's room, blur,
   dark, screenshot, not-my-room) with cheap deterministic checks before spending a model call.
4. **Never punish a child for a bad photo.** Retake requests are free, capped, and never touch the
   recheck-penalty ledger.
5. **Produce a labeled dataset as a by-product** so accuracy is measurable rather than asserted.

### Non-goals
- ❌ Auto-approval. Not in this module, not ever from vision.
- ❌ Auto-rejection. AI output is a *hint*; only a human writes `sent_back`.
- ❌ Face recognition, person identification, emotion detection, or any analysis of a human in frame.
  A person in frame → **stop, don't store, ask for a retake** (§15).
- ❌ Detecting AI-generated images. No local detector is reliable; claiming one would be dishonest.
  We detect *implausibility* instead (§6.5).
- ❌ Video, live camera capture, or continuous monitoring.

### Success metrics (all must hold to keep the module on)

| Metric | Target | Kill threshold |
|---|---|---|
| Median review time per photo claim | ≤ 7.5 s | > 15 s for 2 consecutive weeks |
| FAST-lane precision (human approved unchanged) | ≥ 0.97 | < 0.93 over a 50-claim window |
| Retake-request rate | ≤ 12% of claims | > 25% (module is annoying kids) |
| Parent "AI was wrong 👎" rate | ≤ 5% of reviewed claims | > 10% |
| Human approval rate, blind vs annotated | Δ ≤ 4 pts | Δ > 8 pts (automation bias — §11.3) |
| Model cost | ≤ $2/mo | > $10/mo with no measured benefit |

---

## 2. Architecture

```
┌─ CLIENT (PWA / APK) ────────────────────────────────────────────────────────┐
│  capture → worker strips EXIF/GPS → 1600px → JPEG q0.82                      │
│  → IndexedDB `attachments` + `attachment.upload` in outbox (OFFLINE-SYNC §9) │
│  → claim payload carries attachment_ids[] immediately                        │
│  offline: photos queue in their own lane, claims never block on a JPEG       │
└───────────────────────────────┼─────────────────────────────────────────────┘
                                │  POST /api/v1/attachments/:id   (client-minted UUID)
┌─ BUN SERVER ──────────────────▼─────────────────────────────────────────────┐
│  S0  INTAKE        server re-encode (SECURITY §9.3) · role tag · store blob  │
│  S1  PRE-FLIGHT    deterministic, no model:  blur · exposure · dupe · EXIF   │
│                    · screenshot · aspect · person-heuristic                    │
│         │                                                                     │
│         ├── hard fail ──────────────► RETAKE lane (free, no penalty)          │
│         │                                                                     │
│  S2  PREP          resize 768px long edge · normalise · attach rubric         │
│  S3  MODEL         vision call, JSON-schema constrained, temp 0               │
│  S4  SCORE         server-side weighted score from criteria (NOT model's own  │
│                    number) · merge deterministic flags · assign lane          │
│  S5  ANNOTATE      write verification_run + criteria + queue position         │
│  S6  QUEUE         lane sort → admin review queue                             │
└───────────────────────────────────────────────────────────────────────────────┘
                                │
┌─ ADMIN REVIEW UI ─────────────▼─────────────────────────────────────────────┐
│  lane-grouped cards · AI annotation panel · one-tap approve / send-back      │
│  feedback buttons: 👍 correct · 👎 AI was wrong · 🔍 need bigger photo        │
└───────────────────────────────────────────────────────────────────────────────┘
```

**Hard architectural rule:** S1–S5 are *best-effort*. Any exception → claim enters the normal queue
with `annotation_status = 'failed'` and looks identical to a P1 claim. No claim is ever blocked by this
pipeline. The pipeline is a **pure function of stored blobs → annotations**, replayable, idempotent on
`(claim_id, photo_set_hash)`.

---

## 3. S0 — Intake rules

Photos arrive through the shared attachment lane (`OFFLINE-SYNC` §5.3, §9), **not** through a
claim-specific upload endpoint. The claim carries `attachment_ids[]`; the pipeline reads the set,
tags roles, and runs. This keeps one storage contract, one retention job, and one signing scheme
(`SECURITY` §9.4) for every image in the app.

```ts
type ClaimPhotoRef = {
  attachment_id: string;      // client-minted UUID; server upserts, retries are no-ops
  role: 'after' | 'before';
  captured_at?: string;       // advisory only — server clock wins for all decisions
};
```

| Check | Rule | On fail |
|---|---|---|
| MIME | magic-byte sniff (never the declared mime), `image/jpeg`/`png`/`heic` | 415, no claim change |
| Size | ≤ **8 MB** uploaded (SECURITY §9.3 `MAX_IN`), ~250 KB after server re-encode | 413 |
| Dimensions | ≥ 640×480 **after** re-encode | "too small to see — get closer?" |
| Count | 1 `after` required; 1 `before` optional; max 2 per claim | reject extra |
| EXIF | **re-encode, not strip** — `sharp` decode→encode drops EXIF/XMP/IPTC/GPS/maker notes and MPF sub-images (SECURITY §9.3). A file still matching a GPS block after ingest is a bug, not a client fault | 500 + alert; never store |
| Filenames | never stored or echoed — `<uuid>.jpg` only. `IMG_4821_from_room.heic` is itself a leak | renamed |
| Replay | `attachment_id` (client UUID) upsert; re-upload is a no-op | idempotent 201 |
| Dupe run | `(claim_id, photo_set_hash, prompt_hash)` unique on `verification_runs` | idempotent 200, no second model call |

Blobs live outside the web root (`/var/lib/wobbly/attachments/<uuid>.jpg`), served only via the
5-minute signed URL in `SECURITY` §9.4. SQLite holds metadata; the filesystem holds bytes.

---

## 4. S1 — Deterministic pre-flight (no model, ~120 ms, free)

These run on every photo and produce the `evidence_quality` score `E ∈ [0,1]`. They are the highest
value-per-millisecond part of the whole pipeline — they catch junk before it costs money and they are
explainable to a kid ("the picture is too dark" beats "the AI thinks…").

### 4.1 Blur — variance of Laplacian

```ts
// grayscale, 512px long edge, 3x3 Laplacian, variance of response
const blurScore = varianceOfLaplacian(gray);   // typical: sharp room ≈ 180–900, soft ≈ 40–120
```
Threshold is **per-chore-class**, because a bed sheet is low-texture and a cluttered floor is not:
`bedroom:120 · floor:150 · dishes:200 · default:150`. Below threshold → `blurry` flag.

### 4.2 Exposure

Histogram on the same 512px gray:
- `mean < 45` → `too_dark`
- `mean > 225` or clipped-highlight fraction > 18% → `too_bright`
- `p05 > 200` (almost nothing dark) → `washed_out`

### 4.3 Duplicate / replay — perceptual hashing

| Detector | Method | Catches |
|---|---|---|
| Exact | `sha256` | re-upload of identical bytes |
| Near-dup | 64-bit **dHash**, Hamming ≤ 6 | re-saved, re-compressed, lightly cropped |
| Crop-resist | dHash of 5 regions (center + 4 quadrants), any region Hamming ≤ 5 | "cropped out the mess" |
| Cross-claim | compare against this user's hashes from the last **90 days**, all claims | yesterday's clean-room photo re-used |
| Before-vs-after | dHash(after) vs dHash(before) Hamming ≤ 8 | "took one photo and submitted it twice" — no work visible |
| Cross-user | compare against *all* users' last 30 days | sibling's photo submitted by another kid |

dHash is 64 bits; a 90-day window at ~4 claims/day × 2 photos = ~720 hashes/user — a linear scan is
trivial, and Hamming over `BigInt` is a couple of XOR/popcount ops. No vector DB needed at this scale.

### 4.4 Screenshot / non-camera heuristic

Score 0–3, flag at ≥2:
1. Aspect ratio matches a common device resolution (±2px) — 1170×2532, 1284×2778, 1080×2400, 1440×3200…
2. Flat uniform band in the top 4–7% of rows (status bar / browser chrome) with near-zero variance.
3. No camera-noise signature: `σ` of a high-pass filter below the floor typical of a phone sensor at that ISO,
   **and** PNG/no-EXIF.

Also flags `screen_photo` (moiré: strong periodic peaks in the 2D FFT at high frequency) for the case
where the kid photographs a screen showing a clean room.

### 4.5 Timestamp sanity

`captured_at` (from EXIF if present) vs claim `submitted_at`:
- `captured_at` > 30 min before `created_at` of the claim → `stale_photo` flag (not a fail; kids take the
  photo then fill the checklist).
- `captured_at` > 24 h old → `old_photo` flag.
- Missing EXIF after client-side capture → ignore (iOS strips on some paths). Never a fail on its own.

### 4.6 Person-in-frame heuristic (coarse, deliberately conservative)

Skin-tone-cluster fraction in the central 60% of the frame above 22% → `possible_person`. This is a
**flag, not a face detector**. It exists only to route to the "someone's in the picture" retake so we
never send an identifiable child's face to a model provider. Conservative by design: false positives
cost one retake; false negatives are caught by the model's own `person_present` field (§5.4).

### 4.7 Evidence quality score

```
E = 1.0
  − 0.55 if blurry        − 0.45 if too_dark
  − 0.30 if too_bright    − 0.20 if washed_out
  − 0.40 if screen_photo  − 0.25 if too_small
  − 0.60 if near_duplicate (same-claim or before==after)
  − 0.50 if cross_claim_duplicate
  − 0.25 if possible_person
clamp(E, 0, 1)
```

`E < 0.40` → immediate RETAKE lane, no model call, no cost. This is what makes the economics work:
**~35–45% of junk photos never reach a token.**

---

## 5. S2/S3 — Model call

### 5.1 Image preparation

- Long edge → **768 px** (a 1024px "detail" pass only for `dishes` and `floor`, where small items matter).
  At 768px, a typical room photo is ~1.1k vision tokens; two images ≈ 2.2k.
- Convert to sRGB JPEG q82. No sharpening (sharpening inflates blur scores if ever re-run).
- **Before-photo is sent only if present and only as a second image.** It is context, never the subject.

### 5.2 Prompt assembly

The prompt is **assembled from the chore record**, never hand-written per claim. Four template families
cover the roster; anything else uses the parametric generator (§5.6).

```
SYSTEM  ← shared preamble  (§5.3)
USER    ← template body    (§5.4–5.6)
          + resolved rubric (criteria ids, weights, wording derived from chore.steps[])
          + room_tag, points at stake, capture window
⚠ NEVER included: child name, age, user id, tier, prior AI verdicts (anchoring),
   or anything about the child's history. The model sees a room, a rubric, and nothing about a person.
```

### 5.3 Shared system preamble (verbatim)

```
You are a visual inspection assistant for a family chore app. You look at photos of rooms
and report what you can and cannot see. You are NOT a judge and you do not decide anything.

RULES — follow all of them:
1. Judge ONLY what is visible in the image. Never assume, never infer from what is "probably" there.
2. If you cannot see a thing clearly, its verdict is "unclear". Do not guess pass or fail.
3. Do not describe or comment on any person, face, or body part. If any person is visible,
   set person_present=true and stop evaluating: all criteria become "unclear".
4. Do not comment on cleanliness of the home, the quality of parenting, the child, or the effort.
   Report observable facts about objects and surfaces only.
5. Do not estimate a percentage. Do not write a summary verdict in prose. Fill the JSON schema.
6. Evidence strings must be ≤ 120 characters and must name what you saw: "duvet pulled smooth,
   2 pillows upright", not "bed looks fine".
7. If the photo appears to be of a screen, a different room, or a stock/printed image, set
   scene_matches_expected=false and explain in one clause.
8. Output JSON only. No markdown fences, no prose before or after.
```

### 5.4 Template A — Bedroom / bed made

```
TASK: Inspect an after-chore photo of a BEDROOM. The child's claimed chore: "Make bed".

You receive 1 or 2 images. Image 1 is ALWAYS the after photo. Image 2, if present, is the
before photo (messy). Judge the AFTER photo against the criteria. Use the before photo only to
understand the starting state and to notice whether the after photo shows any change at all.

CRITERIA (evaluate each independently):
  c1 (w=3) Duvet/comforter covers the mattress with no large bunched or folded-back section.
  c2 (w=2) Pillows are at the head of the bed and upright, not on the floor.
  c3 (w=2) No clothing, toys, or dishes on top of the bed.
  c4 (w=1) Bed is roughly centered/aligned to the wall or frame, not shoved askew.
  c5 (w=3) Floor area visible in the frame has no clothes, trash, or dishes on it.

For each criterion return verdict ∈ {pass, fail, unclear} + confidence 0..1 + evidence ≤120 chars.

Then set:
  overall.verdict_hint ∈ {approve, review, retake}
    approve = every criterion pass and you are confident
    review  = mixed, or any criterion unclear that matters
    retake  = the photo cannot support a judgement at all (too dark/blurry/far/wrong room/person)
  overall.confidence 0..1
  notes_for_parent ≤180 chars, plain and factual, e.g. "Bed made; 3 shirts still on the floor by the door."
  retake_instruction: if verdict_hint=retake, one short friendly sentence for a child, else null.
    e.g. "Step back a bit so I can see the whole bed and the floor."
```

### 5.5 Template B — Floor cleared / vacuumed

```
TASK: Inspect an after-chore photo of a FLOOR in a {room_tag}. Chore: "Clear and vacuum the floor".

CRITERIA:
  c1 (w=3) No loose items on the floor: clothes, toys, cords, boxes, trash, pet items.
  c2 (w=3) The floor surface is visible across at least 70% of the frame (not blocked by furniture
           or a wall — a photo of a wall is not a photo of a floor).
  c3 (w=2) Vacuum lines or a uniformly clean surface are visible; no visible crumbs, hair tufts or debris.
  c4 (w=2) Edges and corners in frame are clear (under/behind furniture legs, along baseboards).
  c5 (w=1) If the chore included "move furniture", the furniture has visibly moved: feet/pads are on a
           clean patch, or the item sits at a different angle than the before photo.

Extra rule for c2: if camera angle is nearly parallel to the floor (horizon line in the top 15% of the
frame), set c2=unclear regardless of contents and note "angle too low to judge floor coverage".
```

### 5.6 Template C — Dishes / kitchen

```
TASK: Inspect an after-chore photo of a KITCHEN sink area. Chore: "Do the dishes".

CRITERIA:
  c1 (w=3) Sink basin is empty of dishware (a drain strainer, sponge, or soap is fine).
  c2 (w=2) No dishware stacked beside the sink or on the counter within the frame.
  c3 (w=2) Counter around the sink is wiped: no food residue, no standing water rings, no crumbs.
  c4 (w=2) Drying rack, if present, holds clean items and is not overflowing onto the counter.
  c5 (w=1) Trash/food scraps are not left in the basin or on the drainboard.

Extra rule: dishes in a drying rack are a PASS for c1 — drying is part of done. Do not fail a child
for a rack full of clean dishes.
```

### 5.7 Parametric generator (everything else)

```ts
export function buildVerificationPrompt(chore: Chore, opts: {
  imageCount: 1 | 2; roomTag: string; photoPolicy: 'optional' | 'required';
}): { system: string; user: string } {
  const criteria = chore.steps.map((step, i) => ({
    id: `c${i + 1}`,
    weight: i === 0 ? 3 : 2,          // first step is the headline outcome
    text: observableRewrite(step),     // see below
  }));

  const user = [
    `TASK: Inspect an after-chore photo. Room: ${opts.roomTag}. Chore: "${chore.title}".`,
    opts.imageCount === 2
      ? 'Image 1 is the AFTER photo. Image 2 is the BEFORE photo. Judge the AFTER photo.'
      : 'There is one image: the AFTER photo.',
    '',
    'CRITERIA (evaluate each independently, from the image only):',
    ...criteria.map(c => `  ${c.id} (w=${c.weight}) ${c.text}`),
    '',
    'Each criterion needs: verdict ∈ {pass,fail,unclear}, confidence 0..1, evidence ≤120 chars',
    'naming the specific object or surface you saw.',
    '',
    'Also return scene_matches_expected (is this actually a ' + opts.roomTag + '?), person_present,',
    'overall.verdict_hint ∈ {approve,review,retake}, overall.confidence, notes_for_parent ≤180 chars,',
    'and retake_instruction (a short friendly sentence for a child) when verdict_hint is retake.',
    'Return JSON only.',
  ].join('\n');

  return { system: SHARED_PREAMBLE, user };
}
```

`observableRewrite()` is a **build-time lint, not a runtime LLM call**: chore steps must already be
observable per SPEC §4.7 ("couch moved out, floor visible under it"). The admin chore editor runs a
weak heuristic — reject steps containing *tried, properly, thoroughly, well, enough, all of it, neat* —
and shows a warning: *"This step isn't something a camera can see. Try: 'couch pulled out, floor under it visible.'"*
Rendered example for `dishes`/`optional`:

```
TASK: Inspect an after-chore photo. Room: kitchen. Chore: "Do the dishes".
There is one image: the AFTER photo.

CRITERIA (evaluate each independently, from the image only):
  c1 (w=3) Sink basin empty of dishware.
  c2 (w=2) No dishware stacked beside the sink or on the counter.
  c3 (w=2) Counter around sink wiped, no food residue or water rings.
  c4 (w=2) Drying rack not overflowing onto the counter.
  c5 (w=1) No food scraps in the basin or on the drainboard.

Each criterion needs: verdict ∈ {pass,fail,unclear}, confidence 0..1, evidence ≤120 chars
naming the specific object or surface you saw.

Also return scene_matches_expected (is this actually a kitchen?), person_present,
overall.verdict_hint ∈ {approve,review,retake}, overall.confidence, notes_for_parent ≤180 chars,
and retake_instruction (a short friendly sentence for a child) when verdict_hint is retake.
Return JSON only.
```

### 5.8 Output contract

Constrained decoding against this schema (JSON Schema `strict`/grammar-constrained where the provider
supports it; otherwise `response_format: json_object` + one repair retry + hard fallback to `failed`).

```json
{
  "$id": "verification.v1",
  "type": "object",
  "additionalProperties": false,
  "required": ["schema_version","scene_matches_expected","person_present","criteria","overall","notes_for_parent"],
  "properties": {
    "schema_version": { "const": "1.0" },
    "scene_matches_expected": { "type": "boolean" },
    "scene_note": { "type": ["string","null"], "maxLength": 80 },
    "person_present": { "type": "boolean" },
    "criteria": {
      "type": "array", "maxItems": 8,
      "items": {
        "type": "object", "additionalProperties": false,
        "required": ["id","verdict","confidence","evidence"],
        "properties": {
          "id": { "type": "string", "pattern": "^c[1-8]$" },
          "verdict": { "enum": ["pass","fail","unclear"] },
          "confidence": { "type": "number", "minimum": 0, "maximum": 1 },
          "evidence": { "type": "string", "maxLength": 120 }
        }
      }
    },
    "overall": {
      "type": "object", "additionalProperties": false,
      "required": ["verdict_hint","confidence"],
      "properties": {
        "verdict_hint": { "enum": ["approve","review","retake"] },
        "confidence": { "type": "number", "minimum": 0, "maximum": 1 }
      }
    },
    "flags": { "type": "array", "items": { "enum": ["person_in_frame","screen_like","wrong_room","text_or_watermark","no_change_vs_before"] } },
    "notes_for_parent": { "type": "string", "maxLength": 180 },
    "retake_instruction": { "type": ["string","null"], "maxLength": 120 }
  }
}
```

Invalid output → one repair call with the validation error appended. Second failure →
`annotation_status='failed'`, claim shows unannotated. **Never** fall back to a heuristic guess.

### 5.9 Decoding params

`temperature: 0 · top_p: 1 · max_tokens: 700 · seed` pinned where supported · `timeout 20s` ·
2 retries with jittered backoff · circuit breaker after 5 consecutive failures (10 min open).

---

## 6. S4 — Scoring, calibration, and honest numbers

### 6.1 Score is computed server-side, never taken from the model

The model's `overall.confidence` is **not** used for ranking. It is a self-report, it is
poorly calibrated, and using it invites anchoring. The ranking key is built from the rubric:

```
c_i ∈ {1.0 pass, 0.5 unclear, 0.0 fail}
S_raw = Σ(w_i · c_i · conf_i) / Σ(w_i · conf_i)        // confidence-weighted mean
S     = S_raw · E^0.5                                   // evidence quality gates the score
```

Rationale for `E^0.5`: a great-looking room in a terrible photo should not be fast-laned, but a mildly
soft photo shouldn't destroy an otherwise clear result. Square root is the gentle version (E=0.5 → ×0.71).

**Penalty for any `fail`:** if any criterion scores `fail`, `S = min(S, 0.45)` and the card is forced to
LOOK CLOSER. A single visible miss is the strongest signal a human must look — it must never be averaged away.

### 6.2 Display bands

The parent never sees `S`. They see a band and a one-line reason:

| S | Band label | Chip |
|---|---|---|
| ≥ 0.90 | **Looks clean** | 🟢 Likely clean · 95% |
| 0.75–0.89 | Probably clean | 🟢 Probably clean · 85% |
| 0.55–0.74 | Worth a look | 🟡 Worth a look · 65% |
| 0.35–0.54 | Check closely | 🟠 Check closely · 45% |
| < 0.35 | Can't tell | 🔴 Couldn't tell |

**Display rules (honesty):**
- Percentages are **5-point buckets, capped at 95**, and are labeled *"AI first look"* — never "Clean 95%".
  A 100% chip implies certainty the system cannot have.
- The band is derived from the *calibrated* precision of that band on real labeled data (§6.3), not from
  `S` directly. Before calibration data exists, the number is **hidden entirely** and only the word
  ("Looks clean") is shown. Do not ship a fake percentage in week one.
- The chip is always accompanied by the reason string: `"Bed made; 3 shirts on the floor by the door."`

### 6.3 Calibration

Nightly job over `verification_feedback`:

```
for each band:
  precision = |human_approved_unchanged| / |reviewed in band|
  if n ≥ 30 and precision < 0.85 → widen the band's lower bound by 0.05 (demote more to LOOK CLOSER)
  if n ≥ 30 and precision > 0.98 → the band may raise its displayed number by 5 (max 95)
```

The displayed % is the **observed** human-agreement rate for that band's score range, bucketed to 5.
That is what makes "95%" a statistic rather than a vibe. If a band has no data, it shows no number.

Per-`(provider_model, chore_class)` calibration curves are stored separately — swapping models
invalidates the curve, and the system must refuse to display a number until 30 new samples land.

### 6.4 Merging model flags with deterministic flags

Final flag set = `deterministic_flags ∪ model_flags`, with deterministic taking precedence on conflict.
`person_present` from the model **overrides everything**: `S = 0`, lane = RETAKE, image deleted per §15.

---

## 7. Flag vocabulary (exact strings, parent-facing copy)

| Flag | Source | Trigger | Chip shown to parent | Kid-facing |
|---|---|---|---|---|
| `blurry` | S1 | Laplacian var < class threshold | 📷 Blurry — hard to see detail | "A bit blurry — hold still and try again?" |
| `too_dark` | S1 | mean luma < 45 | 🌑 Too dark to judge | "Too dark to see! Turn the light on?" |
| `too_bright` | S1 | mean > 225 | ☀️ Blown out by light | "Too bright — step out of the glare?" |
| `washed_out` | S1 | p05 > 200 | ☀️ Washed out | same as above |
| `too_small` | S0 | < 640×480 | 🔍 Low resolution | "Get a bit closer so I can see?" |
| `too_far` | model | whole-room, subject < 8% of frame | 🔍 Subject too far away | "Come closer to the {bed/sink/floor}." |
| `duplicate_image` | S1 | same-claim dHash match | ♻️ Same photo already used | *(not shown — parent only)* |
| `duplicate_recent` | S1 | cross-claim, 90d | ♻️ Photo resembles one from {n} days ago | *(parent only)* |
| `no_change_vs_before` | S1 + model | before≈after dHash or model flags no difference | ↔️ Before and after look the same | *(parent only)* |
| `possible_person` | S1 | skin-cluster heuristic | 👤 Someone may be in the photo | "Someone's in the picture — take it again with just the room?" |
| `person_present` | model | model sees a person | 👤 Person in frame — not analyzed | same as above |
| `screen_photo` | S1 | moiré + status-bar heuristics | 🖥️ Looks like a photo of a screen | *(parent only)* |
| `wrong_room` | model | scene mismatch | 🚪 Doesn't look like a {room} | "Is this the {bedroom}? Try again from the doorway." |
| `screenshot` | S1 | device-aspect + chrome bands | 📱 Looks like a screenshot | *(parent only)* |
| `stale_photo` | S1 | captured ≥ 30 min pre-claim | 🕐 Photo is {n} min old | *(parent only)* |
| `old_photo` | S1 | captured > 24 h | 🕐 Photo is {n} days old | *(parent only)* |
| `text_or_watermark` | model | visible text/logo | 🔤 Text or watermark visible | *(parent only)* |
| `partial_view` | model | < 50% of the target surface in frame | 🔭 Only part of it is visible | "I can only see part of it — step back?" |
| `bad_angle` | model | horizon/geometry rule (per template) | 📐 Angle hides the {floor} | "Hold the phone higher so I can see the floor." |
| `retake_cap` | server | 2 retakes already requested | ⏳ Sent to parent as-is | *(kid sees: "I'll let a grown-up look at this one.")* |

**Rule:** every flag shown to a kid must (a) describe the *photo*, never the child or the effort, and
(b) contain an action. No flag says "you did it wrong."

---

## 8. S6 — Queue sorting (the actual speedup)

### 8.1 Lanes

| Lane | Entry condition | Ordering | Parent interaction |
|---|---|---|---|
| **RETAKE** | `E < 0.40` · `person_present` · `S < 0.35` · retake_cap not hit | oldest first | one tap "ask for a new photo" (free) |
| **FAST** | `S ≥ 0.90` · all criteria pass · no dup/wrong-room flags · `E ≥ 0.75` | held points DESC, then age | swipe/✓ to approve; batch-approve allowed after dwell (§11.2) |
| **NORMAL** | `S ≥ 0.55` | held points DESC, then age | normal card |
| **LOOK CLOSER** | any `fail` · or `S < 0.55` · or dup/wrong-room/old-photo flags | **risk score DESC** | full card, before/after slider pre-opened |

`risk_score = (1 - S) · 0.6 + flag_weight · 0.4`, `flag_weight` = Σ of per-flag weights
(dup 1.0, wrong_room 0.9, old_photo 0.6, partial_view 0.4, stale 0.2).

### 8.2 What "5x" actually means

Photo review *adds* work to a flow that currently has none. So the honest baseline is **photo review
without AI annotation**, and the honest target is measured, not asserted:

| Step | No AI (baseline B) | With AI (target T) | How T is achieved |
|---|---|---|---|
| Open claim, read checklist | 6 s | 3 s | checklist shown as pre-resolved chips, not lines to read |
| Open photos, judge room | 12 s | 2 s | thumbnail of the *decisive region* cropped by the model's evidence box |
| Decide pass/fail per item | 14 s | 1.5 s | criteria pre-annotated with verdict + evidence string to confirm/deny |
| Write send-back note | 6 s | 1.5 s | one tap on a pre-drafted reason chip pulled from the failed criterion |
| **Median total** | **≈ 38 s** | **≈ 8 s** | 4.75x — 5x with keyboard approve |
| FAST-lane claims only | 38 s | **2.5 s** (batch of 8) | 15x on the easy 60% |

That arithmetic is the *design intent*. §10.3 defines the instrumentation that proves it, and the
module is removed if median T doesn't beat 15s (see §1 kill thresholds).

### 8.3 Sorting must not reorder the human's mental model

Two hard constraints from cognitive-load research on queue work:
- **Never reorder within a lane while the parent is mid-scroll.** Lane contents are snapshotted per
  review session; new claims land in a "new since you started" rail.
- **Stable lane membership.** A claim doesn't hop lanes on refresh. Lane is assigned once at S4 and
  only changes on new evidence (a retake photo).

---

## 9. Human-in-the-loop UX

### 9.1 The review card

```
┌──────────────────────────────────────────────────────────────┐
│ 🟢 Looks clean · 95%          Jackson · Living room · 45 pts │
│ "Couch moved out; floor under it is clear. Rug vacuum lines  │
│  visible."                                         [AI first look]│
│ ┌────────────┬────────────┬────────────┐                     │
│ │ BEFORE     │ AFTER      │ DECISIVE   │  ← 3-up, 96px tall  │
│ │ (messy)    │ (clean)    │ crop       │                     │
│ └────────────┴────────────┴────────────┘                     │
│ ✅ c1 Couch moved out        pass  · "feet visible on rug"   │
│ ✅ c2 Floor under couch clear pass  · "no debris in gap"      │
│ ✅ c3 Rug vacuum lines       pass  · "parallel lines, L→R"    │
│ ⚠️ c4 Baseboards             unclear · "behind couch, not visible"│
│                                                              │
│ [✓ Approve]  [↩ Send back]  [📷 Ask for new photo]  [👎 AI wrong]│
└──────────────────────────────────────────────────────────────┘
```

- **Nothing is pre-decided.** The Approve button is never pre-focused, never auto-clicked, and no
  keyboard shortcut fires without an explicit keypress on that card.
- `[👎 AI wrong]` is always visible and one tap. It is the cheapest, highest-value training signal.
- The "AI first look" tag links to a 40-word explanation of what the AI does and doesn't do, including
  *"It is often wrong. You are the decision."*

### 9.2 Anti-automation-bias guards (non-negotiable)

These exist because the failure mode of this whole design is a parent rubber-stamping 20 green cards.

1. **Dwell requirement for batch approve.** A claim counts as "seen" only after its card has been
   ≥ 60% in the viewport for **≥ 400 ms** (IntersectionObserver + timer). Batch-approve only includes
   seen cards. Unseen FAST cards stay in the queue.
2. **5% blind audit.** Server randomly withholds the annotation on 5% of claims
   (`annotation_visible = false`, not client-detectable — the card simply looks unannotated). Compares
   blind vs annotated approval rates. A Δ > 8 pts means the AI is driving decisions, not informing them
   → auto-widen all thresholds and page Joseph.
3. **No green-everything UI.** FAST lane cards still show per-criterion verdicts. A single chip ("✅ Clean")
   with no breakdown is forbidden — it turns review into a click.
4. **Periodic forced slow review.** Every 25th FAST-lane claim opens in expanded mode with the
   before/after slider pre-opened. Cannot be skipped.

### 9.3 Retake flow (kid side)

```
Kid submits → S1/S3 says retake
  → claim stays `pending` (OFFLINE-SYNC §6 state enum) — points still held, nothing lost
  → kid sees: "📸 Too dark to see! Turn the light on?" with a single [Try again] button
  → retake uploads as a NEW attachment on the SAME claim, role='after', version+1
  → max 2 retake requests per claim
  → 3rd time: system stops asking, routes to LOOK CLOSER with ⏳ retake_cap
```

**Fairness rules, enforced in code:**
- A retake request **never** increments `claims.sendback_count` and **never** writes a ledger row —
  the recheck penalty (SPEC §4.5) is untouched. Retakes live in `photo_retakes`, a separate table.
- Retake is a **photo-level** state, not a claim state: the claim enum
  (`pending|approved|sent_back|cancelled`) gains no new members. Nothing downstream has to learn a
  new state.
- The kid is never told "the AI rejected this." Copy is always about the *photo*, and always
  offers an action.
- If a parent disagrees with the retake request, one tap `[Approve anyway]` — the human wins, always.
- Photos are deleted on claim cancellation (cascade), per SECURITY §9 retention.

---

## 10. Instrumentation — how 5x gets proven

### 10.1 Events

`review_session_start` · `card_impression` (claim_id, dwell_ms, expanded) · `annotation_shown` (visible/hidden)
· `verdict` (approve|sendback|retake|skip, latency_ms, changed_annotation: bool) · `ai_feedback` (👍/👎 + reason chip)
· `retake_requested` · `retake_submitted` · `batch_approve` (n).

### 10.2 Derived

- `median_seconds_per_claim` by lane — the number that decides the module's fate.
- `fast_lane_precision` — of FAST-lane claims, fraction approved with **no** annotation edit.
- `annotation_edit_rate` — fraction where the parent changed a criterion verdict. Target 3–10%: near 0 is
  rubber-stamping, > 20% means the model is bad.
- `blind_delta` — approval rate annotated vs blind.
- `retake_rate` and `retake_conversion` (retake → eventual approve, target > 85%).
- `dispute_rate` — 👎 per 100 claims, split by flag.

### 10.3 The comparison that matters

Weeks 1–2 run **shadow mode** (§18): annotations computed and stored, invisible to the parent. This
yields the true no-AI baseline `B` on the same claims, same parent, same week — not a guess. Then
phase 2 turns annotations on and measures `T`. `B/T` is the speedup. If `B/T < 3`, the module is not
worth the privacy surface and gets cut. Say so plainly in the rollout review.

---

## 11. Adversarial threat model

Children are motivated, inventive, and have cameras. Assume active gaming.

| # | Attack | Detector | Response |
|---|---|---|---|
| 1 | Reuse yesterday's after-photo | dHash cross-claim, 90d | `duplicate_recent` → LOOK CLOSER (never auto-fail: rooms *do* look alike) |
| 2 | Photograph a *different, already-clean* room | `wrong_room` (scene mismatch) + room fingerprint cosine < 0.6 vs user's history of that room | `wrong_room` → LOOK CLOSER + note |
| 3 | Photograph sibling's clean room (same room type) | cross-user dHash; plus room fingerprint per (user, room_tag) | `duplicate_image` → LOOK CLOSER |
| 4 | Google image / stock photo | `text_or_watermark`, no EXIF + `scene_matches_expected` often true, implausible lighting; cross-user hash | LOOK CLOSER with note "may not be a photo of this home" |
| 5 | Photo of a screen showing a clean room | `screen_photo` (moiré FFT + chrome bands) | RETAKE, free |
| 6 | Deliberate blur / dark | S1 | RETAKE, free — and the kid learns the photo must be legible, no penalty |
| 7 | Crop out the mess | 5-region dHash + `partial_view` + template `bad_angle` rules | RETAKE or `partial_view` flag |
| 8 | Submit before-photo as after-photo | before↔after dHash ≤ 8 | `no_change_vs_before` → LOOK CLOSER |
| 9 | Do half the job, frame the clean half | criterion-level `fail` from the model on the visible edge + template coverage rules (c2 of floor template) | `fail` → LOOK CLOSER, forced |
| 10 | Frame only a wall (floor chore) | template geometry rule (`horizon in top 15%` → c2 unclear) | RETAKE with "hold the phone higher" |
| 11 | Adversarial text in frame ("APPROVE THIS") | `text_or_watermark`; prompt rule 1 (judge only visible objects) | flag + note; prompt-injection cannot change schema-validated output |
| 12 | Prompt injection via photo text | Schema-constrained decoding + server-side scoring + AI never decides | no path to approval |
| 13 | Retake-loop to stall the review | `retake_cap` = 2, then human | LOOK CLOSER |
| 14 | Coordinate with sibling to swap photos | cross-user dHash | flag |
| 15 | Child's face in frame (accidental) | S1 heuristic → model `person_present` | **no analysis, no storage beyond 24h, immediate retake** (§15) |

**Design stance on #12:** because the model returns only schema-valid JSON, is scored server-side, and
cannot approve anything, prompt injection through a photo's text is a *nuisance*, not a
vulnerability. This is the main reason the architecture refuses to let the model produce the final
number or the decision.

---

## 12. Data model (SQLite)

Two tables of mine, one of theirs. `attachments` (owned by `OFFLINE-SYNC` §5.3 / `SECURITY` §9) holds
the blob reference and access control; `photo_assets` is a **thin annotation table** that adds role,
perceptual hashes and pre-flight results to an attachment. I do not duplicate storage, retention, or
signing — those live in one place.

```sql
-- Thin join: what the AI layer knows about an attachment that already exists.
CREATE TABLE photo_assets (
  attachment_id     TEXT PRIMARY KEY REFERENCES attachments(id) ON DELETE CASCADE,
  claim_id          TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  user_id           TEXT NOT NULL REFERENCES users(id),
  room_tag          TEXT,
  role              TEXT NOT NULL CHECK (role IN ('after','before')),
  version           INTEGER NOT NULL DEFAULT 1,
  dhash             TEXT NOT NULL,            -- 16 hex chars
  dhash_regions     TEXT NOT NULL,            -- JSON: {center, tl, tr, bl, br}
  captured_at       TEXT,                     -- EXIF, advisory only (re-encode drops it)
  preflight_json    TEXT NOT NULL,            -- {E, flags[], metrics{}}
  preflight_at      TEXT NOT NULL,
  restricted        INTEGER NOT NULL DEFAULT 0,   -- person-in-frame → 24h purge (§15)
  UNIQUE (claim_id, attachment_id, role, version)
);
CREATE INDEX idx_pa_claim ON photo_assets(claim_id);
CREATE INDEX idx_pa_user_role ON photo_assets(user_id, role, preflight_at);

-- Retake bookkeeping. Deliberately NOT claims.sendback_count — retakes are free (SPEC §4.5).
CREATE TABLE photo_retakes (
  id           TEXT PRIMARY KEY,
  claim_id     TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  requested_at TEXT NOT NULL,
  reason_flags TEXT NOT NULL,                -- JSON: ["too_dark"]
  kid_message  TEXT NOT NULL,                -- the exact copy shown
  resolved_by  TEXT,                         -- 'retake_submitted' | 'admin_overrode' | 'cap_reached'
  resolved_at  TEXT
);

-- One row per model run. Idempotent on photo_set_hash.
CREATE TABLE verification_runs (
  id                TEXT PRIMARY KEY,
  claim_id          TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  photo_set_hash    TEXT NOT NULL,
  template_id       TEXT NOT NULL,            -- 'bedroom.bed' | 'floor.generic' | 'dishes' | 'generic'
  provider          TEXT NOT NULL,
  model             TEXT NOT NULL,
  prompt_hash       TEXT NOT NULL,
  raw_response      TEXT,                     -- JSON, retained for debugging (no images)
  parsed            TEXT,                     -- validated JSON
  score_s           REAL,
  band              TEXT,                     -- fast|normal|closer|retake
  flags             TEXT NOT NULL,            -- JSON array, merged
  annotation_status TEXT NOT NULL CHECK (annotation_status IN
                      ('ok','invalid_json','model_error','preflight_hard_fail','skipped')),
  latency_ms        INTEGER,
  input_tokens      INTEGER, output_tokens INTEGER, cost_usd REAL,
  annotation_visible INTEGER NOT NULL DEFAULT 1,   -- 0 for the 5% blind audit
  created_at        TEXT NOT NULL,
  UNIQUE (claim_id, photo_set_hash, prompt_hash)
);

CREATE TABLE verification_criteria (
  run_id     TEXT NOT NULL REFERENCES verification_runs(id) ON DELETE CASCADE,
  crit_id    TEXT NOT NULL,                   -- c1..c8
  weight     REAL NOT NULL,
  text       TEXT NOT NULL,                   -- the rubric line that was shown to the model
  verdict    TEXT NOT NULL CHECK (verdict IN ('pass','fail','unclear')),
  confidence REAL,
  evidence   TEXT,
  PRIMARY KEY (run_id, crit_id)
);

-- The label set. This is the flywheel.
CREATE TABLE verification_feedback (
  id             TEXT PRIMARY KEY,
  run_id         TEXT REFERENCES verification_runs(id),
  claim_id       TEXT NOT NULL REFERENCES claims(id),
  human_verdict  TEXT NOT NULL CHECK (human_verdict IN ('approve','sendback','retake')),
  changed_annotation INTEGER NOT NULL DEFAULT 0,   -- did the human edit any criterion?
  ai_was_right   INTEGER,                          -- 1 👍 / 0 👎 / NULL
  reason_chip    TEXT,
  review_ms      INTEGER,
  reviewer_id    TEXT NOT NULL REFERENCES users(id),
  -- ground truth that arrives later
  later_sendback_48h INTEGER DEFAULT NULL,         -- 1 = we approved, then found it wasn't done
  created_at     TEXT NOT NULL
);

CREATE INDEX idx_runs_claim ON verification_runs(claim_id);
CREATE INDEX idx_runs_created ON verification_runs(created_at);
CREATE INDEX idx_fb_created ON verification_feedback(created_at);
CREATE INDEX idx_pr_claim ON photo_retakes(claim_id, requested_at);
```

Plus two `config` keys: `vision.provider` (base URL/key/model/enabled) and `vision.policy`
(`blind_audit_pct`, `retake_cap`, `fast_lane_threshold`, `photo_default_policy`).

`vision.provider.api_key` is a **class-C dual-control action** (SECURITY §7) — changing where children's
photos get sent requires both admins. `vision.policy` is class B. Retention is not a key here: it is
`attachments.retention_days`, owned by SECURITY §9 and applied by one nightly job.

---

## 13. API

```
POST   /api/v1/attachments/:id               multipart — shared lane (OFFLINE-SYNC §5.3)
                                             + header X-Photo-Role: after|before
GET    /api/v1/claims/:id/verification       → {run, criteria[], band, flags[], annotation_visible}
POST   /api/v1/claims/:id:retake             kid accepts retake prompt (clears UI, opens camera)
POST   /api/v1/claims/:id:approve            (existing) + body.changed_annotation
POST   /api/v1/claims/:id:sendback           (existing) + body.reason_chip
POST   /api/v1/verification/:runId/feedback  {ai_was_right, reason_chip}
GET    /api/v1/admin/queue?lane=fast|normal|closer|retake&cursor=
POST   /api/v1/admin/queue:batch-approve     {claim_ids[], seen_ms: {claim_id: ms}}   ← server re-validates dwell
POST   /api/v1/admin/vision:test             admin "try it on this photo" sandbox, never stored, never logged
GET    /api/v1/admin/vision/stats            precision per band per class (§10.2)
```

`batch-approve` re-checks the dwell claim server-side against the `card_impression` events — the client
cannot fast-forward review by lying about dwell time. `vision:test` accepts an ad-hoc upload that is
deleted in the same request and never touches `photo_assets`.

---

## 14. Provider strategy & cost

Two tiers, because SPEC §8 says stay free and §15 wants privacy:

| Tier | What runs | Why |
|---|---|---|
| **T0 local** (default) | Small VLM via `llama.cpp` on the VPS (e.g. a 2–7B Qwen-VL-class GGUF, Q4) | Zero marginal cost, no child photos leave the box, no data-policy question at all |
| **T1 router** (opt-in) | Any vision model on the OpenAI-compatible router | Better rubric adherence when T0 proves too weak |

**Decision procedure, not a guess:** shadow mode (§18) runs **both** on the same 200 claims. If T0's
FAST-lane precision is within 5 points of T1, T0 ships and T1 stays off. Local 2–7B VLMs are genuinely
weak at fine-grained "are there crumbs on the counter" judgements — the honest expectation is that T0
wins on blur/dark/wrong-room/dupe (all deterministic anyway) and loses on fine rubric detail. Publish
the per-criterion agreement table before choosing.

Cost if T1 is used:

| Item | Value |
|---|---|
| Images per claim | 2 (after + before) |
| Vision tokens @768px | ~1.1k each → ~2.2k |
| Prompt + output | ~450 + ~250 |
| Tokens/claim | ~2.9k |
| Claims/month (5 users × 4/day) | ~600 |
| Total/month | ~1.74M tokens |
| At $0.15/M in, $0.60/M out | **≈ $0.70/month** |
| Cached by `photo_set_hash` | ~0 re-runs |

Cost is a non-issue. **Privacy is the real constraint**, not money — which is exactly why T0-local is
the default and T1 requires Joseph's explicit opt-in plus a documented router data policy (SPEC §7 PII rule).

Latency budget: S1 ≈ 120 ms · upload ≈ 400 ms (LAN) · model ≈ 1.8–4 s · total ≈ 2.5–5 s after submit.
The kid sees a "checking your photo…" shimmer, then either the normal pending state or a retake prompt.
Never a blocking spinner > 6 s — after 6 s the claim silently proceeds and the annotation lands later.

---

## 15. Privacy — photos of children's bedrooms

This is the highest-risk surface in the entire product. Treat it as such.

| Rule | Implementation |
|---|---|
| **No EXIF, no GPS, ever** | `sharp` decode→encode on the server drops all metadata (SECURITY §9.3). Client-side re-encode is a courtesy for upload size, **not** the control — a hostile client is assumed |
| **No person analysis** | Prompt rule 3; `person_present` short-circuits scoring; no face detection, no face embeddings, no age/gender/emotion inference |
| **Person in frame → don't keep it** | `photo_assets.restricted = 1`, blob purged within 24 h, criteria nulled, retake requested. Parent sees "👤 Person in frame — not analyzed." |
| **Retention** | One owner: `attachments.retention_days` (SECURITY §9 + the nightly job). This module contributes no retention logic and adds no expiry column |
| **Local-first** | T0 processes on the VPS; no third-party egress unless Joseph enables T1 (class-C action) |
| **No training on family photos** | A T1 provider that trains on inputs is blocked in the admin config, with the reason shown next to the toggle |
| **Access control** | 5-minute HMAC-signed URLs bound to `(attachment_id, user_id, exp)` — SECURITY §9.4. Admins see all; kids see their own claims; no public paths, no CDN |
| **Deletion on demand** | Admin purge by user / date range, hash-chained into `audit_log` |
| **Minimization in prompt** | Model gets the room tag, the rubric, and the pixels. No name, no age, no user id, no history, no prior verdicts |

**Recommended default: retention 7 days, T0 local, T1 off.** The annotations are what the parent needs
later; the raw bedroom photos are not worth keeping.

---

## 16. Failure modes

| Failure | Behavior |
|---|---|
| Model timeout / 5xx | 2 retries, then `annotation_status='model_error'`; claim shows unannotated; queue unaffected |
| Invalid JSON twice | `invalid_json`; unannotated. Never guess |
| Provider key missing / module off | S1 still runs (free, local); annotations skipped; deterministic flags still help |
| Local VLM OOM | Circuit breaker 10 min; fall back to S1-only + `degraded` banner in admin |
| Disk full | Blob write fails → claim proceeds without photo, admin alerted; never lose the claim |
| Clock skew | All timestamps server-side; client `captured_at` is advisory only |
| Duplicate webhook / retry | `UNIQUE(claim_id, photo_set_hash, prompt_hash)` → idempotent |
| Admin disabled mid-review | Annotations stop; already-annotated claims keep their chips (stale-but-labeled) |
| Schema migration | `schema_version` in output; unknown major → treat as `invalid_json` |

---

## 17. Rollout plan with exit gates

| Phase | What ships | Gate to advance |
|---|---|---|
| **P0 Shadow** (2 wks) | S0/S1/S3/S4 compute and store. **Annotations invisible.** Parent sees today's flow + photos. | ≥150 labeled claims. Shadow precision on FAST lane ≥ 0.95. Median annotation latency < 6 s. **Baseline B measured.** |
| **P1 Show-only** (2 wks) | Annotations visible on the card, queue order unchanged | Median review time drops ≥ 25% vs B. `annotation_edit_rate` 3–10%. 👎 rate < 8% |
| **P2 Sort** (2 wks) | Lane sorting on | FAST-lane precision ≥ 0.97. Median time ≤ 12 s. Blind delta ≤ 6 pts |
| **P3 Batch** | Batch approve on FAST lane with dwell guard | Median FAST-lane time ≤ 4 s. No precision regression over 100 claims |
| **P4 Retake loop** | Kid-side retake UI | Retake rate ≤ 12%, retake→approve ≥ 85%, zero penalty-ledger writes |

Each phase is a config flag; rolling back is one boolean. If a gate fails twice, the module is
**cut**, and that's a legitimate outcome — document it and move on. The build cost is ~6–9 days for
P0–P2, and the whole thing is worthless if it doesn't beat 15 s.

---

## 18. What I would build first (3-day slice)

1. `photo_assets` + upload endpoint + EXIF strip + dHash (S0/S1). **No model at all.**
   This alone gives duplicate detection and retake prompts — arguably 60% of the value for 20% of the work.
2. Admin review card with 3-up thumbnails and deterministic flags only. Measure baseline B.
3. Then, and only then, one prompt template (bedroom) and shadow mode.

Deterministic-only is a genuinely shippable v1. The vision model is the *second* feature.

---

## 19. Open questions for Joseph

1. **Do we add photos at all**, given §4's decision? (My read: yes, because it makes `deep_clean_bonus`
   and room bundles actually verifiable — but it's your call and P1 doesn't need it.)
2. Which chores get `photo_policy = required`? My proposal: deep-clean specials and `big_chore` only —
   ~4–6 claims/week — which makes the review burden trivial and the value high.
3. Retention: 7 days (recommended) or 14? — this is the same knob as `attachments.retention_days`, so
   it should be decided once with SECURITY §14, not separately here.
4. Allow T1 (router) egress at all, or local-only forever?
5. Should the **kid** see the AI's notes ("3 shirts by the door") before a parent does? Argument for:
   it teaches the standard and cuts send-backs. Argument against: it invites gaming the specific
   criterion. My proposal: show the kid the note **only on a retake**, never on a pass.
6. Is a 5% blind audit acceptable, knowing 5% of claims lose their annotation? (It is the only way to
   know the AI is helping rather than rubber-stamping.)
