/* ==========================================================================
   roster-starters.ts — the 12 first-pick creatures.
   Authored at adult; baby/teen/elite are derived by rigForStage(), so every
   build() works in relative units (head.r, torso widths) instead of absolutes.
   ========================================================================== */

import {
  cuteEyes,
  dotEyes,
  happyEyes,
  sleepyEyes,
  googlyEyes,
  smile,
  catMouth,
  openMouth,
  toothyGrin,
  fangs,
  blush,
  ell,
  pth,
  stroke,
  circ,
  gloss,
  underShade,
} from './art';
import { torso, feetPair, pawArms, headMass, rigEars, quadBody } from './builders';
import { P, mkRig, earsAt } from './roster-kit';
import type { SpeciesDef, ArtCtx } from './species-types';

const n = (v: number): string => String(Math.round(v * 100) / 100);

/* ------------------------------------------------------------------ capybara */

const capybara: SpeciesDef = {
  slug: 'capybara',
  name: 'Capybara',
  family: 'starter',
  rarity: 'white',
  blurb: 'The chillest animal alive. Nothing bothers Mochi.',
  power: 'Chill Boss — +5% Store Coins on room-bundle chores',
  bodyClass: 'blob',
  defaultHouse: 'house_treehouse',
  palette: P({
    base: '#C99A6B',
    shade: '#A9794E',
    light: '#E2BB92',
    belly: '#D8AE83',
    accent: '#8A6039',
    accent2: '#6F4B2B',
    ink: '#2A1F18',
    nose: '#4A3428',
    cheek: '#E8907C',
    inner: '#E8B98D',
  }),
  base: mkRig('capybara', 'blob', 96, 46, 124, 84, 104, {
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
      headBase: headMass(a, { ry: r * 0.94 }),
      ears: rigEars(a, 'round'),
      muzzle:
        ell(100, cy + r * 0.44, r * 0.38, r * 0.26, a.pal.belly) +
        ell(100 - r * 0.13, cy + r * 0.34, r * 0.07, r * 0.05, a.pal.nose) +
        ell(100 + r * 0.13, cy + r * 0.34, r * 0.07, r * 0.05, a.pal.nose),
      eyes: dotEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.115, a.pal.ink),
      mouth: smile(100, cy + r * 0.56, r * 0.26, a.pal.ink, 2.4) + blush(100 - r * 0.62, 100 + r * 0.62, cy + r * 0.28, r * 0.11, a.pal.cheek),
      armFront: pawArms(a, { w: 7 }),
    };
  },
};

/* ------------------------------------------------------------------ axolotl */

const axolotl: SpeciesDef = {
  slug: 'axolotl',
  name: 'Axolotl',
  family: 'starter',
  rarity: 'white',
  blurb: 'A smiling pond sprite with feathery pink gills.',
  power: 'Regenerate — one free penalty repair a month',
  bodyClass: 'blob',
  defaultHouse: 'house_default',
  palette: P({
    base: '#F7B9D0',
    shade: '#E88FB4',
    light: '#FFD9E8',
    belly: '#FFEAF3',
    accent: '#FF7FB0',
    accent2: '#FFD166',
    ink: '#3A2233',
    nose: '#D9628D',
    cheek: '#FF8FB8',
    inner: '#FFD0E2',
  }),
  base: mkRig('axolotl', 'blob', 98, 44, 130, 62, 74, {
    ears: earsAt(40, 78, 6),
    eyeSpread: 17,
    bodyW: 92,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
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
            stroke(d, a.pal.accent, 6, 'opacity=".95"') +
            stroke(d, a.pal.accent2, 2.4, 'opacity=".8"') +
            circ(x + ex, y + ey, 4.2, a.pal.accent)
          );
        })
        .join('');
    };
    const t = torso(a, { rx: 33, ry: 26, dy: 4, bellyScale: 0.66 });
    return {
      tailBack:
        pth(
          `M100 150 q22 4 26 18 q-16 4 -30 -6 Z`,
          a.pal.shade,
          'opacity=".85"'
        ) +
        pth(`M100 150 q-22 4 -26 18 q16 4 30 -6 Z`, a.pal.shade, 'opacity=".85"'),
      bodyBase: t.body,
      bodyMarkings: t.belly,
      legs: feetPair(a, { w: 9, spread: 20, top: 164 }),
      bodyShading: t.shading,
      headBase: headMass(a, { rx: r, ry: r * 0.9 }),
      ears: rigEars(a, 'round') + gill(-1) + gill(1),
      muzzle: '',
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.185, a.pal.ink, {
        iris: '#B85C86',
        sparkle: a.elite,
        shine: true,
      }),
      mouth:
        smile(100, cy + r * 0.4, r * 0.2, a.pal.ink, 2.2) +
        blush(100 - r * 0.66, 100 + r * 0.66, cy + r * 0.24, r * 0.12, a.pal.cheek),
      armFront: pawArms(a, { w: 6 }),
    };
  },
};

/* --------------------------------------------------------------------- frog */

