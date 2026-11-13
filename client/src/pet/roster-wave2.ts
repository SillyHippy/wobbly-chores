/* ==========================================================================
   roster-wave2.ts - eight new draw-pool species (farm, arctic, jungle, desert, fantasy-light).
   Same pipeline as roster-draw.ts: palette + rig + a handful of distinct extras on top of the
   shared torso / feet / head builders. Original art, style-alike with the existing roster.

     white (common) : duck, goat
     blue  (rare)   : puffin, toucan, fennec, scorpion
     gold  (epic)   : narwhal, unicorn
   Band odds stay 60/27/10/3 (the band is rolled first, then a species inside it).
   ========================================================================== */

import { cuteEyes, dotEyes, smile, catMouth, blush, ell, pth, stroke, circ } from './art';
import { torso, feetPair, pawArms, headMass, rigEars, quadBody } from './builders';
import { P, mkRig, earsAt } from './roster-kit';
import type { SpeciesDef, ArtCtx } from './species-types';

const n = (v: number): string => String(Math.round(v * 100) / 100);

/** A flipper / wing flap hanging from a hand anchor. */
function flap(x: number, y: number, dir: 1 | -1, len: number, fill: string, edge: string): string {
  return (
    `<g transform="rotate(${dir * -18} ${n(x)} ${n(y - len * 0.5)})">` +
    ell(x, y, len * 0.34, len * 0.62, fill) +
    ell(x + dir * len * 0.08, y + len * 0.14, len * 0.2, len * 0.38, edge, 'opacity=".5"') +
    `</g>`
  );
}

/* --------------------------------------------------------------------- duck */

const duck: SpeciesDef = {
  slug: 'duck',
  name: 'Duck',
  family: 'draw',
  rarity: 'white',
  blurb: 'Waddles to every chore and quacks about it afterwards.',
  bodyClass: 'biped',
  defaultHouse: 'house_default',
  palette: P({
    base: '#FFD23F', shade: '#E5AB16', light: '#FFE88A', belly: '#FFF4C2', accent: '#FF8F1F', accent2: '#FFB347',
    ink: '#2B1D12', nose: '#E2711D', cheek: '#FF9E8A', inner: '#FFC9A8',
  }),
  base: mkRig('duck', 'biped', 92, 34, 126, 60, 76, { eyeSpread: 15, eyeDy: -2, bodyW: 90 }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 36, ry: 30, dy: 4 });
    const wing = (dir: 1 | -1): string => flap(a.rig.torso.top[0] + dir * 36, 146, dir, 30, a.pal.base, a.pal.shade);
    return {
      tailBack: pth(`M124 150 q24 -2 28 -24 q-12 6 -22 4 q4 8 -6 20 Z`, a.pal.base) + pth(`M132 142 q14 -2 18 -14 q-8 4 -14 4 Z`, a.pal.light),
      bodyBase: t.body,
      bodyMarkings: t.belly,
      legs:
        stroke(`M82 166 l0 8`, a.pal.accent, 6) + stroke(`M118 166 l0 8`, a.pal.accent, 6) +
        pth(`M68 177 q14 -9 28 0 q-4 5 -14 5 q-10 0 -14 -5 Z`, a.pal.accent) +
        pth(`M104 177 q14 -9 28 0 q-4 5 -14 5 q-10 0 -14 -5 Z`, a.pal.accent),
      bodyShading: t.shading,
      headBase:
        headMass(a, { ry: r * 0.94 }) +
        stroke(`M100 ${n(cy - r * 0.92)} q-6 -10 2 -14 q6 -2 4 6`, a.pal.base, 4.5),
      ears: '',
      muzzle:
        pth(`M${n(100 - r * 0.52)} ${n(cy + r * 0.28)} q${n(r * 0.52)} ${n(-r * 0.2)} ${n(r * 1.04)} 0 q${n(r * 0.04)} ${n(r * 0.3)} ${n(-r * 0.52)} ${n(r * 0.34)} q${n(-r * 0.56)} ${n(-r * 0.04)} ${n(-r * 0.52)} ${n(-r * 0.34)} Z`, a.pal.accent) +
        stroke(`M${n(100 - r * 0.4)} ${n(cy + r * 0.42)} q${n(r * 0.4)} ${n(r * 0.1)} ${n(r * 0.8)} 0`, a.pal.nose, 1.8) +
        ell(100 - r * 0.16, cy + r * 0.24, r * 0.05, r * 0.035, a.pal.nose) +
        ell(100 + r * 0.16, cy + r * 0.24, r * 0.05, r * 0.035, a.pal.nose),
      eyes: dotEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.14, a.pal.ink),
      mouth: blush(100 - r * 0.7, 100 + r * 0.7, cy + r * 0.34, r * 0.11, a.pal.cheek),
      armFront: wing(-1) + wing(1),
    };
  },
};

