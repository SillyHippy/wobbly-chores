/* ==========================================================================
   roster-mythic.ts — the hype pulls, plus the Wobbly avatar.
   ========================================================================== */

import {
  cuteEyes,
  dotEyes,
  smile,
  catMouth,
  openMouth,
  fangs,
  blush,
  ell,
  pth,
  stroke,
  circ,
  gloss,
  underShade,
  skeletonLayers,
  BONE,
} from './art';
import { torso, feetPair, pawArms, headMass, rigEars, quadBody, noodleArms } from './builders';
import { P, mkRig, earsAt } from './roster-kit';
import type { SpeciesDef, ArtCtx } from './species-types';

const n = (v: number): string => String(Math.round(v * 100) / 100);

/* ------------------------------------------------------------------ phoenix */

const phoenix: SpeciesDef = {
  slug: 'phoenix',
  name: 'Phoenix',
  family: 'mythic',
  rarity: 'gold',
  blurb: 'Burns out on Monday, glorious again by Tuesday.',
  power: 'Rebirth — revives a skeleton pet with the streak intact',
  bodyClass: 'biped',
  defaultHouse: 'house_castle',
  palette: P({
    base: '#FF8A3D',
    shade: '#E0561E',
    light: '#FFC46B',
    belly: '#FFE8B8',
    accent: '#FFC93C',
    accent2: '#FF4D6D',
    ink: '#3A1408',
    nose: '#C24A24',
    cheek: '#FF6B8A',
    inner: '#FFD9A8',
  }),
  base: mkRig('phoenix', 'biped', 78, 30, 112, 50, 58, {
    eyeSpread: 11,
    eyeDy: 0,
    bodyW: 104,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 26, ry: 32, dy: 2 });
    const feather = (x: number, y: number, len: number, rot: number, fill: string): string =>
      pth(
        `M${n(x)} ${n(y)} q${n(-8)} ${n(len * 0.5)} ${n(-4)} ${n(len)} q${n(10)} ${n(-len * 0.4)} ${n(8)} ${n(-len * 0.9)} Z`,
        fill,
        `transform="rotate(${rot} ${n(x)} ${n(y)})"`
      );
    const wing = (dir: 1 | -1): string =>
      pth(
        `M${n(100 + dir * 20)} ${n(116)} q${n(dir * 36)} ${n(-24)} ${n(dir * 46)} ${n(6)} q${n(dir * 2)} ${n(18)} ${n(dir * -14)} ${n(24)} q${n(dir * -8)} ${n(-14)} ${n(dir * -32)} ${n(-12)} Z`,
        a.pal.accent
      ) +
      Array.from({ length: 3 }, (_, i) =>
        pth(
          `M${n(100 + dir * (24 + i * 8))} ${n(120 + i * 4)} q${n(dir * 28)} ${n(-14 - i * 2)} ${n(dir * 36)} ${n(2)}`,
          a.pal.accent2,
          `stroke-width="2" opacity=".5" fill="none" stroke="${a.pal.accent2}"`
        )
      ).join('');
    const tail = Array.from({ length: 5 }, (_, i) => {
      const rot = -34 + i * 17;
      return feather(100, 158, 40 + (i === 2 ? 12 : 0), rot, i % 2 === 0 ? a.pal.shade : a.pal.accent);
    }).join('');
    return {
      tailBack: tail + wing(-1) + wing(1),
      bodyBase: t.body,
      bodyMarkings: t.belly,
      legs:
        stroke(`M88 168 l0 8`, a.pal.shade, 4) +
        stroke(`M112 168 l0 8`, a.pal.shade, 4) +
        stroke(`M84 176 l4 -4 l4 4 M108 176 l4 -4 l4 4`, a.pal.accent2, 2),
      bodyShading: t.shading,
      headBase: headMass(a, { ry: r * 0.94 }),
      ears:
        pth(`M100 ${n(cy - r * 0.86)} q-4 -18 2 -22 q8 6 4 22 Z`, a.pal.accent) +
        pth(`M${n(100 - r * 0.3)} ${n(cy - r * 0.7)} q-10 -12 -2 -18 q8 4 8 16 Z`, a.pal.accent2) +
        pth(`M${n(100 + r * 0.3)} ${n(cy - r * 0.7)} q10 -12 2 -18 q-8 4 -8 16 Z`, a.pal.accent2),
      muzzle:
        pth(`M${n(100 - r * 0.2)} ${n(cy + r * 0.24)} L${n(100 + r * 0.2)} ${n(cy + r * 0.24)} L100 ${n(cy + r * 0.6)} Z`, a.pal.accent) +
        stroke(`M${n(100 - r * 0.12)} ${n(cy + r * 0.36)} h${n(r * 0.24)}`, a.pal.ink, 1.4, 'opacity=".5"'),
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.21, a.pal.ink, {
        iris: '#FFC93C',
        sparkle: true,
      }),
      mouth: blush(100 - r * 0.64, 100 + r * 0.64, cy + r * 0.3, r * 0.11, a.pal.cheek),
      armFront: pawArms(a, { w: 7, fill: a.pal.shade, paw: a.pal.accent }),
      fx:
        a.elite
          ? `<g class="kc-fx-twinkle" fill="${a.pal.light}" opacity=".9">` +
            pth('M52 84 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 l6 -2 Z', a.pal.light) +
            pth('M148 66 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 Z', a.pal.light) +
            `</g>`
          : '',
    };
  },
};