const frog: SpeciesDef = {
  slug: 'frog',
  name: 'Frog',
  family: 'starter',
  rarity: 'white',
  blurb: 'Lucky, bouncy, and permanently delighted about it.',
  power: 'Lucky Leap — one boosted draw per week',
  bodyClass: 'blob',
  defaultHouse: 'house_default',
  palette: P({
    base: '#6FC24A',
    shade: '#4E9B33',
    light: '#9BDD72',
    belly: '#F2F5C8',
    accent: '#3E7F27',
    accent2: '#FFD166',
    ink: '#1E3312',
    nose: '#2F5C1C',
    cheek: '#FF9E7A',
    inner: '#BFE89B',
  }),
  base: mkRig('frog', 'blob', 96, 48, 128, 76, 86, {
    eyeSpread: 26,
    eyeDy: -26,
    bodyW: 96,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const ey = a.rig.eyes[1];
    const er = r * 0.3;
    const t = torso(a, { rx: 40, ry: 27, dy: 4, bellyScale: 0.66 });
    return {
      bodyBase: t.body,
      bodyMarkings: t.belly,
      legs: feetPair(a, { w: 15, spread: 25, top: 165, fill: a.pal.shade }) +
        stroke(`M76 172 h10 M75 176 h8 M114 172 h10 M117 176 h8`, a.pal.accent, 1.6),
      bodyShading: t.shading,
      headBase: headMass(a, { rx: r, ry: r * 0.82 }),
      ears: '',
      muzzle:
        stroke(`M100 ${n(cy - r * 0.06)} q-2 -6 -6 -6 M100 ${n(cy - r * 0.06)} q2 -6 6 -6`, a.pal.ink, 2.2, 'opacity=".55"'),
      eyes:
        `<g class="kc-eyes">` +
        circ(a.rig.eyes[0], ey, er, '#FFFFFF') +
        circ(a.rig.eyes[2], ey, er, '#FFFFFF') +
        circ(a.rig.eyes[0], ey + er * 0.12, er * 0.52, a.pal.ink) +
        circ(a.rig.eyes[2], ey + er * 0.12, er * 0.52, a.pal.ink) +
        circ(a.rig.eyes[0] + er * 0.2, ey - er * 0.1, er * 0.16, '#FFFFFF') +
        circ(a.rig.eyes[2] + er * 0.2, ey - er * 0.1, er * 0.16, '#FFFFFF') +
        stroke(`M${n(a.rig.eyes[0] - er)} ${n(ey - er * 0.86)} q${n(er)} ${n(-er * 0.3)} ${n(er * 2)} 0`, a.pal.ink, 2) +
        stroke(`M${n(a.rig.eyes[2] - er)} ${n(ey - er * 0.86)} q${n(er)} ${n(-er * 0.3)} ${n(er * 2)} 0`, a.pal.ink, 2) +
        `</g>`,
      mouth:
        stroke(`M${n(100 - r * 0.5)} ${n(cy + r * 0.36)} q${n(r * 0.5)} ${n(r * 0.4)} ${n(r)} 0`, a.pal.ink, 3) +
        blush(100 - r * 0.66, 100 + r * 0.66, cy + r * 0.2, r * 0.1, a.pal.cheek),
      armFront: pawArms(a, { w: 7 }),
    };
  },
};

/* ---------------------------------------------------------------------- cat */

const cat: SpeciesDef = {
  slug: 'cat',
  name: 'Cat',
  family: 'starter',
  rarity: 'white',
  blurb: 'Nine lives, zero interest in your chore list.',
  power: 'Nine Lives — one free streak repair per week',
  bodyClass: 'blob',
  defaultHouse: 'house_default',
  palette: P({
    base: '#E8A24C',
    shade: '#C97F2E',
    light: '#FFC978',
    belly: '#FFF3DE',
    accent: '#8A4B1A',
    accent2: '#FFD166',
    ink: '#2E2018',
    nose: '#F27A8C',
    cheek: '#FF9EB0',
    inner: '#FFC3B0',
  }),
  base: mkRig('cat', 'blob', 96, 40, 132, 66, 78, {
    ears: earsAt(34, 64, 12),
    eyeSpread: 15,
    eyeDy: 2,
    bodyW: 86,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 35, ry: 28, dy: 5 });
    const stripe = (y: number, w: number): string =>
      stroke(`M${n(100 - w)} ${n(y)} q${n(w)} ${n(-5)} ${n(w * 2)} 0`, a.pal.accent, 3, 'opacity=".5"');
    return {
      tailBack:
        pth(
          `M126 158 q30 -6 28 -34 q-2 -16 -16 -18 q-10 2 -6 12 q4 8 12 6`,
          'none',
          `stroke="${a.pal.shade}" stroke-width="12" stroke-linecap="round"`
        ) +
        pth(
          `M126 158 q30 -6 28 -34 q-2 -16 -16 -18`,
          'none',
          `stroke="${a.pal.accent}" stroke-width="4" stroke-linecap="round" opacity=".45"`
        ),
      bodyBase: t.body,
      bodyMarkings: t.belly + stripe(140, 18) + stripe(152, 22),
      legs: feetPair(a, { w: 12, spread: 22, top: 166, paw: a.pal.belly }),
      bodyShading: t.shading,
      headBase: headMass(a, { ry: r * 0.92 }),
      ears: rigEars(a, 'triangle') + stripe(cy - r * 0.5, 10) + stripe(cy - r * 0.34, 14),
      muzzle:
        ell(100, cy + r * 0.4, r * 0.44, r * 0.28, a.pal.belly) +
        pth(
          `M${n(100 - r * 0.1)} ${n(cy + r * 0.24)} q${n(r * 0.1)} ${n(r * 0.1)} ${n(r * 0.2)} 0 q${n(-r * 0.1)} ${n(r * 0.12)} ${n(-r * 0.2)} 0 Z`,
          a.pal.nose
        ) +
        stroke(`M${n(100 - r * 0.85)} ${n(cy + r * 0.36)} h${n(r * 0.3)} M${n(100 - r * 0.9)} ${n(cy + r * 0.5)} h${n(r * 0.34)}`, a.pal.accent, 1.4, 'opacity=".6"') +
        stroke(`M${n(100 + r * 0.55)} ${n(cy + r * 0.36)} h${n(r * 0.3)} M${n(100 + r * 0.56)} ${n(cy + r * 0.5)} h${n(r * 0.34)}`, a.pal.accent, 1.4, 'opacity=".6"'),
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.2, a.pal.ink, {
        iris: '#7FC24A',
        lid: true,
        sparkle: a.elite,
      }),
      mouth: catMouth(100, cy + r * 0.6, r * 0.26, a.pal.ink, 2.2) + blush(100 - r * 0.68, 100 + r * 0.68, cy + r * 0.3, r * 0.1, a.pal.cheek),
      armFront: pawArms(a, { w: 7, paw: a.pal.belly }),
    };
  },
};