/* --------------------------------------------------------------------- goat */

const goat: SpeciesDef = {
  slug: 'goat',
  name: 'Goat',
  family: 'draw',
  rarity: 'white',
  blurb: 'Climbs the laundry mountain. Headbutts the messy ones.',
  bodyClass: 'biped',
  defaultHouse: 'house_default',
  palette: P({
    base: '#F1E9DA', shade: '#C9BBA2', light: '#FFFFFF', belly: '#FFFAF0', accent: '#8A6A4A', accent2: '#D9C9A8',
    ink: '#2E2118', nose: '#C98C86', cheek: '#FFA9A0', inner: '#F4B9B0',
  }),
  base: mkRig('goat', 'biped', 94, 34, 126, 60, 76, { ears: earsAt(38, 88, 9), eyeSpread: 13, eyeDy: 2, bodyW: 90 }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 35, ry: 30, dy: 4 });
    const horn = (dir: 1 | -1): string =>
      pth(`M${n(100 + dir * r * 0.34)} ${n(cy - r * 0.78)} q${n(dir * r * 0.1)} ${n(-r * 0.7)} ${n(dir * r * 0.5)} ${n(-r * 0.74)} q${n(-dir * r * 0.32)} ${n(r * 0.16)} ${n(-dir * r * 0.18)} ${n(r * 0.78)} Z`, a.pal.accent2) +
      stroke(`M${n(100 + dir * r * 0.4)} ${n(cy - r * 1.0)} l${n(dir * r * 0.08)} ${n(-r * 0.04)}`, a.pal.accent, 1.6);
    const ear = (dir: 1 | -1): string =>
      `<g transform="rotate(${dir * 24} ${n(100 + dir * r * 0.9)} ${n(cy - r * 0.1)})">` +
      ell(100 + dir * r * 1.04, cy - r * 0.1, r * 0.34, r * 0.17, a.pal.base) +
      ell(100 + dir * r * 1.04, cy - r * 0.1, r * 0.22, r * 0.09, a.pal.inner) +
      `</g>`;
    return {
      tailBack: pth(`M126 150 q18 -8 16 -18 q-10 2 -18 8 Z`, a.pal.base),
      bodyBase: t.body,
      bodyMarkings: ell(86, 142, 11, 8, a.pal.accent2, 'opacity=".7"') + ell(100, 152, 18, 22, a.pal.belly),
      legs: feetPair(a, { w: 10, spread: 21, top: 166, fill: a.pal.shade, paw: a.pal.accent }),
      bodyShading: t.shading,
      headBase: headMass(a, { ry: r * 0.92 }) + pth(`M${n(100 - r * 0.2)} ${n(cy + r * 0.74)} q${n(r * 0.2)} ${n(r * 0.6)} ${n(r * 0.4)} 0 q${n(-r * 0.2)} ${n(r * 0.1)} ${n(-r * 0.4)} 0 Z`, a.pal.light),
      ears: ear(-1) + ear(1) + horn(-1) + horn(1),
      muzzle:
        ell(100, cy + r * 0.4, r * 0.34, r * 0.26, a.pal.belly) +
        ell(100 - r * 0.1, cy + r * 0.34, r * 0.045, r * 0.035, a.pal.nose) +
        ell(100 + r * 0.1, cy + r * 0.34, r * 0.045, r * 0.035, a.pal.nose),
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.18, a.pal.ink, { iris: '#D9A441', lid: true, sparkle: a.elite }),
      mouth: smile(100, cy + r * 0.52, r * 0.2, a.pal.ink, 2) + blush(100 - r * 0.62, 100 + r * 0.62, cy + r * 0.24, r * 0.1, a.pal.cheek),
      armFront: pawArms(a, { w: 8, paw: a.pal.belly }),
    };
  },
};

