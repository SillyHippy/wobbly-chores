/* ==========================================================================
   roster-wave2.ts — eight draw-pool species: farm, arctic, jungle, desert,
   fantasy-light.

     white (common) : duck, goat
     blue  (rare)   : puffin, toucan, fennec, scorpion
     gold  (epic)   : narwhal, unicorn

   These are data-only entries: palette + rig + copy. The art comes from
   roster-toy.ts through buildToy(), so wave 2 shares the exact material
   contract (ramp, rim, occlusion, contact shadow) with the starters. Band
   odds stay 60/27/10/3 — the band is rolled first, then a species inside it.
   ========================================================================== */

import { P, mkRig, earsAt } from './roster-kit';
import { buildToy } from './toy';
import { TOY_SPECS } from './roster-toy';
import type { SpeciesDef, ArtCtx } from './species-types';

const toyBuild =
  (slug: string) =>
  (a: ArtCtx) =>
    buildToy(a, TOY_SPECS[slug]);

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
    base: '#FFD23F',
    shade: '#E5AB16',
    light: '#FFE88A',
    belly: '#FFF4C2',
    accent: '#FF8F1F',
    accent2: '#FFB347',
    ink: '#2B1D12',
    nose: '#E2711D',
    cheek: '#FF9E8A',
    inner: '#FFC9A8',
  }),
  base: mkRig('duck', 'biped', 92, 34, 126, 60, 76, { eyeSpread: 15, eyeDy: -2, bodyW: 90 }),
  build: toyBuild('duck'),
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
    base: '#F1E9DA',
    shade: '#C9BBA2',
    light: '#FFFFFF',
    belly: '#FFFAF0',
    accent: '#8A6A4A',
    accent2: '#D9C9A8',
    ink: '#2E2118',
    nose: '#C98C86',
    cheek: '#FFA9A0',
    inner: '#F4B9B0',
  }),
  base: mkRig('goat', 'biped', 94, 34, 126, 60, 76, { ears: earsAt(38, 88, 9), eyeSpread: 13, eyeDy: 2, bodyW: 90 }),
  build: toyBuild('goat'),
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
    base: '#2B3445',
    shade: '#1B2230',
    light: '#4A5875',
    belly: '#FFFFFF',
    accent: '#FF7A2E',
    accent2: '#FFC93C',
    ink: '#1B2230',
    nose: '#C95A1B',
    cheek: '#FF9E8A',
    inner: '#FFC9A8',
  }),
  base: mkRig('puffin', 'biped', 92, 34, 126, 60, 76, { eyeSpread: 14, eyeDy: -2, bodyW: 88 }),
  build: toyBuild('puffin'),
};

/* ------------------------------------------------------------------- toucan */

const toucan: SpeciesDef = {
  slug: 'toucan',
  name: 'Toucan',
  family: 'draw',
  rarity: 'blue',
  blurb: 'Carries a very big bill and a very big to-do list.',
  bodyClass: 'biped',
  defaultHouse: 'house_default',
  palette: P({
    base: '#232B3B',
    shade: '#151B28',
    light: '#3C4860',
    belly: '#FFF6D6',
    accent: '#FF9A1F',
    accent2: '#FFD84A',
    ink: '#151B28',
    nose: '#C25A12',
    cheek: '#FF9E8A',
    inner: '#FFC9A8',
  }),
  base: mkRig('toucan', 'biped', 90, 33, 124, 60, 76, { eyeSpread: 15, eyeDy: -4, bodyW: 88 }),
  build: toyBuild('toucan'),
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
    base: '#F2D2A0',
    shade: '#D4AE74',
    light: '#FFE8C4',
    belly: '#FFF8EA',
    accent: '#B98445',
    accent2: '#E7C48C',
    ink: '#2E1E12',
    nose: '#3A2A22',
    cheek: '#FFA38F',
    inner: '#FFC4B0',
  }),
  base: mkRig('fennec', 'biped', 96, 32, 128, 58, 72, { ears: earsAt(26, 70, 10), eyeSpread: 13, eyeDy: 3, bodyW: 86 }),
  build: toyBuild('fennec'),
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
    base: '#E0703A',
    shade: '#B8501F',
    light: '#F6A06A',
    belly: '#FFD9B5',
    accent: '#8F3A14',
    accent2: '#FFC857',
    ink: '#2B160C',
    nose: '#8F3A14',
    cheek: '#FF9E8A',
    inner: '#FFC9A8',
  }),
  base: mkRig('scorpion', 'quad', 102, 28, 128, 56, 96, { eyeSpread: 11, eyeDy: 0, bodyW: 100 }),
  build: toyBuild('scorpion'),
};

/* ------------------------------------------------------------------ narwhal */

const narwhal: SpeciesDef = {
  slug: 'narwhal',
  name: 'Narwhal',
  family: 'draw',
  rarity: 'gold',
  blurb: 'The unicorn of the deep. Spears dust bunnies with its tusk.',
  bodyClass: 'blob',
  defaultHouse: 'house_default',
  palette: P({
    base: '#8FB4D6',
    shade: '#6C93BA',
    light: '#BFD8EE',
    belly: '#EAF4FC',
    accent: '#F5EBD2',
    accent2: '#CDBA96',
    ink: '#1F2E44',
    nose: '#4B6D93',
    cheek: '#FF9EB8',
    inner: '#FFC9D8',
  }),
  base: mkRig('narwhal', 'blob', 100, 40, 126, 70, 84, { eyeSpread: 17, eyeDy: 4, bodyW: 96 }),
  build: toyBuild('narwhal'),
};

/* ------------------------------------------------------------------ unicorn */

const unicorn: SpeciesDef = {
  slug: 'unicorn',
  name: 'Unicorn Foal',
  family: 'draw',
  rarity: 'gold',
  blurb: 'A pocket-sized sparkle with a rainbow mane. Neighs for gold stars.',
  bodyClass: 'biped',
  defaultHouse: 'house_default',
  palette: P({
    base: '#FFF4FA',
    shade: '#E4CFE0',
    light: '#FFFFFF',
    belly: '#FFFFFF',
    accent: '#F2C14E',
    accent2: '#B79CFF',
    ink: '#3A2548',
    nose: '#E8A0B8',
    cheek: '#FF9EC8',
    inner: '#FFC0DA',
  }),
  base: mkRig('unicorn', 'biped', 94, 34, 126, 60, 76, { ears: earsAt(24, 62, 9), eyeSpread: 13, eyeDy: 3, bodyW: 88 }),
  build: toyBuild('unicorn'),
};

export const WAVE2: SpeciesDef[] = [duck, goat, puffin, toucan, fennec, scorpion, narwhal, unicorn];
