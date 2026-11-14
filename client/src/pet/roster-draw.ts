/* ==========================================================================
   roster-draw.ts — card-draw pool + the dragon family.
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
  type Palette,
} from './art';
import { torso, feetPair, pawArms, headMass, rigEars, quadBody } from './builders';
import { P, mkRig, earsAt } from './roster-kit';
import type { SpeciesDef, ArtCtx } from './species-types';
import { WAVE2 } from './roster-wave2';

const n = (v: number): string => String(Math.round(v * 100) / 100);

/* -------------------------------------------------------------------- sloth */

const sloth: SpeciesDef = {
  slug: 'sloth',
  name: 'Sloth',
  family: 'draw',
  rarity: 'blue',
  blurb: 'Will get to the chores. Eventually. Probably.',
  power: 'Slow & Steady — freezes the streak for 2 days a month',
  bodyClass: 'biped',
  defaultHouse: 'house_treehouse',
  palette: P({
    base: '#A08A72',
    shade: '#7E6A55',
    light: '#C4B098',
    belly: '#D9CBB8',
    accent: '#5E4C3B',
    accent2: '#8FBF6A',
    ink: '#2C2119',
    nose: '#3E2F24',
    cheek: '#C98A72',
    inner: '#BFA98F',
  }),
  base: mkRig('sloth', 'biped', 96, 38, 120, 60, 72, {
    eyeSpread: 13,
    eyeDy: 4,
    handY: 158,
    handSpread: 46,
    bodyW: 82,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 32, ry: 30, dy: 2 });
    const tuft = (x: number, y: number, s: number): string =>
      pth(`M${n(x)} ${n(y)} q${n(-s)} ${n(-s * 0.6)} ${n(-s * 0.2)} ${n(-s * 1.3)} q${n(s * 0.7)} ${n(s * 0.4)} ${n(s * 0.2)} ${n(s * 1.3)} Z`, a.pal.light);
    return {
      tailBack: '',
      bodyBase: t.body,
      bodyMarkings: t.belly,
      legs: feetPair(a, { w: 11, spread: 20, top: 164 }),
      bodyShading: t.shading,
      headBase: headMass(a, { ry: r * 0.94 }) + tuft(100 - r * 0.3, cy - r * 0.9, 10) + tuft(100 + r * 0.2, cy - r * 0.92, 9),
      ears: rigEars(a, 'round'),
      muzzle:
        ell(100, cy + r * 0.46, r * 0.42, r * 0.3, a.pal.belly) +
        ell(100, cy + r * 0.24, r * 0.13, r * 0.09, a.pal.nose) +
        smile(100, cy + r * 0.52, r * 0.24, a.pal.ink, 2.2),
      eyes: sleepyEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.18, a.pal.ink),
      mouth: blush(100 - r * 0.66, 100 + r * 0.66, cy + r * 0.28, r * 0.11, a.pal.cheek),
      armFront:
        stroke(`M${n(a.rig.handL[0] + 4)} ${n(a.rig.handL[1] + 6)} l0 10`, a.pal.ink, 2.4) +
        stroke(`M${n(a.rig.handL[0] + 9)} ${n(a.rig.handL[1] + 6)} l0 10`, a.pal.ink, 2.4) +
        stroke(`M${n(a.rig.handR[0] - 4)} ${n(a.rig.handR[1] + 6)} l0 10`, a.pal.ink, 2.4) +
        stroke(`M${n(a.rig.handR[0] - 9)} ${n(a.rig.handR[1] + 6)} l0 10`, a.pal.ink, 2.4) +
        pawArms(a, { w: 11, reach: 16 }),
    };
  },
};

/* ------------------------------------------------------------------ hamster */

const hamster: SpeciesDef = {
  slug: 'hamster',
  name: 'Hamster',
  family: 'draw',
  rarity: 'blue',
  blurb: 'Cheeks full of treasure. Legally a hoarder.',
  power: 'Hoarder — +2% SC interest every week',
  bodyClass: 'blob',
  defaultHouse: 'house_default',
  palette: P({
    base: '#E7B36A',
    shade: '#C48F46',
    light: '#FFD79A',
    belly: '#FFF3DF',
    accent: '#8E5C25',
    accent2: '#FFC93C',
    ink: '#33241A',
    nose: '#E8999E',
    cheek: '#FF9EB0',
    inner: '#FFC9A8',
  }),
  base: mkRig('hamster', 'blob', 100, 38, 132, 72, 80, {
    ears: earsAt(30, 70, 10),
    eyeSpread: 14,
    eyeDy: 0,
    bodyW: 94,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 36, ry: 26, dy: 4 });
    return {
      tailBack: circ(120, 158, 5, a.pal.shade),
      bodyBase: t.body,
      bodyMarkings: t.belly,
      legs: feetPair(a, { w: 10, spread: 20, top: 166 }),
      bodyShading: t.shading,
      headBase:
        headMass(a, { rx: r * 1.06, ry: r * 0.9 }) +
        ell(100 - r * 0.82, cy + r * 0.28, r * 0.34, r * 0.3, a.pal.belly) +
        ell(100 + r * 0.82, cy + r * 0.28, r * 0.34, r * 0.3, a.pal.belly),
      ears: rigEars(a, 'round'),
      muzzle:
        ell(100, cy + r * 0.44, r * 0.3, r * 0.22, a.pal.light) +
        ell(100, cy + r * 0.3, r * 0.09, r * 0.07, a.pal.nose) +
        `<rect x="${n(100 - r * 0.08)}" y="${n(cy + r * 0.5)}" width="${n(r * 0.07)}" height="${n(r * 0.12)}" rx="2" fill="#FFFFFF" stroke="${a.pal.ink}" stroke-width="1.1"/>` +
        `<rect x="${n(100 + r * 0.01)}" y="${n(cy + r * 0.5)}" width="${n(r * 0.07)}" height="${n(r * 0.12)}" rx="2" fill="#FFFFFF" stroke="${a.pal.ink}" stroke-width="1.1"/>`,
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.17, a.pal.ink, {
        iris: '#6B4423',
        sparkle: a.elite,
      }),
      mouth: blush(100 - r * 0.74, 100 + r * 0.74, cy + r * 0.34, r * 0.14, a.pal.cheek),
      armFront:
        pawArms(a, { w: 7 }) +
        ell(a.rig.handR[0], a.rig.handR[1] - 4, 5, 3.4, a.pal.accent2) +
        stroke(`M${n(a.rig.handR[0] - 3)} ${n(a.rig.handR[1] - 6)} q3 -4 6 0`, a.pal.accent, 1.4),
    };
  },
};