/* ------------------------------------------------------------------- puffin */

const puffin: SpeciesDef = {
  slug: 'puffin',
  name: 'Puffin',
  family: 'draw',
  rarity: 'blue',
  blurb: 'Tiny wings, huge bill, very serious about tidying the ice.',
  bodyClass: 'biped',
  defaultHouse: 'house_default',
  palette: P({
    base: '#2B3445', shade: '#1B2230', light: '#4A5875', belly: '#FFFFFF', accent: '#FF7A2E', accent2: '#FFC93C',
    ink: '#1B2230', nose: '#C95A1B', cheek: '#FF9E8A', inner: '#FFC9A8',
  }),
  base: mkRig('puffin', 'biped', 92, 34, 126, 60, 76, { eyeSpread: 14, eyeDy: -2, bodyW: 88 }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 34, ry: 30, dy: 4 });
    const wing = (dir: 1 | -1): string => flap(a.rig.torso.top[0] + dir * 35, 146, dir, 32, a.pal.base, a.pal.light);
    return {
      tailBack: pth(`M122 152 q22 0 26 -16 q-14 4 -22 2 Z`, a.pal.shade),
      bodyBase: t.body,
      bodyMarkings: ell(100, 150, 25, 26, a.pal.belly),
      legs:
        stroke(`M83 166 l0 8`, a.pal.accent, 5) + stroke(`M117 166 l0 8`, a.pal.accent, 5) +
        pth(`M70 177 q13 -9 26 0 q-4 5 -13 5 q-9 0 -13 -5 Z`, a.pal.accent) +
        pth(`M104 177 q13 -9 26 0 q-4 5 -13 5 q-9 0 -13 -5 Z`, a.pal.accent),
      bodyShading: t.shading,
      headBase:
        headMass(a, { ry: r * 0.94 }) +
        ell(100 - r * 0.46, cy + r * 0.12, r * 0.42, r * 0.5, '#F4F6FA') +
        ell(100 + r * 0.46, cy + r * 0.12, r * 0.42, r * 0.5, '#F4F6FA'),
      ears: '',
      muzzle:
        pth(`M${n(100 - r * 0.46)} ${n(cy + r * 0.12)} q${n(r * 0.46)} ${n(-r * 0.26)} ${n(r * 0.92)} 0 q${n(-r * 0.12)} ${n(r * 0.5)} ${n(-r * 0.46)} ${n(r * 0.6)} q${n(-r * 0.34)} ${n(-r * 0.1)} ${n(-r * 0.46)} ${n(-r * 0.6)} Z`, a.pal.accent) +
        pth(`M${n(100 - r * 0.34)} ${n(cy + r * 0.12)} q${n(r * 0.34)} ${n(-r * 0.16)} ${n(r * 0.68)} 0 q${n(-r * 0.06)} ${n(r * 0.1)} ${n(-r * 0.34)} ${n(r * 0.1)} q${n(-r * 0.28)} 0 ${n(-r * 0.34)} ${n(-r * 0.1)} Z`, a.pal.accent2) +
        stroke(`M${n(100 - r * 0.28)} ${n(cy + r * 0.34)} q${n(r * 0.28)} ${n(r * 0.1)} ${n(r * 0.56)} 0`, a.pal.nose, 1.8),
      eyes: dotEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.12, a.pal.ink) +
        pth(`M${n(a.rig.eyes[0] - r * 0.2)} ${n(a.rig.eyes[1] + r * 0.12)} l${n(r * 0.2)} ${n(r * 0.04)} l${n(-r * 0.04)} ${n(-r * 0.14)} Z`, '#8E97A8') +
        pth(`M${n(a.rig.eyes[2] + r * 0.2)} ${n(a.rig.eyes[3] + r * 0.12)} l${n(-r * 0.2)} ${n(r * 0.04)} l${n(r * 0.04)} ${n(-r * 0.14)} Z`, '#8E97A8'),
      mouth: blush(100 - r * 0.7, 100 + r * 0.7, cy + r * 0.34, r * 0.1, a.pal.cheek),
      armFront: wing(-1) + wing(1),
    };
  },
};

