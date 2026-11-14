/* ==========================================================================
   av_wobbly.ts — the KID's own avatar: a Wobbly Life-style character.

   Spec (research-wobbly-life.md): ONE base humanoid shared by every kid —
   bean/pear torso, stubby tube arms + legs, mitten hands, NO neck, a face
   that is a decal (dot eyes + small mouth) on an egg-ish head, and a single
   flat kid-chosen skin colour. Accessories never modify the body: they are
   overlays parented to fixed slots (hat, top, pants, face, eyewear, back,
   aura, feet) — the same slot economy as the pet engine.

   This file is deliberately INDEPENDENT of the pet renderer (compose.ts /
   material.ts): the avatar is flat and outlined, not ramped plush. It does
   REUSE the pipeline's placement math and catalogue art:

     - AVATAR_RIG is a RigManifest with the same proportions as the wobbly
       pet (head r 32, torso 86->150), so `transformFor` / `feetTransform`
       and every `svg_key` outfit in outfits.ts drop straight onto this body.
     - Equipped hat / top / face / eyewear / back / aura / feet items are
       rendered by outfits.ts `renderOutfits` itself — one transform per
       item, derived from anchors, zero per-item placement code here.
     - `pants` has no catalogue art yet, so the shorts are authored here in
       the same 100x100 slot space (grip [50,0]) and placed with a bespoke
       transform scaled to the bean's hip width.

   Drawing bar (Toy Render): dark consistent ink outline, flat saturated
   fills, round joins. No <defs>, no gradients, no filters — so any number
   of avatars can share a page without id collisions, and the markup stays
   cheap enough for a parade row.

   VIEWS: `view: 'back'` paints the same kid from behind (no face decal,
   same hairless crown, cape/back items still mount on the spine) so a
   turntable can cross-fade a real 180 — the `hasBackView` pattern from
   species-types.ts.
   ========================================================================== */

import { transformFor, feetTransform, type RigManifest } from './rig';
import { renderOutfits, type LoadoutItem } from './outfits';

/* ------------------------------------------------------------- constants */

export const AV_CANVAS = 200;
export const AV_GROUND_Y = 178;
export const AV_CENTER_X = 100;
/** One shared ink for every outline — the Toy Render bar. */
export const AV_INK = '#241533';
/** Wobbly skin is ONE flat colour per kid; this is the default. */
export const AV_DEFAULT_SKIN = '#FFC98F';
/** Default shorts, always worn (the bean alone reads as naked). */
export const AV_DEFAULT_PANTS = '#3E6BD6';

/**
 * Body markers. Exported so tests (and the whoa-burst CSS) can target the
 * puppet without reaching into the markup strings.
 */
export const WOBBLY_MARKERS = {
  stage: 'kc-wob-stage',
  anim: 'kc-wob-anim',
  rig: 'kc-wob-rig',
  torsoGroup: 'kc-wob-torso-group',
  headGroup: 'kc-wob-head-group',
  torso: 'kc-wob-torso',
  head: 'kc-wob-head',
  armL: 'kc-wob-arm-l',
  armR: 'kc-wob-arm-r',
  legL: 'kc-wob-leg-l',
  legR: 'kc-wob-leg-r',
  eyes: 'kc-wob-eyes',
  mouth: 'kc-wob-mouth',
  pants: 'kc-wob-pants',
  itemPrefix: 'kc-wob-item-',
  shadow: 'kc-pet-shadow',
} as const;

/**
 * The avatar rig. Authored to the same geometry as the wobbly PET
 * (head r 32 at cy 68-ish, torso 86 -> 150) so catalogue outfits — which
 * were fitted to that pet — land correctly on the kid too.
 */
export const AVATAR_RIG: RigManifest = {
  species: 'kid-avatar',
  stage: 'adult',
  bodyClass: 'biped',
  h: 142,
  bodyW: 82,
  head: { cx: 100, cy: 66, r: 32 },
  eyes: [88, 60, 112, 60],
  torso: { top: [100, 86], topW: 58, bottom: [100, 150], bottomW: 74 },
  handL: [50, 124],
  handR: [150, 124],
  footL: [79, 178],
  footR: [121, 178],
  back: [100, 106],
  aura: [100, 120],
};

/** Slots the avatar can wear. `pants` is avatar-only (pets have no legs). */
export type WobblySlot =
  | 'hat'
  | 'top'
  | 'pants'
  | 'face'
  | 'eyewear'
  | 'back'
  | 'aura'
  | 'feet';