/* ----------------------------------------------------------------- starfish */

const starfish: SpeciesDef = {
  slug: 'starfish',
  name: 'Starfish',
  family: 'draw',
  rarity: 'blue',
  blurb: 'Five arms, one braincell, endless good vibes.',
  power: 'Star Power — a perfect checklist earns +1 SC',
  bodyClass: 'blob',
  defaultHouse: 'house_default',
  palette: P({
    base: '#FF8A5C',
    shade: '#E0663A',
    light: '#FFB38C',
    belly: '#FFD9C2',
    accent: '#C24A24',
    accent2: '#FFD166',
    ink: '#3A1E14',
    nose: '#C24A24',
    cheek: '#FF7B96',
    inner: '#FFC2A8',
  }),
  base: mkRig('starfish', 'blob', 122, 26, 140, 54, 60, {
    eyeSpread: 11,
    eyeDy: 2,
    bodyW: 96,
  }),
  build: (a: ArtCtx) => {
    const cx = 100;
    const cy = 132;
    const R = 46;
    const arms = [-90, -18, 54, 126, 198].map((deg) => {
      const rad = (deg * Math.PI) / 180;
      return [cx + Math.cos(rad) * R, cy + Math.sin(rad) * R] as const;
    });
    const star =
      `<g>` +
      arms
        .map(
          ([x, y]) =>
            stroke(`M${n(cx)} ${n(cy)} L${n(x)} ${n(y)}`, a.pal.base, 24, 'stroke-linecap="round"') +
            circ(x, y, 12, a.pal.base)
        )
        .join('') +
      circ(cx, cy, 24, a.pal.base) +
      arms
        .map(([x, y]) => circ(cx + (x - cx) * 0.62, cy + (y - cy) * 0.62, 3.2, a.pal.light))
        .join('') +
      `</g>`;
    const eyeY = a.rig.eyes[1];
    return {
      tailBack: '',
      bodyBase: star,
      bodyMarkings: circ(cx, cy + 4, 13, a.pal.belly, 'opacity=".85"'),
      legs: '',
      bodyShading: underShade(cx, cy, 24, 24, a.pal.shade, 0.4),
      headBase: '',
      ears: '',
      muzzle: '',
      eyes: dotEyes(a.rig.eyes[0], a.rig.eyes[2], eyeY, a.rig.head.r * 0.19, a.pal.ink),
      mouth: smile(cx, eyeY + 15, 12, a.pal.ink, 2.2) + blush(cx - 18, cx + 18, eyeY + 10, 5, a.pal.cheek),
      armFront: '',
    };
  },
};

/* -------------------------------------------------------------------- snail */

const snail: SpeciesDef = {
  slug: 'snail',
  name: 'Snail',
  family: 'draw',
  rarity: 'blue',
  blurb: 'Carries home on their back. Never late, just slow.',
  power: 'Shell-ter — store purchases are 5% cheaper on Mondays',
  bodyClass: 'blob',
  defaultHouse: 'house_treehouse',
  palette: P({
    base: '#B7D98A',
    shade: '#8FB566',
    light: '#D6EEB4',
    belly: '#F2F7DC',
    accent: '#C98A4B',
    accent2: '#8A5A2B',
    ink: '#28331A',
    nose: '#4A5A2E',
    cheek: '#E8A0A0',
    inner: '#E8D3B0',
  }),
  base: mkRig('snail', 'blob', 104, 30, 148, 46, 58, {
    eyeSpread: 16,
    eyeDy: -18,
    bodyW: 96,
  }),
  build: (a: ArtCtx) => {
    const cy = a.rig.head.cy;
    const shell = (sx: number, sy: number, sr: number): string =>
      circ(sx, sy, sr, a.pal.accent) +
      `<path d="M${n(sx)} ${n(sy)} m0 ${n(-sr * 0.72)} a${n(sr * 0.72)} ${n(sr * 0.72)} 0 1 1 ${n(-sr * 0.02)} ${n(sr * 1.44)} a${n(sr * 0.5)} ${n(sr * 0.5)} 0 1 0 ${n(sr * 0.02)} ${n(-sr)}" fill="none" stroke="${a.pal.accent2}" stroke-width="${n(sr * 0.13)}" stroke-linecap="round"/>` +
      circ(sx - sr * 0.34, sy - sr * 0.38, sr * 0.18, a.pal.light, 'opacity=".55"');
    const stalk = (x: number, dir: number): string =>
      stroke(`M${n(x)} ${n(cy + 20)} q${n(dir * 6)} -14 ${n(dir * 4)} -26`, a.pal.base, 6) +
      circ(x + dir * 4, cy - 6, 7, a.pal.light) +
      circ(x + dir * 4, cy - 6, 4, a.pal.ink) +
      circ(x + dir * 5, cy - 8, 1.4, '#FFFFFF');
    return {
      tailBack: '',
      bodyBase:
        pth(
          `M56 176 q-8 -14 10 -18 q22 -6 44 0 q22 4 30 12 q6 6 -4 6 Z`,
          a.pal.base
        ) +
        shell(112, 132, 36),
      bodyMarkings: ell(92, 172, 26, 4, a.pal.light, 'opacity=".6"'),
      legs: '',
      bodyShading: '',
      headBase: '',
      ears: '',
      muzzle: '',
      eyes: stalk(84, -1) + stalk(104, -1),
      mouth: smile(94, cy + 32, 14, a.pal.ink, 2.2) + blush(78, 112, cy + 26, 4.4, a.pal.cheek),
      armFront: '',
    };
  },
};

/* -------------------------------------------------------------------- snake */

