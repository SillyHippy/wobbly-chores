/* ==========================================================================
   wobbly.ts — the kid's own character: a soft, round, plush-toy humanoid.

   The brief (Joe, verbatim intent): the character must read as a WOBBLY LIFE
   toy — chunky rounded limbs, oversized head, simple dot eyes, plush
   silhouette — not a generic avatar, and not a flat sticker. So this file is
   built the way a toy is assembled:

     big head (r 38 on a 200 canvas, ~2.2 heads tall overall)
     bean torso, no neck, shoulders narrower than hips
     sausage arms with mitten hands, stubby legs with round rubber feet
     bead eyes + catchlights, one smile arc, blush
     a blue cowlick so the silhouette is recognisable across a room

   MATERIAL is not invented here. The art-pipeline lane's material.ts landed
   (one key light at 0.34/0.24, four-stop hue-shifted ramp, occlusion clipped
   to the form, warm rim on the shadow side, one specular per form), and this
   character wears exactly that kit — the same light as every other creature.
   Only the silhouette is authored in this file.

   VIEWS: `buildWobbly(ctx, 'back')` paints the same toy from behind (no face,
   hair wraps the crown, arms swap depth, spine seam) so the turntable can
   cross-fade a real 180 instead of faking one.
   ========================================================================== */

import type { ArtCtx, CreatureLayers } from './species-types';
import { ell, pth, stroke } from './art';
import type { Palette } from './art';
import type { RigManifest } from './rig';
import {
  clip,
  clipPathId,
  eyes as matEyes,
  f,
  flecks,
  kit,
  occl,
  radialGrad,
  rampFor,
  rim,
  shift,
  spec,
  stopsOf,
  type MatKit
} from './material';

export const WOBBLY_SLUG = 'wobbly-avatar';

export const WOBBLY_PALETTE: Palette = {
  base: '#FFD3A1',
  shade: '#E9AE75',
  light: '#FFF0DC',
  belly: '#FFF6E9',
  // the cowlick. `accent` is what material.ts ramps for the fur crest.
  accent: '#4C8FE0',
  accent2: '#F79A5B',
  ink: '#2E1B10',
  nose: '#E9AE75',
  cheek: '#FF9DBD',
  inner: '#FFE0C4',
};

/** Authored at adult; rigForStage derives baby/teen/elite from this. */
export const WOBBLY_RIG: RigManifest = {
  species: WOBBLY_SLUG,
  stage: 'adult',
  bodyClass: 'biped',
  h: 142,
  bodyW: 82,
  head: { cx: 100, cy: 68, r: 32 },
  eyes: [88, 60, 112, 60],
  torso: { top: [100, 86], topW: 58, bottom: [100, 150], bottomW: 74 },
  handL: [50, 124],
  handR: [150, 124],
  footL: [79, 178],
  footR: [121, 178],
  back: [100, 106],
  aura: [100, 120],
};

/* ------------------------------------------------------------------ paths */

/** Egg head: wide crown, soft jaw — never a perfect circle, which reads "smiley". */
const HEAD_D =
  'M61 56C61 28 76 18 100 18C124 18 139 28 139 56C139 78 126 94 100 96C74 94 61 78 61 56Z';

/** Bean body: narrow shoulders, wide hips. The plush pear. */
const BODY_D =
  'M100 84C116 84 126 95 128 111C130 130 127 145 100 151C73 145 70 130 72 111C74 95 84 84 100 84Z';

/**
 * Hair is a cap with a wavy fringe, not a tuft on top: at 48px a blob reads
 * as a beret, a cap reads as hair. Same idea as the back view, so the 180
 * doesn't change the character's hairline.
 */
const HAIR_D =
  'M67 61C67 40 80 36 100 36C120 36 133 40 133 61C127 49 119 46 111 49C103 52 95 44 87 49C79 54 72 51 67 61Z';

/** Back of the crown: one cap of hair, nape tucked under. */
const hairBack = (cx: number, cy: number, k: number): string =>
  `M${f(cx - 37 * k)} ${f(cy + 6)} C${f(cx - 37 * k)} ${f(cy - 26)} ${f(cx - 20 * k)} ${f(cy - 37 * k)} ${f(cx)} ${f(cy - 37 * k)}` +
  ` C${f(cx + 20 * k)} ${f(cy - 37 * k)} ${f(cx + 37 * k)} ${f(cy - 26)} ${f(cx + 37 * k)} ${f(cy + 6)}` +
  ` C${f(cx + 14 * k)} ${f(cy + 14)} ${f(cx - 14 * k)} ${f(cy + 14)} ${f(cx - 37 * k)} ${f(cy + 6)}Z`;