/* -------------------------------------------------------------------- kraken */

const kraken: SpeciesDef = {
  slug: 'kraken',
  name: 'Kraken',
  family: 'mythic',
  rarity: 'gold',
  blurb: 'Eight arms means eight chores at once. Allegedly.',
  power: 'Eight Arms — hold two extra claims in review',
  bodyClass: 'blob',
  defaultHouse: 'house_spaceship',
  palette: P({
    base: '#9B6BD8',
    shade: '#7449B0',
    light: '#C4A0F0',
    belly: '#F0E2FF',
    accent: '#5E3A8C',
    accent2: '#FFD166',
    ink: '#26143A',
    nose: '#5E3A8C',
    cheek: '#E8A0E0',
    inner: '#D8C0F5',
  }),
  base: mkRig('kraken', 'blob', 96, 44, 128, 66, 84, {
    eyeSpread: 18,
    eyeDy: 4,
    bodyW: 116,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const tentacle = (i: number): string => {
      const t = i / 7;
      const x0 = 70 + t * 60;
      const dir = t < 0.5 ? -1 : 1;
      const wave = (t - 0.5) * 2;
      const d = `M${n(x0)} 152 q${n(wave * 26)} 18 ${n(wave * 34 + dir * 6)} 26 q${n(dir * 10)} 8 ${n(dir * 4)} 14`;
      return (
        stroke(d, i % 2 === 0 ? a.pal.base : a.pal.shade, 9, 'stroke-linecap="round"') +
        circ(x0 + wave * 34 + dir * 10, 186, 4, a.pal.light, 'opacity=".8"')
      );
    };
    return {
      tailBack: '',
      bodyBase:
        pth(
          `M100 ${n(cy - r * 1.12)} q${n(r * 0.98)} ${n(2)} ${n(r * 0.98)} ${n(r * 1.1)} q0 ${n(r * 0.5)} ${n(-r * 0.2)} ${n(r * 0.42)} h${n(-r * 1.56)} q${n(-r * 0.2)} ${n(4)} ${n(-r * 0.2)} ${n(-r * 0.42)} q0 ${n(-r * 1.08)} ${n(r * 0.98)} ${n(-r * 1.1)} Z`,
          a.pal.base
        ) +
        tentacle(0) + tentacle(1) + tentacle(2) + tentacle(3) +
        tentacle(4) + tentacle(5) + tentacle(6) + tentacle(7),
      bodyMarkings:
        ell(100, cy + r * 0.7, r * 0.44, r * 0.3, a.pal.belly, 'opacity=".55"') +
        circ(100 - r * 0.3, cy + r * 0.24, r * 0.1, a.pal.light, 'opacity=".4"') +
        circ(100 + r * 0.34, cy + r * 0.1, r * 0.06, a.pal.light, 'opacity=".35"'),
      legs: '',
      bodyShading: gloss(100, cy - r * 0.2, r * 0.9, r * 0.8, '#FFFFFF', 0.26),
      headBase: '',
      ears: '',
      muzzle:
        pth(`M${n(100 - r * 0.14)} ${n(cy + r * 0.5)} q${n(r * 0.14)} ${n(r * 0.16)} ${n(r * 0.28)} 0 q${n(-r * 0.14)} ${n(r * 0.14)} ${n(-r * 0.28)} 0 Z`, a.pal.accent),
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.24, a.pal.ink, {
        iris: '#FFD166',
        sparkle: true,
      }),
      mouth: blush(100 - r * 0.66, 100 + r * 0.66, cy + r * 0.42, r * 0.1, a.pal.cheek),
      armFront: '',
    };
  },
};