const snake: SpeciesDef = {
  slug: 'snake',
  name: 'Snake',
  family: 'draw',
  rarity: 'blue',
  blurb: 'Sssssssuper organized. Coils the cables for fun.',
  power: 'Shed — a send-back note clears itself once a week',
  bodyClass: 'blob',
  defaultHouse: 'house_default',
  palette: P({
    base: '#7FBF6A',
    shade: '#5C9A4B',
    light: '#A8DC92',
    belly: '#EAF5C8',
    accent: '#3F7233',
    accent2: '#FFD166',
    ink: '#1C2E14',
    nose: '#3F7233',
    cheek: '#FF9E7A',
    inner: '#CFE8A8',
  }),
  base: mkRig('snake', 'blob', 100, 30, 140, 48, 62, {
    eyeSpread: 12,
    eyeDy: -2,
    bodyW: 84,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    return {
      tailBack: '',
      bodyBase:
        stroke(`M100 176 q-42 -4 -42 -26 q0 -22 42 -22 q40 0 40 -20 q0 -18 -38 -18`, a.pal.base, 22, 'stroke-linecap="round"') +
        stroke(`M100 176 q-42 -4 -42 -26 q0 -22 42 -22 q40 0 40 -20 q0 -18 -38 -18`, a.pal.shade, 8, 'stroke-linecap="round" opacity=".25"'),
      bodyMarkings:
        stroke(`M84 166 q-10 -2 -10 -12 M76 142 q-8 -2 -8 -10`, a.pal.accent, 2.6, 'opacity=".4"') +
        stroke(`M108 158 q10 -2 10 -12`, a.pal.accent, 2.4, 'opacity=".35"'),
      legs: '',
      bodyShading: '',
      headBase:
        ell(100, cy + 2, r * 1.16, r * 0.92, a.pal.base) +
        ell(100, cy + r * 0.3, r * 0.92, r * 0.55, a.pal.belly, 'opacity=".9"'),
      ears: '',
      muzzle:
        pth(`M${n(100 - r * 0.12)} ${n(cy + r * 0.4)} l${n(r * 0.06)} ${n(r * 0.3)} h${n(-r * 0.12)} Z`, a.pal.ink) +
        stroke(`M${n(100 - r * 0.16)} ${n(cy + r * 0.62)} q${n(r * 0.16)} ${n(r * 0.1)} ${n(r * 0.32)} 0`, a.pal.ink, 2) +
        `<path class="kc-tongue" d="M100 ${n(cy + r * 0.62)} v8 m0 -2 l-5 5 m5 -5 l5 5" stroke="${a.pal.accent2}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`,
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.2, a.pal.ink, {
        iris: '#C9D94A',
        lid: true,
      }),
      mouth: blush(100 - r * 0.8, 100 + r * 0.8, cy + r * 0.24, r * 0.12, a.pal.cheek),
      armFront: '',
    };
  },
};

/* ----------------------------------------------------------------- blobfish */

const blobfish: SpeciesDef = {
  slug: 'blobfish',
  name: 'Blobfish',
  family: 'draw',
  rarity: 'blue',
  blurb: 'Looks like a sad pudding. Is actually thriving.',
  power: 'Deep Sea — chores claimed on the last day of the month earn +15%',
  bodyClass: 'blob',
  defaultHouse: 'house_spaceship',
  palette: P({
    base: '#F0A8B4',
    shade: '#D4808F',
    light: '#FFCEDA',
    belly: '#FFE3E9',
    accent: '#B85F72',
    accent2: '#FF9EC4',
    ink: '#3A2028',
    nose: '#D4808F',
    cheek: '#FF7B96',
    inner: '#FFD0DA',
  }),
  base: mkRig('blobfish', 'blob', 92, 44, 138, 70, 92, {
    eyeSpread: 18,
    eyeDy: 0,
    bodyW: 104,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 48, ry: 34, dy: 4 });
    return {
      tailBack: '',
      bodyBase:
        t.body +
        pth(`M${n(100 - r * 0.9)} ${n(cy + r * 0.2)} q-18 6 -22 24 q14 4 20 -6 Z`, a.pal.shade) +
        pth(`M${n(100 + r * 0.9)} ${n(cy + r * 0.2)} q18 6 22 24 q-14 4 -20 -6 Z`, a.pal.shade),
      bodyMarkings:
        pth(`M${n(100 - r * 0.5)} ${n(cy + r * 0.9)} q${n(r * 0.5)} ${n(14)} ${n(r)} 0`, a.pal.accent, 'opacity=".25"') +
        ell(100, cy + r * 0.6, r * 0.6, r * 0.2, a.pal.belly, 'opacity=".7"'),
      legs: '',
      bodyShading: t.shading,
      headBase: headMass(a, { rx: r * 1.04, ry: r * 0.86 }),
      ears: '',
      muzzle:
        pth(
          `M${n(100 - r * 0.34)} ${n(cy + r * 0.18)} q${n(r * 0.34)} ${n(-r * 0.2)} ${n(r * 0.68)} 0 q${n(6)} ${n(r * 0.4)} ${n(-r * 0.34)} ${n(r * 0.42)} q${n(-r * 0.4)} 0 ${n(-r * 0.34)} ${n(-r * 0.42)} Z`,
          a.pal.nose
        ) +
        stroke(`M${n(100 - r * 0.26)} ${n(cy + r * 0.62)} q${n(r * 0.26)} ${n(-r * 0.14)} ${n(r * 0.52)} 0`, a.pal.ink, 2.4),
      eyes:
        `<g class="kc-eyes">` +
        ell(a.rig.eyes[0], a.rig.eyes[1], r * 0.2, r * 0.16, '#FFFFFF') +
        ell(a.rig.eyes[2], a.rig.eyes[3], r * 0.2, r * 0.16, '#FFFFFF') +
        circ(a.rig.eyes[0] - r * 0.03, a.rig.eyes[1] + r * 0.02, r * 0.08, a.pal.ink) +
        circ(a.rig.eyes[2] + r * 0.03, a.rig.eyes[3] + r * 0.02, r * 0.08, a.pal.ink) +
        stroke(`M${n(a.rig.eyes[0] - r * 0.24)} ${n(a.rig.eyes[1] - r * 0.24)} q${n(r * 0.24)} ${n(-r * 0.16)} ${n(r * 0.48)} 0`, a.pal.ink, 2) +
        stroke(`M${n(a.rig.eyes[2] - r * 0.24)} ${n(a.rig.eyes[3] - r * 0.26)} q${n(r * 0.24)} ${n(-r * 0.16)} ${n(r * 0.48)} 0`, a.pal.ink, 2) +
        `</g>`,
      mouth: '',
      armFront: '',
    };
  },
};