/* -------------------------------------------------------------------- corgi */

const corgi: SpeciesDef = {
  slug: 'corgi',
  name: 'Corgi',
  family: 'starter',
  rarity: 'white',
  blurb: 'A loaf of bread with ears. Herds the whole household.',
  power: 'Herder — +5% on room-bundle bonuses',
  bodyClass: 'blob',
  defaultHouse: 'house_default',
  palette: P({
    base: '#F2A64B',
    shade: '#D0832F',
    light: '#FFC57F',
    belly: '#FFF6E8',
    accent: '#8C5420',
    accent2: '#FFD166',
    ink: '#2F2117',
    nose: '#3A2A22',
    cheek: '#FF9EB0',
    inner: '#FFC9B6',
  }),
  base: mkRig('corgi', 'quad', 92, 42, 128, 74, 96, {
    ears: earsAt(36, 50, 13),
    eyeSpread: 15,
    eyeDy: 2,
    bodyW: 100,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const q = quadBody(a, { rx: 45, ry: 22, cy: 152, legW: 12 });
    return {
      tailBack: circ(134, 148, 9, a.pal.belly),
      bodyBase: q.body,
      bodyMarkings: q.belly,
      legs: q.legs,
      bodyShading: q.shading,
      headBase: headMass(a, { ry: r * 0.9 }),
      ears:
        rigEars(a, 'triangle') +
        pth(
          `M${n(100 - r * 0.3)} ${n(cy - r * 0.8)} q${n(r * 0.2)} ${n(r * 0.4)} ${n(r * 0.05)} ${n(r * 1.0)} q${n(r * 0.4)} ${n(-r * 0.5)} ${n(r * 0.25)} ${n(-r * 1.0)} Z`,
          a.pal.belly
        ),
      muzzle:
        ell(100, cy + r * 0.42, r * 0.48, r * 0.32, a.pal.belly) +
        ell(100, cy + r * 0.24, r * 0.16, r * 0.11, a.pal.nose) +
        openMouth(100, cy + r * 0.48, r * 0.3, r * 0.2, a.pal.ink, '#FF7B96'),
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.19, a.pal.ink, {
        iris: '#6B4226',
        sparkle: a.elite,
      }),
      mouth: '',
      armFront: pawArms(a, { w: 8, paw: a.pal.belly }),
    };
  },
};

/* ------------------------------------------------------------------ penguin */

const penguin: SpeciesDef = {
  slug: 'penguin',
  name: 'Penguin',
  family: 'starter',
  rarity: 'white',
  blurb: 'Formal on the outside, chaos on the inside.',
  power: 'Slippery — one missed check-in per week is forgiven',
  bodyClass: 'biped',
  defaultHouse: 'house_spaceship',
  palette: P({
    base: '#2E3552',
    shade: '#1C2138',
    light: '#4A5578',
    belly: '#FBF7F0',
    accent: '#FFB03A',
    accent2: '#FF8A3D',
    ink: '#161A2A',
    nose: '#FFB03A',
    cheek: '#FF9EB0',
    inner: '#4A5578',
  }),
  base: mkRig('penguin', 'biped', 84, 40, 122, 64, 84, {
    eyeSpread: 16,
    eyeDy: 4,
    bodyW: 92,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 43, ry: 52, fill: a.pal.base, belly: false, dy: -6 });
    return {
      bodyBase: t.body,
      bodyMarkings:
        ell(100, 142, 30, 40, a.pal.belly) +
        ell(100, cy + r * 0.1, 26, 26, a.pal.belly),
      legs:
        pth(`M76 168 q-4 10 8 10 h16 q10 0 6 -10 Z`, a.pal.accent) +
        pth(`M126 168 q-4 10 -8 10 h-16 q-10 0 -6 -10 Z`, a.pal.accent) +
        pth(`M80 170 q-14 2 -14 7 q0 4 7 4 h13 q5 0 4 -5 Z`, a.pal.accent2) +
        pth(`M120 170 q14 2 14 7 q0 4 -7 4 h-13 q-5 0 -4 -5 Z`, a.pal.accent2),
      bodyShading: underShade(100, 134, 43, 48, a.pal.shade, 0.5),
      headBase: headMass(a, { ry: r * 0.94 }),
      ears:
        ell(62, 138, 11, 26, a.pal.shade, 'transform="rotate(18 62 138)"') +
        ell(138, 138, 11, 26, a.pal.shade, 'transform="rotate(-18 138 138)"'),
      muzzle:
        pth(
          `M${n(100 - r * 0.24)} ${n(cy + r * 0.2)} L${n(100 + r * 0.24)} ${n(cy + r * 0.2)} L100 ${n(cy + r * 0.52)} Z`,
          a.pal.accent
        ) +
        stroke(`M${n(100 - r * 0.18)} ${n(cy + r * 0.3)} h${n(r * 0.36)}`, a.pal.ink, 1.6, 'opacity=".6"'),
      eyes: dotEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.13, a.pal.ink),
      mouth: blush(100 - r * 0.66, 100 + r * 0.66, cy + r * 0.32, r * 0.13, a.pal.cheek),
      armFront: pawArms(a, { w: 9, fill: a.pal.shade, paw: a.pal.base }),
    };
  },
};

/* -------------------------------------------------------------------- bunny */