/* ------------------------------------------------------------------ limbs */

/**
 * One sausage arm + a mitten hand. The hand sits a touch outboard of the rig's
 * grip so the limb breaks the torso silhouette: a hand resting on the belly is
 * the fastest way for a plush character to read as a blob.
 */
function arm(side: 'L' | 'R', a: ArtCtx, front: boolean, k: MatKit): string {
  const rig = a.rig;
  const hand = side === 'L' ? rig.handL : rig.handR;
  const out = side === 'L' ? -1 : 1;
  const sx = rig.head.cx + out * rig.torso.topW * 0.42;
  const sy = rig.torso.top[1] + 6;
  const hx = hand[0] + out * 14;
  const hy = hand[1];
  const cx = sx + (hx - sx) * 0.3 + out * 13;
  const cy = sy + (hy - sy) * 0.66;
  const w = 18 * (rig.head.r / 38);
  return (
    `<g class="kc-wob-arm kc-wob-arm-${side.toLowerCase()}${front ? ' is-front' : ' is-far'}">` +
    // shoulder crease: without it the limb and the bean read as one mass
    ell(sx + out * 2, sy + 6, w * 0.62, w * 0.58, k.crease, 'opacity=".18"') +
    `<path d="M${f(sx)} ${f(sy)} Q${f(cx)} ${f(cy)} ${f(hx)} ${f(hy)}" fill="none" stroke="${k.fur}" stroke-width="${f(w)}" stroke-linecap="round"/>` +
    // the hand is a ball, with its own little light
    ell(hx, hy, w * 0.64, w * 0.6, k.fur) +
    ell(hx - out * w * 0.2, hy - w * 0.28, w * 0.34, w * 0.22, '#FFFFFF', 'opacity=".3"') +
    ell(hx + out * w * 0.34, hy + w * 0.1, w * 0.26, w * 0.22, k.crease, 'opacity=".22"') +
    `</g>`
  );
}

/** Stubby leg ending in a round rubber foot. */
function leg(side: 'L' | 'R', a: ArtCtx, k: MatKit): string {
  const rig = a.rig;
  const x = side === 'L' ? rig.head.cx - rig.torso.bottomW * 0.19 : rig.head.cx + rig.torso.bottomW * 0.19;
  const y0 = rig.torso.bottom[1] - 6;
  const y1 = 162;
  const kk = rig.head.r / 38;
  const w = 22 * kk;
  const fx = (side === 'L' ? rig.footL?.[0] ?? x : rig.footR?.[0] ?? x) as number;
  return (
    `<g class="kc-wob-leg kc-wob-leg-${side.toLowerCase()}">` +
    stroke(`M${f(x)} ${f(y0)} L${f(fx)} ${f(y1)}`, k.fur, w) +
    ell(fx, 168, 15.5 * kk, 10.2 * kk, `url(#${k.uid}-foot)`) +
    ell(fx, 172.4, 11 * kk, 3.4 * kk, '#7A4519', 'opacity=".26"') +
    // one specular on the toe: rubber, not felt
    ell(fx - 4 * kk, 165.4, 5.4 * kk, 2.8 * kk, '#FFFFFF', 'opacity=".3"') +
    `</g>`
  );
}

/* ------------------------------------------------------------------- views */