/* ---------------------------------------------------------------- dire-wolf */

const direWolf: SpeciesDef = {
  slug: 'dire-wolf',
  name: 'Dire Wolf',
  family: 'mythic',
  rarity: 'gold',
  blurb: 'Twice the wolf. Twice the pack. Sleeps on the cold floor by choice.',
  power: 'Pack of Two — Pack Leader doubled, even when solo',
  bodyClass: 'biped',
  defaultHouse: 'house_castle',
  palette: P({
    base: '#59617A',
    shade: '#3A4155',
    light: '#8891A8',
    belly: '#D8DFEC',
    accent: '#232A3A',
    accent2: '#7EF0FF',
    ink: '#12161F',
    nose: '#1A1F2A',
    cheek: '#8FA8C4',
    inner: '#A8B4C8',
  }),
  base: mkRig('dire-wolf', 'biped', 88, 36, 118, 68, 84, {
    ears: earsAt(27, 56, 12),
    eyeSpread: 13,
    eyeDy: 0,
    bodyW: 100,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 40, ry: 33, dy: 4 });
    const spike = (x: number, h: number): string =>
      pth(`M${n(x - 6)} 122 L${n(x)} ${n(122 - h)} L${n(x + 6)} 122 Z`, a.pal.accent2, 'opacity=".85"');
    return {
      tailBack:
        pth(`M126 146 q32 -14 26 -44 q-4 -12 -16 -10 q-10 4 -4 12 q6 8 0 20 q-8 12 -18 14 Z`, a.pal.shade) +
        stroke(`M140 118 q6 -8 4 -16`, a.pal.light, 2, 'opacity=".4"'),
      bodyBase: t.body + spike(78, 12) + spike(90, 16) + spike(112, 14),
      bodyMarkings:
        ell(100, 144, 22, 30, a.pal.belly) +
        stroke(`M78 112 q-8 8 -6 16 M122 112 q8 8 6 16`, a.pal.accent, 4, 'opacity=".5"'),
      legs: feetPair(a, { w: 14, spread: 25, top: 162 }),
      bodyShading: t.shading,
      headBase: headMass(a, { ry: r * 0.9 }) +
        stroke(`M${n(100 - r * 0.62)} ${n(cy - r * 0.44)} l${n(r * 0.1)} ${n(r * 0.5)}`, a.pal.accent2, 2, 'opacity=".65"'),
      ears: rigEars(a, 'triangle'),
      muzzle:
        ell(100, cy + r * 0.44, r * 0.48, r * 0.34, a.pal.belly) +
        pth(`M${n(100 - r * 0.14)} ${n(cy + r * 0.22)} q${n(r * 0.14)} ${n(r * 0.14)} ${n(r * 0.28)} 0 q${n(-r * 0.14)} ${n(r * 0.16)} ${n(-r * 0.28)} 0 Z`, a.pal.nose) +
        fangs(100 - r * 0.36, 100 + r * 0.14, cy + r * 0.5, r * 0.22),
      eyes:
        `<g class="kc-eyes" filter="none">` +
        circ(a.rig.eyes[0], a.rig.eyes[1], r * 0.13, a.pal.accent2) +
        circ(a.rig.eyes[2], a.rig.eyes[3], r * 0.13, a.pal.accent2) +
        circ(a.rig.eyes[0], a.rig.eyes[1], r * 0.06, '#FFFFFF') +
        circ(a.rig.eyes[2], a.rig.eyes[3], r * 0.06, '#FFFFFF') +
        stroke(`M${n(a.rig.eyes[0] - r * 0.22)} ${n(a.rig.eyes[1] - r * 0.22)} q${n(r * 0.22)} ${n(-r * 0.16)} ${n(r * 0.44)} 0`, a.pal.ink, 3.4) +
        stroke(`M${n(a.rig.eyes[2] - r * 0.22)} ${n(a.rig.eyes[1] - r * 0.22)} q${n(r * 0.22)} ${n(-r * 0.16)} ${n(r * 0.44)} 0`, a.pal.ink, 3.4) +
        `</g>`,
      mouth: stroke(`M${n(100 - r * 0.26)} ${n(cy + r * 0.66)} q${n(r * 0.26)} ${n(r * 0.12)} ${n(r * 0.52)} 0`, a.pal.ink, 2.2),
      armFront: pawArms(a, { w: 10, paw: a.pal.belly }),
      fx: a.elite ? circ(150, 66, 5, a.pal.accent2, 'opacity=".5"') : '',
    };
  },
};