const bunny: SpeciesDef = {
  slug: 'bunny',
  name: 'Bunny',
  family: 'starter',
  rarity: 'white',
  blurb: 'Soft, fast, and always one hop ahead of the laundry.',
  power: 'Quick Feet — first claim of the day earns +3%',
  bodyClass: 'blob',
  defaultHouse: 'house_treehouse',
  palette: P({
    base: '#F6F1EA',
    shade: '#DCCFC2',
    light: '#FFFFFF',
    belly: '#FFFDFA',
    accent: '#E8B4C4',
    accent2: '#FF9EC4',
    ink: '#3A2E36',
    nose: '#FF8FB0',
    cheek: '#FFB3CB',
    inner: '#FFC6D8',
  }),
  base: mkRig('bunny', 'blob', 98, 42, 134, 62, 74, {
    eyeSpread: 15,
    eyeDy: 2,
    bodyW: 82,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const ear = (x: number, tilt: number): string =>
      `<g transform="rotate(${tilt} ${n(x)} ${n(cy - r * 0.7)})">` +
      `<rect x="${n(x - r * 0.16)}" y="${n(cy - r * 2.05)}" width="${n(r * 0.32)}" height="${n(r * 1.5)}" rx="${n(r * 0.16)}" fill="${a.pal.base}"/>` +
      `<rect x="${n(x - r * 0.09)}" y="${n(cy - r * 1.9)}" width="${n(r * 0.18)}" height="${n(r * 1.14)}" rx="${n(r * 0.09)}" fill="${a.pal.inner}"/>` +
      `</g>`;
    const t = torso(a, { rx: 33, ry: 28, dy: 4 });
    return {
      tailBack: circ(126, 154, 11, a.pal.light),
      bodyBase: t.body,
      bodyMarkings: t.belly,
      legs: feetPair(a, { w: 12, spread: 21, top: 166, paw: a.pal.light }),
      bodyShading: t.shading,
      headBase: headMass(a, { ry: r * 0.92 }) + ell(100 - r * 0.5, cy + r * 0.4, r * 0.24, r * 0.2, a.pal.light) + ell(100 + r * 0.5, cy + r * 0.4, r * 0.24, r * 0.2, a.pal.light),
      ears: ear(82, -7) + ear(118, 7),
      muzzle:
        ell(100, cy + r * 0.42, r * 0.32, r * 0.24, a.pal.light) +
        pth(`M${n(100 - r * 0.08)} ${n(cy + r * 0.28)} h${n(r * 0.16)} l${n(-r * 0.08)} ${n(r * 0.12)} Z`, a.pal.nose) +
        `<rect x="${n(100 - r * 0.1)}" y="${n(cy + r * 0.55)}" width="${n(r * 0.09)}" height="${n(r * 0.14)}" rx="2" fill="#FFFFFF" stroke="${a.pal.ink}" stroke-width="1.2"/>` +
        `<rect x="${n(100 + r * 0.01)}" y="${n(cy + r * 0.55)}" width="${n(r * 0.09)}" height="${n(r * 0.14)}" rx="2" fill="#FFFFFF" stroke="${a.pal.ink}" stroke-width="1.2"/>`,
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.19, a.pal.ink, {
        iris: '#C77A96',
        sparkle: a.elite,
      }),
      mouth: stroke(`M${n(100 - r * 0.14)} ${n(cy + r * 0.44)} q${n(r * 0.14)} ${n(r * 0.1)} ${n(r * 0.28)} 0`, a.pal.ink, 1.8) + blush(100 - r * 0.66, 100 + r * 0.66, cy + r * 0.3, r * 0.12, a.pal.cheek),
      armFront: pawArms(a, { w: 7, paw: a.pal.light }),
    };
  },
};

/* ------------------------------------------------------------ sneaker-shark */