/* ------------------------------------------------------------- googly-ghost */

const googlyGhost: SpeciesDef = {
  slug: 'googly-ghost',
  name: 'Googly Ghost',
  family: 'draw',
  rarity: 'blue',
  blurb: 'Haunts the hallway. Mostly just wants a hug.',
  power: 'Boo-st — one send-back per month is retracted',
  bodyClass: 'blob',
  defaultHouse: 'house_castle',
  palette: P({
    base: '#F2EFFF',
    shade: '#D6CFEA',
    light: '#FFFFFF',
    belly: '#FFFFFF',
    accent: '#C9B8F2',
    accent2: '#B79BFF',
    ink: '#2A2338',
    nose: '#B79BFF',
    cheek: '#FFB3CB',
    inner: '#E8E0FA',
  }),
  base: mkRig('googly-ghost', 'blob', 96, 42, 128, 74, 88, {
    eyeSpread: 17,
    eyeDy: 0,
    bodyW: 96,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const hem = 172;
    const waves = 5;
    let d = `M${n(100 - r * 1.02)} ${n(cy + r * 0.7)} L${n(100 - r * 1.02)} ${n(hem - 8)}`;
    for (let i = 0; i < waves; i++) {
      const x0 = 100 - r * 1.02 + (i * (r * 2.04)) / waves;
      const x1 = x0 + (r * 2.04) / waves;
      d += ` q${n((x1 - x0) / 2)} ${n(12)} ${n(x1 - x0)} 0`;
    }
    d += ` L${n(100 + r * 1.02)} ${n(cy + r * 0.7)} Q100 ${n(cy - r * 1.34)} ${n(100 - r * 1.02)} ${n(cy + r * 0.7)} Z`;
    return {
      tailBack: '',
      bodyBase:
        pth(d, a.pal.base) +
        pth(`M${n(100 - r * 0.7)} ${n(cy + r * 0.4)} q${n(r * 0.7)} ${n(r * 1.1)} ${n(r * 1.4)} 0`, a.pal.shade, 'opacity=".45"'),
      bodyMarkings: ell(100, cy + r * 0.9, r * 0.5, r * 0.5, a.pal.light, 'opacity=".55"'),
      legs: '',
      bodyShading: '',
      headBase: '',
      ears: '',
      muzzle: '',
      eyes: googlyEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.24, a.pal.ink),
      mouth: openMouth(100, cy + r * 0.5, r * 0.2, r * 0.16, a.pal.ink, '#FF9EC4') + blush(100 - r * 0.68, 100 + r * 0.68, cy + r * 0.34, r * 0.11, a.pal.cheek),
      armFront:
        stroke(`M${n(100 - r * 0.92)} ${n(cy + r * 0.66)} q${n(-12)} ${n(2)} ${n(-14)} ${n(-8)}`, a.pal.base, 7, 'stroke-linecap="round"') +
        stroke(`M${n(100 + r * 0.92)} ${n(cy + r * 0.66)} q${n(12)} ${n(2)} ${n(14)} ${n(-8)}`, a.pal.base, 7, 'stroke-linecap="round"'),
    };
  },
};

/* ------------------------------------------------------------ slime-monster */

const slimeMonster: SpeciesDef = {
  slug: 'slime-monster',
  name: 'Slime Monster',
  family: 'draw',
  rarity: 'blue',
  blurb: 'Made of leftover goo and excellent intentions.',
  power: 'Absorb — a mild send-back is downgraded once a week',
  bodyClass: 'blob',
  defaultHouse: 'house_default',
  palette: P({
    base: '#7BE8B8',
    shade: '#4CC795',
    light: '#B8F7DA',
    belly: '#D9FFEE',
    accent: '#2FA87A',
    accent2: '#B8F7DA',
    ink: '#173D30',
    nose: '#2FA87A',
    cheek: '#FF9EC4',
    inner: '#D9FFEE',
  }),
  base: mkRig('slime-monster', 'blob', 92, 44, 126, 78, 96, {
    eyeSpread: 17,
    eyeDy: 0,
    bodyW: 100,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    return {
      tailBack: '',
      bodyBase:
        pth(
          `M100 ${n(cy - r * 1.1)} q${n(r * 1.05)} 0 ${n(r * 1.08)} ${n(r * 1.35)} q${n(2)} ${n(r * 0.5)} ${n(-16)} ${n(r * 0.45)} q${n(-10)} ${n(-2)} ${n(-14)} ${n(10)} q${n(-6)} ${n(-12)} ${n(-20)} ${n(-10)} q${n(-30)} ${n(-2)} ${n(-34)} ${n(-26)} q${n(-6)} ${n(-r * 1.2)} ${n(r * 0.86)} ${n(-r * 1.72)} Z`,
          a.pal.base,
          'opacity=".94"'
        ) +
        pth(`M${n(100 - r * 0.7)} ${n(cy + r * 1.4)} q${n(14)} ${n(16)} ${n(2)} ${n(22)} q${n(-12)} ${n(-4)} ${n(-16)} ${n(-14)} Z`, a.pal.base) +
        pth(`M${n(100 + r * 0.5)} ${n(cy + r * 1.5)} q${n(10)} ${n(12)} ${n(0)} ${n(18)} q${n(-10)} ${n(-4)} ${n(-12)} ${n(-12)} Z`, a.pal.base),
      bodyMarkings:
        circ(88, 140, 7, a.pal.light, 'opacity=".5"') +
        circ(114, 154, 4.5, a.pal.light, 'opacity=".45"') +
        circ(74, 122, 3.6, a.pal.light, 'opacity=".4"') +
        circ(120, 120, 3, a.pal.light, 'opacity=".4"'),
      legs: '',
      bodyShading: gloss(100, cy + r * 0.3, r * 1.0, r * 1.3, '#FFFFFF', 0.3),
      headBase: '',
      ears: '',
      muzzle:
        `<path d="M84 ${n(cy + r * 0.42)} q8 8 16 0 q8 8 16 0" fill="none" stroke="${a.pal.ink}" stroke-width="2.6" stroke-linecap="round"/>`,
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.21, a.pal.ink, {
        iris: '#2FA87A',
        sparkle: a.elite,
      }),
      mouth: blush(100 - r * 0.7, 100 + r * 0.7, cy + r * 0.28, r * 0.12, a.pal.cheek),
      armFront: '',
    };
  },
};