/* ------------------------------------------------------------- void-axolotl */

const voidAxolotl: SpeciesDef = {
  slug: 'void-axolotl',
  name: 'Void Axolotl',
  family: 'mythic',
  rarity: 'purple',
  blurb: 'Swims between worlds. Brings back lint from dimensions unknown.',
  power: 'Between Worlds — mystery chests appear on check-in',
  bodyClass: 'blob',
  defaultHouse: 'house_spaceship',
  palette: P({
    base: '#352A52',
    shade: '#211A36',
    light: '#5E4C8A',
    belly: '#C9B8FF',
    accent: '#B79BFF',
    accent2: '#7EF0FF',
    ink: '#0B0812',
    nose: '#7EF0FF',
    cheek: '#C04BFF',
    inner: '#8B5CF6',
  }),
  base: mkRig('void-axolotl', 'blob', 98, 44, 130, 62, 74, {
    ears: earsAt(40, 78, 6),
    eyeSpread: 17,
    bodyW: 94,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 33, ry: 26, dy: 4, bellyScale: 0.66 });
    const gill = (dir: 1 | -1): string => {
      const x = 100 + dir * r * 0.86;
      const y = cy + r * 0.02;
      const strands: [number, number, number, number][] = [
        [dir * 12, -16, dir * 22, -22],
        [dir * 16, -2, dir * 27, -2],
        [dir * 12, 10, dir * 21, 17],
      ];
      return strands
        .map(([c1x, c1y, ex, ey]) => {
          const d = `M${n(x)} ${n(y)} q${n(c1x)} ${n(c1y)} ${n(ex)} ${n(ey)}`;
          return (
            stroke(d, a.pal.accent, 6) +
            stroke(d, a.pal.accent2, 1.8, 'opacity=".9"') +
            circ(x + ex, y + ey, 4, a.pal.accent2) +
            circ(x + ex * 0.7, y + ey * 0.7, 1.6, '#FFFFFF')
          );
        })
        .join('');
    };
    const stars = Array.from({ length: 7 }, (_, i) => {
      const sx = 64 + ((i * 37) % 72);
      const sy = cy - 26 + ((i * 23) % 54);
      return circ(sx, sy, i % 3 === 0 ? 1.8 : 1.2, '#FFFFFF', 'opacity=".85"');
    }).join('');
    return {
      tailBack:
        pth(`M100 150 q22 4 26 18 q-16 4 -30 -6 Z`, a.pal.shade, 'opacity=".85"') +
        pth(`M100 150 q-22 4 -26 18 q16 4 30 -6 Z`, a.pal.shade, 'opacity=".85"'),
      bodyBase: t.body,
      bodyMarkings: t.belly + stars,
      legs: feetPair(a, { w: 9, spread: 20, top: 164 }),
      bodyShading: t.shading,
      headBase: headMass(a, { rx: r, ry: r * 0.9 }) + stars,
      ears: rigEars(a, 'round') + gill(-1) + gill(1),
      muzzle: '',
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.2, a.pal.ink, {
        iris: '#7EF0FF',
        sparkle: true,
      }),
      mouth: smile(100, cy + r * 0.4, r * 0.2, '#C9B8FF', 2.2) + blush(100 - r * 0.66, 100 + r * 0.66, cy + r * 0.24, r * 0.12, '#8B5CF6'),
      armFront: pawArms(a, { w: 6 }),
      fx: a.elite
        ? `<g opacity=".8">${circ(56, 92, 2.4, '#7EF0FF')}${circ(148, 112, 2, '#B79BFF')}${circ(142, 72, 1.6, '#FFFFFF')}</g>`
        : '',
    };
  },
};