const sneakerShark: SpeciesDef = {
  slug: 'sneaker-shark',
  name: 'Sneaker Shark',
  family: 'starter',
  rarity: 'blue',
  blurb: 'Three legs. Four sneakers. Zero chill. Voted best-dressed in the sea.',
  power: 'Feeding Frenzy — 3 chores in a day opens a bonus chest',
  bodyClass: 'biped',
  defaultHouse: 'house_gamer',
  palette: P({
    base: '#7FA8C9',
    shade: '#5A85A8',
    light: '#A9CADF',
    belly: '#EAF3F8',
    accent: '#2FD3B4',
    accent2: '#FF6B3D',
    ink: '#17293A',
    nose: '#3A5A72',
    cheek: '#7FD6E8',
    inner: '#D8ECF7',
  }),
  base: mkRig('sneaker-shark', 'biped', 92, 40, 128, 62, 78, {
    eyeSpread: 15,
    eyeDy: 2,
    bodyW: 96,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 38, ry: 32, dy: 4 });
    const sneaker = (x: number, y: number, dir: 1 | -1): string =>
      `<g transform="translate(${n(x)} ${n(y)})">` +
      pth(`M-14 -6 q0 -10 9 -10 h9 q6 0 7 8 l2 10 q0 5 -7 5 h-14 q-6 0 -6 -5 Z`, '#FFFFFF') +
      pth(`M-14 2 h28 q3 0 3 4 q0 5 -6 5 h-19 q-7 0 -6 -6 Z`, a.pal.accent2) +
      pth(`M-16 6 h32 q2 0 2 3 q0 3 -4 3 h-28 q-4 0 -4 -3 q0 -3 4 -3 Z`, '#F4F7FA') +
      stroke(`M-6 -4 h8 M-6 -1 h8 M-6 2 h8`, a.pal.ink, 1.2, 'opacity=".55"') +
      circ(x === 0 ? 0 : 4 * dir, -2, 2.4, a.pal.accent) +
      `</g>`;
    return {
      tailBack:
        pth(`M100 150 q26 4 34 -18 q6 22 -4 34 q-12 10 -30 -4 Z`, a.pal.shade, 'opacity=".95"'),
      bodyBase: t.body,
      bodyMarkings: t.belly,
      legs:
        sneaker(74, 176, -1) +
        sneaker(126, 176, 1) +
        sneaker(100, 172, 1) +
        `<rect x="92" y="160" width="16" height="16" rx="7" fill="${a.pal.shade}"/>` +
        `<rect x="64" y="160" width="14" height="14" rx="6" fill="${a.pal.shade}"/>` +
        `<rect x="122" y="160" width="14" height="14" rx="6" fill="${a.pal.shade}"/>`,
      bodyShading: t.shading,
      headBase:
        headMass(a, { rx: r, ry: r * 0.86 }) +
        pth(`M${n(100 - r)} ${n(cy - r * 0.72)} q${n(r * 0.7)} ${n(-r * 0.5)} ${n(r * 1.5)} ${n(-r * 0.06)} l0 ${n(r * 0.4)} Z`, a.pal.shade) +
        pth(`M${n(100 + r)} ${n(cy - r * 0.72)} q${n(-r * 0.7)} ${n(-r * 0.5)} ${n(-r * 1.5)} ${n(-r * 0.06)} l0 ${n(r * 0.4)} Z`, a.pal.shade),
      ears:
        stroke(`M${n(100 - r * 0.9)} ${n(cy + r * 0.2)} h${n(-r * 0.1)} M${n(100 - r * 0.86)} ${n(cy + r * 0.4)} h${n(-r * 0.12)} M${n(100 - r * 0.82)} ${n(cy + r * 0.6)} h${n(-r * 0.1)}`, a.pal.shade, 2.6, 'opacity=".8"'),
      muzzle:
        ell(100, cy + r * 0.36, r * 0.52, r * 0.34, a.pal.belly) +
        toothyGrin(100, cy + r * 0.38, r * 0.5, r * 0.2, a.pal.ink, '#FFFFFF'),
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.18, a.pal.ink, {
        iris: '#173A4A',
        lid: true,
      }) +
        stroke(`M${n(a.rig.eyes[0] - r * 0.24)} ${n(a.rig.eyes[1] - r * 0.4)} q${n(r * 0.24)} ${n(-r * 0.16)} ${n(r * 0.48)} 0`, a.pal.ink, 2.4) +
        stroke(`M${n(a.rig.eyes[2] - r * 0.24)} ${n(a.rig.eyes[1] - r * 0.4)} q${n(r * 0.24)} ${n(-r * 0.16)} ${n(r * 0.48)} 0`, a.pal.ink, 2.4),
      mouth: '',
      armFront: pawArms(a, { w: 8, fill: a.pal.shade, paw: a.pal.base }),
    };
  },
};

/* ---------------------------------------------------------- ballerina-mocha */

const ballerinaMocha: SpeciesDef = {
  slug: 'ballerina-mocha',
  name: 'Ballerina Mocha',
  family: 'starter',
  rarity: 'blue',
  blurb: 'A cappuccino with a heart in her foam and a tutu on her saucer.',
  power: 'Steam Spin — cleanup chores finish 5% faster',
  bodyClass: 'biped',
  defaultHouse: 'house_default',
  palette: P({
    base: '#FFF6EC',
    shade: '#E6D6C6',
    light: '#FFFFFF',
    belly: '#8B5E3C',
    accent: '#FF9EC4',
    accent2: '#FFD166',
    ink: '#3A2A20',
    nose: '#8B5E3C',
    cheek: '#FFB3CB',
    inner: '#FFD9E6',
  }),
  base: mkRig('ballerina-mocha', 'biped', 96, 42, 132, 54, 62, {
    eyeSpread: 14,
    eyeDy: 2,
    bodyW: 74,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const cupTop = cy - r * 0.5;
    const cupBot = cy + r * 0.72;
    const steam = (x: number, delay: string): string =>
      `<path class="kc-steam" style="animation-delay:${delay}" d="M${n(x)} ${n(cupTop - 12)} q-7 -9 0 -17 q7 -8 0 -16" fill="none" stroke="#FFFFFF" stroke-width="3.4" stroke-linecap="round" opacity=".75"/>`;
    return {
      tailBack: '',
      bodyBase:
        // tutu
        pth(
          `M100 128 q-46 -6 -50 8 q14 14 50 14 q36 0 50 -14 q-6 -14 -50 -8 Z`,
          a.pal.accent,
          'opacity=".95"'
        ) +
        pth(`M100 130 q-38 -2 -42 8 q12 10 42 10 q30 0 42 -10 q-6 -10 -42 -8 Z`, '#FFC9DE') +
        pth(`M50 140 q4 10 12 12 M70 144 q3 8 9 10 M130 144 q-3 8 -9 10 M150 140 q-4 10 -12 12`, '#FFFFFF', 'opacity=".0"') +
        torso(a, { rx: 26, ry: 22, dy: 2, belly: false, fill: a.pal.base }).body +
        // legs
        stroke(`M86 148 v22`, '#FFE3D2', 6) +
        stroke(`M114 148 v22`, '#FFE3D2', 6) +
        ell(84, 172, 10, 5, a.pal.accent) +
        ell(116, 172, 10, 5, a.pal.accent) +
        stroke(`M84 168 q-6 2 -8 6 M116 168 q6 2 8 6`, a.pal.accent, 2),
      bodyMarkings: '',
      legs: '',
      bodyShading: '',
      headBase:
        // saucer
        ell(100, cupBot + 12, 46, 7, a.pal.shade) +
        ell(100, cupBot + 10, 44, 6, '#FFFFFF') +
        // cup body
        pth(
          `M${n(100 - r * 0.82)} ${n(cupTop)} L${n(100 - r * 0.52)} ${n(cupBot)} Q100 ${n(cupBot + 12)} ${n(100 + r * 0.52)} ${n(cupBot)} L${n(100 + r * 0.82)} ${n(cupTop)} Z`,
          a.pal.base
        ) +
        // handle
        `<path d="M${n(100 + r * 0.8)} ${n(cupTop + 10)} q26 6 20 26 q-4 14 -22 10" fill="none" stroke="${a.pal.base}" stroke-width="9" stroke-linecap="round"/>` +
        `<path d="M${n(100 + r * 0.8)} ${n(cupTop + 10)} q18 6 14 22" fill="none" stroke="${a.pal.shade}" stroke-width="3" stroke-linecap="round" opacity=".5"/>` +
        // coffee surface
        ell(100, cupTop + 2, r * 0.8, r * 0.19, a.pal.shade) +
        ell(100, cupTop + 1, r * 0.72, r * 0.15, '#8B5E3C') +
        // foam art heart
        pth(
          `M100 ${n(cupTop + 8)} c-6 -7 -14 0 -8 6 c2 2 5 5 8 8 c3 -3 6 -6 8 -8 c6 -6 -2 -13 -8 -6 Z`,
          '#FFF3E0'
        ) +
        steam(88, '0s') +
        steam(112, '-1.1s'),
      ears: '',
      muzzle:
        // printed label on the cup + face
        `<path d="M${n(100 - r * 0.4)} ${n(cy + r * 0.5)} q${n(r * 0.4)} ${n(r * 0.1)} ${n(r * 0.8)} 0" fill="none" stroke="${a.pal.shade}" stroke-width="2" opacity=".6"/>`,
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.166, a.pal.ink, {
        iris: '#8B5E3C',
        sparkle: a.elite,
      }),
      mouth: smile(100, cy + r * 0.38, r * 0.22, a.pal.ink, 2) + blush(100 - r * 0.62, 100 + r * 0.62, cy + r * 0.24, r * 0.11, a.pal.cheek),
      armFront:
        stroke(`M${n(100 - r * 0.78)} ${n(cy + r * 0.3)} q-22 4 -26 -16`, '#FFE3D2', 6) +
        stroke(`M${n(100 + r * 0.78)} ${n(cy + r * 0.3)} q22 4 26 -16`, '#FFE3D2', 6) +
        circ(100 - r * 0.78 - 26, cy + r * 0.3 - 16, 5, a.pal.base) +
        circ(100 + r * 0.78 + 26, cy + r * 0.3 - 16, 5, a.pal.base),
    };
  },
};

