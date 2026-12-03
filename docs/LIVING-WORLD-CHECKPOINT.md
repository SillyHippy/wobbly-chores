# Living world implementation checkpoint

This continues the merged interface work. It is not a completed pet/house release.

## Verified engine foundation

- The main bundle was about 798 kB minified. Home, Jobs, and Reminders stay in
  the entry. Admin, Shop, Closet, World, House, Collection, and the dev Gallery
  now load when that screen opens. After that split the entry is 496.54 kB
  minified / 150.28 kB gzip. Admin is a separate 222.11 kB chunk. Three.js is
  still dynamically imported. The single engine chunk that was 719.34 kB
  minified / 185.34 kB gzip is now split: glue 22.25 kB, WebGL renderer 303.45 kB,
  shaders 229.49 kB, glTF loader 82.11 kB. Meshopt (26.48 kB) loads only if a GLB
  uses it. The current pets do not. Existing Home does not request those chunks
  while the engine flag is off.
- Real Chromium WebGL2 rendered the gallery test model without GL errors.
- The canvas fit 360/390/430px viewports.
- Twenty mount/unmount cycles returned the renderer's registered geometry and
  texture counts to zero after every disposal.
- Disabling WebGL produced a usable fallback without an uncaught JavaScript
  exception. The browser test completed six checks.
- The renderer pauses when offscreen or when the document is hidden, resizes via
  its parent, caps DPR, and automatically reduces quality after three slow
  seconds. Eight pure quality/resource tests passed.
- The asset loader has independent clone resources, a shared source cache,
  Meshopt support, toon conversion, outlines, and a safe placeholder.
  Five loader lifetime/failure tests passed.
- Sixteen pure pointer tests cover tap, hold, drag, rub, pinch, rotation,
  cancellation and suppression of unintended actions.
- Complete regression: 255 server + 356 client tests passed (611 total),
  TypeScript passed, and the renderer production build passed.

The Chromium proof uses software rendering. It does not establish frame rate on
Joseph's phone or any family device. No phase gate is accepted from those tests.

## Living-pet continuation — local prototype, not release accepted

The following work continues the engine checkpoint above. It is kept on a
separate review branch from merged Home v2 and has not been deployed.

### Implemented and checked before the latest wardrobe follow-up

- Added original project-generated GLB models for capybara, axolotl, cat,
  corgi, frog, T-rex, penguin, and dragon. The local asset validator checked
  triangle/file-size budgets, provenance rows, ten named sockets, and eleven
  named animation clips for each model. No borrowed game art was added.
- Added an eight-model dev Gallery selector. A real browser loaded each model
  in the same canvas without recreating the renderer. The canvas rendered with
  WebGL2 and zero reported GL errors.
- Added a pet actor and injected-clock behavior state machine. Unit tests cover
  care/timing/sleep/wake/held/skeleton paths; the renderer emits state/yaw
  diagnostics for the prototype.
- The browser drove feed/play preview actions, a tap reaction, drag rotation,
  and long-press/drag position events on the 3D model. The 10-check browser run
  also checked the engine remains lazy on existing Home, three viewport widths,
  20 mount/unmount cycles with zero registered geometry/texture resources,
  unsupported-WebGL fallback, and no uncaught JavaScript errors.
- **Security compatibility:** Rapier/WebAssembly triggered the existing strict
  CSP because Wasm compilation was disallowed. Added the narrow
  `'wasm-unsafe-eval'` source to `script-src`; JavaScript `'unsafe-eval'` and
  inline scripts remain disallowed. The browser run subsequently reported zero
  uncaught JavaScript errors under the app CSP.
- At the committed checkpoint, the complete regression had passed 255 server
  plus 380 client tests (635 total), TypeScript and production build passed.
  Earlier full suite 611 is a superseded count; do not add the focused,
  overlapping tests to the full count. Re-run on the exact current PR head.

### Latest local follow-up — requires fresh full verification

- Began explicit species-ID mapping behind both the engine master flag and
  per-species allowlist; unsupported species must retain the legacy renderer.
- Began socket-mounted procedural accessories, coat tint variants, and one
  shared skeleton visual. Unit checks cover socket coexistence, independent
  slot replacement, prototype-key rejection, outfit geometry budget, known
  species mapping and flag/allowlist behavior.
- Current check actually run after these edits: client TypeScript passed and 35
  focused tests passed across four files. That focused subset does not replace
  the full suite.
- The accessory/socket/skeleton changes were not yet checked on a physical
  phone. They do not implement persistent Closet server wiring or finished
  animation/art acceptance. Record the result of the fresh build and browser
  rerun before reporting their final status.

### Still to deliver

- Finish model visual review/polish; the procedural toy-like figures are
  prototype artwork, not Pocket Love-quality production art.
- Complete the P3 gesture/reaction matrix (rub-session API semantics, speech
  bubble projection, haptics/sound/mute, wake, tickle, toy throw/return,
  drag-food-to-feed, skeleton revival) without changing economy/server rules.
- Wire the allowlisted scene into Home behind `engine3d.enabled`; preserve the
  existing pet renderer as the default and unsupported-species fallback. Route
  existing UI care actions and confirmed server stats into the actor; prove
  offline and tab-change behavior.
- Complete all eight models' art/animation/skeleton review and the phase's
  physical Android/iPhone interaction checklist, ≥50 FPS target-phone result,
  no-white-flash and memory checks.
- Finish the P4 catalog, server/client slot mapping, 20 distinct accessories,
  8 × 20 fit grid, unique thumbnails, Closet 3D preview, and equip/switch-tabs/
  reload persistence test against the real staging API. Do not display this
  prototype in Closet as if it were persistent yet.
- P5 multi-pet/social/visiting, P6 avatar/ragdoll, P7 3D rooms/build mode/
  furniture/expansion remain unimplemented.
- P0 encrypted off-server backup/real restore and isolated protected staging
  are not verified. P1 phone review and one-day staging trial are not verified.
- Run the full unit/typecheck/build/contrast/asset/browser regression and hosted
  CI against the exact review branch. No source-level or earlier-run evidence
  certifies new commits automatically.
- Keep flags off. No production deploy, phase gate acceptance, merge approval,
  real-phone approval, staging trial, off-host restore, or live end-to-end
  verification is claimed here.

See `NOTES-FOR-JOSEPH.md` for the detailed task-by-task handoff and the full
MODERNIZATION-PLAN phase checklist. The gallery is an engineering prototype,
not a finished pet or house release.