export function buildWobbly(a: ArtCtx, view: 'front' | 'back' = 'front'): CreatureLayers {
  const pal = a.pal ?? WOBBLY_PALETTE;
  const k = kit(a.uid, pal, { accent: WOBBLY_PALETTE.accent });
  const rig = a.rig;
  const kk = rig.head.r / 38;
  const cx = rig.head.cx;
  const cy = rig.head.cy;
  const r = rig.head.r;
  const top = rig.torso.top[1];
  const bot = rig.torso.bottom[1];
  const back = view === 'back';

  const headClip = clipPathId(k.uid, 'head');
  const bodyClip = clipPathId(k.uid, 'body');
  const footRamp = rampFor({ ...pal, base: pal.shade });

  const defs =
    k.defs +
    `<defs>` +
    clip(headClip, HEAD_D) +
    clip(bodyClip, BODY_D) +
    radialGrad(`${k.uid}-foot`, stopsOf(footRamp), { cx: 0.4, cy: 0.26, r: 0.84 }) +
    `</defs>`;

  /* ----------------------------------------------------------- body (z 50) */
  const bodyBase =
    `<g class="kc-wob-body">` +
    pth(BODY_D, k.fur) +
    // a brushed-plush weave, clipped to the form: the thing a sticker never has
    flecks(`${k.uid}-weave`, bodyClip, shift(pal.base, 0, 0, -6), 16, 0.13, 1.2) +
    `</g>`;

  /* -------------------------------------------------------- markings (z 54) */
  const belly = back
    ? stroke(`M${f(cx)} ${f(top + 16)} L${f(cx)} ${f(bot - 18)}`, k.crease, 1.8, 'opacity=".12"') +
      ell(cx, top + 28, 21 * kk, 13 * kk, k.belly, 'opacity=".5"')
    : ell(cx, bot - 26, 24 * kk, 26 * kk, k.belly, 'opacity=".9"');

  /* ------------------------------------------------------------ legs (z 65) */
  const legs = leg('L', a, k) + leg('R', a, k);

  /* --------------------------------------------------------- shading (z 68) */
  const bodyShade =
    // where the head presses on the torso: occlusion, clipped to the body
    `<g clip-path="url(#${bodyClip})">` +
    occl(cx, top + 10, 33 * kk, 11 * kk, k.crease, k.b5, 0.42) +
    occl(cx + 20 * kk, bot - 18, 26 * kk, 24 * kk, k.crease, k.b8, 0.3) +
    spec(cx - 18 * kk, top + 16 * kk, 15 * kk, 9 * kk, { opacity: 0.26 }) +
    `</g>` +
    rim(BODY_D, bodyClip, k, { w: 5.4, opacity: 0.5, dx: -3.6, dy: 2.2 });

  /* ------------------------------------------------------------ head (z 70) */
  const headBase =
    `<g class="kc-wob-head">` +
    pth(HEAD_D, k.head) +
    `<g clip-path="url(#${headClip})">` +
    occl(cx + 12 * kk, cy + 22 * kk, 40 * kk, 30 * kk, k.crease, k.b8, 0.34) +
    spec(cx - 14 * kk, cy - 14 * kk, 26 * kk, 16 * kk, { opacity: 0.34 }) +
    flecks(`${k.uid}-head-weave`, headClip, shift(pal.base, 0, 0, -6), 10, 0.1, 1.1) +
    `</g>` +
    rim(HEAD_D, headClip, k, { w: 6, opacity: 0.55, dx: -4.6, dy: 3.2 }) +
    `</g>`;

  /* ------------------------------------------------------------ hair (z 72) */
  const hair = back
    ? pth(hairBack(cx, cy, kk), k.accent) +
      `<g clip-path="url(#${headClip})">` +
      occl(cx, cy + 10 * kk, 30 * kk, 8 * kk, k.crease, k.b5, 0.4) +
      spec(cx - 12 * kk, cy - 26 * kk, 14 * kk, 6 * kk, { opacity: 0.3 }) +
      `</g>`
    : pth(HAIR_D, k.accent) +
      `<g clip-path="url(#${headClip})">` +
      spec(cx - 10 * kk, cy - r * 0.7, 14 * kk, 4.4 * kk, { opacity: 0.26 }) +
      `</g>`;

  /* ---------------------------------------------------------- muzzle (z 74) */
  const muzzle = back ? '' : ell(cx, cy + 9, 3.4, 2.4, `url(#${k.uid}-nose)`, 'opacity=".55"');

  /* ------------------------------------------------------------ eyes (z 76) */
  const eyes = back ? '' : matEyes(88, 112, cy - 4, 6.3 * kk, k, { style: 'bead' });

  /* ----------------------------------------------------------- mouth (z 78) */
  const mouth = back
    ? ''
    : `<g class="kc-wob-mouth">` +
      stroke(`M${f(cx - 7)} ${f(cy + 12)} q7 8 14 0`, k.ink, 2.6, 'opacity=".82"') +
      ell(cx - 26, cy + 14, 8, 4.8, WOBBLY_PALETTE.cheek, 'opacity=".4"') +
      ell(cx + 26, cy + 14, 8, 4.8, WOBBLY_PALETTE.cheek, 'opacity=".4"') +
      `</g>`;

  const nearArm = back ? 'L' : 'R';
  const farArm = back ? 'R' : 'L';

  return {
    // the far arm paints behind the torso (z 40); the near arm in front (z 86)
    tailBack: defs + arm(farArm, a, false, k),
    bodyBase,
    bodyMarkings: belly,
    legs,
    bodyShading: bodyShade,
    headBase,
    ears: hair,
    muzzle,
    eyes,
    mouth,
    armFront: arm(nearArm, a, true, k),
    fx: '',
  };
}