/* ------------------------------------------------------------ bananzi-chimp */

const bananziChimp: SpeciesDef = {
  slug: 'bananzi-chimp',
  name: 'Bananzi Chimp',
  family: 'starter',
  rarity: 'blue',
  blurb: 'Half banana, half monkey, all cheek. Peel responsibly.',
  power: 'Peel Out — +4% EP on snack-related chores',
  bodyClass: 'blob',
  defaultHouse: 'house_treehouse',
  palette: P({
    base: '#FFD84D',
    shade: '#E0B32E',
    light: '#FFEE9A',
    belly: '#F5D9A8',
    accent: '#8A5A2B',
    accent2: '#5C3A1A',
    ink: '#33230F',
    nose: '#5C3A1A',
    cheek: '#FF9E7A',
    inner: '#FFF0B8',
  }),
  base: mkRig('bananzi-chimp', 'blob', 90, 40, 132, 68, 82, {
    eyeSpread: 14,
    eyeDy: 2,
    bodyW: 96,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const peel = (dir: 1 | -1): string =>
      pth(
        `M${n(100 + dir * 18)} ${n(cy - r * 0.5)} q${n(dir * 34)} -8 ${n(dir * 40)} 18 q${n(dir * 4)} 22 ${n(dir * -10)} 30 q${n(dir * 8)} -18 ${n(dir * -2)} -30 q${n(dir * -6)} -14 ${n(dir * -28)} -8 Z`,
        a.pal.light
      );
    return {
      tailBack: '',
      bodyBase:
        pth(
          `M${n(100 - 30)} ${n(cy + 6)} Q${n(100 - 36)} 152 ${n(100 - 14)} 168 Q100 176 ${n(100 + 14)} 168 Q${n(100 + 36)} 152 ${n(100 + 30)} ${n(cy + 6)} Z`,
          a.pal.base
        ) +
        pth(
          `M${n(100 - 30)} ${n(cy + 6)} q6 60 30 76 q24 -16 30 -76 Z`,
          a.pal.light,
          'opacity=".45"'
        ),
      bodyMarkings:
        pth(`M${n(100 - 18)} ${n(cy + 12)} q-4 30 2 44 M${n(100 + 18)} ${n(cy + 12)} q4 30 -2 44`, a.pal.shade, 'opacity=".5"'),
      legs:
        stroke(`M86 160 q-8 8 -8 16`, a.pal.accent, 8) +
        stroke(`M114 160 q8 8 8 16`, a.pal.accent, 8) +
        ell(76, 176, 12, 6, a.pal.accent2) +
        ell(124, 176, 12, 6, a.pal.accent2),
      bodyShading: '',
      headBase:
        // chimp head sits inside the banana
        ell(100, cy + r * 0.12, r * 0.74, r * 0.72, a.pal.accent) +
        circ(100 - r * 0.74, cy + r * 0.05, r * 0.3, a.pal.accent2) +
        circ(100 + r * 0.74, cy + r * 0.05, r * 0.3, a.pal.accent2) +
        circ(100 - r * 0.74, cy + r * 0.05, r * 0.17, a.pal.belly) +
        circ(100 + r * 0.74, cy + r * 0.05, r * 0.17, a.pal.belly) +
        peel(-1) +
        peel(1) +
        // banana tip
        pth(`M100 ${n(cy - r * 0.86)} q-6 -14 2 -18 q8 4 4 18 Z`, a.pal.accent2),
      ears: '',
      muzzle:
        ell(100, cy + r * 0.32, r * 0.5, r * 0.4, a.pal.belly) +
        ell(100, cy + r * 0.3, r * 0.16, r * 0.12, a.pal.accent2) +
        ell(100 - r * 0.09, cy + r * 0.26, r * 0.045, r * 0.035, '#3A2A18') +
        ell(100 + r * 0.09, cy + r * 0.26, r * 0.045, r * 0.035, '#3A2A18') +
        toothyGrin(100, cy + r * 0.52, r * 0.44, r * 0.16, a.pal.accent2, '#FFFDF3'),
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.17, a.pal.ink, {
        iris: '#6B4423',
        sparkle: a.elite,
      }) +
        stroke(`M${n(100 - r * 0.46)} ${n(cy - r * 0.14)} q${n(r * 0.14)} ${n(-r * 0.14)} ${n(r * 0.28)} 0`, a.pal.accent2, 3) +
        stroke(`M${n(100 + r * 0.18)} ${n(cy - r * 0.14)} q${n(r * 0.14)} ${n(-r * 0.14)} ${n(r * 0.28)} 0`, a.pal.accent2, 3),
      mouth: '',
      armFront:
        stroke(`M${n(100 - r * 0.68)} ${n(cy + r * 0.8)} q-20 12 -18 30`, a.pal.accent, 7) +
        stroke(`M${n(100 + r * 0.68)} ${n(cy + r * 0.8)} q20 12 18 30`, a.pal.accent, 7) +
        circ(100 - r * 0.68 - 20, cy + r * 0.8 + 30, 5.6, a.pal.accent2) +
        circ(100 + r * 0.68 + 20, cy + r * 0.8 + 30, 5.6, a.pal.accent2),
    };
  },
};