/* ----------------------------------------------------------- golden-capybara */

const goldenCapybara: SpeciesDef = {
  slug: 'golden-capybara',
  name: 'Golden Capybara',
  family: 'mythic',
  rarity: 'purple',
  blurb: 'The same capybara, but entirely gold. The other pets bow.',
  power: 'Pure Aura — +5% on ALL Store Coins earned',
  bodyClass: 'blob',
  defaultHouse: 'house_castle',
  palette: P({
    base: '#E8B33C',
    shade: '#C18E1E',
    light: '#FFE08A',
    belly: '#FFF0BF',
    accent: '#B87C10',
    accent2: '#FFF6D9',
    ink: '#3A2A08',
    nose: '#8A5A00',
    cheek: '#FFD166',
    inner: '#FFE9A8',
  }),
  base: mkRig('golden-capybara', 'blob', 96, 46, 124, 84, 104, {
    ears: earsAt(37, 61, 9),
    eyeSpread: 16,
    bodyW: 104,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 51, ry: 30, dy: 4 });
    return {
      bodyBase: t.body,
      bodyMarkings: t.belly,
      legs: feetPair(a, { w: 14, spread: 27, top: 166 }),
      bodyShading: t.shading,
      headBase: headMass(a, { ry: r * 0.94 }) + gloss(100, cy - r * 0.2, r * 0.8, r * 0.6, '#FFFFFF', 0.4),
      ears: rigEars(a, 'round'),
      muzzle:
        ell(100, cy + r * 0.44, r * 0.38, r * 0.26, a.pal.belly) +
        ell(100 - r * 0.13, cy + r * 0.34, r * 0.07, r * 0.05, a.pal.nose) +
        ell(100 + r * 0.13, cy + r * 0.34, r * 0.07, r * 0.05, a.pal.nose),
      eyes: dotEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.115, a.pal.ink),
      mouth: smile(100, cy + r * 0.56, r * 0.26, a.pal.ink, 2.4),
      armFront: pawArms(a, { w: 7 }),
      fx:
        `<g class="kc-fx-twinkle" fill="${a.pal.accent2}">` +
        pth('M54 104 l2.5 7 l7 2.5 l-7 2.5 l-2.5 7 l-2.5 -7 l-7 -2.5 l7 -2.5 Z', a.pal.accent2) +
        pth('M148 130 l2 5.5 l5.5 2 l-5.5 2 l-2 5.5 l-2 -5.5 l-5.5 -2 l5.5 -2 Z', a.pal.accent2) +
        pth('M138 66 l1.8 4.6 l4.6 1.8 l-4.6 1.8 l-1.8 4.6 l-1.8 -4.6 l-4.6 -1.8 l4.6 -1.8 Z', a.pal.accent2) +
        `</g>`,
    };
  },
};

/* -------------------------------------------------------------- kitsune-fox */