/* ------------------------------------------------------------------- toucan */

const toucan: SpeciesDef = {
  slug: 'toucan',
  name: 'Toucan',
  family: 'draw',
  rarity: 'blue',
  blurb: 'Carries a very big bill and a very big to-do list.',
  bodyClass: 'biped',
  defaultHouse: 'house_treehouse',
  palette: P({
    base: '#232B3B', shade: '#151B28', light: '#3C4860', belly: '#FFF6D6', accent: '#FF9A1F', accent2: '#FFD84A',
    ink: '#151B28', nose: '#C25A12', cheek: '#FF9E8A', inner: '#FFC9A8',
  }),
  base: mkRig('toucan', 'biped', 90, 33, 124, 60, 76, { eyeSpread: 15, eyeDy: -4, bodyW: 88 }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 34, ry: 30, dy: 4 });
    const wing = (dir: 1 | -1): string => flap(a.rig.torso.top[0] + dir * 35, 146, dir, 32, a.pal.base, a.pal.light);
    return {
      tailBack: pth(`M120 152 q26 2 30 -20 q-14 6 -24 4 Z`, a.pal.shade) + pth(`M140 138 q6 -2 8 -8 q-2 6 -8 8 Z`, '#E8404A'),
      bodyBase: t.body,
      bodyMarkings: ell(100, 140, 26, 20, a.pal.belly),
      legs:
        stroke(`M83 166 l0 8`, '#5FA8D9', 5) + stroke(`M117 166 l0 8`, '#5FA8D9', 5) +
        pth(`M70 177 q13 -9 26 0 q-4 5 -13 5 q-9 0 -13 -5 Z`, '#5FA8D9') +
        pth(`M104 177 q13 -9 26 0 q-4 5 -13 5 q-9 0 -13 -5 Z`, '#5FA8D9'),
      bodyShading: t.shading,
      headBase: headMass(a, { ry: r * 0.94 }) + ell(100, cy + r * 0.42, r * 0.62, r * 0.4, a.pal.belly),
      ears: '',
      muzzle:
        ell(a.rig.eyes[0], a.rig.eyes[1], r * 0.3, r * 0.27, '#5FA8D9') +
        ell(a.rig.eyes[2], a.rig.eyes[3], r * 0.3, r * 0.27, '#5FA8D9') +
        pth(`M${n(100 - r * 0.46)} ${n(cy + r * 0.04)} q${n(r * 0.46)} ${n(-r * 0.3)} ${n(r * 0.92)} 0 q${n(r * 0.08)} ${n(r * 0.7)} ${n(-r * 0.46)} ${n(r * 0.92)} q${n(-r * 0.54)} ${n(-r * 0.22)} ${n(-r * 0.46)} ${n(-r * 0.92)} Z`, a.pal.accent) +
        pth(`M${n(100 - r * 0.4)} ${n(cy + r * 0.06)} q${n(r * 0.4)} ${n(-r * 0.24)} ${n(r * 0.8)} 0 q${n(r * 0.02)} ${n(r * 0.14)} ${n(-r * 0.04)} ${n(r * 0.24)} q${n(-r * 0.36)} ${n(-r * 0.14)} ${n(-r * 0.72)} 0 q${n(-r * 0.06)} ${n(-r * 0.1)} 0 ${n(-r * 0.24)} Z`, a.pal.accent2) +
        stroke(`M${n(100 - r * 0.3)} ${n(cy + r * 0.52)} q${n(r * 0.3)} ${n(r * 0.1)} ${n(r * 0.6)} 0`, a.pal.nose, 1.8) +
        circ(100, cy + r * 0.78, r * 0.12, '#2B1D12') +
        circ(100 - r * 0.14, cy + r * 0.12, r * 0.04, a.pal.nose) + circ(100 + r * 0.14, cy + r * 0.12, r * 0.04, a.pal.nose),
      eyes: dotEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.13, a.pal.ink),
      mouth: '',
      armFront: wing(-1) + wing(1),
    };
  },
};