/* ---------------------------------------------------------------- ugly-pug */

const uglyPug: SpeciesDef = {
  slug: 'ugly-pug',
  name: 'Ugly Pug',
  family: 'starter',
  rarity: 'white',
  blurb: 'So ugly it wrapped back around to adorable. The teeth are real.',
  power: 'Derp Shield — a missed checklist step costs half points',
  bodyClass: 'blob',
  defaultHouse: 'house_default',
  palette: P({
    base: '#D9B08C',
    shade: '#B98C67',
    light: '#EFD3B4',
    belly: '#F3E2CE',
    accent: '#6B4A32',
    accent2: '#8C6544',
    ink: '#2E2118',
    nose: '#2A1D16',
    cheek: '#E8917A',
    inner: '#C79A76',
  }),
  base: mkRig('ugly-pug', 'blob', 98, 44, 132, 70, 84, {
    ears: earsAt(40, 92, 14),
    eyeSpread: 18,
    eyeDy: -2,
    bodyW: 94,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 36, ry: 26, dy: 4 });
    const wrinkle = (y: number, w: number): string =>
      stroke(`M${n(100 - w)} ${n(y)} q${n(w)} ${n(-7)} ${n(w * 2)} 0`, a.pal.shade, 2.6, 'opacity=".7"');
    return {
      tailBack: stroke(`M128 156 q14 -8 8 -18`, a.pal.shade, 7),
      bodyBase: t.body,
      bodyMarkings: t.belly,
      legs: feetPair(a, { w: 13, spread: 22, top: 166 }),
      bodyShading: t.shading,
      headBase: headMass(a, { ry: r * 0.9 }),
      ears:
        ell(100 - r * 0.92, cy + r * 0.14, r * 0.24, r * 0.42, a.pal.accent2, `transform="rotate(16 ${n(100 - r * 0.92)} ${n(cy + r * 0.14)})"`) +
        ell(100 + r * 0.92, cy + r * 0.14, r * 0.24, r * 0.42, a.pal.accent2, `transform="rotate(-16 ${n(100 + r * 0.92)} ${n(cy + r * 0.14)})"`),
      muzzle:
        wrinkle(cy - r * 0.52, r * 0.34) +
        wrinkle(cy - r * 0.38, r * 0.42) +
        wrinkle(cy - r * 0.24, r * 0.46) +
        ell(100, cy + r * 0.36, r * 0.56, r * 0.3, a.pal.belly) +
        ell(100, cy + r * 0.16, r * 0.19, r * 0.12, a.pal.nose) +
        stroke(`M100 ${n(cy + r * 0.26)} v${n(r * 0.1)}`, a.pal.nose, 3) +
        toothyGrin(100, cy + r * 0.5, r * 0.56, r * 0.2, a.pal.ink, '#FFFDF3') +
        pth(`M${n(100 - r * 0.16)} ${n(cy + r * 0.56)} q${n(r * 0.16)} ${n(r * 0.26)} ${n(r * 0.32)} 0 Z`, '#FF7B96'),
      eyes: googlyEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.23, a.pal.ink),
      mouth: '',
      armFront: pawArms(a, { w: 8 }),
    };
  },
};

/* -------------------------------------------------------------------- t-rex */