const kitsuneFox: SpeciesDef = {
  slug: 'kitsune-fox',
  name: 'Kitsune Fox',
  family: 'mythic',
  rarity: 'purple',
  blurb: 'Nine tails, one very smug expression. Grants wishes it approves of.',
  power: 'Nine Wishes — one chore per week auto-approves',
  bodyClass: 'biped',
  defaultHouse: 'house_castle',
  palette: P({
    base: '#FBF6EC',
    shade: '#E0D5C2',
    light: '#FFFFFF',
    belly: '#FFFDF8',
    accent: '#C9302C',
    accent2: '#FFC93C',
    ink: '#3A2E24',
    nose: '#C9302C',
    cheek: '#FFB3CB',
    inner: '#FFC9D8',
  }),
  base: mkRig('kitsune-fox', 'biped', 94, 34, 126, 58, 76, {
    ears: earsAt(28, 58, 11),
    eyeSpread: 12,
    eyeDy: 2,
    bodyW: 110,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 34, ry: 30, dy: 4 });
    const tails = Array.from({ length: 7 }, (_, i) => {
      const t2 = (i - 3) / 3;
      const x = 100 + t2 * 30;
      const rot = t2 * 42;
      return pth(
        `M${n(x)} 150 q${n(t2 * 16 - 6)} -30 ${n(t2 * 34 - 8)} -58 q${n(t2 * 10 + 6)} 28 ${n(t2 * 18 + 4)} 60 Z`,
        i % 2 === 0 ? a.pal.base : a.pal.light,
        `transform="rotate(${n(rot)} ${n(x)} 150)" opacity=".95"`
      ) +
        pth(
          `M${n(x)} 142 q${n(t2 * 12 - 4)} -26 ${n(t2 * 22 - 5)} -44`,
          a.pal.accent,
          'opacity=".35"'
        );
    }).join('');
    return {
      tailBack: tails,
      bodyBase: t.body,
      bodyMarkings: ell(100, 146, 18, 26, a.pal.belly),
      legs: feetPair(a, { w: 10, spread: 21, top: 166, fill: a.pal.shade }),
      bodyShading: t.shading,
      headBase: headMass(a, { ry: r * 0.9 }) +
        stroke(`M${n(100 - r * 0.5)} ${n(cy - r * 0.2)} l${n(r * 0.1)} ${n(-r * 0.1)} M${n(100 + r * 0.5)} ${n(cy - r * 0.2)} l${n(-r * 0.1)} ${n(-r * 0.1)}`, a.pal.accent, 2.6),
      ears:
        rigEars(a, 'triangle') +
        stroke(`M${n(100 - r * 0.78)} ${n(cy - r * 0.5)} q${n(r * 0.12)} ${n(r * 0.2)} 0 ${n(r * 0.3)}`, a.pal.accent, 2.4) +
        stroke(`M${n(100 + r * 0.78)} ${n(cy - r * 0.5)} q${n(-r * 0.12)} ${n(r * 0.2)} 0 ${n(r * 0.3)}`, a.pal.accent, 2.4),
      muzzle:
        ell(100, cy + r * 0.36, r * 0.36, r * 0.26, a.pal.belly) +
        pth(`M${n(100 - r * 0.1)} ${n(cy + r * 0.18)} q${n(r * 0.1)} ${n(r * 0.12)} ${n(r * 0.2)} 0 q${n(-r * 0.1)} ${n(r * 0.14)} ${n(-r * 0.2)} 0 Z`, a.pal.nose),
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.2, a.pal.ink, {
        iris: '#FFC93C',
        lid: true,
        sparkle: true,
      }),
      mouth: catMouth(100, cy + r * 0.56, r * 0.24, a.pal.ink, 2.2) +
        `<rect x="${n(100 - r * 0.06)}" y="${n(cy + r * 0.7)}" width="${n(r * 0.12)}" height="${n(r * 0.16)}" rx="2" fill="${a.pal.accent2}"/>`,
      armFront: pawArms(a, { w: 8, paw: a.pal.belly }),
    };
  },
};

/* --------------------------------------------------------------- skele-t-rex */