/* ------------------------------------------------------------ top-hat-legs */

const topHatLegs: SpeciesDef = {
  slug: 'top-hat-legs',
  name: 'Top Hat Legs',
  family: 'draw',
  rarity: 'blue',
  blurb: 'Just a hat. Just legs. Absolutely none of your business.',
  power: 'Tip Hat — first daily check-in grants +2 SC',
  bodyClass: 'biped',
  defaultHouse: 'house_gamer',
  palette: P({
    base: '#2E2A38',
    shade: '#1A1722',
    light: '#4A4458',
    belly: '#6C5CE7',
    accent: '#6C5CE7',
    accent2: '#FFC93C',
    ink: '#F7F1FF',
    nose: '#FFC93C',
    cheek: '#FF7BB0',
    inner: '#3A3448',
  }),
  base: mkRig('top-hat-legs', 'biped', 84, 40, 124, 52, 58, {
    eyeSpread: 15,
    eyeDy: 4,
    bodyW: 78,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const brimY = cy + r * 0.6;
    return {
      tailBack: '',
      bodyBase:
        // legs
        stroke(`M88 ${n(brimY + 6)} q-6 26 -2 40`, a.pal.light, 6) +
        stroke(`M112 ${n(brimY + 6)} q6 26 2 40`, a.pal.light, 6) +
        pth(`M72 172 q0 -8 12 -8 h12 q8 0 8 8 q0 6 -8 6 h-16 q-8 0 -8 -6 Z`, a.pal.accent2) +
        pth(`M96 172 q0 -8 12 -8 h12 q8 0 8 8 q0 6 -8 6 h-16 q-8 0 -8 -6 Z`, a.pal.accent2) +
        // crown
        `<rect x="${n(100 - r * 0.66)}" y="${n(cy - r * 0.9)}" width="${n(r * 1.32)}" height="${n(r * 1.5)}" rx="${n(r * 0.12)}" fill="${a.pal.base}"/>` +
        `<rect x="${n(100 - r * 0.66)}" y="${n(cy + r * 0.18)}" width="${n(r * 1.32)}" height="${n(r * 0.34)}" fill="${a.pal.accent}"/>` +
        // brim
        ell(100, brimY, r * 1.12, r * 0.22, a.pal.base) +
        ell(100, brimY - r * 0.03, r * 1.12, r * 0.16, a.pal.light) +
        `<rect x="${n(100 - r * 0.66)}" y="${n(cy - r * 0.9)}" width="${n(r * 0.18)}" height="${n(r * 1.5)}" fill="${a.pal.light}" opacity=".25"/>`,
      bodyMarkings: '',
      legs: '',
      bodyShading: '',
      headBase: '',
      ears: '',
      muzzle: '',
      eyes: dotEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.11, a.pal.ink, false),
      mouth:
        stroke(`M${n(100 - r * 0.2)} ${n(cy + r * 0.5)} q${n(r * 0.2)} ${n(r * 0.2)} ${n(r * 0.4)} 0`, a.pal.ink, 2.6) +
        stroke(`M${n(100 - r * 0.44)} ${n(cy - r * 0.36)} l${n(r * 0.18)} ${n(r * 0.1)}`, a.pal.ink, 2.2) +
        stroke(`M${n(100 + r * 0.26)} ${n(cy - r * 0.36)} l${n(r * 0.18)} ${n(-r * 0.1)}`, a.pal.ink, 2.2) +
        blush(100 - r * 0.46, 100 + r * 0.46, cy + r * 0.28, r * 0.09, a.pal.cheek),
      armFront:
        stroke(`M${n(100 - r * 0.66)} ${n(cy + r * 0.42)} q-12 4 -14 12`, a.pal.base, 5) +
        stroke(`M${n(100 + r * 0.66)} ${n(cy + r * 0.42)} q12 4 14 12`, a.pal.base, 5) +
        circ(100 - r * 0.66 - 14, cy + r * 0.42 + 12, 3.2, a.pal.ink) +
        circ(100 + r * 0.66 + 14, cy + r * 0.42 + 12, 3.2, a.pal.ink),
    };
  },
};

/* -------------------------------------------------------------- triceratops */