/* ------------------------------------------------------------------- fennec */

const fennec: SpeciesDef = {
  slug: 'fennec',
  name: 'Fennec Fox',
  family: 'draw',
  rarity: 'blue',
  blurb: 'Ears like satellite dishes. Hears the snack drawer open.',
  bodyClass: 'biped',
  defaultHouse: 'house_default',
  palette: P({
    base: '#F2D2A0', shade: '#D4AE74', light: '#FFE8C4', belly: '#FFF8EA', accent: '#B98445', accent2: '#E7C48C',
    ink: '#2E1E12', nose: '#3A2A22', cheek: '#FFA38F', inner: '#FFC4B0',
  }),
  base: mkRig('fennec', 'biped', 96, 32, 128, 58, 72, { ears: earsAt(26, 70, 10), eyeSpread: 13, eyeDy: 3, bodyW: 86 }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 33, ry: 29, dy: 5 });
    const bigEar = (dir: 1 | -1): string => {
      const x = 100 + dir * 26;
      return (
        `<g transform="rotate(${dir * 8} ${n(x)} 74)">` +
        pth(`M${n(x - 15)} 76 Q${n(x - 6)} 26 ${n(x + dir * 2)} 20 Q${n(x + 14)} 28 ${n(x + 15)} 76 Z`, a.pal.base) +
        pth(`M${n(x - 8)} 74 Q${n(x - 3)} 38 ${n(x + dir * 2)} 32 Q${n(x + 8)} 40 ${n(x + 9)} 74 Z`, a.pal.inner, 'opacity=".95"') +
        pth(`M${n(x - 3)} 26 Q${n(x + dir * 2)} 20 ${n(x + 6)} 26 Q${n(x + dir * 2)} 24 ${n(x - 3)} 26 Z`, a.pal.accent) +
        `</g>`
      );
    };
    return {
      tailBack:
        pth(`M124 154 q32 4 34 -30 q2 -16 -12 -16 q-10 4 -6 14 q4 10 -2 18 q-6 10 -14 14 Z`, a.pal.base) +
        pth(`M148 112 q10 -6 10 -14 q8 8 0 18 q-6 6 -12 2 Z`, a.pal.accent),
      bodyBase: t.body,
      bodyMarkings: ell(100, 150, 18, 24, a.pal.belly) + ell(100, cy + r * 0.5, r * 0.56, r * 0.42, a.pal.belly),
      legs: feetPair(a, { w: 9, spread: 20, top: 166, fill: a.pal.accent2, paw: a.pal.accent }),
      bodyShading: t.shading,
      headBase: headMass(a, { ry: r * 0.88 }),
      ears: bigEar(-1) + bigEar(1),
      muzzle:
        ell(100, cy + r * 0.36, r * 0.28, r * 0.2, a.pal.belly) +
        pth(`M${n(100 - r * 0.09)} ${n(cy + r * 0.2)} q${n(r * 0.09)} ${n(r * 0.1)} ${n(r * 0.18)} 0 q${n(-r * 0.09)} ${n(r * 0.12)} ${n(-r * 0.18)} 0 Z`, a.pal.nose),
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.22, a.pal.ink, { iris: '#7A4A22', sparkle: a.elite }),
      mouth: catMouth(100, cy + r * 0.54, r * 0.2, a.pal.ink, 2) + blush(100 - r * 0.62, 100 + r * 0.62, cy + r * 0.28, r * 0.1, a.pal.cheek),
      armFront: pawArms(a, { w: 8, paw: a.pal.belly }),
    };
  },
};

