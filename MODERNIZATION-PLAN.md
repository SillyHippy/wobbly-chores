# Wobbly Chores Modernization Plan (v4)

> Continuation checkpoint: Home v2, Jobs/Shop/Closet v2, and accessible feedback
> are implemented. [Draft PR #3](https://github.com/SillyHippy/wobbly-chores/pull/3)
> backs up the interface continuation; its initial hosted verification passed.
> The follow-up adds deterministic screenshot comparisons and a Closet label
> containment correction. See `docs/CHECKPOINTS.md` for exact verification scope.
> **No phase gate, merge, deployment, real-phone review, or staging trial is
> claimed complete.** Phases 2–12 remain unfinished.

**Version:** 4.0 · **Date:** 2026-12-01 · **Owner:** Joseph
**Repo:** github.com/SillyHippy/wobbly-chores
**Audience:** Joseph, and any AI coding model (including small or free ones) that is given tasks from this plan.
**Replaces:** plan v1–v3. The repo's SPEC.md and design/ docs stay valid, except where this plan says otherwise (Section 3).

---

## 0. How to use this plan

### 0.1 For Joseph
1. Do Phase 0 yourself, or give it to a model. It creates a safety net: staging, backups, and a baseline of passing tests.
2. Copy Appendix A into the repo as `AGENTS.md`. Every model reads it first.
3. Give models **one task card at a time** (for example, "Do task P3-T04 from MODERNIZATION-PLAN.md"). Don't give a model a whole phase.
4. After each task, check the card's **Acceptance** list yourself, or have a second model do it.
5. After each phase, run the **Phase Gate**. Don't start the next phase until the gate passes.

### 0.2 For AI models doing a task
- Read `AGENTS.md`, then your task card, then only the files the card lists under **Read first**.
- Do only what the card says. If something outside the card looks broken, write it in `NOTES-FOR-JOSEPH.md` and keep going.
- Run every command under **Acceptance**. Paste the output into your final message.
- If an acceptance check fails twice after you've tried to fix it, stop. Write what you tried in `NOTES-FOR-JOSEPH.md`.

### 0.3 Task card format (every task uses this)

```
ID:            P#-T##
Title:         short name
Size:          S (≤1h) / M (1–3h) / L (3–6h). Anything bigger is split.
Depends on:    task IDs that must be done first
Read first:    exact files to open before editing
Change:        exact files to create or edit (nothing else)
Steps:         numbered, concrete
Do NOT:        things that look tempting but are forbidden
Acceptance:    commands that must pass + things to check by eye
Commit:        exact commit message
```

---

## 1. What's wrong today (Joseph's review, 2026-12-01)

| # | Problem | Where it lives today |
|---|---|---|
| W1 | Pets look like clip art, not a modern app | `client/src/pet/*` (layered 2D SVG rig) |
| W2 | Can't really rotate the pet. The Spin button flashes white | `client/src/pet/spin.ts`, `Turntable.tsx`, `PetStage.tsx` |
| W3 | All hats look alike. Outfits fall off when you switch closet tabs (hat → face) | `client/src/pet/outfits.ts`, `screens/kid/ClosetAndPetsScreen.tsx`, `ShopItemArt.tsx` |
| W4 | Can't move the pet or interact with it the way you can in Finch | `screens/kid/PetInteract.tsx` |
| W5 | Pets don't interact with each other | (not built) |
| W6 | Skeleton looks different for each species and feels broken | `pet/art.ts`, `pet/builders.ts`, `server/src/pets.ts` |
| W7 | The "Me" avatar should be a Wobbly Life–style ragdoll | `screens/kid/WobblyAvatar.tsx`, `pet/av_wobbly.ts` |
| W8 | The room is plain blocks and only one room. It should be a whole house you build and extend, like Pocket Love or Wobbly Life | `client/src/world/*`, `server/src/rooms.ts`, `server/src/world.routes.ts` |
| W9 | No push notifications for reminders | `RemindersScreen.tsx`, `reminders.routes.ts`, `client/public/sw.js` |
| W10 | Cards don't line up. The layout looks basic | `kid.css`, `tokens.css`, many screens |
| W11 | Chore breakdown isn't good enough for ADHD kids. Parents need easy step-by-step breakdowns and a way to renew chores | `ChoreDetailModal.tsx`, `ChoreManagerTab.tsx`, `chores` table |
| W12 | AI pet chat should stay available but optional (base URL + API key) | `PetChatModal.tsx`, server chat routes |

**What works and must keep working:** login, PINs, ledger, claims, approvals, send-back penalties, tiers, cash-outs, codes, draws, the offline queue, and all 543 tests.

---

## 2. Key decisions

| # | Decision | Why |
|---|---|---|
| D1 | **Keep the server (Bun + SQLite) and all of its economy logic.** Change it only through additive migrations. | It's tested and works. Rewriting it adds risk and no benefit. |
| D2 | **Replace the 2D SVG pet, avatar, and room renderer with real 3D (Three.js).** | Rotating, moving pets around, pets touching each other, a ragdoll, and building a house are all natural in 3D. The 2D rig fakes these and looks like clip art. |
| D3 | **3D engine is plain TypeScript in `client/src/engine/`, with no Preact inside.** A thin Preact wrapper mounts it. | Keeps the UI framework separate. Plain Three.js is the most widely known 3D library, so small models write it correctly. |
| D4 | **Art is CC0 packs plus generated models,** listed in a manifest with licenses recorded. | Consistent, low-poly, cute style; no artist needed to start. See Section 6. |
| D5 | **Start with 8 high-quality 3D species, not 36.** Other species keep their old SVG until their 3D model exists (feature flag). | Quality before quantity. Nothing breaks during the switch. |
| D6 | **One skeleton look for every pet:** a material swap on the same model, plus X-eyes and a rattle animation. | Fixes W6: consistent and easy. |
| D7 | **Outfits attach to named sockets (bones or empty nodes) on each model.** | Fixes W3: a hat stays on the head through every animation, and every hat is its own 3D model. |
| D8 | **House = a lot with rooms you buy and connect, plus furniture snapped to a grid.** | Fixes W8 (the Pocket Love and Wobbly Life feel). |
| D9 | **Web Push via VAPID with the `web-push` package,** sent from the Bun server, with quiet hours respected. | Fixes W9. Works on Android Chrome, and on iPhone once the app is installed to the Home Screen (iOS 16.4+). |
| D10 | **The UI gets a fresh design system pass,** with a component gallery page and screenshot tests. | Fixes W10, and stops alignment bugs from coming back. |
| D11 | **Chores get "Steps v2":** grouped steps (Basic and Deep clean), optional sub-steps, a minutes estimate and emoji per step, plus Renew controls. | Fixes W11. |
| D12 | **AI chat stays off by default.** An admin enters base URL, key, and model. Existing guardrails are kept. | W12: available but optional. |
| D13 | **The Town street stays 2D for now.** A 3D town is optional later (Phase 12). | Put effort where Joseph's complaints are. |
| D14 | **Every phase is behind feature flags in the `config` table,** so it can be turned off in seconds. | Safe rollout to the family. |

---

## 3. Rules that override the old docs

| Topic | Rule now | Old doc |
|---|---|---|
| Pet rendering | 3D Three.js (D2) | SVG layered rig (OUTFIT-LAYER-SYSTEM.md). Keep it only as the fallback |
| Starter roster | 8 in 3D first (Section 6.3); the rest are added over time | 36 creatures at launch |
| Rooms | A multi-room house that can be extended (Phase 7) | Single kid_room box |
| Secret codes | Keep Joseph's choice: any length, **no 5-try cap** (migration 006) | Old 5-fails-per-30-min rule |
| Send-backs | The first 2 send-backs per chore per day are free. From the 3rd on, 10% of the held points is deducted (already built; keep) | Same |
| Quiet hours | Default 8 PM–8 AM. No push except admin override (already built for nudges; extend to reminders) | Same |

---

## 4. Target architecture

```mermaid
flowchart TB
  subgraph Client [client/ - Preact PWA]
    UI[Screens: Home, Jobs, House, Shop, Closet, More]
    W[Scene3D.tsx wrapper]
    subgraph Engine [client/src/engine - plain TS + Three.js]
      R[Renderer + loop]
      AL[AssetLoader + manifest]
      PET[PetActor: animation state machine, sockets]
      AV[AvatarActor: ragdoll - Rapier]
      HB[HouseBuilder: lot, rooms, walls, furniture grid]
      IN[Input: tap, drag, pinch, rotate]
      SOC[Social: pet-pet behaviours]
    end
    SW[sw.js: cache + push]
    DX[Dexie offline queue]
  end
  subgraph Server [server/ - Bun + SQLite]
    API[/api/v1 routes/]
    LED[Ledger, claims, tiers, codes, draws - unchanged]
    HOUSE[house routes - new]
    PUSH[push sender + reminder scheduler - new]
    CHAT[AI chat - optional]
  end
  UI --> W --> Engine
  UI --> DX --> API
  API --> LED
  API --> HOUSE
  PUSH --> SW
```

### 4.1 New client folders

```
client/src/engine/
  index.ts            createEngine(canvas, options) -> Engine (public API, Section 4.2)
  renderer.ts         WebGLRenderer, camera, lights, resize, render loop, DPR cap
  assets.ts           GLTF loading, cache, manifest lookup, dispose
  manifest.ts         typed access to assets.manifest.json
  assets.manifest.json
  input.ts            pointer and gesture handling (tap, long-press, drag, pinch, two-finger rotate)
  pet/PetActor.ts     one pet: model, animation mixer, state machine, sockets, outfits, skeleton mode
  pet/behaviours.ts   wander, sit, sleep, eat, play, react, follow
  pet/social.ts       pet-to-pet interactions
  avatar/AvatarActor.ts  Wobbly ragdoll avatar
  avatar/ragdoll.ts   Rapier bodies and joints
  house/HouseModel.ts    pure data: lot, rooms, doors, items (no Three.js inside)
  house/HouseView.ts     builds Three.js meshes from HouseModel
  house/BuildMode.ts     placement ghost, snapping, rotate, validate
  house/walls.ts         wall generation and camera cut-away
  fx/                  hearts, sparkles, confetti (3D), speech bubble anchors
  debug/               FPS meter, socket gizmos (dev only)
client/src/components/Scene3D.tsx   Preact wrapper (mount, unmount, props → engine calls)
client/src/screens/kid/house/       HouseScreen.tsx, BuildPanel.tsx, CatalogDrawer.tsx
client/src/screens/dev/Gallery.tsx  component and 3D gallery (dev only, /#/dev/gallery)
client/public/assets/3d/            pets/, outfits/, furniture/, house/, avatar/, anims/
```

### 4.2 Engine public API (the only thing UI code may call)

```ts
export interface Engine {
  // lifecycle
  dispose(): void
  setQuality(q: 'low' | 'medium' | 'high'): void
  // scenes
  showPetStage(opts: { pets: PetView[]; focusPetId: string; room?: RoomTheme }): Promise<void>
  showHouse(opts: { house: HouseData; pets: PetView[]; avatar?: AvatarView; editable: boolean }): Promise<void>
  showCloset(opts: { target: PetView | AvatarView }): Promise<void>
  // pets
  updatePet(p: PetView): void              // stats, stage, skeleton, outfits
  playPetAction(petId: string, a: PetAction): void   // 'pet','play','feed','spin','celebrate','evolve','revive'
  // outfits
  previewOutfit(targetId: string, loadout: Loadout): void
  // house build mode
  startPlacing(itemKey: string): void
  cancelPlacing(): void
  rotateGhost(): void
  // events out (UI listens)
  on(evt: EngineEvent, cb: (payload: any) => void): () => void
}
export type EngineEvent =
  | 'pet:tapped' | 'pet:petted' | 'pet:fed' | 'pet:moved' | 'pet:social'
  | 'house:place-request' | 'house:move-request' | 'house:remove-request'
  | 'house:room-request' | 'avatar:flopped' | 'fps' | 'error'
```

**Rule:** the engine never calls the API. It emits events. The UI calls the API, then pushes the result back with `updatePet` or `showHouse`. This keeps the server as the single source of truth.

### 4.3 Performance budget (checked at every gate)

| Item | Budget |
|---|---|
| Pet model | ≤ 8,000 triangles, 1 material + 1 texture (≤ 1024 px), ≤ 1.2 MB .glb |
| Outfit item | ≤ 1,500 triangles, ≤ 200 KB |
| Furniture item | ≤ 3,000 triangles, ≤ 300 KB |
| House scene total | ≤ 150,000 triangles, ≤ 150 draw calls |
| First 3D scene load on 4G | ≤ 4 MB downloaded, ≤ 4 seconds |
| Frame rate | ≥ 50 fps on Joseph's Android phone. ≥ 30 fps on the weakest family phone. Quality auto-drops to "low" if it stays under 30 fps for 3 seconds |
| Device pixel ratio | Capped at 2 (1.5 on "low") |
| Memory | Every scene change disposes geometries, materials, and textures (checked with `renderer.info`) |

---

## 5. Phase overview

| Phase | Name | Fixes | Size |
|---|---|---|---|
| P0 | Safety net: staging, backups, baseline | — | 1–2 days |
| P1 | UI shell and design refresh | W10 | 4–6 days |
| P2 | 3D engine foundation | (base for W1–W8) | 4–6 days |
| P3 | 3D pets: models, rotation, Finch-style interaction, skeleton | W1, W2, W4, W6 | 7–10 days |
| P4 | Outfits on sockets and closet rebuild | W3 | 4–6 days |
| P5 | Multiple pets and pet-to-pet interaction | W5 | 4–6 days |
| P6 | Wobbly ragdoll avatar | W7 | 5–7 days |
| P7 | House builder: rooms, extensions, furniture | W8 | 10–14 days |
| P8 | Chores Steps v2 (ADHD), renew, templates | W11 | 4–6 days |
| P9 | Push notifications and reminders | W9 | 3–4 days |
| P10 | Economy and codes polish | — | 3–4 days |
| P11 | Optional AI pet chat check | W12 | 1–2 days |
| P12 | Optional 3D town | — | later |
| P13 | Release, family trial, and Android APK (optional) | — | 2–3 weeks elapsed |

P8 and P9 don't depend on 3D. They can run in parallel with P2–P7 if two models or people are working.

---

## 6. Art and asset pipeline

### 6.1 Style target
A cute, chunky, low-poly "toy" style: soft pastel colors, round shapes, big eyes, toon shading with a soft outline. Think Finch's warmth, Pocket Love's coziness, and Wobbly Life's goofy bodies. Every asset uses the **same shared toon material** (Section 6.5), so items from different packs still look like one game.

### 6.2 Where assets come from (in this order)
1. **CC0 packs.** These are free for any use with no attribution required, but record each one anyway in `ASSETS-LICENSES.md`.
   - Animated low-poly animals for pets (for example, Quaternius animated animal packs from quaternius.com).
   - Furniture and house parts (for example, the Kenney "Furniture Kit" and building and modular kits from kenney.nl).
   - Low-poly humanoid base for the avatar (for example, a Quaternius character pack). Animations come from the pack, or from Mixamo, whose license allows use in your own projects.
2. **AI-generated static models.** Use these for outfits, food, toys, and extra furniture. Tools include the Replit 3D model generator, Meshy, and Tripo. Generated models are **static** (no bones), which is fine for things that attach to a socket or sit on the floor.
3. **Hand edits in Blender** (free) to add sockets, fix scale, and merge materials. Appendix C has a click-by-click checklist that a non-artist can follow.

> **License rule:** before an asset is committed, add a row to `ASSETS-LICENSES.md` with the file, source URL, license, author, and date. No row means the asset doesn't get merged. **Wobbly Life official assets: private family use only.** If the app is ever shared outside the family, they must be swapped out. Keep them under `client/public/assets/3d/private/`, so they're easy to find.

### 6.3 First 8 species (3D wave 1)
These map to existing species IDs, so owned pets carry over. A model checks `server/src/seed.ts` and `client/src/pet/roster-starters.ts` for the exact IDs in task P3-T01.

| # | Species | Existing ID (verify) | Personality anims |
|---|---|---|---|
| 1 | Capybara | starter | slow blink, chill sit |
| 2 | Axolotl | starter | wiggle, gill flutter |
| 3 | Cat | starter | stretch, knead |
| 4 | Corgi | starter | zoomies, butt wiggle |
| 5 | Frog | starter | hop, tongue snap |
| 6 | T-Rex | starter | tiny-arm wave, stomp |
| 7 | Penguin | starter | waddle, belly slide |
| 8 | Dragon (+ Frost variant via color) | mythic | wing flap, puff of smoke |

Each species needs these **clips**: `idle`, `walk`, `run`, `sit`, `sleep`, `eat`, `happy` (jump or spin), `pet_react` (lean into hand), `play` (pounce), `sad`, `wave` (or species-specific gesture). If the pack lacks a clip, the fallback table in `behaviours.ts` maps it to the nearest existing clip plus a procedural tweak (squash, bounce, tilt).

**Stages:** Baby, Teen, Adult, and Elite all use the **same model**, scaled (0.7, 0.85, 1.0, 1.1) and with a stage accessory (Elite gets a glow aura and a crown socket item). There are no new models per stage.

### 6.4 Required named nodes (sockets) in every pet .glb
These are empty nodes parented to bones, named exactly as below:

| Socket | Parent bone (typical) | Used for |
|---|---|---|
| `socket_head` | head | hats |
| `socket_face` | head | glasses, masks, face items |
| `socket_neck` | neck or chest | scarves, bow ties, collars |
| `socket_back` | spine/chest | capes, wings, jetpacks, backpacks |
| `socket_body` | spine | vests, shirts (rigid shell) |
| `socket_hand_r` | right hand or mouth | held toys (pets without hands use the mouth) |
| `socket_feet` | root | shoes or boots shown as a pair (rigid) |
| `socket_aura` | root | particle aura center |
| `socket_bubble` | above head | speech bubble anchor |
| `socket_eyes` | head | the skeleton X-eyes decal |

Each socket has a **local scale** so that a "1 unit" accessory fits. Outfit models are authored once at a standard size (a hat fits a 1 × 1 × 1 box with its brim at y = 0), and the socket's scale fits it to each species. Per-species fine-tuning goes in the manifest (offset, rotation, scale).

### 6.5 Shared toon material
`engine/materials.ts` exports `makeToon(map, color)`, which returns a `MeshToonMaterial` with a 3-step gradient map and an outline. Outlines use an inverted-hull second mesh (cheap and reliable), turned off on the "low" quality setting. Every loaded mesh is converted to this material in `assets.ts`, so packs from different sources look the same.

### 6.6 Manifest format (`client/src/engine/assets.manifest.json`)

```json
{
  "version": 1,
  "pets": {
    "capybara": {
      "file": "/assets/3d/pets/capybara.glb",
      "license": "CC0 - see ASSETS-LICENSES.md#capybara",
      "clips": { "idle": "Idle", "walk": "Walk", "sit": "Sit", "sleep": "Sleep", "eat": "Eat", "happy": "Jump", "pet_react": "Idle_Headturn", "play": "Attack", "sad": "Death_Pose", "wave": "Idle_2" },
      "stageScale": { "baby": 0.7, "teen": 0.85, "adult": 1.0, "elite": 1.1 },
      "sockets": { "socket_head": { "offset": [0, 0.02, 0], "rot": [0, 0, 0], "scale": 0.9 } },
      "tint": { "frost": "#9fd8ff" }
    }
  },
  "outfits": {
    "acc_cheese_hat": { "file": "/assets/3d/outfits/cheese_hat.glb", "socket": "socket_head", "slot": "hat", "license": "generated-2026-12-xx" }
  },
  "furniture": {
    "sofa_round": { "file": "/assets/3d/furniture/sofa_round.glb", "footprint": [2, 1], "mount": "floor", "license": "CC0 Kenney" }
  },
  "house": {
    "wall_plain": { "file": "/assets/3d/house/wall_plain.glb" },
    "door_round": { "file": "/assets/3d/house/door_round.glb" }
  }
}
```

- **Outfit keys must equal the existing `outfits.svg_key` values in the database** (for example, `acc_cheese_hat`). That's how owned items carry over with no data migration.
- **Furniture keys must equal the existing world furniture catalog keys** where they exist (P7-T01 lists them).

### 6.7 Asset processing (for each new .glb)
1. Open it in Blender. Apply transforms, set scale (pets about 0.5 m tall at adult stage), set the origin at the feet, add the sockets from Section 6.4, and name the clips.
2. Export glTF Binary (.glb) with animations, +Y up, and no cameras or lights.
3. Optimize:
   ```
   npx @gltf-transform/cli optimize in.glb out.glb --texture-compress webp --texture-size 1024 --compress meshopt
   ```
4. Validate:
   ```
   bun run scripts/validate-asset.ts out.glb --kind pet
   ```
   The script is built in P2-T06. It checks triangle count, sockets, clips, size, and license row.
5. Commit the .glb, the manifest entry, and the license row together.

---

## 7. Phases and task cards

> **Rule for every phase:** start from a fresh branch named `phase-N`. Each task is one commit. The phase merges to `main` only after its gate passes.

---

### PHASE 0: Safety net

**Goal:** Nothing that follows can lose family data or break the live app.

#### P0-T01 Local run and baseline
- **Size:** S · **Depends on:** — 
- **Read first:** `README` (if present), `package.json`, `server/src/index.ts`, `server/src/db.ts`
- **Change:** create `BASELINE.md`
- **Steps:**
  1. Run `bun install` in the root and in `client/`.
  2. Run `bun test server`, then `cd client && bun test src`. Record pass and fail counts.
  3. Run `cd client && bun run build`. Record whether it succeeds and the bundle size.
  4. Start the server with a throwaway database: `DB_PATH=./data/dev.db PORT=3188 bun server/src/index.ts`. Open it, log in as a seeded user, and take a screenshot of each screen into `docs/baseline/`.
  5. In `BASELINE.md`, list each screen with Works / Partly / Broken and one line of notes. Copy W1–W12 from plan Section 1 and confirm each.
- **Do NOT:** edit any source file.
- **Acceptance:** `BASELINE.md` exists with test counts (expect 253 server + 290 client = 543 passing), build result, and the screen table. Screenshots are committed.
- **Commit:** `chore(p0): record baseline`

#### P0-T02 Production backup + off-server copy + restore drill
- **Size:** M · **Depends on:** —
- **Read first:** `scripts/backup.sh`
- **Change:** `scripts/backup.sh`, new `scripts/restore-drill.sh`, `docs/OPS.md`
- **Steps:**
  1. Keep the existing SQLite `.backup` plus integrity check.
  2. After a backup succeeds, encrypt it and copy it off the server. Use `restic` to a Backblaze B2 bucket, or `rclone` to any cloud drive. Read the repo and password from environment variables `BACKUP_REPO` and `BACKUP_PASSWORD`, never hard-coded.
  3. Add a cron entry at 3:10 AM (document it in `docs/OPS.md`).
  4. In `restore-drill.sh`, restore the latest backup to `/tmp/restore-test.db`, run `PRAGMA integrity_check`, count rows in `users`, `points_ledger`, and `pets`, and print them.
- **Do NOT:** print secrets, or commit `.env`.
- **Acceptance:** Run backup then drill. The drill prints `integrity=ok` and row counts that match the live database. `docs/OPS.md` has the cron line and the restore steps.
- **Commit:** `ops(p0): off-server encrypted backups and restore drill`

#### P0-T03 Staging environment
- **Size:** M · **Depends on:** P0-T02
- **Read first:** `docs/OPS.md`, the current systemd unit or deploy script on the VPS
- **Change:** `docs/OPS.md`, a `deploy/` folder with the staging systemd unit and proxy snippet
- **Steps:**
  1. Create a second checkout at `/opt/wobbly-staging`. It uses port 3189, its own `DB_PATH` (a copy of the latest production backup), and the subdomain `staging-chores.<domain>`.
  2. Protect staging with HTTP basic auth at the proxy, so kids don't find it.
  3. Document `deploy-staging.sh`: git pull, bun install, build client, restart the service.
- **Acceptance:** The staging URL loads behind basic auth, shows a copy of real data, and changes there don't affect production.
- **Commit:** `ops(p0): staging environment`

#### P0-T04 Feature flags
- **Size:** S · **Depends on:** P0-T01
- **Read first:** `server/src/db.ts` (`applyConfigFixes`), how `config` is read (search `getConfigInt`)
- **Change:** new `server/src/flags.ts`, register it in `db.ts`, add `GET /api/v1/config/flags` (public to signed-in users), client `lib/flags.ts`
- **Steps:**
  1. Seed config keys (INSERT OR IGNORE) with these defaults:
     - `ui.v2 = 0`
     - `engine3d.enabled = 0`
     - `engine3d.species = ""` (comma-separated list of species that use 3D)
     - `house.v2 = 0`
     - `chores.steps_v2 = 0`
     - `push.enabled = 0`
     - `pets.social = 0`
     - `avatar.ragdoll = 0`
  2. On the client, add `useFlag(name)`, which reads the cached flags (refreshed with `/me`).
  3. In the admin Settings tab, add a "Labs" card with a toggle for each flag. It must go through the existing step-up and write to the audit log.
- **Acceptance:** Toggling a flag in the admin area changes `/api/v1/config/flags` and writes an audit row. New tests in `server/src/flags.test.ts` pass, and all old tests pass.
- **Commit:** `feat(p0): feature flags with admin Labs toggles`

**PHASE 0 GATE**
- [ ] 543+ tests pass, and the client build works.
- [ ] The restore drill passes.
- [ ] Staging is running with a copy of real data.
- [ ] Flags exist and are all off.

---

### PHASE 1: UI shell and design refresh (W10)

**Goal:** A modern, aligned, consistent layout everywhere, before any 3D work. All changes sit behind `ui.v2`.

#### P1-T01 Design tokens v2
- **Size:** M
- **Read first:** `design/UI-DESIGN-SYSTEM.md` §3–§5, `client/src/tokens.css`
- **Change:** `client/src/tokens.css` (add a `[data-ui="v2"]` block; don't delete v1)
- **Steps:** Add v2 tokens:
  - 8 px spacing scale (4, 8, 12, 16, 24, 32, 48)
  - Radius: card 20, sheet 28, chip 999
  - Elevation: 3 soft shadows
  - Surface colors: paper, card, sunken
  - Accent: one primary purple, one warm coral
  - Typography: Baloo 2 for headings, Nunito for body. Sizes 13, 15, 17, 20, 24, 32
  - Glass blur for sheets
  
  Set `document.documentElement.dataset.ui = 'v2'` when the flag is on.
- **Acceptance:** With the flag on, the app renders with no missing-variable warnings. With it off, nothing changes. Contrast ≥ 4.5:1 for text pairs (run the existing contrast check, if present, or add `scripts/contrast-check.ts`).
- **Commit:** `feat(p1): design tokens v2`

#### P1-T02 Layout primitives
- **Size:** M
- **Change:** new `client/src/ui/` containing `Stack.tsx`, `Grid.tsx`, `Card.tsx`, `Sheet.tsx`, `Chip.tsx`, `Button.tsx`, `TabBar.tsx`, `SectionHeader.tsx`, and `ui.css`
- **Rules:**
  - `Grid` uses CSS grid with `grid-template-columns: repeat(auto-fill, minmax(var(--min), 1fr))` and `align-items: stretch`.
  - Every `Card` in a grid has the same height through `height: 100%` and an internal flex column. The card footer is pushed to the bottom with `margin-top: auto`.
  - **This is the fix for cards not lining up.**
  - Text in cards is clamped to 2 lines (`-webkit-line-clamp`).
  - Images and art boxes have a fixed `aspect-ratio: 1`.
- **Acceptance:** The Gallery (P1-T03) shows a 3-column grid of cards with titles of 1, 2, and 4 lines, and all card bottoms line up.
- **Commit:** `feat(p1): layout primitives`

#### P1-T03 Dev gallery + screenshot tests
- **Size:** M
- **Change:**
  - `client/src/screens/dev/Gallery.tsx`, routed at `/#/dev/gallery`. It's dev-only, or shown when the admin enables `ui.gallery`.
  - `scripts/screens.mjs`: Playwright takes screenshots of the gallery and each main screen at widths 360, 390, and 430.
  - `tests/visual/` holds the baselines.
- **Steps:** Add a Playwright script (Playwright is already used by the E2E scripts; reuse that setup). The script starts the server with a seeded test database and saves screenshots. A diff over 0.5% fails.
- **Acceptance:** `node scripts/screens.mjs --update` creates the baselines, and a second run passes with 0 diffs.
- **Commit:** `test(p1): component gallery and screenshot tests`

#### P1-T04 New navigation: 5 tabs + More
- **Size:** M
- **Read first:** the app shell (`client/src/App.tsx`) and the current tab bar
- **Change:** the App shell and `TabBar.tsx`
- **Steps:**
  1. With `ui.v2` on, the tabs are 🏠 Home, 🧹 Jobs, 🏡 House, 🛍️ Shop, and ☰ More.
  2. More opens a sheet with Closet, World (Town), Reminders, Collection, Grown-ups (lock icon), and Settings.
  3. The tab bar sits above the safe area: `padding-bottom: env(safe-area-inset-bottom)`.
  4. The content area has `padding-bottom` equal to tab bar height + 16 px, so the last item is never covered.
  5. The active tab has a pill highlight and a 1.1× icon bounce.
- **Acceptance:** On 360 × 640 and 430 × 932 screenshots, the last card of a long list is fully visible above the tab bar. Every old screen can be reached.
- **Commit:** `feat(p1): 5-tab navigation with More sheet`

#### P1-T05 Home v2 layout
- **Size:** L
- **Read first:** `screens/kid/HomeScreen.tsx`
- **Change:** a new `screens/kid/home/HomeV2.tsx`, chosen when `ui.v2` is on. The old file stays as it is.
- **Layout, top to bottom:**
  1. **Hero card:** a pet stage area (300 px tall; the 3D scene drops in later, so for now the current pet view sits in a fixed box), with name, stage chip, and a small hunger/happy/EP ring cluster.
  2. **Action row:** Pet, Play, Snack, and Feed as 4 equal round buttons.
  3. **Today's next step card:** the single next chore with a big "Start" button. This is ADHD-friendly: one thing at a time.
  4. **Check-in + Daily draw:** two equal cards side by side.
  5. **Family pets strip** (pet parade), horizontally scrollable.
  6. **Reminders** (the next 2).
  7. **Secret code card.**
- **Acceptance:** No horizontal overflow at 360 px. Screenshots are added. Every existing Home action still works (manual check list in the task output).
- **Commit:** `feat(p1): Home v2 layout`

#### P1-T06 Jobs, Shop, and Closet v2 layouts
- **Size:** L (split into T06a Jobs, T06b Shop, T06c Closet if needed)
- **Change:** v2 versions of each screen using `Grid` and `Card`.
- **Rules:**
  - **Shop:** a sticky header with the coin balance, a segmented control (Card Machine | Items | Real-Life), and shelves in `Grid min=150px`.
  - **Jobs:** filter chips (All, Daily, Deep clean, Quick < 10 min), and rows as cards with a fixed 64 px emoji tile.
  - **Closet:** a 4-column grid on phones, slot chips on top, and the preview stage on top (the 3D preview arrives in P4).
- **Acceptance:** Screenshot tests at 3 widths pass. In Shop, all cards in a row have equal height and aligned price chips.
- **Commit:** `feat(p1): Jobs/Shop/Closet v2 layouts`

#### P1-T07 Motion and feedback polish
- **Size:** M
- **Change:** `ui/press.ts` (squash on press, 120 ms), `ui/Toast.tsx`, and skeleton loaders for lists.
- **Rules:**
  - Respect `prefers-reduced-motion`.
  - Haptic tap: `navigator.vibrate(10)` where supported.
  - No animation longer than 600 ms except celebrations, and celebrations always have **Skip**.
- **Acceptance:** Reduced-motion mode shows no bouncing (check by toggling the OS setting or emulating it in Chrome DevTools).
- **Commit:** `feat(p1): motion polish`

**PHASE 1 GATE**
- [ ] All old tests pass, and the screenshot tests pass.
- [ ] Joseph checks on his phone: cards align, nothing is hidden behind the tab bar, and it looks modern.
- [ ] Turn on `ui.v2` on staging, use it for 1 day, then turn it on in production.

---

### PHASE 2: 3D engine foundation

**Goal:** A fast, stable Three.js engine that can show a model, rotate it, and react to taps, with no feature work yet.

#### P2-T01 Add dependencies
- **Size:** S
- **Change:** `client/package.json`
- **Steps:** `cd client && bun add three @dimforge/rapier3d-compat && bun add -d @types/three @gltf-transform/cli`. Pin exact versions (no ^).
- **Acceptance:** `bun run build` passes. Bundle size is recorded in `BASELINE.md` (three is about 600 KB minified before gzip; that's expected). Three.js is loaded **only** through dynamic `import()` in `Scene3D.tsx`, so first paint doesn't get slower.
- **Commit:** `chore(p2): add three and rapier`

#### P2-T02 Renderer + loop
- **Size:** M
- **Change:** `engine/renderer.ts`, `engine/index.ts`
- **Steps:**
  1. `WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })`, with `outputColorSpace = SRGBColorSpace` and tone mapping `ACESFilmic`, exposure 1.0.
  2. Camera: `PerspectiveCamera(35°)` for the pet stage. An orthographic-style isometric camera is added in P7.
  3. Lights: one `HemisphereLight` (sky #ffffff, ground #f3d9c4, 1.2), one `DirectionalLight` (1.4) with soft shadows (`PCFSoftShadowMap`, 1024 map; off on "low").
  4. Ground: a round soft shadow catcher (`ShadowMaterial` opacity 0.25).
  5. Resize with `ResizeObserver` on the canvas parent. DPR is `min(devicePixelRatio, 2)`.
  6. Render loop with `renderer.setAnimationLoop`. **Pause when the tab is hidden** (`visibilitychange`) and when the canvas is off-screen (`IntersectionObserver`).
  7. FPS monitor: if the average stays below 30 for 3 seconds, call `setQuality('low')` (DPR 1.25, no shadows, no outlines) and emit an `fps` event.
- **Acceptance:** The Gallery shows a spinning test cube at 60 fps on a desktop. No console errors. After unmounting, `renderer.info.memory.geometries` is 0.
- **Commit:** `feat(p2): renderer and loop`

#### P2-T03 Asset loader + cache + dispose
- **Size:** M
- **Change:** `engine/assets.ts`, `engine/manifest.ts`, `engine/materials.ts`
- **Steps:**
  1. Use `GLTFLoader` with `MeshoptDecoder`.
  2. Cache by URL. `load(key)` returns a **clone**, using `SkeletonUtils.clone` for skinned meshes.
  3. Convert every material to the toon material (Section 6.5).
  4. `dispose(object)` walks the object and disposes geometry, materials, and textures that aren't shared.
  5. Errors emit `error` and fall back to a grey placeholder capsule. **Never crash the screen.**
- **Acceptance:** Unit test (with Three.js running in happy-dom using a fake WebGL context, or logic-only tests): loading the same key twice fetches once. A missing file returns the placeholder.
- **Commit:** `feat(p2): asset loader, toon materials, dispose`

#### P2-T04 Scene3D Preact wrapper
- **Size:** M
- **Change:** `client/src/components/Scene3D.tsx`
- **Steps:**
  1. Lazy-load the engine with `await import('../engine')`.
  2. Create it on mount and `dispose()` on unmount.
  3. Pass prop changes through engine methods (never recreate the engine on prop change; **this is what causes the white flash today**).
  4. While loading, show a soft placeholder with the pet's emoji and a shimmer. On error, show the old SVG pet (fallback).
  5. `aria-label` describes the pet ("Frost Dragon, happy, wearing Cheese Hat").
- **Acceptance:** Switching tabs away and back shows no white flash (record a screen video, or compare screenshots taken every 50 ms with Playwright: no frame with average brightness > 0.95).
- **Commit:** `feat(p2): Scene3D wrapper`

#### P2-T05 Input system
- **Size:** M
- **Change:** `engine/input.ts`
- **Gestures (pointer events only, so they work for mouse and touch):**

| Gesture | Recognized when |
|---|---|
| tap | down and up within 250 ms and < 8 px of movement |
| long-press | held 450 ms with < 8 px of movement |
| drag | > 8 px of movement |
| rub | drag with ≥ 3 direction changes in 1 second (used for petting) |
| pinch | 2 pointers moving apart or together |
| two-finger rotate | 2 pointers rotating |

  Raycasting returns `{ hit: 'pet' | 'floor' | 'furniture' | 'wall' | 'none', id, point }`. Set `touch-action: none` on the canvas.
- **Acceptance:** Unit tests for the gesture classifier with synthetic pointer sequences (at least 12 cases).
- **Commit:** `feat(p2): input and gestures`

#### P2-T06 Asset validator script
- **Size:** M
- **Change:** `scripts/validate-asset.ts`
- **Steps:**
  1. Use `@gltf-transform/core` to read a .glb.
  2. Check the triangle count against the budget for its `--kind`.
  3. Check that the required sockets (pets) and required clips (pets) exist, and check file size.
  4. Check that a row in `ASSETS-LICENSES.md` contains the file name.
  5. Exit code 1 with clear messages on failure.
- **Acceptance:** Running it on a test file without sockets fails with "missing socket_head". Running it on a good file passes.
- **Commit:** `chore(p2): asset validator`

**PHASE 2 GATE**
- [ ] The Gallery shows a test model loaded from the manifest. It rotates with drag and responds to tap.
- [ ] 60 fps on desktop, ≥ 50 fps on Joseph's Android phone, measured with the engine's FPS overlay (`?debug=1`).
- [ ] No memory growth after 20 mount/unmount cycles (`renderer.info`).
- [ ] All tests pass, and the main bundle size grew by < 30 KB (Three.js lives in a lazy chunk).

---

### PHASE 3: 3D pets, rotation, Finch-style interaction, and a single skeleton look (W1, W2, W4, W6)

#### P3-T01 Species mapping
- **Size:** S
- **Read first:** `server/src/seed.ts`, `server/src/contentTopup.ts`, `client/src/pet/roster-*.ts`, `client/src/pet/species-types.ts`
- **Change:** `engine/speciesMap.ts`
- **Steps:**
  1. Build a table that maps each existing species ID to a manifest pet key, or to `null` if it has no 3D model yet.
  2. Add `has3D(speciesId)`. It returns true only when `engine3d.enabled` is on, the species is listed in `engine3d.species`, and the model exists in the manifest.
- **Acceptance:** A unit test confirms all 8 wave-1 species map correctly and unknown IDs return null.
- **Commit:** `feat(p3): species to 3D model map`

#### P3-T02 Get and prepare the 8 pet models
- **Size:** L (one sub-task per species: T02a–T02h)
- **Change:** `client/public/assets/3d/pets/*.glb`, manifest entries, `ASSETS-LICENSES.md`
- **Steps:** For each species, follow Section 6.7 and Appendix C: find the source, add the sockets, name the clips, optimize, and validate.
- **Acceptance:** `bun run scripts/validate-asset.ts <file> --kind pet` passes for all 8. The Gallery has a "Pets" page that shows all 8 playing `idle`, in a row.
- **Commit:** `art(p3): <species> 3D model`

#### P3-T03 PetActor + animation state machine
- **Size:** L
- **Change:** `engine/pet/PetActor.ts`, `engine/pet/behaviours.ts`

**States:**

| State | Loops | Enters from | Exits to |
|---|---|---|---|
| idle | yes | any | wander (random 4–10 s), sit (random), sleep (bedtime or hunger < 15 and no interaction for 60 s) |
| wander | yes | idle | idle when it reaches its target |
| sit | yes | idle | idle after 5–12 s |
| sleep | yes | idle, at bedtime | idle when tapped twice or at wake time |
| eat | once | the `feed` action | happy |
| happy | once | pet, play, feed, approval | idle |
| pet_react | loop while rubbing | the rub gesture | happy when rubbing stops |
| play | once | the play action or a toy toss | happy |
| held | yes | long-press then drag | drop, then idle |
| sad | yes | hunger < 15 or happiness < 20 | idle when the stats rise |
| skeleton | yes | `is_skeleton` = true | revive, then happy |

**Rules:**
- Crossfade between clips over 0.25 s using `AnimationMixer` and `crossFadeTo`.
- Procedural "squash and stretch" on the root: scale.y goes to 0.92 for 80 ms on landing and on tap.
- Eyes blink with a 2–6 s random timer. Use a morph target if the model has one; otherwise scale the eye meshes. If neither works, skip blinking.
- Head looks toward the camera or finger within ±40° (rotate the head bone, clamped).
- Wander targets are random points inside the room's walkable area. Speed is 0.4 m/s. The pet turns to face where it's walking.
- When the state machine has no clip for a state, use the fallback table.
- **Acceptance:** Unit tests for the state machine run without WebGL (pure logic in `behaviours.ts` with an injected clock), with ≥ 15 cases covering every transition in the table. In the Gallery, the pet wanders, sits, and sleeps by itself.
- **Commit:** `feat(p3): PetActor and behaviour state machine`

#### P3-T04 Real rotation and the Spin button (fixes W2)
- **Size:** M
- **Change:** `engine/pet/PetActor.ts`, `engine/input.ts` hookup, `HomeV2.tsx` Spin button
- **Steps:**
  1. Dragging horizontally on the pet stage rotates the pet's yaw at 0.6° per pixel, with inertia (velocity decays by ×0.92 each frame).
  2. Releasing the drag doesn't snap back. The pet stays at that angle and drifts back to facing the camera after 4 s idle (an ease over 0.8 s).
  3. The Spin button does a 360° turn over 0.9 s with ease-out-cubic, plus a small hop at 50%.
  4. The camera orbits only if the user does a two-finger rotate, limited to ±35° vertically.
  5. **Delete nothing in `spin.ts`.** Just stop using it when 3D is active.
- **Acceptance:** Manual check: drag rotates smoothly, Spin turns a full circle, and **no white flash** in the Playwright frame test. Unit test: 900 ms of tween ends at exactly 360° (mod 360 = 0).
- **Commit:** `feat(p3): real 3D rotation and spin`

#### P3-T05 Finch-style interactions (fixes W4)
- **Size:** L
- **Change:** `engine/pet/interactions.ts`, the `engine/fx/` hearts and sparkles, and UI hooks in `HomeV2.tsx`

**Interactions:**

| Interaction | Gesture | Pet response | Server call (by the UI, after the event) |
|---|---|---|---|
| Tap | tap on pet | ear wiggle and look at you, a speech bubble line, a small heart | none (cosmetic) |
| Pet | rub on pet | `pet_react` loop, hearts float up, purr sound | `POST care pet` once per rub session (the existing endpoint and daily limits) |
| Pick up and move | long-press then drag | the pet lifts with a wiggle (dangle), is dropped where you let go, and does a squash on landing | none (position is local; it's saved per house in P7) |
| Feed | drag a food item from the action tray onto the pet | the pet turns to the food, plays `eat`, crumbs fx | existing feed endpoint with the item ID |
| Throw toy | swipe a toy from the tray | the toy flies on a simple arc and the pet runs, pounces, and brings it back | `POST care play` |
| Tickle | quick double-tap on the belly area | giggle bounce | none |
| Wake | double-tap while sleeping | yawn, then idle | none |
| Celebrate | event from the UI (chore approved, evolve) | jump, sparkles, confetti | none |

**Rules:**
- Interactions are blocked during skeleton mode, except Pet and Feed, which count toward revive.
- **Every interaction must give feedback within 100 ms.**
- The speech bubble is HTML positioned over `socket_bubble`, projected to screen space each frame (cheap: only while a bubble is visible). The text comes from the existing pet lines (`server/src/pets.ts` / `pet/whoa.ts`).
- Sounds use the existing `lib/sound.ts`, and respect mute.

- **Acceptance:** A Playwright test does a synthetic long-press and drag on the canvas, and checks that the `pet:moved` event fires with a new position. Manual check of every row in the table on a phone.
- **Commit:** `feat(p3): Finch-style pet interactions`

#### P3-T06 One skeleton look for every species (fixes W6)
- **Size:** M
- **Change:** `engine/pet/skeletonMode.ts`, plus a check in `server/src/pets.ts` (read-only review: no logic change unless there's a bug)
- **Steps:**
  1. **Skeleton look (the same for all species):**
     - Swap all pet materials to `makeToon(null, '#F4EFE6')` (bone white).
     - Add a darker outline and a subtle rib pattern texture, `bone_ribs.webp` (one shared texture, triplanar-ish UVs; if the UVs make it look wrong, skip the pattern).
     - Put an X-eyes decal plane on `socket_eyes`.
     - Add a little "rattle" (±3° random head and jaw shake at 8 Hz for 0.3 s every 3–6 s).
     - Show a floating 💀 chip above the head.
  2. Outfits stay on (kids find it funny) but are desaturated 40%.
  3. **Revive:** a lightning flash (a white sphere expanding over 0.25 s, not full-screen), the materials crossfade back over 0.6 s, the pet plays `happy`, and confetti.
  4. **Server check:** confirm the rule. A pet becomes a skeleton after `pet.skeleton_after_hours` (72) with no chore **and** no care. Revive happens on any approved chore, or on pet ×3 plus a snack (the current code decides; document what it does in `docs/PETS.md`). Every species uses the same rule. If any species has a special case in code, remove it and add a test.
- **Acceptance:** In the Gallery, all 8 species shown as skeletons look consistent side by side (screenshot committed). Server test: a skeleton triggers the same way for 3 different species.
- **Commit:** `feat(p3): unified skeleton mode and revive`

#### P3-T07 Wire into Home (behind the flag)
- **Size:** M
- **Change:** `HomeV2.tsx`
- **Steps:** If `has3D(activePet.species)`, render `<Scene3D>` in the hero card. Otherwise keep the old `PetStage`. Hook the action row buttons to `playPetAction` and the server calls. After each server reply, call `updatePet` with the new stats.
- **Acceptance:** With `engine3d.enabled = 1` and `engine3d.species = capybara`, a capybara owner sees 3D and everyone else sees the old art. All care actions still update the stats correctly (the existing server tests still pass).
- **Commit:** `feat(p3): 3D pet on Home behind flag`

**PHASE 3 GATE**
- [ ] 8 species pass the validator. The Gallery shows them all, plus their skeleton versions.
- [ ] Drag-rotate, Spin, pick up and move, rub to pet, feed by drag, and throw toy all work on Android and iPhone.
- [ ] ≥ 50 fps on Joseph's phone on Home.
- [ ] No white flash. Tab switching keeps the scene (verified by the frame test).
- [ ] All tests pass. New tests: state machine ≥ 15, rotation, gestures ≥ 12.
- [ ] Turn on for one kid's species on staging, then production.

---

### PHASE 4: Outfits on sockets and closet rebuild (W3)

#### P4-T01 Find and fix "outfits fall off when switching tabs"
- **Size:** M
- **Read first:** `screens/kid/ClosetAndPetsScreen.tsx` (around the equip and unequip handlers and the `previewEquipped` and `equippedForTarget` logic), `lib/api.ts` (`equip`/`unequip`), the server equip route (search `equip` in `server/src/routes.ts` / `rewards.routes.ts`)
- **Change:** only what's needed to fix the bug, plus a new test `client/src/closet-persist.test.ts`
- **Steps:**
  1. Reproduce it: equip a hat, switch to the Face tab, equip sunglasses, then check whether the hat is still in `previewEquipped` and on the server.
  2. **Probable causes to check, in order:**
     - (a) The client keeps a separate "preview" state per tab and rebuilds it from a stale `me.activePet.equipped`.
     - (b) The server unequips **all** items when equipping one, instead of only the same slot.
     - (c) The slot names don't match between client (`hat`, `eyewear`) and server (`head`, `face`). The server uses `head/face/body/back/skin/aura/room`, while client outfits use `hat/eyewear/face/body/held/back/aura/feet`.
  3. **Fix:** make one function, `slotOf(outfit)`, that maps the client slot to the server slot using a single table in `client/src/lib/slots.ts`. Use it everywhere. Equipping only replaces items in **the same server slot**.
  4. **Single source of truth:** after every equip or unequip, refetch `/me` (or apply the server's returned loadout), and never merge it with local preview state.
- **Acceptance:** The new test equips a hat, then glasses, then a cape, switches tabs, and confirms all three are worn, both locally and in the server reply. Manual check on a phone.
- **Commit:** `fix(p4): outfits persist across slots and tabs`

#### P4-T02 Slot map (client ↔ server ↔ 3D socket)
- **Size:** S
- **Change:** `client/src/lib/slots.ts`

| Client slot | Server `layer_slot` | 3D socket | Max worn |
|---|---|---|---|
| hat | head | socket_head | 1 |
| eyewear | face | socket_face | 1 |
| face | face | socket_face | 1 (shares with eyewear; the newest replaces the other) |
| body | body | socket_body / socket_neck | 1 |
| back | back | socket_back | 1 |
| held | back (if the server has no `held`) or a new `held` value | socket_hand_r | 1 |
| feet | body (if no `feet`) or a new `feet` value | socket_feet | 1 |
| aura | aura | socket_aura | 1 |
| skin | skin | material tint | 1 |

**If you add `held` and `feet` to the server:** do it with a migration in the style of `server/src/houses.ts`: read the DDL from `sqlite_master`, patch the CHECK list, copy rows, and verify the counts. Name it `011-slots-held-feet`.

- **Acceptance:** Unit test: every outfit in `outfits.ts` and every seeded outfit row maps to exactly one socket.
- **Commit:** `feat(p4): one slot map for client, server, 3D`

#### P4-T03 Make the outfit models
- **Size:** L (in batches of 10 items)
- **Change:** `client/public/assets/3d/outfits/*.glb`, manifest, licenses
- **Wave 1 list** (matches existing `svg_key`s): `acc_cap`, `acc_cowboy`, `acc_crown`, `acc_wizard`, `acc_chef_hat`, `acc_miner_hat`, `acc_cheese_hat`, `acc_disco_hat`, `acc_jelly_hat`, `acc_sunglasses`, `acc_nerd_glasses`, `acc_blush`, `acc_hoodie`, `acc_cape`, `acc_wings`, `acc_jetpack`, `acc_sword`, `acc_moon_boots`, `acc_labcoat`, `acc_ninja`, plus the aura effects `fx_sparkle`, `fx_fire_aura`, `fx_frost_aura`, `fx_galaxy_aura` (auras are particle systems in code, not .glb files).
- **Every hat must look clearly different** (a different shape and color). The Gallery shows them in a grid to check this.
- **Prompt template** for generated items: "cute low-poly stylized {item}, chunky toy proportions, soft pastel colors, simple shapes, game asset, centered, no base".
- **Acceptance:** All pass `validate-asset --kind outfit`. The Gallery grid shows 20 distinct items.
- **Commit:** `art(p4): outfit models wave 1`

#### P4-T04 Attach outfits to sockets
- **Size:** M
- **Change:** `engine/pet/outfits3d.ts`
- **Steps:**
  1. `applyLoadout(actor, loadout)`: for each slot, remove the old child from the socket, then load the item and add it to the socket node. Apply the per-species manifest offset, rotation, and scale.
  2. **Body garments** (hoodie, labcoat, ninja) on pets are rigid shells on `socket_body`. On the avatar they're the skinned versions (P6).
  3. **Auras:**
     - `sparkle`: 30 points, additive, rising.
     - `fire`: orange particles flickering upward.
     - `frost`: slow white flakes.
     - `galaxy`: a purple swirl ring.
     - All are under 200 particles, and off on "low" quality (show a soft glow ring instead).
  4. Items stay attached through every animation because they're children of bones.
- **Acceptance:** In the Gallery "fit test" page, all 8 species × 20 items render, with a socket gizmo toggle. Screenshot grid committed. Joseph checks that nothing floats or clips badly (fix it with manifest offsets).
- **Commit:** `feat(p4): outfits attach to sockets`

#### P4-T05 Closet v2 with a 3D preview
- **Size:** L
- **Change:** `ClosetAndPetsScreen` v2
- **Layout:**
  - The 3D preview on top (drag to rotate, and the pet does `happy` when a new item is worn).
  - Target switch: Pet / Me / House (House links to P7).
  - Slot chips that show the worn item's thumbnail.
  - A grid of items showing **real thumbnails** (P4-T06).
  - The button: "Wear" / "Take off" / "Get · 120 🪙".
  - "Saved looks": 3 slots to save and load a full outfit.
- **Acceptance:** Wear 3 items in different slots, leave the screen, come back, and all 3 are still on. Each hat thumbnail is different.
- **Commit:** `feat(p4): closet v2 with 3D preview`

#### P4-T06 Thumbnail generator
- **Size:** M
- **Change:** `scripts/thumbs.ts` (Playwright opens `/#/dev/thumb?item=KEY`, renders the item on a transparent background at 256 px, and saves `client/public/assets/thumbs/KEY.webp`)
- **Rules:** The Shop and Closet use these thumbnails. The existing `ShopItemArt` falls back to them before any emoji.
- **Acceptance:** One thumbnail per outfit and furniture item. No two hats share a thumbnail (file hash check in the script).
- **Commit:** `feat(p4): auto thumbnails for items`

**PHASE 4 GATE**
- [ ] The outfit persistence test passes, and the manual check on a phone passes.
- [ ] 20 distinct items fit all 8 species (fit grid reviewed by Joseph).
- [ ] Shop and Closet show real, distinct thumbnails.

---

### PHASE 5: Multiple pets and pet-to-pet interaction (W5)

#### P5-T01 Data: companions and friendships
- **Size:** M
- **Change:** a new migration `server/src/social.ts` (`012-pet-social`), registered in `db.ts` after the others
- **Tables:**

```sql
CREATE TABLE IF NOT EXISTS pet_companions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pet_id  TEXT NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  slot    INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 3),
  PRIMARY KEY (user_id, slot),
  UNIQUE (pet_id)
) STRICT;
CREATE TABLE IF NOT EXISTS pet_friendships (
  pet_a TEXT NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  pet_b TEXT NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  points INTEGER NOT NULL DEFAULT 0 CHECK (points BETWEEN 0 AND 1000),
  last_social_day TEXT,
  social_today INTEGER NOT NULL DEFAULT 0,
  CHECK (pet_a < pet_b),
  PRIMARY KEY (pet_a, pet_b)
) STRICT;
```

**Rules:**
- The active pet plus up to 3 companions are "out" in the house.
- A companion must be owned by the user and not be the active pet. This reuses the existing multi-pet unlock rule: multiple pets are allowed once a pet reaches Adult, **unless Joseph sets the config `pets.multi_from_start = 1`**.

- **Acceptance:** Migration tests: the migration is idempotent, there are no duplicates, and the user can't add another user's pet.
- **Commit:** `feat(p5): companions and friendships tables`

#### P5-T02 API
- **Size:** M
- **Endpoints:**
  - `GET /api/v1/pets/companions`
  - `PUT /api/v1/pets/companions` with `{ petIds: [..≤3] }`
  - `POST /api/v1/pets/social` with `{ petA, petB, kind }`, which records a social moment

**Social rules:**
- A pair gets max 5 social moments per day.
- Each moment gives +2 friendship and +1 happiness to both pets.
- It never gives coins or EP, so the economy is unchanged.
- It requires an `Idempotency-Key`.

- **Acceptance:** Route tests for limits, ownership, idempotency, and cross-family visits (Section P5-T04).
- **Commit:** `feat(p5): companions and social API`

#### P5-T03 Social behaviours in the engine
- **Size:** L
- **Change:** `engine/pet/social.ts`

**Behaviours** (picked when two pets are within 1.5 m and both are idle, at most once every 20 s per pair):

| Kind | Animation | Needs |
|---|---|---|
| sniff | both face each other, small head bobs | — |
| play_chase | one runs and the other follows for 4 s, then they swap | both awake, happiness > 40 |
| nap_together | both walk to the nearest bed or rug, then sleep side by side | at bedtime, or both sleepy |
| share_toy | one pushes the ball and the other pounces | a toy exists in the room |
| high_five | both `happy` at the same time with a sparkle burst | friendship ≥ 100 |
| cuddle | they lean in with hearts | friendship ≥ 300 |

  After each behaviour, emit `pet:social`. The UI calls the API once (limits are on the server).

**The kid can trigger it too:** drag one pet onto another. This makes them `sniff` or `high_five` if friendship allows it.

- **Acceptance:** Logic tests for behaviour selection (distance, cooldown, friendship gates). Manual check: with 3 pets out, they visibly interact within 1 minute.
- **Commit:** `feat(p5): pet-to-pet behaviours`

#### P5-T04 Visiting family houses
- **Size:** M
- **Rules:**
  - You can visit a sibling's house (view only), and your active pet comes with you.
  - Social moments between your pet and theirs count for both.
  - **The host's house and items can't be edited by the visitor** (server check).
  - Visiting is available from the House tab ("Visit 🏡") and from the pet parade.
- **Acceptance:** A server test confirms a visitor can't move or place items. Manual check: Jackson visits Isabella, and their pets interact.
- **Commit:** `feat(p5): visit family houses with your pet`

**PHASE 5 GATE**
- [ ] Companions can be chosen, and up to 4 pets are visible together.
- [ ] At least 4 social behaviours are seen working on a phone.
- [ ] The limits hold, and visiting is read-only.
- [ ] Performance with 4 pets out: ≥ 45 fps on Joseph's phone.

---

### PHASE 6: Wobbly ragdoll avatar for "Me" (W7)

**Goal:** Your "Me" character is a squishy, wobbly, bean-shaped person whose arms and head flop around with physics, like in Wobbly Life. It's cute and goofy, not realistic.

#### P6-T01 Avatar base model
- **Size:** L
- **Change:** `client/public/assets/3d/avatar/wobbly_base.glb`, plus licenses
- **Model rules:**
  - Bean-shaped body (one capsule torso, no neck), a big round head, and stubby arms and legs. About 4,000 triangles.
  - Bones: `root, hips, spine, head, upperArm_L/R, lowerArm_L/R, hand_L/R, upperLeg_L/R, lowerLeg_L/R, foot_L/R`.
  - Sockets: `socket_head`, `socket_face`, `socket_back`, `socket_hand_r`, and `socket_body`.
  - Customization through materials and morphs:
    - Skin color (8 swatches)
    - Body color (shirt, 16 swatches)
    - Pants color
    - Eye style (4 decals)
    - Mouth style (4 decals)
    - Hair (6 hair models attached at `socket_head`, under the hat)
  - Clips: `idle`, `walk`, `run`, `wave`, `dance`, `cheer`, `sit`, and `sleep`. Use a Quaternius or Mixamo humanoid retargeted to the bean, or the procedural walk described in P6-T02.
- **Wobbly Life note:** Wobbly Life's official characters are owned by RubberBandGames. This avatar is an **inspired-by** original, so it's safe to share. Don't rip game files.
- **Acceptance:** Passes `validate-asset --kind avatar` (add the avatar kind to the validator: sockets plus the 8 clips).
- **Commit:** `art(p6): wobbly avatar base`

#### P6-T02 Ragdoll physics (active ragdoll)
- **Size:** L
- **Change:** `engine/avatar/ragdoll.ts`, `engine/avatar/AvatarActor.ts`
- **How it works** (simple "active ragdoll"; follow it exactly):
  1. Load Rapier with `await RAPIER.init()`, lazily, only when the avatar is shown.
  2. Create one rigid body per main bone (hips, spine, head, both upper and lower arms, both upper and lower legs) as capsules or spheres sized to the bone.
  3. Join them with spherical joints, and set rotation limits with joint limits where Rapier supports them. Otherwise add soft "spring back" torques each step.
  4. **Hips are kinematic** while standing, and follow the animation. The **arms and head are dynamic**, pulled toward the animated pose by springs (stiffness 40, damping 6). This gives the floppy wobble while still following the animation.
  5. **Flop mode** (when you tap the "Flop!" button or the avatar is "thrown"): every body becomes dynamic with gravity. After 2 s at rest, play "get up" (blend the bones back to the `idle` pose over 0.8 s and switch the hips back to kinematic).
  6. Copy the physics transforms to the bones after each step. Use a fixed timestep of 1/60 s, with at most 3 substeps.
- **Interactions:**
  - Drag the avatar to pick it up by the head. The body dangles and swings.
  - Release to drop it.
  - Poke (tap) to make it wobble.
  - Long-press to dance.
- **Acceptance:** The Gallery "avatar lab" page shows the ragdoll flopping and getting up 5 times in a row without exploding (no NaN positions; a test checks positions stay finite over 600 simulated steps). ≥ 50 fps with the avatar plus 2 pets.
- **Commit:** `feat(p6): wobbly active ragdoll`

#### P6-T03 Avatar creator + outfits
- **Size:** M
- **Change:** `screens/kid/avatar/AvatarCreator.tsx`, plus a server field `users.avatar_json` (new migration `013-avatar-json`; the `TEXT` default is `'{}'`, checked with `json_valid`)
- **Steps:**
  1. Tabs: Body, Face, Hair, and Clothes. Each tab is a swatch grid with a live preview.
  2. The avatar uses the same outfit sockets, so items bought for "both" (`applies_to='both'`) work on the avatar too.
  3. Save sends `PUT /api/v1/me/avatar`, validated server-side against an allow-list of keys and colors.
- **Acceptance:** Save, reload, and the look is kept. A server test rejects unknown keys.
- **Commit:** `feat(p6): avatar creator`

#### P6-T04 Avatar in the house
- **Size:** M
- **Steps:** The avatar appears in the house (P7). Tap on the floor and the avatar walks there (simple straight-line path that stops at walls; no pathfinding needed in v1). Tapping a pet makes the avatar walk up and pet it, and the pet reacts. The "Wobbly Avatar" store item stays and unlocks extra avatar styles, as it does today.
- **Acceptance:** Manual check on a phone.
- **Commit:** `feat(p6): avatar walks and plays in the house`

**PHASE 6 GATE**
- [ ] The avatar flops, wobbles, and gets up reliably.
- [ ] The avatar creator saves.
- [ ] Hats and capes work on both pets and the avatar.
- [ ] Turn on `avatar.ragdoll` on staging, then production.

---

### PHASE 7: House builder, rooms, extensions, furniture (W8)

**Goal:** Each kid owns a house on a lot. They start with 1 room and buy more rooms (extensions) with coins or tier unlocks. They paint walls and floors and place furniture freely on a grid, like in Pocket Love or The Sims Lite.

#### P7-T01 Read the current world code
- **Size:** S
- **Read first:** `server/src/rooms.ts`, `server/src/world.routes.ts`, `client/src/world/*`, `client/src/screens/kid/world/*`, and the world section of SPEC.md
- **Change:** `docs/HOUSE-V2-NOTES.md`
- **Steps:** List the existing tables (`kid_rooms`, the furniture catalog, placements, ownership), each table's columns, every furniture key, and every endpoint. Decide which data carries over: **all owned furniture must carry over.**
- **Acceptance:** The notes file has a table "old field → new field" for every column.
- **Commit:** `docs(p7): house v2 mapping`

#### P7-T02 House data model (server)
- **Size:** L
- **Change:** a new migration `server/src/houseV2.ts` (`014-house-v2`), registered in `db.ts` after `ensureWorldRooms`

```sql
CREATE TABLE IF NOT EXISTS houses_v2 (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  lot_size    TEXT NOT NULL DEFAULT 'small' CHECK (lot_size IN ('small','medium','large')),
  exterior    TEXT NOT NULL DEFAULT 'cottage',
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  version     INTEGER NOT NULL DEFAULT 1
) STRICT;
CREATE TABLE IF NOT EXISTS house_rooms (
  id          TEXT PRIMARY KEY,
  house_id    TEXT NOT NULL REFERENCES houses_v2(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('bedroom','living','kitchen','bath','playroom','garden','attic','pet_room','gym','studio')),
  name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 24),
  grid_x      INTEGER NOT NULL,          -- position on the lot, in room cells
  grid_y      INTEGER NOT NULL,
  floor       INTEGER NOT NULL DEFAULT 0 CHECK (floor BETWEEN 0 AND 1),
  w           INTEGER NOT NULL CHECK (w BETWEEN 4 AND 10), -- tiles
  d           INTEGER NOT NULL CHECK (d BETWEEN 4 AND 10),
  wallpaper   TEXT NOT NULL DEFAULT 'paint_cream',
  flooring    TEXT NOT NULL DEFAULT 'wood_light',
  created_at  TEXT NOT NULL,
  UNIQUE (house_id, floor, grid_x, grid_y)
) STRICT;
CREATE TABLE IF NOT EXISTS house_items (
  id          TEXT PRIMARY KEY,
  room_id     TEXT NOT NULL REFERENCES house_rooms(id) ON DELETE CASCADE,
  item_key    TEXT NOT NULL,             -- manifest furniture key
  owned_id    TEXT,                      -- link to the ownership row from the old world tables
  x           INTEGER NOT NULL,          -- tile coords inside the room
  z           INTEGER NOT NULL,
  rot         INTEGER NOT NULL DEFAULT 0 CHECK (rot IN (0,90,180,270)),
  mount       TEXT NOT NULL DEFAULT 'floor' CHECK (mount IN ('floor','wall','surface')),
  on_item_id  TEXT REFERENCES house_items(id) ON DELETE CASCADE, -- for items on tables or shelves
  updated_at  TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS house_room_catalog (
  kind        TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  price_sc    INTEGER NOT NULL CHECK (price_sc >= 0),
  min_tier    TEXT REFERENCES tiers(key),
  max_count   INTEGER NOT NULL DEFAULT 1,
  sort        INTEGER NOT NULL DEFAULT 0
) STRICT;
```

**Seed the room catalog** (prices are starting values; Joseph can edit them in admin):

| Kind | Price (coins) | Min tier | Max |
|---|---|---|---|
| bedroom | 0 (starter) | — | 2 |
| living | 300 | — | 1 |
| kitchen | 400 | — | 1 |
| bath | 250 | — | 1 |
| pet_room | 500 | — | 1 |
| playroom | 600 | silver (verify the key in `tiers`) | 1 |
| garden | 350 | — | 1 |
| attic (2nd floor) | 900 | gold | 1 |
| gym | 700 | gold | 1 |
| studio | 800 | gold | 1 |

**Lot sizes:**
- small: 3 × 2 room cells
- medium: 4 × 3, costs 1000 coins
- large: 5 × 4, costs 2500 coins and needs platinum

**Data carry-over** (in the same migration, idempotent):
- Every user gets a house with 1 bedroom.
- Every existing `kid_rooms` placement becomes a `house_items` row in that bedroom, with coordinates scaled to the new grid and clamped inside it.
- The old wallpaper and floor carry over.
- Old tables are **not** dropped.

- **Acceptance:** Migration test: an install with old placements ends up with the same item count in the new tables. Running the migration twice is a no-op. The room-cell uniqueness constraint holds.
- **Commit:** `feat(p7): house v2 schema and carry-over`

#### P7-T03 House API
- **Size:** L
- **Change:** `server/src/house.routes.ts`, registered in the router, plus tests

**Endpoints** (every mutation takes an `Idempotency-Key`; every spend goes through the existing ledger helpers, so search for how the store debits coins and reuse that):

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/house` | my house: rooms, items, catalog, owned furniture not yet placed |
| GET | `/api/v1/house/:userId` | view another family member's house (read-only) |
| POST | `/api/v1/house/rooms` | buy and add a room `{ kind, gridX, gridY, floor }` |
| PATCH | `/api/v1/house/rooms/:id` | rename, wallpaper, flooring |
| DELETE | `/api/v1/house/rooms/:id` | remove a room. Its items return to storage. No refund (the kid sees a confirm dialog) |
| POST | `/api/v1/house/items` | place an owned item `{ ownedId, roomId, x, z, rot, mount, onItemId? }` |
| PATCH | `/api/v1/house/items/:id` | move or rotate |
| DELETE | `/api/v1/house/items/:id` | put it back in storage |
| POST | `/api/v1/house/lot` | upgrade the lot size |

**Server-side validation:**
- The room fits on the lot.
- The room is next to an existing room (shares an edge) on the same floor. An attic needs a room below it.
- The item is inside its room's tiles.
- The item's footprint (from the furniture catalog) doesn't overlap another floor item.
- Wall items go on wall edges.
- Surface items go on an item that has the `surface` tag.
- A kid can only change their own house. Admins can change anything (with an audit row).

**Errors** use the existing `ApiError` style (`422 VALIDATION_FAILED` with field hints, and `402 INSUFFICIENT_FUNDS` if that's the existing code; check before using it).

- **Acceptance:** ≥ 25 route tests: fit, adjacency, overlap, ownership, money, idempotency, and visitor read-only.
- **Commit:** `feat(p7): house API with validation`

#### P7-T04 HouseModel (pure logic, shared rules)
- **Size:** M
- **Change:** `client/src/engine/house/HouseModel.ts`. The same validation rules are written as pure functions, so the ghost turns red **before** the server says no. Put the shared rules in `shared/houseRules.ts` if the repo has a shared folder; if not, create `shared/` and import it from both the client and the server (check that the Vite and Bun paths resolve).
- **Acceptance:** The same test cases run against both the server and the client (one test table, imported twice).
- **Commit:** `feat(p7): shared house rules`

#### P7-T05 House view (3D)
- **Size:** L
- **Change:** `engine/house/HouseView.ts`, `engine/house/walls.ts`
- **Rendering rules:**
  1. Camera: isometric-style perspective (FOV 25°, pitched 50°, looking at the active room). Drag pans, pinch zooms (0.6×–2×), and two-finger rotate turns in 90° steps.
  2. Each room is a floor slab plus 4 walls. **Walls facing the camera are cut down** to 0.4 m tall, so you can see inside, like The Sims. Recompute this when the camera rotates.
  3. Doorways are added automatically between rooms that touch (a door model in the shared wall).
  4. Wallpaper and flooring are tiled textures in the toon material (the texture keys are in the manifest).
  5. Outside: a grass lot with a fence, a path, a sky gradient, and a sun direction based on the family's local time (day / sunset / night, with warm window lights at night). **Night is cozy, not dark.**
  6. Instancing: identical furniture uses `InstancedMesh` when there are more than 3 copies.
  7. Pets and the avatar walk on the floor tiles of the current room and use doorways to move between rooms. Use simple waypoints: room center → doorway → room center.
- **Acceptance:** The Gallery house page shows a 4-room house at ≥ 50 fps on Joseph's phone. The cut-away walls update when rotating.
- **Commit:** `feat(p7): 3D house view`

#### P7-T06 Build mode
- **Size:** L
- **Change:** `engine/house/BuildMode.ts`, `screens/kid/house/BuildPanel.tsx`, `CatalogDrawer.tsx`

**How it feels:**
1. Tap "🔨 Build". The camera eases up and grid lines fade in.
2. The bottom drawer has tabs: My stuff (owned, unplaced), Shop (buyable furniture, which opens the shop with a confirm), Rooms, and Paint.
3. Drag an item from the drawer into the room. A **ghost** follows your finger and snaps to tiles. It's green when valid and red when invalid, with a reason chip such as "Bumps the bed".
4. While placing, a floating toolbar has ⟳ Rotate, ✓ Place, ✕ Cancel, and 🗑 Store.
5. Tap a placed item to pick it up again. Long-press it to see Move / Rotate / Store.
6. **Rooms tab:** "+" plus markers show where a room can be added, and tapping one opens the room catalog with prices. Buying it plays a build animation: walls rise with a pop, and confetti.
7. **Paint tab:** tap a wall or floor, then pick a swatch. Owned wallpaper and flooring come from the shop.
8. **Undo** for the last 10 actions in the session (calls the inverse API).
9. **Optimistic updates:** the server reply confirms the change, or rolls it back with a toast. While offline, actions go into the Dexie queue (the existing pattern). Placement is **not** spending, so it's safe offline. **Buying is never queued offline**: show "Needs internet".

- **Acceptance:** A Playwright test places, rotates, moves, and stores an item, then adds a room, and the server state matches. Manual check on a phone. No frame drops below 40 fps while dragging.
- **Commit:** `feat(p7): build mode`

#### P7-T07 Furniture set wave 1
- **Size:** L (batches)
- **Change:** furniture .glb files, the manifest, the furniture catalog rows (reuse existing keys and add new ones in the catalog seed migration), and thumbnails
- **Wave 1 (about 60 items):**
  - Beds (3)
  - Sofas and chairs (6)
  - Tables and desks (5)
  - Shelves (4)
  - Rugs (6, flat)
  - Lamps (4)
  - Plants (6)
  - Pet beds (4)
  - Pet toys (4)
  - Kitchen set (5)
  - Bath set (3)
  - Wall art (6, wall mount)
  - Windows (2, wall mount)
  - Garden: fence, flowers, swing, pond (4)

  Use Kenney Furniture Kit (CC0) for most and generated models for themed items. Every item has a `footprint`, `mount`, `tags` (`surface`, `bed`, `seat`, `toy`), and a price.
- **Interactive furniture** (pets and the avatar use them):
  - `bed`: sleep
  - `seat`: sit
  - `toy`: play
  - `food_bowl`: eat
  - `pond`: splash

  Add these to `behaviours.ts` as target choices.
- **Acceptance:** All items validate. The Gallery furniture grid is reviewed by Joseph for style consistency.
- **Commit:** `art(p7): furniture wave 1`

#### P7-T08 Old houses → exterior styles
- **Size:** S
- **Steps:** The existing house art keys (`house_castle`, `house_dome`, `house_gamer`, `house_spaceship`, `house_treehouse`, `house_default`) become **exterior styles** of the house: roof, walls outside, door. Owned ones stay owned, and the exterior picker shows them.
- **Acceptance:** A kid who owned the castle sees the castle exterior option unlocked.
- **Commit:** `feat(p7): old houses become exterior styles`

#### P7-T09 House tab screen
- **Size:** M
- **Change:** `screens/kid/house/HouseScreen.tsx`
- **Layout:**
  - The 3D house fills the screen under a glass top bar with the house name, coins, 🔨 Build, and 🏡 Visit.
  - A room switcher (chips with room names).
  - A pets strip at the bottom shows which pets are out (from P5).
- **Acceptance:** Screenshots, plus a manual check on a phone.
- **Commit:** `feat(p7): House tab`

**PHASE 7 GATE**
- [ ] Every kid's old room items appear in their new bedroom.
- [ ] Buying rooms, painting, placing, rotating, moving, storing, and undo all work and match the server.
- [ ] The visit view is read-only.
- [ ] ≥ 50 fps with 4 rooms, 40 items, and 3 pets on Joseph's phone.
- [ ] The economy test suite passes (no coin leaks: a ledger sum check before and after a scripted build session).

---

### PHASE 8: Chores Steps v2 for ADHD (W11)

**Goal:** Big chores become small, clear steps. Parents can break a chore down in under a minute, add a Deep Clean version, and renew chores when they're done.

**Joseph's example, as the model to copy:**

> **Pick up the living room** (Basic, about 15 min)
> 1. 📚 Dust the shelves
> 2. 🧹 Vacuum the floor
> 3. 🛋️ Take the cushions off the couch, then put them back neatly
>
> **Deep clean** (adds about 20 min, + bonus)
> 1. 🧹 Vacuum under and inside the couch (take the cushions off first)
> 2. 🗑️ Get all trash out from under the couch
> 3. 🐱 Take the pet blankets off the cat tree
> 4. 🧺 Put the old blankets in the laundry
> 5. 🛏️ Put clean blankets on the cat tree

#### P8-T01 Read what exists
- **Size:** S
- **Read first:** `chores` table (`steps_json`, `deep_clean_tasks_json`, `deep_clean_enabled`, window fields, `estimated_minutes`, `focus_hint`), `chore_checklist_items`, `claims.checklist_snapshot_json`, `steps_total`, `steps_seen`, `ChoreDetailModal.tsx`, the admin ChoreManagerTab, and the chore routes
- **Change:** `docs/CHORES-V2-NOTES.md`
- **Steps:** Write down the exact current JSON shape of `steps_json` and `deep_clean_tasks_json`, and how claims snapshot them.
- **Commit:** `docs(p8): chore steps notes`

#### P8-T02 Step format v2 (no table changes)
- **Size:** M
- **Change:** `server/src/choreSteps.ts`, plus tests
- **Steps:** Store v2 steps in the **existing** `steps_json` and `deep_clean_tasks_json` columns, as an array of objects. Old plain strings still work: the parser turns `"Dust shelves"` into `{ text: "Dust shelves" }`.

```ts
type StepV2 = {
  id: string            // stable id (nanoid) so progress survives edits
  text: string          // 3–120 chars, starts with a verb ("Dust the shelves")
  emoji?: string        // one emoji
  minutes?: number      // 1–60
  tip?: string          // ≤ 160 chars, shown on tap ("Start at the top shelf")
  photo?: string        // optional example photo path (uploaded by parent)
  substeps?: { id: string; text: string }[] // ≤ 6
  required?: boolean    // default true
}
```

`parseSteps(json): StepV2[]` and `validateSteps(steps)` are used by the admin save route and by the claim snapshot.

- **Acceptance:** Tests: old string arrays parse, invalid steps are rejected with field errors, and a claim snapshot keeps the step IDs.
- **Commit:** `feat(p8): steps v2 format`

#### P8-T03 Kid Focus Mode
- **Size:** L
- **Change:** `screens/kid/chores/FocusMode.tsx`, opened from the chore detail "Start" button
- **Design rules (ADHD-friendly):**
  1. **One step on screen at a time:** a big emoji, big text, an optional tip, and the sub-steps as small checkboxes.
  2. Big buttons: "✓ Done" (primary), "Skip for now" (only when not required), and "Back".
  3. A progress bar of dots at the top (step 2 of 5), with a gentle time hint ("about 3 min"). **Never a countdown that creates pressure.** An optional "Timer" chip starts a visual timer if the kid wants it.
  4. The pet sits in the corner (small 3D or SVG) and cheers each step: a happy anim plus one encouraging line.
  5. Finishing the basic steps shows "Want to do the Deep Clean for +X bonus?", but only when the deep clean window is open (the existing `deep_clean_enabled` and window rules).
  6. At the end: "Send to a grown-up to check". This creates the claim with `steps_seen` set. The existing claim flow is unchanged.
  7. Progress is saved locally (Dexie) after every step, so closing the app doesn't lose it.
  8. "Body double" option: plays calm lo-fi music, or a gentle pet sound loop, while in Focus Mode (respects mute).
- **Acceptance:** A Playwright test walks through the 3 basic steps and submits, and the server claim has `steps_seen = 3`. Closing in the middle and reopening resumes at the same step.
- **Commit:** `feat(p8): kid focus mode`

#### P8-T04 Parent step builder
- **Size:** L
- **Change:** the admin chore editor, a new `StepBuilder.tsx`
- **Features:**
  1. **Two lists:** Basic steps and Deep clean steps. Each step row has drag to reorder, an emoji picker, text, minutes, tip, sub-steps, and required.
  2. **"Break it down for me"** button with three sources, tried in this order:
     - (a) the built-in **template library** (P8-T05), matched by title keywords
     - (b) the optional AI (only if the AI config is on; Section P11) with a fixed prompt
     - (c) a blank list
  3. **Live preview** of the kid's Focus Mode on the right (on tablet or desktop) or in a sheet (on a phone).
  4. **Bulk paste:** paste lines of text, and each line becomes a step.
  5. **Points helper:** suggests points from the total minutes (default 1 EP per minute, editable).
- **Acceptance:** Joseph's example (above) can be entered in under 60 seconds using a template plus edits (time it yourself). Saving validates on the server.
- **Commit:** `feat(p8): parent step builder`

#### P8-T05 Template library
- **Size:** M
- **Change:** `server/src/choreTemplates.ts`, plus an "Add from template" option in admin
- **Steps:** At least 25 templates, each with basic and deep steps. Joseph's living room example must be included word for word. Templates:
  - Living room pickup
  - Bedroom pickup
  - Make bed
  - Bathroom sink
  - Toilet
  - Shower or tub
  - Kitchen counters
  - Load dishwasher
  - Unload dishwasher
  - Hand wash dishes
  - Sweep
  - Vacuum a room
  - Mop
  - Take out trash
  - Recycling
  - Laundry: sort
  - Laundry: fold
  - Laundry: put away
  - Feed pets
  - Clean litter box
  - Water plants
  - Wipe table
  - Backpack reset
  - Yard pickup
  - Car cleanout

  Templates are data, so admins can edit them and save their own.
- **Acceptance:** Tests: every template passes `validateSteps`.
- **Commit:** `feat(p8): chore templates`

#### P8-T06 Renew chores
- **Size:** M
- **Read first:** `chore_schedules`, `repeat_policy`, `available_from` and `available_to`, `archived_at`
- **Features** (in the admin Chore list):
  - **"Renew"** on a finished `once` chore or an expired seasonal chore. It reopens the chore for a chosen date range by setting `available_from` and `available_to`, clearing `archived_at`, and bumping `version`. Old claims stay untouched.
  - **"Renew all done this week"** for a bulk renew.
  - **Deep clean scheduler:** pick dates for a deep clean window (a calendar), with a "repeat every N weeks" option. It creates or updates a `chore_schedules` row or sets the window fields. Kids see a ✨ Deep Clean badge only during the window.
  - **"Needs a refresh" list:** chores nobody has claimed in 14 days are flagged, so parents can adjust the points or break the chore down more.
- **Acceptance:** Route tests for renew (only admins, writes an audit row, version bump, and no change to old claims). Manual check.
- **Commit:** `feat(p8): renew chores and deep clean scheduler`

**PHASE 8 GATE**
- [ ] Focus Mode is used for 3 real chores by a kid (Joseph watches: is it easier?).
- [ ] The parent can enter Joseph's example in under 60 seconds.
- [ ] Renewing works, and the deep clean window shows and hides correctly.
- [ ] All old chore and claim tests pass.

---

### PHASE 9: Push notifications and reminders (W9)

**Today:** the service worker (`client/public/sw.js`) only caches. There's no push code anywhere, and no `web-push`. Reminders exist as data plus a screen (`RemindersScreen.tsx`, `reminders.routes.ts`, the tables in `db.ts` `ensureReminderTables`).

#### P9-T01 Server push basics
- **Size:** M
- **Change:** `bun add web-push` (server), new `server/src/push.ts`, a migration `015-push-subs`, and routes
- **Steps:**
  1. Generate VAPID keys once: `bunx web-push generate-vapid-keys`. Store them in **environment variables** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` (`mailto:` Joseph's email). Never put them in the database or the repo.
  2. Create the subscriptions table:

     ```sql
     CREATE TABLE IF NOT EXISTS push_subscriptions (
       id TEXT PRIMARY KEY,
       user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
       endpoint TEXT NOT NULL UNIQUE,
       p256dh TEXT NOT NULL,
       auth TEXT NOT NULL,
       device_label TEXT,
       created_at TEXT NOT NULL,
       last_ok_at TEXT,
       fail_count INTEGER NOT NULL DEFAULT 0
     ) STRICT;
     ```

  3. Routes:
     - `GET /api/v1/push/key` returns the public key.
     - `POST /api/v1/push/subscribe` saves a subscription.
     - `DELETE /api/v1/push/subscribe` removes one.
     - `POST /api/v1/push/test` sends a test to yourself.
  4. `sendPush(userId, { title, body, url, tag })`: send to all of the user's subscriptions. A 404 or 410 response deletes the subscription. Other errors increment `fail_count`, and the subscription is deleted after 5 failures. Write `notifications.push_sent_at` / `push_error`.
  5. **Quiet hours:** reuse the existing quiet-hours check (search for `quiet` in the server). During quiet hours, delay the push to the end of quiet hours, **unless** it's an admin "urgent" nudge.
- **Acceptance:** Unit tests with a mocked `web-push` cover sending, 410 cleanup, quiet-hours delay, and the urgent bypass.
- **Commit:** `feat(p9): web push server`

#### P9-T02 Service worker push
- **Size:** S
- **Change:** `client/public/sw.js`

```js
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: 'Wobbly Chores', body: event.data?.text() || '' }; }
  event.waitUntil(self.registration.showNotification(data.title || 'Wobbly Chores', {
    body: data.body || '', icon: '/icon-192.png', badge: '/badge-72.png',
    tag: data.tag || 'wc', renotify: !!data.renotify, data: { url: data.url || '/' }
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) { c.navigate(url); return c.focus(); } }
    return clients.openWindow(url);
  }));
});
```

**Also:** add PNG icons (`icon-192.png`, `icon-512.png`, `badge-72.png`, a monochrome badge). iOS and Android need PNG icons; the repo only has SVG ones today. Update `manifest.webmanifest` to list them.

- **Acceptance:** On Android Chrome, a test push shows and tapping it opens the app at the URL.
- **Commit:** `feat(p9): service worker push and PNG icons`

#### P9-T03 Client opt-in flow
- **Size:** M
- **Change:** `client/src/lib/push.ts`, plus a card in Reminders and in Settings
- **Rules:**
  - **Never ask for permission on page load.** Show a friendly card ("Want a ping when it's time for chores or your pet is hungry?") with an "Allow" button, and only call `Notification.requestPermission()` when it's tapped.
  - **iPhone:** push only works when the app is installed to the Home Screen (iOS 16.4+). If the device is iOS and not running standalone (`navigator.standalone` false and `display-mode: standalone` doesn't match), show "Add to Home Screen first" steps with pictures instead.
  - After permission is granted: `registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`, then POST to `/push/subscribe`.
  - Settings shows "This device: on/off", plus a "Send test" button.
- **Acceptance:** Manual checks on Android and iPhone (installed).
- **Commit:** `feat(p9): push opt-in`

#### P9-T04 Reminder scheduler
- **Size:** M
- **Change:** `server/src/reminderScheduler.ts`, started in `server/src/index.ts`
- **Steps:**
  1. Every 60 seconds, find reminders due in the family timezone that aren't done today and haven't been pushed for this occurrence. Send a push, then record the send, so a restart never double-sends. Use a unique key `(reminder_id, local_day, time)` in a small `reminder_pushes` table.
  2. **Also send pushes for:**
     - `claim_approved`
     - `claim_sent_back` (kind wording: "Almost! Take another look at …")
     - `pet_hungry` (at most 1 a day)
     - `pet_skeleton` (once)
     - `streak_risk` (6 PM, if no check-in yet)
     - `draw_ready`
     - For parents: `claim_pending` (batched: at most 1 per 15 min, as "3 chores waiting for you to check")
  3. Kids can turn each kind on or off in Settings. Parents control which kinds are allowed for each child.
- **Acceptance:** Tests with a fake clock: sends once, respects quiet hours, survives restart (no duplicate), and batches parent pushes.
- **Commit:** `feat(p9): reminder and event push scheduler`

**PHASE 9 GATE**
- [ ] Every family phone that opts in gets a test push.
- [ ] Reminders arrive on time, with no pushes during quiet hours.
- [ ] No duplicate pushes after a server restart.
- [ ] Turn on `push.enabled`.

---

### PHASE 10: Economy and codes polish

These already exist and work. This phase only adds polish and covers gaps Joseph asked about. **Do not change payouts without Joseph's OK.**

#### P10-T01 Send-back fairness screen
- **Size:** S
- **Steps:** When a parent sends a chore back, show the kid a kind card: which steps to fix (parents tick specific steps from the snapshot), the reason chips, and how many free send-backs are left ("1 more free try, then −10%"). The existing penalty logic stays as it is (`rewardMode.ts`, penalty day scope).
- **Acceptance:** A route test confirms the response includes `freeRetriesLeft`.
- **Commit:** `feat(p10): clear send-back feedback`

#### P10-T02 Tier unlock map
- **Size:** M
- **Steps:** One admin screen that lists, for each tier, what it unlocks: rooms (P7), lot sizes, furniture, outfits, species, and draws. It reads from `min_tier` fields. Kids see a "Next tier unlocks…" card on Home with 3 thumbnails.
- **Acceptance:** Changing `min_tier` in admin updates both views.
- **Commit:** `feat(p10): tier unlock map`

#### P10-T03 Secret codes can grant new things
- **Size:** S
- **Steps:** Extend code rewards to include `room_kind`, `furniture_key`, `outfit_key`, and `species_id` (an egg), alongside points. Keep the "any length, no try cap" rule (migration 006). Include QR printing of codes (if not present: a page that renders the code as a QR with `qrcode` for scavenger hunts).
- **Acceptance:** Tests for each new reward type, plus a test that a code can't be redeemed twice by the same kid unless it's marked multi-use.
- **Commit:** `feat(p10): codes grant rooms, furniture, outfits, eggs`

#### P10-T04 Economy guard test
- **Size:** S
- **Steps:** Add `server/src/economy.invariants.test.ts`. It simulates 30 days for 5 users with random chores, send-backs, purchases, draws, rooms, and codes. Check:
  - Balances never go negative.
  - The ledger sum equals the balances.
  - No double payout per pay period.
- **Acceptance:** The test passes and runs in under 10 seconds.
- **Commit:** `test(p10): economy invariants`

---

### PHASE 11: Optional AI pet chat (W12)

**Already built** (in `server/src/adminparity.routes.ts`): admin config for `ai.enabled`, `ai.base_url`, `ai.model`, and a key, plus validation and `pet_chat_logs`. It's **off by default.** Keep it off unless Joseph turns it on.

#### P11-T01 Allow a local model on the VPS
- **Size:** S
- **Problem:** the base URL validation requires `https://`. A quantized model running on the same VPS (for example Ollama or llama.cpp server at `http://127.0.0.1:11434/v1`) is plain http.
- **Change:** allow `http://` **only** for `localhost`, `127.0.0.1`, `::1`, or a private LAN IP (10.x, 192.168.x, 172.16–31.x). Everything else still requires https. Add tests.
- **Commit:** `feat(p11): allow local http AI endpoint`

#### P11-T02 Guardrails check
- **Size:** S
- **Checklist** (verify each item; add a test where one is missing):
  - [ ] Kids' messages and replies are logged and visible to parents.
  - [ ] There's a short system prompt (pet persona, age-appropriate, no personal info requests, no links). Replies are limited to 60 words.
  - [ ] A blocklist plus a "flag to parent" filter runs on input and output.
  - [ ] A daily message limit per kid (config, default 30).
  - [ ] On any error or timeout (8 s), fall back to canned pet lines. The kid never sees an error.
  - [ ] The API key is stored write-only. Admin sees "set / not set", never the value.
- **Recommended local model** if Joseph turns it on: a small instruct model (3–8B parameters, Q4 quantized) served with the OpenAI-compatible API of Ollama or llama.cpp. His VPS can run this. Test the reply speed before enabling it for kids; it should answer in under 4 s.
- **Commit:** `test(p11): AI chat guardrails`

---

### PHASE 12 (later, optional): 3D town
Turn the Town street into a small 3D street with each family member's house exterior from P7. Tap a house to visit it (P5-T04). Do this only after P13 shows the family uses the house feature.

---

### PHASE 13: Release and family trial

#### P13-T01 Performance and quality sweep
- **Size:** M
- **Steps:**
  - Run Lighthouse (PWA, performance) on Home, House, and Shop.
  - Targets: performance ≥ 80 on mobile and the PWA install check passes.
  - Check memory after 10 minutes of moving between tabs (no growth > 20%).
- **Commit:** `chore(p13): perf sweep`

#### P13-T02 Rollout order (one flag at a time, 2–3 days each, in production)
1. `ui.v2`
2. `chores.steps_v2`
3. `push.enabled`
4. `engine3d.enabled` (one species, then all 8)
5. outfits (closet v2)
6. `house.v2`
7. `pets.social`
8. `avatar.ragdoll`

After each step, ask the kids 3 questions ("Fun?", "Confusing?", "Broken?") and write the answers in `docs/FAMILY-FEEDBACK.md`.

#### P13-T03 Optional Android APK
The existing plan has Capacitor. Only do this if the PWA push isn't good enough on some phone. Wrap the built client and point it at the VPS URL.

---

## 8. Risk list

| Risk | Sign | What to do |
|---|---|---|
| 3D is too slow on an older phone | < 30 fps | Auto "low" quality. If still slow, flag that user back to the SVG pet (`engine3d.disabledUsers`) |
| Model art doesn't match | Gallery looks mixed | Shared toon material, same palette, redo the worst 20% |
| Small AI models write bad Three.js | Leaks, crashes | Engine API boundary, the dispose test, strict task cards, the Gallery check after every task |
| Migration breaks real data | Missing items | Staging first with a copy of real data, the restore drill, and old tables never dropped |
| Coins leak through the house shop | Ledger sum check fails | The P10-T04 invariant test runs in CI before every merge |
| iPhone push doesn't arrive | No test push | Install to Home Screen first. iOS 16.4+ only |
| Scope creep | Phases drag on | Gates. Don't start the next phase until the gate passes |

---

## Appendix A: `AGENTS.md` (copy into the repo root)

```markdown
# Rules for AI models working on Wobbly Chores

1. Read MODERNIZATION-PLAN.md section 0 and your task card. Do ONLY that task.
2. Stack: Bun server (server/), SQLite, Preact + Vite client (client/), Three.js engine (client/src/engine/).
3. Never edit design/SCHEMA.sql for changes. Add a new migration file in server/src/ named like
   houses.ts (export const X_MIGRATION = 'NNN-name'; idempotent; record in schema_migrations),
   then call it from getDb() in server/src/db.ts after the last ensure* call.
4. Never drop or rename a table or column holding family data.
5. All money/points changes go through the existing ledger helpers. Never UPDATE balances directly.
6. Every mutating endpoint accepts Idempotency-Key, like the existing ones.
7. Engine code (client/src/engine) never imports Preact and never calls the API. It emits events.
8. Every Three.js object you create must be disposed in dispose(). Run the Gallery mount/unmount check.
9. Tests must pass before you finish:
     bun test server
     cd client && bun test src
     cd client && bunx tsc --noEmit
     cd client && bun run build
10. New assets need a row in ASSETS-LICENSES.md and must pass scripts/validate-asset.ts.
11. No secrets in code, logs, or commits. Use environment variables.
12. Kid-facing text: short, kind, no shaming. Grade-2 reading level for the youngest kid's screens.
13. If blocked or unsure, write it in NOTES-FOR-JOSEPH.md and stop. Don't guess about money rules.
14. One task = one commit with the message from the task card.
```

## Appendix B: Prompt template for handing a task to a model

```
You are working in the Wobbly Chores repo. First read AGENTS.md.
Your task is {TASK ID} in MODERNIZATION-PLAN.md. Read that task card fully.
Open only the files listed under "Read first" and "Change" (plus files they import if needed).
Do the Steps in order. Respect "Do NOT".
When done, run every Acceptance command and paste the output.
Then list: files changed, anything you were unsure about, anything you noticed but didn't fix.
Do not start another task.
```

**Tip for weaker models:** give them the task card text pasted directly, not just the ID. For L-size tasks, split them into steps and give one step per message.

## Appendix C: Blender checklist for a non-artist (adding sockets to a pet)

1. Open Blender, choose File → Import → glTF, and pick the model.
2. Press N and check its Dimensions. Adult pets should be about 0.5 m tall. If not, select the armature and scale with S, typing a number.
3. Select all (A), then press Ctrl+A → All Transforms.
4. Add a socket:
   1. Add → Empty → Plain Axes.
   2. In the Outliner, rename it exactly `socket_head`.
   3. Select the empty, then Shift-select the armature, go to Pose Mode, and click the head bone.
   4. Press Ctrl+P → Bone.
   5. Move the empty to the top of the head.
5. Repeat for each socket in Section 6.4.
6. In the Action Editor (Dope Sheet → Action Editor), rename the clips to match the manifest, or edit the manifest to match.
7. Export: File → Export → glTF 2.0. Choose the **glTF Binary** format, include Animations, and +Y Up.
8. Run the optimize and validate commands from Section 6.7.

## Appendix D: Verification command cheat sheet

| What | Command |
|---|---|
| Server tests | `bun test server` |
| Client tests | `cd client && bun test src` |
| Types | `cd client && bunx tsc --noEmit` and `bunx tsc -p server --noEmit` (if a server tsconfig exists) |
| Build | `cd client && bun run build` |
| Screenshot tests | `node scripts/screens.mjs` |
| Asset check | `bun run scripts/validate-asset.ts <file> --kind pet\|outfit\|furniture\|avatar` |
| Run locally | `DB_PATH=./data/dev.db PORT=3188 bun server/src/index.ts` |
| Restore drill | `bash scripts/restore-drill.sh` |