const triceratops: SpeciesDef = {
  slug: 'triceratops',
  name: 'Triceratops',
  family: 'draw',
  rarity: 'white',
  blurb: 'A tank with a frill. Blocks send-backs with their face.',
  power: 'Shield — absorbs one recheck penalty',
  bodyClass: 'quad',
  defaultHouse: 'house_castle',
  palette: P({
    base: '#8FB86A',
    shade: '#6B944B',
    light: '#B6D98E',
    belly: '#E2EFC4',
    accent: '#4E7233',
    accent2: '#FFD166',
    ink: '#1E2C14',
    nose: '#4E7233',
    cheek: '#FF9E7A',
    inner: '#C9E0A8',
  }),
  base: mkRig('triceratops', 'quad', 84, 34, 116, 64, 106, {
    eyeSpread: 14,
    eyeDy: 0,
    bodyW: 112,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const q = quadBody(a, { rx: 50, ry: 26, cy: 146, legW: 14 });
    const frill =
      `<path d="M${n(100 - r * 1.05)} ${n(cy - r * 0.1)} q${n(-6)} ${n(-r * 0.9)} ${n(r * 0.7)} ${n(-r * 1.05)} q${n(r * 0.36)} ${n(-r * 0.3)} ${n(r * 0.7)} 0 q${n(r * 0.7)} ${n(r * 0.14)} ${n(r * 0.62)} ${n(r * 1.05)} Z" fill="${a.pal.accent}"/>` +
      Array.from({ length: 5 }, (_, i) => {
        const t = (i + 0.5) / 5;
        const x = 100 - r * 0.9 + t * r * 1.8;
        const y = cy - r * 0.72 - Math.sin(t * Math.PI) * r * 0.28;
        return circ(x, y, r * 0.14, a.pal.light, 'opacity=".7"');
      }).join('');
    const horn = (x: number, y: number, h: number, tilt: number): string =>
      pth(`M${n(x - 3)} ${n(y)} q${n(tilt)} ${n(-h * 0.6)} ${n(tilt * 1.6)} ${n(-h)} q${n(4)} ${n(h * 0.5)} ${n(3)} ${n(h)} Z`, '#F5EEDC');
    return {
      tailBack: pth(`M144 150 q22 6 26 20 q-20 2 -30 -10 Z`, a.pal.shade),
      bodyBase: q.body,
      bodyMarkings: q.belly,
      legs: q.legs,
      bodyShading: q.shading,
      headBase: frill + headMass(a, { rx: r * 1.02, ry: r * 0.86 }),
      ears: '',
      muzzle:
        pth(`M${n(100 - r * 0.3)} ${n(cy + r * 0.28)} q${n(r * 0.3)} ${n(r * 0.42)} ${n(r * 0.6)} 0 q${n(-r * 0.3)} ${n(r * 0.5)} ${n(-r * 0.6)} 0 Z`, a.pal.accent) +
        horn(100 - r * 0.62, cy - r * 0.24, r * 0.84, -8) +
        horn(100 + r * 0.62, cy - r * 0.24, r * 0.84, 8) +
        horn(100, cy + r * 0.02, r * 0.4, 0),
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.18, a.pal.ink, {
        iris: '#C9D94A',
      }),
      mouth: blush(100 - r * 0.72, 100 + r * 0.72, cy + r * 0.24, r * 0.1, a.pal.cheek),
      armFront: '',
    };
  },
};

/* -------------------------------------------------------------- stegosaurus */

const stegosaurus: SpeciesDef = {
  slug: 'stegosaurus',
  name: 'Stegosaurus',
  family: 'draw',
  rarity: 'white',
  blurb: 'A walking garden with a very small head and very big plates.',
  power: 'Thorns — deep-clean bonus applies to a normal chore weekly',
  bodyClass: 'quad',
  defaultHouse: 'house_treehouse',
  palette: P({
    base: '#B9A0D8',
    shade: '#9478B5',
    light: '#D8C4EE',
    belly: '#F0E8FA',
    accent: '#6E4F94',
    accent2: '#FFD166',
    ink: '#2A1E3A',
    nose: '#6E4F94',
    cheek: '#FF9EC4',
    inner: '#D8C4EE',
  }),
  base: mkRig('stegosaurus', 'quad', 112, 26, 138, 58, 96, {
    eyeSpread: 10,
    eyeDy: 2,
    bodyW: 108,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const q = quadBody(a, { rx: 50, ry: 24, cy: 146, legW: 13 });
    const plates = Array.from({ length: 4 }, (_, i) => {
      const x = 78 + i * 15;
      const h = 26 - Math.abs(i - 1.2) * 4;
      return pth(
        `M${n(x - 9)} ${n(128)} q${n(2)} ${n(-h)} ${n(9)} ${n(-h - 4)} q${n(7)} ${n(4)} ${n(9)} ${n(h + 4)} Z`,
        a.pal.accent
      );
    }).join('');
    return {
      tailBack: pth(`M146 148 q24 6 24 20 q-18 2 -28 -10 Z`, a.pal.shade) +
        pth(`M158 150 l10 -10 l2 12 Z`, a.pal.accent2) +
        pth(`M166 156 l12 -6 l-2 12 Z`, a.pal.accent2),
      bodyBase: plates + q.body,
      bodyMarkings: q.belly,
      legs: q.legs,
      bodyShading: q.shading,
      headBase: headMass(a, { rx: r * 1.08, ry: r * 0.82 }),
      ears: '',
      muzzle:
        ell(100, cy + r * 0.38, r * 0.6, r * 0.3, a.pal.belly) +
        ell(100 - r * 0.12, cy + r * 0.2, r * 0.06, r * 0.05, a.pal.ink) +
        ell(100 + r * 0.12, cy + r * 0.2, r * 0.06, r * 0.05, a.pal.ink) +
        smile(100, cy + r * 0.5, r * 0.3, a.pal.ink, 2),
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.22, a.pal.ink, {
        iris: '#8A5A2B',
      }),
      mouth: '',
      armFront: '',
    };
  },
};

/* --------------------------------------------------------------------- wolf */