/* ----------------------------------------------------------------- scorpion */

const scorpion: SpeciesDef = {
  slug: 'scorpion',
  name: 'Scorpion',
  family: 'draw',
  rarity: 'blue',
  blurb: 'Pinches pennies, not people. The stinger is mostly for show.',
  bodyClass: 'quad',
  defaultHouse: 'house_default',
  palette: P({
    base: '#E0703A', shade: '#B8501F', light: '#F6A06A', belly: '#FFD9B5', accent: '#8F3A14', accent2: '#FFC857',
    ink: '#2B160C', nose: '#8F3A14', cheek: '#FF9E8A', inner: '#FFC9A8',
  }),
  base: mkRig('scorpion', 'quad', 102, 28, 128, 56, 96, { eyeSpread: 11, eyeDy: 0, bodyW: 100 }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const q = quadBody(a, { rx: 40, ry: 22, cy: 152, legW: 9 });
    const claw = (dir: 1 | -1): string => {
      const x = 100 + dir * 52;
      return (
        `<g transform="translate(0 14)">` +
        stroke(`M${n(100 + dir * 30)} 146 Q${n(100 + dir * 44)} 138 ${n(x)} 128`, a.pal.shade, 9) +
        ell(x, 118, 15, 12, a.pal.base) +
        pth(`M${n(x - 8)} 112 Q${n(x)} 96 ${n(x + dir * 12)} 108 Q${n(x + dir * 2)} 108 ${n(x - 2)} 116 Z`, a.pal.light) +
        pth(`M${n(x - 6)} 124 Q${n(x + dir * 2)} 134 ${n(x + dir * 14)} 122 Q${n(x + dir * 4)} 120 ${n(x)} 118 Z`, a.pal.shade) +
        stroke(`M${n(x + dir * 3)} 116 l${n(dir * 8)} 2`, a.pal.ink, 1.4, 'opacity=".6"') +
        '</g>'
      );
    };
    let tail = '';
    const seg: [number, number, number][] = [[128, 152, 9], [142, 142, 8.5], [149, 124, 8], [147, 106, 7.5], [137, 92, 7]];
    for (const [x, y, rad] of seg) tail += circ(x, y, rad, a.pal.base) + circ(x - rad * 0.2, y - rad * 0.25, rad * 0.4, a.pal.light, 'opacity=".6"');
    tail += pth(`M130 90 l-10 -2 l8 -8 Z`, a.pal.accent2) + circ(121, 86, 3, a.pal.accent);
    return {
      tailBack: tail,
      bodyBase: q.body,
      bodyMarkings: q.belly + stroke(`M80 146 q20 -8 40 0`, a.pal.shade, 2, 'opacity=".5"') + stroke(`M78 156 q22 -8 44 0`, a.pal.shade, 2, 'opacity=".5"'),
      legs: q.legs,
      bodyShading: q.shading,
      headBase: headMass(a, { rx: r * 1.12, ry: r * 0.9 }),
      ears: '',
      muzzle: ell(100, cy + r * 0.42, r * 0.34, r * 0.22, a.pal.belly),
      eyes: dotEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.2, a.pal.ink),
      mouth: smile(100, cy + r * 0.5, r * 0.28, a.pal.ink, 2.2) + blush(100 - r * 0.7, 100 + r * 0.7, cy + r * 0.3, r * 0.1, a.pal.cheek),
      armFront: claw(-1) + claw(1),
    };
  },
};

/* ------------------------------------------------------------------ narwhal */