/** DB slot -> avatar slot. The closet stores `head`/`body` for wearables. */
const SLOT_ALIAS: Record<string, WobblySlot> = {
  hat: 'hat',
  head: 'hat',
  top: 'top',
  body: 'top',
  outfit: 'top',
  pants: 'pants',
  legs: 'pants',
  face: 'face',
  eyewear: 'eyewear',
  back: 'back',
  aura: 'aura',
  feet: 'feet',
};

/* --------------------------------------------------------------- helpers */

const f = (v: number): string => {
  const r = Math.round(v * 10000) / 10000;
  return Object.is(r, -0) ? '0' : String(r);
};

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Same tint trick as outfits.ts: recolour a catalogue item's ${A} var. */
const tint = (hex: string | null | undefined, inner: string): string =>
  hex ? `<g style="--kc-item-a:${esc(hex)}">${inner}</g>` : inner;

/* ----------------------------------------------------------------- views */

export interface WobblyAvatarItem {
  slug: string;
  svgKey?: string;
  slot?: string;
  colorHex?: string | null;
}

export interface WobblyAvatarOptions {
  /** the kid's flat skin colour */
  color?: string | null;
  /** equipped cosmetics; unknown slots are ignored, not drawn */
  equipped?: WobblyAvatarItem[];
  view?: 'front' | 'back';
  /** aria-label for the <svg> root */
  label?: string;
  className?: string;
}

/**
 * Which catalogue slot each equipped item maps to, and what to hand
 * renderOutfits. `pants` never reaches renderOutfits (no catalogue art).
 */
function normalize(items: WobblyAvatarItem[] | undefined, view: 'front' | 'back') {
  const forRig: LoadoutItem[] = [];
  let pants: LoadoutItem | null = null;
  for (const item of items ?? []) {
    const slot = SLOT_ALIAS[item.slot ?? ''];
    if (!slot) continue;
    // A face on the back of the head breaks the illusion (compose.ts rule).
    if (view === 'back' && (slot === 'eyewear' || slot === 'face')) continue;
    const li: LoadoutItem = {
      slug: item.slug,
      svgKey: item.svgKey ?? undefined,
      slot: slot === 'pants' ? 'body' : slot,
      colorHex: item.colorHex ?? null,
    };
    if (slot === 'pants') pants = li;
    else forRig.push(li);
  }
  return { forRig, pants };
}

/* ------------------------------------------------------------------ body */

/** Egg-ish head: wider crown, soft jaw — never a perfect circle. */
const HEAD_D =
  'M65 66C65 40 79 34 100 34C121 34 135 40 135 66C135 86 122 98 100 100C78 98 65 86 65 66Z';

/** Bean torso: narrow shoulders, wide hips, no neck (head sits right on it). */
const BEAN_D =
  'M100 86C118 86 128 97 130 113C132 132 128 146 100 151C72 146 68 132 70 113C72 97 82 86 100 86Z';

/**
 * Shorts, authored in 100x100 slot space (grip [50, 0], art below y=0 is
 * wrong for pants — they hang DOWN from the waist, so the art runs
 * y=58..100 and the bespoke transform scales it to the bean's hips:
 * 0.74 = bottomW/100 so the waistband wraps the wide end of the bean).
 */
const PANTS_SVG =
  `<rect x="1" y="58" width="98" height="9" rx="2" fill="${AV_DEFAULT_PANTS}" stroke="${AV_INK}" stroke-width="3.4"/>` +
  `<path d="M3 67H47V96Q47 100 41 100H9Q3 100 3 94Z" fill="${AV_DEFAULT_PANTS}" stroke="${AV_INK}" stroke-width="3.4" stroke-linejoin="round"/>` +
  `<path d="M97 67H53V96Q53 100 59 100H91Q97 100 97 94Z" fill="${AV_DEFAULT_PANTS}" stroke="${AV_INK}" stroke-width="3.4" stroke-linejoin="round"/>`;

const pantsTransform = `translate(100,86) scale(0.74,0.64) translate(-50,0)`;

/** Outlined tube limb: ink underlay stroke + skin stroke on top. */
function tube(d: string, w: number, skin: string): string {
  return (
    `<path d="${d}" fill="none" stroke="${AV_INK}" stroke-width="${f(w + 5)}" stroke-linecap="round"/>` +
    `<path d="${d}" fill="none" stroke="${skin}" stroke-width="${f(w)}" stroke-linecap="round"/>`
  );
}