const skeleTrex: SpeciesDef = {
  slug: 'skele-t-rex',
  name: 'Skele-T-Rex',
  family: 'mythic',
  rarity: 'gold',
  blurb: 'A T-Rex that got back up. Comedy bones, no scary bits.',
  power: 'Bone Rattle — sends a spooky cheer to the whole parade',
  bodyClass: 'biped',
  defaultHouse: 'house_castle',
  alwaysSkeletal: true,
  palette: P({
    base: BONE.base,
    shade: BONE.mid,
    light: BONE.glow,
    belly: '#F7F2E4',
    accent: BONE.dark,
    accent2: '#FFD166',
    ink: '#2A2434',
    nose: BONE.dark,
    cheek: '#D9C6B0',
    inner: BONE.mid,
  }),
  base: mkRig('skele-t-rex', 'biped', 74, 32, 104, 54, 62, {
    eyeSpread: 13,
    eyeDy: -2,
    bodyW: 88,
  }),
  build: (a: ArtCtx) => {
    const sk = skeletonLayers(a.rig);
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const bone = (d: string, w: number): string =>
      stroke(d, BONE.base, w, `stroke-linecap="round"`);
    return {
      tailBack:
        bone(`M126 152 q26 2 32 -18`, 9) +
        bone(`M132 148 q22 -2 26 -14`, 3) +
        circ(140, 140, 3.4, BONE.mid) +
        circ(150, 133, 3, BONE.mid),
      bodyBase: sk.bodyBase,
      bodyMarkings: '',
      legs: sk.legs,
      bodyShading: '',
      headBase: sk.headBase,
      ears: '',
      muzzle: '',
      eyes: '',
      mouth: '',
      armFront:
        sk.armFront +
        pth(`M${n(100 - r * 0.5)} ${n(cy - r * 1.02)} l${n(r * 0.16)} ${n(-r * 0.34)} l${n(r * 0.16)} ${n(r * 0.34)} Z`, BONE.mid) +
        pth(`M${n(100 - r * 0.1)} ${n(cy - r * 1.12)} l${n(r * 0.16)} ${n(-r * 0.4)} l${n(r * 0.16)} ${n(r * 0.4)} Z`, BONE.mid) +
        pth(`M${n(100 + r * 0.34)} ${n(cy - r * 1.0)} l${n(r * 0.16)} ${n(-r * 0.32)} l${n(r * 0.16)} ${n(r * 0.32)} Z`, BONE.mid),
      fx: `<g class="kc-fx-twinkle" opacity=".85">${circ(62, 96, 2.4, '#FFF6D8')}${circ(142, 84, 2, '#FFF6D8')}${circ(134, 124, 1.6, '#FFF6D8')}</g>`,
    };
  },
};

/* ------------------------------------------------------------- wobbly avatar */