const narwhal: SpeciesDef = {
  slug: 'narwhal',
  name: 'Narwhal',
  family: 'draw',
  rarity: 'gold',
  blurb: 'The unicorn of the deep. Spears dust bunnies with its tusk.',
  bodyClass: 'blob',
  defaultHouse: 'house_castle',
  palette: P({
    base: '#8FB4D6', shade: '#6C93BA', light: '#BFD8EE', belly: '#EAF4FC', accent: '#F5EBD2', accent2: '#CDBA96',
    ink: '#1F2E44', nose: '#4B6D93', cheek: '#FF9EB8', inner: '#FFC9D8',
  }),
  base: mkRig('narwhal', 'blob', 100, 40, 126, 70, 84, { eyeSpread: 17, eyeDy: 4, bodyW: 96 }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 40, ry: 30, dy: 5 });
    let stripes = '';
    for (let i = 0; i < 5; i++) {
      const k = i / 5;
      stripes += stroke(`M${n(92 - r * 0.02 - k * r * 0.5 + 4)} ${n(cy - r * 1.12 - k * r * 0.72)} l${n(r * 0.14)} ${n(-r * 0.05)}`, a.pal.accent2, 1.6);
    }
    const tusk =
      pth(`M${n(92)} ${n(cy - r * 0.78)} L${n(66)} ${n(cy - r * 1.78)} L${n(100)} ${n(cy - r * 0.84)} Z`, a.pal.accent) +
      pth(`M${n(92)} ${n(cy - r * 0.78)} L${n(66)} ${n(cy - r * 1.78)} L${n(78)} ${n(cy - r * 0.8)} Z`, a.pal.accent2, 'opacity=".55"') +
      stripes;
    return {
      tailBack:
        pth(`M120 156 q30 4 34 -22 q-6 -8 -12 0 q-8 10 -22 10 Z`, a.pal.shade) +
        pth(`M148 130 q14 -14 6 -22 q-10 4 -8 16 Z`, a.pal.base) +
        pth(`M152 128 q12 -4 16 -16 q-14 -2 -18 10 Z`, a.pal.base),
      bodyBase: t.body,
      bodyMarkings: t.belly + circ(84, 138, 3, a.pal.shade, 'opacity=".5"') + circ(112, 134, 2.5, a.pal.shade, 'opacity=".5"') + circ(98, 146, 2, a.pal.shade, 'opacity=".5"'),
      legs: '',
      bodyShading: t.shading,
      headBase: headMass(a, { rx: r * 1.02, ry: r * 0.92 }),
      ears: tusk,
      muzzle: ell(100, cy + r * 0.42, r * 0.4, r * 0.24, a.pal.belly) + ell(100, cy + r * 0.3, r * 0.06, r * 0.04, a.pal.nose),
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.18, a.pal.ink, { iris: '#3C6EA5', sparkle: a.elite }),
      mouth: smile(100, cy + r * 0.5, r * 0.26, a.pal.ink, 2.2) + blush(100 - r * 0.7, 100 + r * 0.7, cy + r * 0.3, r * 0.12, a.pal.cheek),
      armFront: flap(100 - 42, 150, -1, 28, a.pal.shade, a.pal.base) + flap(100 + 42, 150, 1, 28, a.pal.shade, a.pal.base),
      fx: circ(116, 52, 3, '#FFFFFF', 'opacity=".8"') + circ(124, 44, 2, '#FFFFFF', 'opacity=".6"'),
    };
  },
};

/* ------------------------------------------------------------------ unicorn */