const wolf: SpeciesDef = {
  slug: 'wolf',
  name: 'Wolf',
  family: 'draw',
  rarity: 'blue',
  blurb: 'Runs the household. Everyone is in the pack, like it or not.',
  power: 'Pack Leader — +10% when the whole household finishes',
  bodyClass: 'biped',
  defaultHouse: 'house_treehouse',
  palette: P({
    base: '#8A93A8',
    shade: '#656E83',
    light: '#B4BCCD',
    belly: '#E8EDF5',
    accent: '#3F4759',
    accent2: '#FFD166',
    ink: '#1E2430',
    nose: '#2A3242',
    cheek: '#C98A9E',
    inner: '#C9D2E2',
  }),
  base: mkRig('wolf', 'biped', 92, 36, 124, 62, 78, {
    ears: earsAt(26, 60, 11),
    eyeSpread: 13,
    eyeDy: 2,
    bodyW: 92,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 37, ry: 30, dy: 4 });
    return {
      tailBack:
        pth(`M126 148 q28 -12 24 -40 q-2 -12 -14 -12 q-8 4 -2 12 q6 8 0 18 q-8 10 -16 12 Z`, a.pal.shade) +
        pth(`M132 146 q20 -12 18 -34`, a.pal.light, 'opacity=".4"'),
      bodyBase: t.body,
      bodyMarkings:
        ell(100, 146, 20, 28, a.pal.belly) +
        pth(`M78 120 q10 18 6 26 M122 120 q-10 18 -6 26`, a.pal.accent, 'opacity=".35"'),
      legs: feetPair(a, { w: 13, spread: 24, top: 164 }),
      bodyShading: t.shading,
      headBase: headMass(a, { ry: r * 0.92 }) +
        pth(`M${n(100 - r * 0.9)} ${n(cy - r * 0.2)} q${n(-6)} ${n(r * 0.5)} ${n(r * 0.16)} ${n(r * 0.7)} q${n(2)} ${n(-r * 0.4)} ${n(-r * 0.16)} ${n(-r * 0.7)} Z`, a.pal.light),
      ears: rigEars(a, 'triangle'),
      muzzle:
        ell(100, cy + r * 0.42, r * 0.46, r * 0.34, a.pal.belly) +
        pth(`M${n(100 - r * 0.13)} ${n(cy + r * 0.2)} q${n(r * 0.13)} ${n(r * 0.14)} ${n(r * 0.26)} 0 q${n(-r * 0.13)} ${n(r * 0.16)} ${n(-r * 0.26)} 0 Z`, a.pal.nose) +
        fangs(100 - r * 0.34, 100 + r * 0.16, cy + r * 0.5, r * 0.18),
      eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.19, a.pal.ink, {
        iris: '#FFC93C',
        lid: true,
        sparkle: a.elite,
      }),
      mouth: stroke(`M${n(100 - r * 0.24)} ${n(cy + r * 0.62)} q${n(r * 0.24)} ${n(r * 0.14)} ${n(r * 0.48)} 0`, a.pal.ink, 2.2),
      armFront: pawArms(a, { w: 9, paw: a.pal.belly }),
    };
  },
};

/* ---------------------------------------------------------------------- fox */

const fox: SpeciesDef = {
  slug: 'fox',
  name: 'Fox',
  family: 'draw',
  rarity: 'blue',
  blurb: 'Knows exactly where your socks went. Isn’t telling.',
  power: 'Sly Saver — 10% off shop items on Sundays',
  bodyClass: 'biped',
  defaultHouse: 'house_treehouse',
  palette: P({
    base: '#F08A3C',
    shade: '#CC6A22',
    light: '#FFB877',
    belly: '#FFF6E8',
    accent: '#8A4314',
    accent2: '#FFD166',
    ink: '#2E1B10',
    nose: '#2E1B10',
    cheek: '#FF9EB0',
    inner: '#FFC9A8',
  }),
  base: mkRig('fox', 'biped', 94, 34, 126, 60, 76, {
    ears: earsAt(28, 58, 11),
    eyeSpread: 12,
    eyeDy: 2,
    bodyW: 92,
  }),
  build: (a: ArtCtx) => {
    const r = a.rig.head.r;
    const cy = a.rig.head.cy;
    const t = torso(a, { rx: 35, ry: 30, dy: 4 });
    return {
      tailBack:
        pth(`M124 152 q34 2 36 -34 q2 -18 -12 -20 q-12 2 -8 14 q4 10 -2 20 q-6 12 -20 16 Z`, a.pal.base) +
        pth(`M152 118 q12 -10 10 -22 q10 12 2 26 q-6 10 -16 12 Z`, a.pal.light),
      bodyBase: t.body,
      bodyMarkings:
        ell(100, 148, 19, 26, a.pal.belly) +
        ell(100, cy + r * 0.46, r * 0.56, r * 0.46, a.pal.belly),
      legs: feetPair(a, { w: 11, spread: 22, top: 166, fill: a.pal.accent, paw: a.pal.ink }),
      bodyShading: t.shading,
      headBase: headMass(a, { ry: r * 0.9 }),
      ears: rigEars(a, 'triangle'),
      muzzle:
        ell(100, cy + r * 0.34, r * 0.3, r * 0.22, a.pal.belly) +
        pth(`M${n(100 - r * 0.1)} ${n(cy + r * 0.16)} q${n(r * 0.1)} ${n(r * 0.12)} ${n(r * 0.2)} 0 q${n(-r * 0.1)} ${n(r * 0.14)} ${n(-r * 0.2)} 0 Z`, a.pal.nose),
      eyes:
        cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.19, a.pal.ink, {
          iris: '#C9D94A',
          lid: true,
          sparkle: a.elite,
        }),
      mouth: catMouth(100, cy + r * 0.56, r * 0.24, a.pal.ink, 2.2) + blush(100 - r * 0.66, 100 + r * 0.66, cy + r * 0.22, r * 0.1, a.pal.cheek),
      armFront: pawArms(a, { w: 8, paw: a.pal.belly }),
    };
  },
};

/* ------------------------------------------------------------------- dragon */