const wobblyAvatar: SpeciesDef = {
  slug: 'wobbly-avatar',
  name: 'Wobbly',
  family: 'avatar',
  rarity: 'white',
  blurb: 'You, but wobblier. Wears anything, dances always.',
  bodyClass: 'biped',
  defaultHouse: 'house_default',
  thumbScale: 0.92,
  palette: P({
    base: '#FFC93C',
    shade: '#E8A81E',
    light: '#FFE08A',
    belly: '#FFD766',
    accent: '#B87C10',
    accent2: '#FF6B3D',
    ink: '#2E1B10',
    nose: '#E8A81E',
    cheek: '#FF8FB8',
    inner: '#FFE08A',
  }),
  base: {
    species: 'wobbly-avatar',
    stage: 'adult',
    bodyClass: 'biped',
    h: 176,
    bodyW: 56,
    head: { cx: 100, cy: 54, r: 30 },
    eyes: [90, 50, 110, 50],
    torso: { top: [100, 88], topW: 54, bottom: [100, 148], bottomW: 60 },
    handL: [66, 130],
    handR: [134, 130],
    footL: [86, 178],
    footR: [114, 178],
    back: [100, 110],
    aura: [100, 120],
  },
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const top = a.rig.torso.top[1];
    const bot = a.rig.torso.bottom[1];
    const arm = noodleArms(a, { w: 7.5, fill: a.pal.base });
    return {
      tailBack: '',
      bodyBase:
        // noodle legs + round feet
        `<g class="kc-limb kc-leg-l">` +
        stroke(`M92 ${n(bot)} q-6 14 -6 24`, a.pal.base, 7) +
        ell(84, 175, 10, 5.4, a.pal.shade) +
        `</g>` +
        `<g class="kc-limb kc-leg-r">` +
        stroke(`M108 ${n(bot)} q6 14 6 24`, a.pal.base, 7) +
        ell(116, 175, 10, 5.4, a.pal.shade) +
        `</g>` +
        // pear torso
        pth(
          `M${n(100 - a.rig.torso.topW / 2)} ${n(top)} q${n(a.rig.torso.topW / 2)} ${n(-8)} ${n(a.rig.torso.topW)} 0 q${n(6)} ${n((bot - top) * 0.5)} ${n(3)} ${n(bot - top)} q${n(-a.rig.torso.topW / 2)} ${n(10)} ${n(-a.rig.torso.topW - 6)} 0 q${n(-3)} ${n(-(bot - top) * 0.5)} ${n(3)} ${n(-(bot - top))} Z`,
          a.pal.base
        ),
      bodyMarkings: ell(100, bot - 26, 14, 20, a.pal.light, 'opacity=".35"'),
      legs: '',
      bodyShading: underShade(100, (top + bot) / 2, a.rig.torso.topW / 2, (bot - top) / 2, a.pal.shade, 0.45) +
        gloss(100, top + 14, a.rig.torso.topW / 2, (bot - top) / 2, '#FFFFFF', 0.3),
      headBase:
        circ(100, cy, r, a.pal.base) +
        ell(100 - r * 0.34, cy - r * 0.42, r * 0.3, r * 0.18, a.pal.light, 'opacity=".55" transform="rotate(-20 100 54)"'),
      ears:
        // tiny hair tuft
        pth(`M${n(100 - 4)} ${n(cy - r * 0.96)} q-2 -10 4 -12 q6 4 4 12 Z`, a.pal.accent) +
        pth(`M${n(100 + 6)} ${n(cy - r * 0.92)} q6 -8 10 -4 q-2 6 -8 8 Z`, a.pal.accent),
      muzzle:
        ell(100, cy + r * 0.3, r * 0.1, r * 0.075, a.pal.nose, 'opacity=".55"'),
      eyes:
        `<g class="kc-eyes">` +
        ell(90, cy - r * 0.1, r * 0.13, r * 0.15, '#FFFFFF') +
        ell(110, cy - r * 0.1, r * 0.13, r * 0.15, '#FFFFFF') +
        circ(90.5, cy - r * 0.06, r * 0.075, a.pal.ink) +
        circ(110.5, cy - r * 0.06, r * 0.075, a.pal.ink) +
        circ(91, cy - r * 0.12, r * 0.026, '#FFFFFF') +
        circ(111, cy - r * 0.12, r * 0.026, '#FFFFFF') +
        stroke(`M${n(90 - r * 0.16)} ${n(cy - r * 0.36)} q${n(r * 0.16)} ${n(-r * 0.12)} ${n(r * 0.32)} 0`, a.pal.ink, 2.2) +
        stroke(`M${n(110 - r * 0.16)} ${n(cy - r * 0.36)} q${n(r * 0.16)} ${n(-r * 0.12)} ${n(r * 0.32)} 0`, a.pal.ink, 2.2) +
        `</g>`,
      mouth:
        openMouth(100, cy + r * 0.36, r * 0.4, r * 0.24, a.pal.ink, '#FF7B96') +
        blush(100 - r * 0.6, 100 + r * 0.6, cy + r * 0.24, r * 0.1, a.pal.cheek),
      armFront:
        arm.left +
        arm.right +
        circ(a.rig.handL[0], a.rig.handL[1], 8, a.pal.base) +
        circ(a.rig.handR[0], a.rig.handR[1], 8, a.pal.base),
      fx:
        a.elite
          ? `<g class="kc-fx-twinkle">${circ(58, 70, 2.4, '#FFF6D8')}${circ(144, 92, 2, '#FFF6D8')}</g>`
          : '',
    };
  },
};

export const MYTHICS: SpeciesDef[] = [
  phoenix,
  kraken,
  direWolf,
  voidAxolotl,
  goldenCapybara,
  kitsuneFox,
  skeleTrex,
];

export const AVATARS: SpeciesDef[] = [wobblyAvatar];