const unicorn: SpeciesDef = {
  slug: 'unicorn',
  name: 'Unicorn Foal',
  family: 'draw',
  rarity: 'gold',
  blurb: 'A pocket-sized sparkle with a rainbow mane. Neighs for gold stars.',
  bodyClass: 'biped',
  defaultHouse: 'house_castle',
  palette: P({
    base: '#FFF4FA', shade: '#E4CFE0', light: '#FFFFFF', belly: '#FFFFFF', accent: '#F2C14E', accent2: '#B79CFF',
    ink: '#3A2548', nose: '#E8A0B8', cheek: '#FF9EC8', inner: '#FFC0DA',
  }),
  base: mkRig('unicorn', 'biped', 94, 34, 126, 60, 76, { ears: earsAt(24, 62, 9), eyeSpread: 13, eyeDy: 3, bodyW: 88 }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 34, ry: 30, dy: 4 });
    const rainbow = ['#FF8FB8', '#FFC857', '#7FD6C2', '#8FB8FF', '#B79CFF'];
    const mane = (dir: 1 | -1): string =>
      rainbow.map((c, i) => pth(`M${n(100 + dir * (r * 0.74 + i * 2))} ${n(cy - r * 0.7 + i * 7)} q${n(dir * (14 + i * 3))} ${n(8 + i * 3)} ${n(dir * (6 + i * 3))} ${n(26 + i * 4)} q${n(dir * -8)} ${n(-8)} ${n(dir * -10)} ${n(-24 - i * 2)} Z`, c)).join('');
    const fringe = rainbow.slice(0, 3).map((c, i) => pth(`M${n(92 + i * 8)} ${n(cy - r * 0.92)} q${n(-6 + i * 2)} ${n(10)} ${n(-2 + i * 3)} ${n(18)} q${n(10)} ${n(-4)} ${n(8)} ${n(-18)} Z`, c)).join('');
    return {
      tailBack: rainbow.map((c, i) => pth(`M${n(124 + i)} ${n(150 - i * 2)} q${n(22 + i * 2)} ${n(-4 + i * 3)} ${n(26 + i * 2)} ${n(-26 + i * 3)} q${n(-12)} ${n(10)} ${n(-26 - i)} ${n(24 - i)} Z`, c)).join(''),
      bodyBase: t.body,
      bodyMarkings: ell(100, 150, 22, 26, a.pal.belly),
      legs: feetPair(a, { w: 10, spread: 21, top: 166, fill: a.pal.shade, paw: a.pal.accent }),
      bodyShading: t.shading,
      headBase: headMass(a, { ry: r * 0.92 }) + fringe,
      ears: mane(-1) + mane(1) + rigEars(a, 'triangle') +
        pth(`M${n(100 - 5)} ${n(cy - r * 0.84)} L${n(100)} ${n(cy - r * 1.9)} L${n(100 + 5)} ${n(cy - r * 0.84)} Z`, a.pal.accent) +
        stroke(`M${n(100 - 3.6)} ${n(cy - r * 1.14)} l${n(7)} ${n(-2)} M${n(100 - 3)} ${n(cy - r * 1.4)} l${n(6)} ${n(-2)} M${n(100 - 2.2)} ${n(cy - r * 1.66)} l${n(4.4)} ${n(-1.4)}`, '#C99522', 1.4),
      muzzle: ell(100, cy + r * 0.4, r * 0.3, r * 0.22, a.pal.belly) + ell(100 - r * 0.08, cy + r * 0.36, r * 0.04, r * 0.03, a.pal.nose) + ell(100 + r * 0.08, cy + r * 0.36, r * 0.04, r * 0.03, a.pal.nose),
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.19, a.pal.ink, { iris: '#9B7BE8', lid: true, sparkle: true }),
      mouth: smile(100, cy + r * 0.54, r * 0.2, a.pal.ink, 2) + blush(100 - r * 0.62, 100 + r * 0.62, cy + r * 0.26, r * 0.1, a.pal.cheek),
      armFront: pawArms(a, { w: 8, paw: a.pal.belly }),
      fx: circ(60, 70, 2.5, '#FFF6C9') + circ(142, 58, 2, '#FFF6C9') + circ(150, 96, 1.8, '#FFF6C9'),
    };
  },
};

export const WAVE2: SpeciesDef[] = [duck, goat, puffin, toucan, fennec, scorpion, narwhal, unicorn];