function makeDragon(
  slug: string,
  name: string,
  palette: Palette,
  blurb: string,
  accentExtra: (a: ArtCtx) => string = () => ''
): SpeciesDef {
  return {
    slug,
    name,
    family: slug === 'dragon' ? 'draw' : 'mythic',
    rarity: slug === 'dragon' ? 'blue' : 'purple',
    blurb,
    power: 'Hoard Fire — bonus coins on the highest-point chore of the day',
    bodyClass: 'quad',
    defaultHouse: slug === 'frost-dragon' ? 'house_castle' : 'house_castle',
    palette,
    base: mkRig(slug, 'quad', 82, 28, 118, 56, 96, {
      eyeSpread: 11,
      eyeDy: 0,
      bodyW: 104,
      ears: earsAt(20, 62, 6),
    }),
    build: (a: ArtCtx) => {
      const r = a.rig.head.r;
      const cy = a.rig.head.cy;
      const q = quadBody(a, { rx: 44, ry: 24, cy: 150, legW: 13 });
      const wing = (dir: 1 | -1): string =>
        pth(
          `M${n(100 + dir * 26)} ${n(136)} q${n(dir * 40)} ${n(-46)} ${n(dir * 54)} ${n(-18)} q${n(dir * 6)} ${n(18)} ${n(dir * -6)} ${n(26)} q${n(dir * -18)} ${n(6)} ${n(dir * -30)} ${n(18)} q${n(dir * -10)} ${n(-8)} ${n(dir * -18)} ${n(-26)} Z`,
          a.pal.accent,
          'opacity=".9"'
        ) +
        pth(
          `M${n(100 + dir * 30)} ${n(134)} q${n(dir * 34)} ${n(-32)} ${n(dir * 44)} ${n(-12)}`,
          a.pal.accent2,
          'opacity=".5"'
        );
      const backSpikes = Array.from({ length: 4 }, (_, i) => {
        const x = 100 + (i - 1.5) * 12;
        const y = 126 - Math.abs(i - 1.5) * 2;
        return pth(`M${n(x - 5)} ${n(y)} L${n(x)} ${n(y - 12)} L${n(x + 5)} ${n(y)} Z`, a.pal.accent2);
      }).join('');
      return {
        tailBack:
          pth(`M140 152 q30 4 34 -22 q10 24 -4 36 q-14 8 -32 0 Z`, a.pal.shade) +
          pth(`M168 128 l10 -14 l4 16 l10 -8 l-6 18 Z`, a.pal.accent),
        bodyBase: wing(-1) + wing(1) + backSpikes + q.body,
        bodyMarkings: q.belly + Array.from({ length: 3 }, (_, i) => stroke(`M${n(84 + i * 16)} 146 q${n(8)} 6 ${n(16)} 0`, a.pal.accent, 2, 'opacity=".4"')).join(''),
        legs: q.legs,
        bodyShading: q.shading,
        headBase: headMass(a, { rx: r * 1.02, ry: r * 0.88 }),
        ears:
          pth(`M${n(100 - r * 0.76)} ${n(cy - r * 0.6)} q${n(-10)} ${n(-14)} ${n(2)} ${n(-16)} q${n(8)} ${n(4)} ${n(6)} ${n(16)} Z`, a.pal.accent2) +
          pth(`M${n(100 + r * 0.76)} ${n(cy - r * 0.6)} q${n(10)} ${n(-14)} ${n(-2)} ${n(-16)} q${n(-8)} ${n(4)} ${n(-6)} ${n(16)} Z`, a.pal.accent2),
        muzzle:
          ell(100, cy + r * 0.42, r * 0.58, r * 0.36, a.pal.belly) +
          ell(100 - r * 0.12, cy + r * 0.24, r * 0.05, r * 0.04, a.pal.ink) +
          ell(100 + r * 0.12, cy + r * 0.24, r * 0.05, r * 0.04, a.pal.ink) +
          fangs(100 - r * 0.34, 100 + r * 0.16, cy + r * 0.42, r * 0.2),
        eyes: cuteEyes(a.rig.eyes[0], a.rig.eyes[2], a.rig.eyes[1], r * 0.2, a.pal.ink, {
          iris: a.pal.accent2,
          lid: true,
          sparkle: true,
        }),
        mouth: accentExtra(a),
        armFront: '',
      };
    },
  };
}

const dragon = makeDragon(
  'dragon',
  'Dragon',
  P({
    base: '#6C6CE0',
    shade: '#5252B8',
    light: '#9B9BF2',
    belly: '#E8E4FF',
    accent: '#8B5CF6',
    accent2: '#C9B8FF',
    ink: '#1B1B2E',
    nose: '#3A3A6B',
    cheek: '#C9A0FF',
    inner: '#B8B8F5',
  }),
  'Hoards treasure, homework, and every hair tie in the house.'
);

const shadowDragon = makeDragon(
  'shadow-dragon',
  'Shadow Dragon',
  P({
    base: '#3B3050',
    shade: '#241C33',
    light: '#5E4C7A',
    belly: '#B79BFF',
    accent: '#6C2BD9',
    accent2: '#C04BFF',
    ink: '#0B0812',
    nose: '#1A1226',
    cheek: '#8B5CF6',
    inner: '#4A3A66',
  }),
  'A dragon made of the dark under the bed. Frighteningly tidy.',
  () => `<g opacity=".55">${circ(72, 120, 6, '#C04BFF')}${circ(130, 132, 4, '#C04BFF')}${circ(88, 96, 3, '#B79BFF')}</g>`
);

const frostDragon = makeDragon(
  'frost-dragon',
  'Frost Dragon',
  P({
    base: '#7CC8E8',
    shade: '#4E9FCC',
    light: '#BCE8FA',
    belly: '#F2FBFF',
    accent: '#3E8FBF',
    accent2: '#D9F4FF',
    ink: '#12303F',
    nose: '#2E6B85',
    cheek: '#B8E4FF',
    inner: '#D9F4FF',
  }),
  'Breathes snow instead of fire. Great at cooling down arguments.',
  () =>
    `<g opacity=".85">` +
    stroke('M60 86 l7 7 M67 86 l-7 7 M60 93 l7 7 M67 93 l-7 7', '#FFFFFF', 1.2) +
    stroke('M140 104 l6 6 M146 104 l-6 6 M140 110 l6 6 M146 110 l-6 6', '#FFFFFF', 1.2) +
    `</g>`
);

const goldDragon = makeDragon(
  'gold-dragon',
  'Gold Dragon',
  P({
    base: '#E8B33C',
    shade: '#C18E1E',
    light: '#FFE08A',
    belly: '#FFF6D9',
    accent: '#B87C10',
    accent2: '#FFF0B8',
    ink: '#3A2A08',
    nose: '#8A5A00',
    cheek: '#FFD166',
    inner: '#FFE9A8',
  }),
  'Solid gold and knows it. Sheds a coin when it sneezes.',
  () =>
    `<g opacity=".9">` +
    pth('M64 78 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 Z', '#FFF6D9') +
    pth('M136 96 l2.5 6 l6 2.5 l-6 2.5 l-2.5 6 l-2.5 -6 l-6 -2.5 l6 -2.5 Z', '#FFF6D9') +
    `</g>`
);

export const DRAW_POOL: SpeciesDef[] = [
  sloth,
  hamster,
  starfish,
  snail,
  snake,
  blobfish,
  googlyGhost,
  slimeMonster,
  topHatLegs,
  triceratops,
  stegosaurus,
  wolf,
  fox,
  dragon,
  shadowDragon,
  frostDragon,
  goldDragon,
  /* wave 2: farm, arctic, jungle, desert, fantasy-light (roster-wave2.ts) */
  ...WAVE2,
];