const trex: SpeciesDef = {
  slug: 't-rex',
  name: 'T-Rex',
  family: 'starter',
  rarity: 'blue',
  blurb: 'Enormous head, tiny arms, gigantic opinions about deep-cleaning.',
  power: 'Stomp — +10% EP on deep-clean chores',
  bodyClass: 'biped',
  defaultHouse: 'house_castle',
  palette: P({
    base: '#5FB36A',
    shade: '#3F8A4C',
    light: '#86D48F',
    belly: '#D8EFA8',
    accent: '#2E6B39',
    accent2: '#FFD166',
    ink: '#14210F',
    nose: '#2E6B39',
    cheek: '#FF9E7A',
    inner: '#B7E39C',
  }),
  base: mkRig('t-rex', 'biped', 74, 32, 104, 54, 62, {
    eyeSpread: 13,
    eyeDy: -2,
    bodyW: 88,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 33, ry: 38, dy: 4 });
    // crest grows across stages: teen nubs -> adult row -> elite crown of spikes
    const spikes = (n2: number, size: number, color: string): string =>
      Array.from({ length: n2 }, (_, i) => {
        const x = 100 + (i - (n2 - 1) / 2) * (r * 0.34);
        const y = cy - r * 0.86 - Math.abs(i - (n2 - 1) / 2) * 1.5;
        return pth(`M${n(x - size * 0.5)} ${n(y + size * 0.4)} L${n(x)} ${n(y - size)} L${n(x + size * 0.5)} ${n(y + size * 0.4)} Z`, color);
      }).join('');
    const backSpikes = (len: number, size: number): string =>
      Array.from({ length: len }, (_, i) => {
        const y = 112 + i * 13;
        const s = size * (1 - i * 0.1);
        return pth(`M100 ${n(y)} l${n(-s * 0.9)} ${n(-s * 0.1)} l${n(s * 0.9)} ${n(s * 0.6)} l${n(s * 0.9)} ${n(-s * 0.6)} l${n(-s * 0.9)} ${n(s * 0.1)} Z`, a.pal.accent);
      }).join('');
    return {
      tailBack:
        pth(
          `M124 152 q34 6 40 -22 q10 26 -6 42 q-16 12 -36 2 Z`,
          a.pal.shade,
          'opacity=".95"'
        ) +
        pth(`M126 156 q30 4 34 -16 q6 20 -6 30 q-14 8 -30 0 Z`, a.pal.base),
      bodyBase: t.body + backSpikes(a.detail >= 2 ? 3 : 0, 9),
      bodyMarkings: t.belly,
      legs:
        `<rect x="72" y="148" width="20" height="28" rx="9" fill="${a.pal.shade}"/>` +
        `<rect x="108" y="148" width="20" height="28" rx="9" fill="${a.pal.shade}"/>` +
        pth(`M66 176 q-2 -8 8 -8 h20 q8 0 8 8 q0 4 -6 4 h-24 q-6 0 -6 -4 Z`, a.pal.accent) +
        pth(`M106 176 q-2 -8 8 -8 h20 q8 0 8 8 q0 4 -6 4 h-24 q-6 0 -6 -4 Z`, a.pal.accent) +
        stroke(`M70 172 l-4 4 M78 172 l-2 5 M114 172 l-4 4 M122 172 l-2 5`, a.pal.ink, 1.6, 'opacity=".6"'),
      bodyShading: t.shading,
      headBase:
        headMass(a, { rx: r * 1.02, ry: r * 0.94 }) +
        pth(`M${n(100 - r * 0.9)} ${n(cy + r * 0.5)} q${n(r * 0.9)} ${n(r * 0.34)} ${n(r * 1.8)} 0`, a.pal.light, 'opacity=".3"'),
      ears: '',
      muzzle:
        ell(100, cy + r * 0.48, r * 0.66, r * 0.36, a.pal.belly) +
        stroke(`M${n(100 - r * 0.4)} ${n(cy + r * 0.3)} q${n(r * 0.4)} ${n(r * 0.2)} ${n(r * 0.8)} 0`, a.pal.ink, 2.4) +
        fangs(100 - r * 0.42, 100 + r * 0.24, cy + r * 0.45, r * 0.2) +
        ell(100 - r * 0.1, cy + r * 0.28, r * 0.05, r * 0.04, a.pal.ink) +
        ell(100 + r * 0.1, cy + r * 0.28, r * 0.05, r * 0.04, a.pal.ink),
      eyes:
        cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.19, a.pal.ink, {
          iris: '#C9D94A',
          lid: true,
          sparkle: a.elite,
        }) +
        stroke(`M${n(a.rig.eyes[0] - r * 0.26)} ${n(a.rig.eyes[1] - r * 0.46)} q${n(r * 0.26)} ${n(-r * 0.2)} ${n(r * 0.52)} ${n(r * 0.04)}`, a.pal.ink, 3) +
        stroke(`M${n(a.rig.eyes[2] - r * 0.26)} ${n(a.rig.eyes[1] - r * 0.42)} q${n(r * 0.26)} ${n(-r * 0.2)} ${n(r * 0.52)} ${n(0)}`, a.pal.ink, 3),
      mouth: '',
      armFront:
        stroke(`M${n(100 - r * 0.86)} ${n(cy + r * 1.4)} q-10 6 -8 14`, a.pal.shade, 7) +
        stroke(`M${n(100 + r * 0.86)} ${n(cy + r * 1.4)} q10 6 8 14`, a.pal.shade, 7) +
        circ(100 - r * 0.86 - 8, cy + r * 1.4 + 14, 4.4, a.pal.accent) +
        circ(100 + r * 0.86 + 8, cy + r * 1.4 + 14, 4.4, a.pal.accent) +
        (a.detail >= 1 ? spikes(a.detail >= 2 ? 3 : 2, a.elite ? 13 : 9, a.elite ? a.pal.accent2 : a.pal.accent) : ''),
    };
  },
};

export const STARTERS: SpeciesDef[] = [
  capybara,
  axolotl,
  frog,
  cat,
  corgi,
  penguin,
  bunny,
  sneakerShark,
  ballerinaMocha,
  bananziChimp,
  uglyPug,
  trex,
];