/** Mitten hand: a ball at the end of the tube. */
function mitten(x: number, y: number, r: number, skin: string): string {
  return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${skin}" stroke="${AV_INK}" stroke-width="2.5"/>`;
}

/* ----------------------------------------------------------------- build */

/**
 * Build the kid avatar as a finished 200x200 SVG string.
 * Flat fills + one ink; equipped items come from outfits.ts art placed by
 * the rig transforms. No defs/gradients, so instances never collide.
 */
export function buildWobblyAvatar(opts: WobblyAvatarOptions = {}): string {
  const skin = opts.color || AV_DEFAULT_SKIN;
  const view: 'front' | 'back' = opts.view === 'back' ? 'back' : 'front';
  const front = view === 'front';
  const { forRig, pants } = normalize(opts.equipped, view);
  const worn = renderOutfits(AVATAR_RIG, forRig);

  /* -------------------------------------------------------- shadow (z 0) */
  const shadow =
    `<ellipse class="${WOBBLY_MARKERS.shadow}" cx="100" cy="182" rx="42" ry="7" fill="${AV_INK}" opacity=".22"/>`;

  /* ------------------------------------------------------ rig (animated) */
  const rig: string[] = [];

  // aura behind everything (renderOutfits already wrapped + transformed it)
  if (worn.auraBack) rig.push(worn.auraBack);

  // back items (cape / wings / jetpack) mount on the spine, behind the body
  if (worn.back) rig.push(worn.back);

  /* legs (z 65): stubby tubes + round bare feet, under the bean's hem */
  const leg = (side: 'l' | 'r'): string => {
    const x = side === 'l' ? AVATAR_RIG.footL![0] : AVATAR_RIG.footR![0];
    return (
      `<g class="${WOBBLY_MARKERS.itemPrefix}leg-${side} ${side === 'l' ? WOBBLY_MARKERS.legL : WOBBLY_MARKERS.legR}">` +
      tube(`M${f(x)} 144L${f(x)} 162`, 17, skin) +
      `<ellipse cx="${f(x)}" cy="169" rx="13.5" ry="8.5" fill="${skin}" stroke="${AV_INK}" stroke-width="2.5"/>` +
      `</g>`
    );
  };
  const legs = leg('l') + leg('r');
  // feet items (moon boots) hang from the ankles, over the bare feet
  rig.push(`<g class="kc-wob-legs">${legs}${worn.feet}</g>`);

  /* torso (z 50): the bean */
  rig.push(
    `<g class="${WOBBLY_MARKERS.torsoGroup}">` +
      `<path class="${WOBBLY_MARKERS.torso}" d="${BEAN_D}" fill="${skin}" stroke="${AV_INK}" stroke-width="2.5" stroke-linejoin="round"/>` +
      // shorts over the lower bean (equipped pants recolour the default art)
      `<g class="${WOBBLY_MARKERS.pants}" transform="${pantsTransform}"${pants ? ` data-item="${esc(pants.slug)}"` : ''}>` +
      (pants && pants.colorHex ? tint(pants.colorHex, PANTS_SVG) : PANTS_SVG) +
      `</g>` +
      // shirt over the waistband
      (worn.body ? `<g class="kc-wob-top-wrap">${worn.body}</g>` : '') +
      `</g>`
  );

  /* arms (z 62): tube + mitten, breaking the torso silhouette */
  const arm = (side: 'l' | 'r'): string => {
    const out = side === 'l' ? -1 : 1;
    const sx = 100 + out * 24;
    const hx = (side === 'l' ? AVATAR_RIG.handL![0] : AVATAR_RIG.handR![0]) + out * 14;
    const hy = AVATAR_RIG.handL![1];
    return (
      `<g class="${WOBBLY_MARKERS.itemPrefix}arm-${side} ${side === 'l' ? WOBBLY_MARKERS.armL : WOBBLY_MARKERS.armR}">` +
      tube(`M${f(sx)} 92Q${f(sx + out * 22)} ${f(108)} ${f(hx)} ${f(hy)}`, 16, skin) +
      mitten(hx, hy, 9, skin) +
      `</g>`
    );
  };
  rig.push(arm('l') + arm('r'));

  // held-side aura in front of the arms, under the head (parade sparkle etc.)
  if (worn.auraFront) rig.push(worn.auraFront);

  /* head group (z 70+): egg head, decal face, then the worn overlays */
  const head: string[] = [];
  head.push(
    `<path class="${WOBBLY_MARKERS.head}" d="${HEAD_D}" fill="${skin}" stroke="${AV_INK}" stroke-width="2.5" stroke-linejoin="round"/>`
  );
  if (front) {
    // the face is a DECAL: two dot eyes + catchlights, one smile, blush
    head.push(
      `<g class="${WOBBLY_MARKERS.eyes}">` +
        `<circle cx="88" cy="60" r="4.2" fill="${AV_INK}"/>` +
        `<circle cx="112" cy="60" r="4.2" fill="${AV_INK}"/>` +
        `<circle cx="89.6" cy="58.4" r="1.4" fill="#FFFFFF"/>` +
        `<circle cx="113.6" cy="58.4" r="1.4" fill="#FFFFFF"/>` +
        `</g>` +
        `<path class="${WOBBLY_MARKERS.mouth}" d="M93 73Q100 80 107 73" fill="none" stroke="${AV_INK}" stroke-width="2.6" stroke-linecap="round"/>` +
        `<ellipse cx="78" cy="71" rx="6" ry="3.6" fill="#FF9DBD" opacity=".45"/>` +
        `<ellipse cx="122" cy="71" rx="6" ry="3.6" fill="#FF9DBD" opacity=".45"/>`
    );
  }
  // worn overlays in compose.ts z-order: eyewear (80) -> face (82) -> hat (84)
  if (worn.eyewear) head.push(worn.eyewear);
  if (worn.face) head.push(worn.face);
  if (worn.hat) head.push(worn.hat);
  rig.push(
    `<g class="${WOBBLY_MARKERS.headGroup}">${head.join('')}</g>`
  );

  const classes = [
    WOBBLY_MARKERS.rig,
    `kc-wob-view-${view}`,
    opts.className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const label = opts.label ?? 'Your Wobbly avatar';

  return (
    `<svg class="kc-wob-svg" viewBox="0 0 ${AV_CANVAS} ${AV_CANVAS}" xmlns="http://www.w3.org/2000/svg" ` +
    `role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid meet">` +
    shadow +
    `<g class="${classes}">` +
    rig.join('') +
    `</g>` +
    `</svg>`
  );
}

/* ------------------------------------------------------------------- css */

/**
 * Idle life, CSS-only — the ANIM_CSS pattern from PetStage.tsx: the rig bobs,
 * the bean breathes from the ground line, the head lags a beat behind.
 * `--kc-i` staggers a row of avatars so they never breathe in lockstep.
 * Only transform/opacity animate; there are no filters to keep on siblings.
 */
export const WOBBLY_ANIM_CSS = `
.${WOBBLY_MARKERS.stage} { display: block; position: relative; }
.${WOBBLY_MARKERS.stage} .kc-wob-svg { display: block; width: 100%; height: 100%; }
.${WOBBLY_MARKERS.rig} { transform-box: view-box; transform-origin: 100px 178px; }
.${WOBBLY_MARKERS.anim} .${WOBBLY_MARKERS.rig} { animation: kc-wob-bob 3.4s ease-in-out infinite; animation-delay: calc(var(--kc-i, 0) * -0.37s); }
.${WOBBLY_MARKERS.anim} .${WOBBLY_MARKERS.torsoGroup} { transform-box: view-box; transform-origin: 100px 178px; animation: kc-wob-breathe 4.2s ease-in-out infinite; animation-delay: calc(var(--kc-i, 0) * -0.37s); }
.${WOBBLY_MARKERS.anim} .${WOBBLY_MARKERS.headGroup} { transform-box: view-box; transform-origin: 100px 100px; animation: kc-wob-head-lag 4.2s ease-in-out infinite; animation-delay: calc(var(--kc-i, 0) * -0.37s + 0.18s); }
@keyframes kc-wob-bob {
  0%, 100% { transform: translateY(0) rotate(-1.1deg); }
  50% { transform: translateY(-5px) rotate(1.1deg); }
}
@keyframes kc-wob-breathe {
  0%, 100% { transform: scale(1, 1); }
  50% { transform: scale(1.018, 0.982); }
}
@keyframes kc-wob-head-lag {
  0%, 100% { transform: translateY(0) rotate(0.5deg); }
  50% { transform: translateY(-1.4px) rotate(-0.6deg); }
}
@media (prefers-reduced-motion: reduce) {
  .${WOBBLY_MARKERS.anim} .${WOBBLY_MARKERS.rig},
  .${WOBBLY_MARKERS.anim} .${WOBBLY_MARKERS.torsoGroup},
  .${WOBBLY_MARKERS.anim} .${WOBBLY_MARKERS.headGroup} { animation: none; }
}
`;
