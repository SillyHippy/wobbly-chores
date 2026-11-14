/* ==========================================================================
   outfits.ts — one artwork per cosmetic, authored in 100 x 100 slot space.

   Grip conventions (OUTFIT-LAYER-SYSTEM.md §2):
     hat     (50,70)  brim line, art lives above y=70
     eyewear (50,50)  inter-pupil centre
     face    (50,50)  cheek line (transform adds +0.42r)
     body    (50, 0)  collar centre, art lives below y=0
     held    (50,50)  hand grip
     back    (50,50)  spine mount
     aura    (50,50)  body centre
     feet    (50,20)  ankle, art hangs to the sole at y=98

   Colours are CSS vars so a colour skin is a wrapper style, not new art.
   ========================================================================== */

import type { Rarity } from '../lib/types';
import { transformFor, feetTransform, type RigManifest, type Slot } from './rig';

export interface OutfitPart {
  slot: Slot;
  z: number;
  svg: string;
  /** skipped when its slot is already occupied (hood down under a crown) */
  optional?: boolean;
}

export interface OutfitArt {
  slug: string;
  name: string;
  slot: Slot;
  z: number;
  grip: [number, number];
  rarity: Rarity;
  price: number;
  tags: string[];
  excludes: string[];
  svg: string;
  parts?: OutfitPart[];
  animated?: boolean;
  fitClass?: 'S' | 'M' | 'L';
  blurb?: string;
  /** house items paint the whole 200x200 canvas instead of a slot */
  house?: boolean;
}

const A = 'var(--kc-item-a, #FF6B3D)';
const B = 'var(--kc-item-b, #241533)';
const C = 'var(--kc-item-c, #FFC93C)';
const D = 'var(--kc-item-d, #FFFFFF)';

/* ================================================================== hats == */

const hats: OutfitArt[] = [
  {
    slug: 'acc_cap',
    name: 'Backwards Cap',
    slot: 'hat',
    z: 84,
    grip: [50, 70],
    rarity: 'white',
    price: 70,
    tags: ['hat:cap', 'wobbly'],
    excludes: [],
    blurb: 'Peak cool. Peak backwards.',
    svg: `
      <path d="M20 70 q1 -35 30 -35 q29 0 30 35 Z" fill="${A}"/>
      <path d="M50 35 v35 M36 38 q-6 12 -6 32 M64 38 q6 12 6 32" stroke="${B}" stroke-width="1.6" opacity=".28" fill="none"/>
      <path d="M52 64 q22 -1 42 6 q4 3 0 7 q-6 4 -14 2 q-16 -4 -28 -5 Z" fill="${A}" stroke="${B}" stroke-width="1.4" stroke-opacity=".2"/>
      <circle cx="50" cy="34" r="3.4" fill="${C}"/>
      <path d="M28 46 q6 -8 14 -10" stroke="#FFFFFF" stroke-width="3" opacity=".3" fill="none" stroke-linecap="round"/>`,
  },
  {
    slug: 'acc_cowboy',
    name: 'Cowboy Hat',
    slot: 'hat',
    z: 84,
    grip: [50, 70],
    rarity: 'blue',
    price: 120,
    tags: ['hat:cowboy'],
    excludes: [],
    blurb: 'Yeehaw is a chore-completion strategy.',
    svg: `
      <ellipse cx="50" cy="64" rx="47" ry="11" fill="${A}"/>
      <ellipse cx="50" cy="62" rx="40" ry="8" fill="${D}" opacity=".16"/>
      <path d="M25 64 q0 -36 25 -36 q25 0 25 36 Z" fill="${A}"/>
      <path d="M38 30 q12 8 24 0" stroke="${B}" stroke-width="2" opacity=".35" fill="none"/>
      <rect x="25" y="53" width="50" height="9" rx="2" fill="${B}"/>
      <circle cx="50" cy="57.5" r="3.2" fill="${C}"/>
      <path d="M18 68 q32 6 64 0" stroke="${B}" stroke-width="2" opacity=".35" fill="none"/>`,
  },
  {
    slug: 'acc_crown',
    name: 'Crown',
    slot: 'hat',
    z: 84,
    grip: [50, 70],
    rarity: 'gold',
    price: 520,
    tags: ['hat:crown', 'royal'],
    excludes: ['hat:helmet'],
    blurb: 'Heavy is the head that does the dishes.',
    svg: `
      <path d="M16 68 L20 24 L34 42 L50 14 L66 42 L80 24 L84 68 Z" fill="${A}" stroke="${B}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M22 62 h56 v8 h-56 Z" fill="${A}"/>
      <path d="M24 40 L30 36 M50 22 v10 M70 36 l6 4" stroke="#FFF6C9" stroke-width="3" opacity=".8" stroke-linecap="round"/>
      <circle cx="20" cy="22" r="4.4" fill="${C}"/>
      <circle cx="50" cy="12" r="5" fill="${C}"/>
      <circle cx="80" cy="22" r="4.4" fill="${C}"/>
      <circle cx="50" cy="66" r="4" fill="${C}"/>
      <circle cx="34" cy="66" r="2.6" fill="${D}" opacity=".8"/>
      <circle cx="66" cy="66" r="2.6" fill="${D}" opacity=".8"/>`,
  },
  {
    slug: 'acc_wizard',
    name: 'Wizard Hat',
    slot: 'hat',
    z: 84,
    grip: [50, 70],
    rarity: 'blue',
    price: 140,
    tags: ['hat:wizard'],
    excludes: [],
    blurb: 'Contains 12 spells and one emergency snack.',
    svg: `
      <ellipse cx="50" cy="66" rx="45" ry="9" fill="${A}"/>
      <path d="M22 64 Q28 34 42 10 Q54 4 56 18 Q58 34 78 64 Z" fill="${A}"/>
      <path d="M22 64 Q28 34 42 10 Q46 26 40 40 Q34 52 30 64 Z" fill="${D}" opacity=".14"/>
      <rect x="22" y="56" width="56" height="8" rx="2" fill="${C}"/>
      <path d="M50 44 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 Z" fill="${C}"/>
      <path d="M34 36 l1.8 5 l5 1.8 l-5 1.8 l-1.8 5 l-1.8 -5 l-5 -1.8 l5 -1.8 Z" fill="${D}" opacity=".85"/>`,
  },
  {
    slug: 'acc_chef_hat',
    name: 'Chef Hat',
    slot: 'hat',
    z: 84,
    grip: [50, 70],
    rarity: 'white',
    price: 110,
    tags: ['hat:chef', 'wobbly'],
    excludes: [],
    blurb: 'For the kid who plates the sandwich like art.',
    svg: `
      <rect x="26" y="52" width="48" height="18" rx="4" fill="${D}"/>
      <path d="M26 56 q-2 -18 12 -20 q2 -14 14 -10 q10 -10 18 2 q14 2 10 18 q6 10 -4 16 Z" fill="${D}"/>
      <path d="M40 30 q8 6 6 16 M62 26 q6 8 4 18" stroke="${B}" stroke-width="1.6" opacity=".16" fill="none"/>
      <rect x="26" y="58" width="48" height="6" fill="${A}" opacity=".9"/>
      <path d="M30 64 h40" stroke="${B}" stroke-width="2" opacity=".15"/>`,
  },
  {
    slug: 'acc_miner_hat',
    name: 'Miner Hat',
    slot: 'hat',
    z: 84,
    grip: [50, 70],
    rarity: 'white',
    price: 130,
    tags: ['hat:helmet', 'hat:miner', 'wobbly'],
    excludes: [],
    animated: true,
    blurb: 'Headlamp included. Beam works in dark mode.',
    svg: `
      <g class="kc-lamp-beam" opacity=".45">
        <path d="M50 46 L92 10 L100 44 L64 56 Z" fill="#FFF3B0"/>
      </g>
      <path d="M18 66 q0 -12 12 -14 q2 -26 20 -26 q18 0 20 26 q12 2 12 14 Z" fill="${A}"/>
      <ellipse cx="50" cy="66" rx="38" ry="7" fill="${A}"/>
      <ellipse cx="50" cy="64" rx="32" ry="4" fill="${D}" opacity=".2"/>
      <path d="M34 48 q16 -8 32 0" stroke="${D}" stroke-width="2.4" opacity=".35" fill="none"/>
      <circle cx="50" cy="52" r="7.4" fill="${D}"/>
      <circle cx="50" cy="52" r="4.6" fill="#FFF3B0"/>
      <circle cx="50" cy="52" r="3" fill="#FFFFFF"/>`,
  },
  {
    slug: 'acc_cheese_hat',
    name: 'Swiss Cheese Hat',
    slot: 'hat',
    z: 84,
    grip: [50, 70],
    rarity: 'blue',
    price: 260,
    tags: ['hat:cheese', 'wobbly', 'food'],
    excludes: [],
    blurb: 'Aged 18 months. Smells like victory.',
    svg: `
      <g transform="rotate(-9 50 44)">
        <path d="M14 68 L26 16 Q28 8 38 8 L76 8 Q86 8 88 18 L94 68 Z" fill="${C}" stroke="#D9A000" stroke-width="2" stroke-linejoin="round"/>
        <path d="M14 68 L94 68 L94 62 L14 62 Z" fill="#E8B33C"/>
        <ellipse cx="40" cy="34" rx="7" ry="6" fill="#E0A91E"/>
        <ellipse cx="64" cy="26" rx="5" ry="4.4" fill="#E0A91E"/>
        <ellipse cx="72" cy="48" rx="8" ry="7" fill="#E0A91E"/>
        <ellipse cx="34" cy="52" rx="4.6" ry="4" fill="#E0A91E"/>
        <circle cx="44" cy="32" r="2" fill="#F7D87A" opacity=".7"/>
        <path d="M26 20 q6 -6 14 -6" stroke="#FFF3C4" stroke-width="2.6" opacity=".6" fill="none" stroke-linecap="round"/>
      </g>`,
  },
  {
    slug: 'acc_disco_hat',
    name: 'Disco Helmet',
    slot: 'hat',
    z: 84,
    grip: [50, 70],
    rarity: 'blue',
    price: 300,
    tags: ['hat:disco', 'hat:helmet', 'wobbly'],
    excludes: ['eyewear:sunglasses'],
    animated: true,
    blurb: 'Instant party. Slight risk of blinding your sibling.',
    svg: `
      <defs>
        <radialGradient id="kcDisco" cx="36%" cy="30%" r="76%">
          <stop offset="0%" stop-color="#FFFFFF"/>
          <stop offset="48%" stop-color="#BFD8FF"/>
          <stop offset="100%" stop-color="#6C8BC9"/>
        </radialGradient>
      </defs>
      <circle cx="50" cy="38" r="34" fill="url(#kcDisco)" stroke="#8B5CF6" stroke-width="1.6"/>
      <g stroke="#8B5CF6" stroke-width=".8" opacity=".45" fill="none">
        <path d="M18 26 q32 12 64 0 M16 38 h68 M20 50 q30 10 60 0"/>
        <path d="M38 8 q-4 30 2 58 M50 4 v64 M62 8 q4 30 -2 58"/>
        <path d="M24 18 l52 40 M76 18 l-52 40"/>
      </g>
      <g class="kc-fx-twinkle" fill="#FFFFFF">
        <path d="M74 18 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 l6 -2 Z"/>
        <path d="M28 40 l1.6 4.6 l4.6 1.6 l-4.6 1.6 l-1.6 4.6 l-1.6 -4.6 l-4.6 -1.6 l4.6 -1.6 Z"/>
      </g>
      <ellipse cx="38" cy="22" rx="10" ry="6" fill="#FFFFFF" opacity=".55" transform="rotate(-28 38 22)"/>
      <ellipse cx="50" cy="70" rx="30" ry="6" fill="#8B5CF6" opacity=".35"/>`,
  },
  {
    slug: 'acc_jelly_hat',
    name: 'Jelly Dome',
    slot: 'hat',
    z: 84,
    grip: [50, 70],
    rarity: 'blue',
    price: 220,
    tags: ['hat:jelly', 'hat:helmet'],
    excludes: [],
    animated: true,
    blurb: 'Wobbles twice as hard as everything else. Science.',
    svg: `
      <g class="kc-jelly">
        <path d="M14 70 q0 -56 36 -56 q36 0 36 56 Z" fill="#7EF0FF" opacity=".38"/>
        <path d="M18 70 q0 -48 32 -48 q32 0 32 48 Z" fill="none" stroke="#B8F7FF" stroke-width="2.4" opacity=".9"/>
        <path d="M26 56 q2 -28 20 -32" stroke="#FFFFFF" stroke-width="4" opacity=".7" fill="none" stroke-linecap="round"/>
        <circle cx="62" cy="34" r="4" fill="#FFFFFF" opacity=".55"/>
        <circle cx="70" cy="48" r="2.6" fill="#FFFFFF" opacity=".5"/>
        <circle cx="34" cy="44" r="2.2" fill="#FFFFFF" opacity=".45"/>
        <ellipse cx="50" cy="70" rx="36" ry="6" fill="#7EF0FF" opacity=".45"/>
      </g>
      <g class="kc-jelly-glint" opacity=".9">
        <path d="M70 20 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 Z" fill="#FFFFFF"/>
      </g>`,
  },
];

/* ============================================================== eyewear == */

const eyewear: OutfitArt[] = [
  {
    slug: 'acc_sunglasses',
    name: 'Sunglasses',
    slot: 'eyewear',
    z: 80,
    grip: [50, 50],
    rarity: 'white',
    price: 90,
    tags: ['eyewear:sunglasses', 'wobbly'],
    excludes: ['hat:helmet'],
    blurb: 'The sun is always in their eyes. Even indoors.',
    svg: `
      <path d="M8 38 h84 v10 q0 16 -18 16 h-14 q-10 0 -10 -12 q0 12 -10 12 h-14 q-18 0 -18 -16 Z" fill="${B}" opacity=".94"/>
      <path d="M16 42 q18 -4 32 0" stroke="#FFFFFF" stroke-width="3" opacity=".22" fill="none"/>
      <path d="M56 42 q14 -2 28 0" stroke="#FFFFFF" stroke-width="3" opacity=".22" fill="none"/>
      <path d="M30 56 q8 -8 18 -2" stroke="#7EF0FF" stroke-width="2" opacity=".35" fill="none"/>
      <path d="M6 40 q-4 -2 -4 -6 M94 40 q4 -2 4 -6" stroke="${B}" stroke-width="2.6" fill="none" opacity=".8"/>`,
  },
  {
    slug: 'acc_nerd_glasses',
    name: 'Nerd Glasses',
    slot: 'eyewear',
    z: 80,
    grip: [50, 50],
    rarity: 'white',
    price: 70,
    tags: ['eyewear:glasses', 'wobbly'],
    excludes: [],
    blurb: 'Taped at the bridge. Still the smartest pet here.',
    svg: `
      <g fill="none" stroke="${B}" stroke-width="3">
        <circle cx="28" cy="50" r="17"/>
        <circle cx="72" cy="50" r="17"/>
        <path d="M45 48 q5 -4 10 0"/>
        <path d="M11 48 q-4 -2 -5 -6 M89 48 q4 -2 5 -6"/>
      </g>
      <circle cx="28" cy="50" r="14" fill="#C9E4FF" opacity=".26"/>
      <circle cx="72" cy="50" r="14" fill="#C9E4FF" opacity=".26"/>
      <path d="M34 44 q6 -4 12 -1" stroke="#FFFFFF" stroke-width="2.4" opacity=".6" fill="none" stroke-linecap="round"/>
      <rect x="44" y="44" width="10" height="7" rx="1" fill="#F2E6C8" stroke="${B}" stroke-width="1.2"/>`,
  },
];

/* ================================================================= face == */

const face: OutfitArt[] = [
  {
    slug: 'acc_blush',
    name: 'Blush',
    slot: 'face',
    z: 82,
    grip: [50, 50],
    rarity: 'white',
    price: 40,
    tags: ['face:blush'],
    excludes: [],
    blurb: 'Permanently flattered.',
    svg: `
      <ellipse cx="20" cy="52" rx="14" ry="8" fill="#FF7BB0" opacity=".42"/>
      <ellipse cx="80" cy="52" rx="14" ry="8" fill="#FF7BB0" opacity=".42"/>
      <path d="M8 44 l-5 -6 M14 40 l-3 -7 M86 40 l3 -7 M92 44 l5 -6" stroke="#FF7BB0" stroke-width="2.4" opacity=".55" stroke-linecap="round"/>`,
  },
];

/* ================================================================= body == */

const body: OutfitArt[] = [
  {
    slug: 'acc_hoodie',
    name: 'Cozy Hoodie',
    slot: 'body',
    z: 58,
    grip: [50, 0],
    rarity: 'blue',
    price: 150,
    tags: ['body:hoodie', 'body:casual'],
    excludes: ['body:armor'],
    blurb: 'Emotionally supports you through laundry.',
    svg: `
      <path d="M16 0 q34 12 68 0 l6 60 q0 12 -10 16 q-30 8 -60 0 q-10 -4 -10 -16 Z" fill="${A}"/>
      <path d="M16 0 q34 12 68 0 l2 16 q-36 12 -72 0 Z" fill="${B}" opacity=".18"/>
      <path d="M30 62 h40 q4 0 4 6 q0 12 -8 14 h-32 q-8 -2 -8 -14 q0 -6 4 -6 Z" fill="${B}" opacity=".16"/>
      <path d="M40 4 v22 M60 4 v22" stroke="${D}" stroke-width="3.4" stroke-linecap="round"/>
      <circle cx="40" cy="29" r="3" fill="${D}"/>
      <circle cx="60" cy="29" r="3" fill="${D}"/>
      <path d="M22 12 q10 6 16 6" stroke="#FFFFFF" stroke-width="2.6" opacity=".28" fill="none"/>`,
    parts: [
      {
        slot: 'back',
        z: 30,
        optional: true,
        svg: `
          <path d="M24 10 q26 -16 52 0 q10 16 4 34 q-30 -12 -60 0 q-6 -18 4 -34 Z" fill="${A}"/>
          <path d="M32 14 q18 -8 36 0 q6 10 2 22 q-20 -8 -40 0 q-4 -12 2 -22 Z" fill="${B}" opacity=".22"/>`,
      },
    ],
  },
  {
    slug: 'acc_ninja',
    name: 'Ninja Suit',
    slot: 'body',
    z: 58,
    grip: [50, 0],
    rarity: 'blue',
    price: 85,
    tags: ['body:ninja', 'body:stealth'],
    excludes: ['body:armor'],
    blurb: 'You were never here.',
    svg: `
      <path d="M18 0 q32 12 64 0 l6 58 q0 14 -10 18 q-28 8 -56 0 q-10 -4 -10 -18 Z" fill="${A}"/>
      <path d="M16 40 q34 12 68 0 l1 12 q-35 12 -70 0 Z" fill="${B}" opacity=".55"/>
      <rect x="44" y="42" width="12" height="12" rx="3" fill="${C}"/>
      <path d="M50 52 l-8 16 M50 52 l8 16" stroke="${C}" stroke-width="3.4" stroke-linecap="round"/>
      <path d="M26 6 q24 8 48 0" stroke="${D}" stroke-width="2" opacity=".25" fill="none"/>`,
  },
  {
    slug: 'acc_labcoat',
    name: 'Lab Coat',
    slot: 'body',
    z: 58,
    grip: [50, 0],
    rarity: 'white',
    price: 45,
    tags: ['body:labcoat', 'body:casual'],
    excludes: ['body:armor'],
    blurb: 'For experiments. Mostly slime.',
    svg: `
      <path d="M16 0 q34 12 68 0 l4 60 q0 12 -8 16 h-60 q-8 -4 -8 -16 Z" fill="${A}"/>
      <path d="M50 6 v70" stroke="${B}" stroke-width="2" opacity=".3"/>
      <path d="M34 2 l16 24 l16 -24" fill="none" stroke="${B}" stroke-width="3" stroke-linejoin="round" opacity=".35"/>
      <rect x="22" y="48" width="16" height="14" rx="2" fill="none" stroke="${B}" stroke-width="2" opacity=".4"/>
      <rect x="62" y="48" width="16" height="14" rx="2" fill="none" stroke="${B}" stroke-width="2" opacity=".4"/>
      <circle cx="50" cy="34" r="2.4" fill="${B}" opacity=".4"/><circle cx="50" cy="50" r="2.4" fill="${B}" opacity=".4"/>`,
  },
];

/* ================================================================= back == */

const back: OutfitArt[] = [
  {
    slug: 'acc_cape',
    name: 'Hero Cape',
    slot: 'back',
    z: 30,
    grip: [50, 50],
    rarity: 'blue',
    price: 190,
    tags: ['back:cape'],
    excludes: ['back:wings', 'back:jetpack'],
    blurb: 'Billows dramatically even in still air.',
    svg: `
      <path d="M50 2 q30 6 34 22 q10 34 12 70 q-24 10 -46 10 q-22 0 -46 -10 q2 -36 12 -70 q4 -16 34 -22 Z" fill="${A}"/>
      <path d="M50 6 q24 6 28 20 q6 30 8 62 q-18 8 -36 8 q-18 0 -36 -8 q2 -32 8 -62 q4 -14 28 -20 Z" fill="${D}" opacity=".08"/>
      <path d="M50 8 v92" stroke="${B}" stroke-width="1.6" opacity=".18"/>
      <path d="M50 14 q-14 -2 -20 4 q-6 22 -8 62 q14 6 28 6 q14 0 28 -6 q-2 -40 -8 -62 q-6 -6 -20 -4 Z" fill="${B}" opacity=".1"/>`,
  },
  {
    slug: 'acc_wings',
    name: 'Angel Wings',
    slot: 'back',
    z: 30,
    grip: [50, 50],
    rarity: 'gold',
    price: 480,
    tags: ['back:wings'],
    excludes: ['back:cape', 'back:jetpack'],
    animated: true,
    blurb: 'Flap on tap. Purely decorative. Deeply important.',
    svg: `
      <g class="kc-wings">
        <path d="M48 56 q-22 -40 -44 -34 q-2 16 10 24 q-14 0 -12 12 q14 8 26 0 q-10 12 2 18 q12 2 18 -10 Z" fill="${D}" stroke="${B}" stroke-width="1.4" stroke-opacity=".18"/>
        <path d="M52 56 q22 -40 44 -34 q2 16 -10 24 q14 0 12 12 q-14 8 -26 0 q10 12 -2 18 q-12 2 -18 -10 Z" fill="${D}" stroke="${B}" stroke-width="1.4" stroke-opacity=".18"/>
        <path d="M42 34 q-12 4 -16 12 M36 48 q-10 2 -14 8 M58 34 q12 4 16 12 M64 48 q10 2 14 8" stroke="#C9D2E2" stroke-width="2" fill="none" opacity=".8"/>
        <path d="M44 62 q-8 6 -16 4 M56 62 q8 6 16 4" stroke="#C9D2E2" stroke-width="2" fill="none" opacity=".6"/>
      </g>`,
  },
  {
    slug: 'acc_jetpack',
    name: 'Wobbly Jetpack',
    slot: 'back',
    z: 30,
    grip: [50, 50],
    rarity: 'gold',
    price: 620,
    tags: ['back:jetpack', 'wobbly', 'flies'],
    excludes: ['back:cape', 'back:wings'],
    animated: true,
    blurb: 'Two tanks, one dream. Flame included, eyebrows not.',
    svg: `
      <g>
        <path d="M18 26 q0 -14 12 -14 q12 0 12 14 v34 q0 10 -12 10 q-12 0 -12 -10 Z" fill="${A}" stroke="${B}" stroke-width="1.6" stroke-opacity=".25"/>
        <path d="M58 26 q0 -14 12 -14 q12 0 12 14 v34 q0 10 -12 10 q-12 0 -12 -10 Z" fill="${A}" stroke="${B}" stroke-width="1.6" stroke-opacity=".25"/>
        <path d="M22 26 q8 -8 16 0 v20 q-8 6 -16 0 Z" fill="#FFFFFF" opacity=".25"/>
        <path d="M62 26 q8 -8 16 0 v20 q-8 6 -16 0 Z" fill="#FFFFFF" opacity=".25"/>
        <rect x="26" y="16" width="48" height="12" rx="5" fill="${B}" opacity=".85"/>
        <rect x="30" y="52" width="10" height="12" rx="3" fill="${C}"/>
        <rect x="60" y="52" width="10" height="12" rx="3" fill="${C}"/>
        <circle cx="30" cy="30" r="4" fill="${C}"/>
        <circle cx="70" cy="30" r="4" fill="${C}"/>
        <path d="M24 34 h8 M64 34 h8" stroke="${B}" stroke-width="2" opacity=".4"/>
      </g>
      <g class="kc-jet-flame">
        <path d="M30 64 q-8 12 0 20 q8 -8 0 -20 Z" fill="#FFC93C"/>
        <path d="M30 66 q-4 8 0 13 q4 -5 0 -13 Z" fill="#FF6B3D"/>
        <path d="M70 64 q-8 12 0 20 q8 -8 0 -20 Z" fill="#FFC93C"/>
        <path d="M70 66 q-4 8 0 13 q4 -5 0 -13 Z" fill="#FF6B3D"/>
      </g>
      <g class="kc-jet-glow" opacity=".7">
        <circle cx="30" cy="72" r="7" fill="#FFC93C" opacity=".35"/>
        <circle cx="70" cy="72" r="7" fill="#FFC93C" opacity=".35"/>
      </g>`,
  },
];

/* ================================================================= held == */

const held: OutfitArt[] = [
  {
    slug: 'acc_sword',
    name: 'Bone Sword',
    slot: 'held',
    z: 88,
    grip: [50, 50],
    rarity: 'blue',
    price: 170,
    tags: ['held:sword'],
    excludes: ['held:two_handed'],
    blurb: 'For slaying dust bunnies. Cosmetic only, obviously.',
    svg: `
      <path d="M50 4 L58 16 L58 52 L42 52 L42 16 Z" fill="#DCE4F0" stroke="#9AA9BF" stroke-width="1.6"/>
      <path d="M50 6 L54 18 L54 50 L50 50 Z" fill="#FFFFFF" opacity=".7"/>
      <path d="M32 52 h36 v8 h-36 Z" fill="${C}" stroke="#B87C10" stroke-width="1.4" rx="2"/>
      <rect x="45" y="60" width="10" height="22" rx="4" fill="#8A5A2B"/>
      <path d="M45 66 h10 M45 72 h10 M45 78 h10" stroke="${B}" stroke-width="1.4" opacity=".4"/>
      <circle cx="50" cy="86" r="6" fill="${C}" stroke="#B87C10" stroke-width="1.4"/>
      <circle cx="48" cy="84" r="2" fill="#FFF6C9"/>`,
  },
];

/* ================================================================= feet == */

const feet: OutfitArt[] = [
  {
    slug: 'acc_moon_boots',
    name: 'Moon Boots',
    slot: 'feet',
    z: 66,
    grip: [50, 20],
    rarity: 'gold',
    price: 600,
    tags: ['feet:boots', 'wobbly', 'flies'],
    excludes: [],
    animated: true,
    blurb: 'Anti-grav rings hum when you hover. Zero-gravity chores.',
    svg: `
      <g>
        <path d="M28 12 q0 -8 10 -8 h24 q10 0 10 8 v34 q0 8 -10 8 h-22 q-12 0 -12 -12 Z" fill="${A}" stroke="${B}" stroke-width="2" stroke-opacity=".25"/>
        <path d="M28 12 q0 -8 10 -8 h8 v50 h-6 q-12 0 -12 -12 Z" fill="#FFFFFF" opacity=".22"/>
        <path d="M26 44 h48 v14 q0 8 -10 10 h-28 q-10 -2 -10 -10 Z" fill="${A}"/>
        <path d="M22 66 h56 q6 0 6 8 q0 8 -8 8 h-52 q-8 0 -8 -8 q0 -8 6 -8 Z" fill="${D}"/>
        <path d="M22 76 q28 6 56 0" stroke="${B}" stroke-width="2" opacity=".25" fill="none"/>
        <rect x="34" y="20" width="32" height="6" rx="3" fill="${C}"/>
        <rect x="34" y="32" width="32" height="6" rx="3" fill="${C}"/>
        <circle cx="50" cy="10" r="5" fill="${C}"/>
        <g class="kc-grav-ring">
          <ellipse cx="50" cy="72" rx="26" ry="5" fill="none" stroke="#7EF0FF" stroke-width="2.4" opacity=".9"/>
          <ellipse cx="50" cy="76" rx="18" ry="3.6" fill="none" stroke="#7EF0FF" stroke-width="1.6" opacity=".6"/>
        </g>
      </g>`,
  },
];

/* ================================================================= aura == */

const aura: OutfitArt[] = [
  {
    slug: 'fx_sparkle',
    name: 'Sparkle Aura',
    slot: 'aura',
    z: 90,
    grip: [50, 50],
    rarity: 'gold',
    price: 380,
    tags: ['aura:sparkle'],
    excludes: ['aura:void', 'aura:fire'],
    animated: true,
    blurb: 'A personal constellation of good decisions.',
    svg: `
      <g class="kc-aura-sparkle">
        <ellipse cx="50" cy="50" rx="45" ry="45" fill="none" stroke="#FFF3B0" stroke-width="1.6" stroke-dasharray="4 9" opacity=".55"/>
        <g fill="#FFE9A8">
          <path d="M50 6 l2.6 8 l8 2.6 l-8 2.6 l-2.6 8 l-2.6 -8 l-8 -2.6 l8 -2.6 Z"/>
          <path d="M14 34 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 l6 -2 Z"/>
          <path d="M84 40 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 l6 -2 Z"/>
          <path d="M34 84 l1.8 5.4 l5.4 1.8 l-5.4 1.8 l-1.8 5.4 l-1.8 -5.4 l-5.4 -1.8 l5.4 -1.8 Z"/>
          <path d="M72 80 l1.6 4.6 l4.6 1.6 l-4.6 1.6 l-1.6 4.6 l-1.6 -4.6 l-4.6 -1.6 l4.6 -1.6 Z"/>
        </g>
      </g>`,
  },
  {
    slug: 'fx_frost_aura',
    name: 'Frost Aura',
    slot: 'aura',
    z: 90,
    grip: [50, 50],
    rarity: 'purple',
    price: 200,
    tags: ['aura:frost'],
    excludes: ['aura:fire', 'aura:sparkle'],
    blurb: 'Snow that follows you around.',
    svg: `
      <g>
        <ellipse cx="50" cy="50" rx="46" ry="46" fill="${A}" opacity=".16"/>
        <ellipse cx="50" cy="50" rx="46" ry="46" fill="none" stroke="${A}" stroke-width="2.4" opacity=".55"/>
        <g fill="${A}" opacity=".8">
          <path d="M50 2 l4 10 h-8 Z"/><path d="M50 98 l4 -10 h-8 Z"/>
          <path d="M2 50 l10 -4 v8 Z"/><path d="M98 50 l-10 -4 v8 Z"/>
          <path d="M16 16 l9 3 l-6 6 Z"/><path d="M84 84 l-9 -3 l6 -6 Z"/>
        </g>
        <g fill="#FFFFFF" opacity=".85"><circle cx="22" cy="34" r="2"/><circle cx="78" cy="30" r="1.8"/><circle cx="30" cy="78" r="1.6"/><circle cx="72" cy="72" r="2"/></g>
      </g>`,
  },
  {
    slug: 'fx_fire_aura',
    name: 'Fire Aura',
    slot: 'aura',
    z: 90,
    grip: [50, 50],
    rarity: 'gold',
    price: 520,
    tags: ['aura:fire'],
    excludes: ['aura:void', 'aura:sparkle'],
    animated: true,
    blurb: 'Runs hot. Literally cannot be rained on.',
    svg: `
      <g class="kc-aura-fire">
        <path d="M18 82 q-6 -18 8 -26 q-2 12 8 16 q-4 -20 14 -28 q-2 14 8 20 q4 -10 12 -14 q-2 18 -8 26 q-14 12 -42 6 Z" fill="#FF6B3D" opacity=".85"/>
        <path d="M26 84 q-4 -12 6 -18 q0 8 6 10 q-2 -12 10 -16 q0 10 6 14 q2 -6 8 -8 q0 12 -6 18 q-12 8 -30 0 Z" fill="#FFC93C"/>
        <path d="M38 84 q-2 -8 4 -12 q0 6 4 8 q0 -8 6 -10 q0 8 4 10 q0 -4 4 -6 q0 8 -4 12 q-8 4 -18 -2 Z" fill="#FFF3B0"/>
        <g fill="#FFC93C" opacity=".9">
          <circle cx="18" cy="40" r="2.4"/><circle cx="82" cy="34" r="2"/><circle cx="74" cy="66" r="1.8"/><circle cx="26" cy="60" r="1.6"/>
        </g>
      </g>`,
  },
  {
    slug: 'fx_galaxy_aura',
    name: 'Galaxy Aura',
    slot: 'aura',
    z: 90,
    grip: [50, 50],
    rarity: 'purple',
    price: 700,
    tags: ['aura:void'],
    excludes: ['aura:fire', 'aura:sparkle'],
    animated: true,
    blurb: 'A small universe follows them around. It knows their name.',
    svg: `
      <g class="kc-aura-galaxy">
        <ellipse cx="50" cy="50" rx="46" ry="18" fill="none" stroke="#B79BFF" stroke-width="2" opacity=".7" transform="rotate(-18 50 50)"/>
        <ellipse cx="50" cy="50" rx="46" ry="18" fill="none" stroke="#7EF0FF" stroke-width="1" opacity=".5" transform="rotate(-18 50 50)"/>
        <g class="kc-orbits">
          <circle cx="14" cy="34" r="4" fill="#FFC93C"/>
          <circle cx="86" cy="60" r="3" fill="#7EF0FF"/>
          <circle cx="64" cy="18" r="2.4" fill="#FFFFFF"/>
          <circle cx="28" cy="74" r="2" fill="#C04BFF"/>
        </g>
        <g fill="#FFFFFF" opacity=".85">
          <circle cx="40" cy="26" r="1.4"/><circle cx="70" cy="78" r="1.2"/><circle cx="20" cy="56" r="1.6"/>
          <circle cx="80" cy="30" r="1.2"/><circle cx="52" cy="88" r="1.4"/>
        </g>
        <path d="M62 8 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 Z" fill="#E8D9FF"/>
      </g>`,
  },
];

/* ================================================================ houses == */

export interface HouseArt {
  slug: string;
  name: string;
  price: number;
  rarity: Rarity;
  svg: string;
}

const house = (id: string): string => `kc-house-${id}`;

export const HOUSES: Record<string, HouseArt> = {
  house_default: {
    slug: 'house_default',
    name: 'Cozy Room',
    price: 0,
    rarity: 'white',
    svg: `
      <g class="${house('default')}">
        <rect width="200" height="200" fill="#FFF3E4"/>
        <rect width="200" height="132" fill="#FFE9D4"/>
        <g opacity=".5" fill="none" stroke="#FFD9BC" stroke-width="6">
          <path d="M20 0 v132 M60 0 v132 M100 0 v132 M140 0 v132 M180 0 v132"/>
        </g>
        <rect y="132" width="200" height="68" fill="#E8C9A6"/>
        <g stroke="#D6B48E" stroke-width="2" opacity=".7">
          <path d="M0 148 h200 M0 166 h200 M0 184 h200 M40 132 v68 M120 132 v68 M170 132 v68"/>
        </g>
        <rect x="0" y="128" width="200" height="8" fill="#D9B891"/>
        <g>
          <rect x="18" y="24" width="58" height="54" rx="6" fill="#BFE3F7"/>
          <rect x="18" y="24" width="58" height="54" rx="6" fill="none" stroke="#FFFFFF" stroke-width="5"/>
          <path d="M47 24 v54 M18 51 h58" stroke="#FFFFFF" stroke-width="4"/>
          <circle cx="34" cy="40" r="7" fill="#FFF3B0" opacity=".9"/>
        </g>
        <g>
          <rect x="140" y="30" width="42" height="52" rx="4" fill="#F7E3C8"/>
          <path d="M146 44 h30 M146 54 h30 M146 64 h22" stroke="#D9B891" stroke-width="3" stroke-linecap="round"/>
          <rect x="140" y="30" width="42" height="52" rx="4" fill="none" stroke="#D9B891" stroke-width="2"/>
        </g>
        <ellipse cx="100" cy="172" rx="58" ry="16" fill="#FF9EC4" opacity=".55"/>
        <ellipse cx="100" cy="172" rx="42" ry="10" fill="#FFC9DE" opacity=".8"/>
        <g>
          <path d="M168 118 q-4 -18 8 -22 q10 4 8 22 Z" fill="#7FBF6A"/>
          <rect x="172" y="118" width="8" height="12" rx="2" fill="#C98A4B"/>
        </g>
      </g>`,
  },
  house_dome: {
    slug: 'house_dome',
    name: 'Underwater Dome',
    price: 165,
    rarity: 'gold',
    svg: `
      <g class="${house('dome')}">
        <rect width="200" height="200" fill="#0E3A5B"/>
        <rect width="200" height="150" fill="#1B6A8F"/>
        <path d="M0 150 h200 v50 h-200 Z" fill="#E9D8A6"/>
        <path d="M20 150 q0 -90 80 -90 q80 0 80 90 Z" fill="#BFEFFF" opacity=".28"/>
        <path d="M20 150 q0 -90 80 -90 q80 0 80 90" fill="none" stroke="#DDF7FF" stroke-width="4"/>
        <path d="M46 112 q10 -34 38 -42" fill="none" stroke="#FFFFFF" stroke-width="4" opacity=".5" stroke-linecap="round"/>
        <g fill="#FF8A5B"><ellipse cx="70" cy="112" rx="10" ry="6"/><path d="M80 112 l10 -6 v12 Z"/></g>
        <g fill="#FFD166"><ellipse cx="126" cy="96" rx="8" ry="5"/><path d="M134 96 l8 -5 v10 Z"/></g>
        <g fill="#2E8B57"><path d="M40 150 q-4 -18 4 -26 q2 14 8 26 Z"/><path d="M150 150 q4 -20 -2 -28 q-6 12 -6 28 Z"/></g>
        <ellipse cx="100" cy="176" rx="60" ry="10" fill="#D9C58C"/>
      </g>`,
  },
  house_castle: {
    slug: 'house_castle',
    name: 'Castle Hall',
    price: 340,
    rarity: 'blue',
    svg: `
      <g class="${house('castle')}">
        <rect width="200" height="200" fill="#3A3350"/>
        <rect width="200" height="140" fill="#4A4263"/>
        <g fill="#544B70" stroke="#3A3350" stroke-width="2">
          <rect x="0" y="0" width="34" height="20"/><rect x="34" y="0" width="34" height="20"/>
          <rect x="68" y="0" width="34" height="20"/><rect x="102" y="0" width="34" height="20"/>
          <rect x="136" y="0" width="34" height="20"/><rect x="170" y="0" width="34" height="20"/>
          <rect x="0" y="20" width="34" height="20"/><rect x="34" y="20" width="34" height="20"/>
          <rect x="68" y="20" width="34" height="20"/><rect x="102" y="20" width="34" height="20"/>
          <rect x="136" y="20" width="34" height="20"/><rect x="170" y="20" width="34" height="20"/>
        </g>
        <g opacity=".55" fill="#2E2842">
          <rect x="0" y="60" width="46" height="22"/><rect x="46" y="82" width="46" height="22"/>
          <rect x="92" y="60" width="46" height="22"/><rect x="138" y="82" width="46" height="22"/>
        </g>
        <g>
          <path d="M68 132 v-44 q0 -32 32 -32 q32 0 32 32 v44 Z" fill="#1F1A2E"/>
          <path d="M68 132 v-44 q0 -32 32 -32 q32 0 32 32 v44" fill="none" stroke="#8B7FA8" stroke-width="4"/>
          <path d="M100 56 v76 M72 92 h56" stroke="#8B7FA8" stroke-width="3"/>
          <circle cx="100" cy="40" r="22" fill="#FFD166" opacity=".18"/>
        </g>
        <g fill="#8B5CF6">
          <path d="M18 24 h20 v66 l-10 10 l-10 -10 Z" opacity=".9"/>
          <path d="M162 24 h20 v66 l-10 10 l-10 -10 Z" opacity=".9"/>
        </g>
        <g fill="#FFC93C">
          <circle cx="28" cy="40" r="3"/><circle cx="172" cy="40" r="3"/>
        </g>
        <rect y="132" width="200" height="68" fill="#2A2440"/>
        <g stroke="#3A3350" stroke-width="3">
          <path d="M0 152 h200 M0 172 h200 M50 132 v68 M100 132 v68 M150 132 v68"/>
        </g>
        <ellipse cx="100" cy="170" rx="60" ry="17" fill="#6C5CE7" opacity=".4"/>
        <ellipse cx="100" cy="170" rx="44" ry="11" fill="#8B5CF6" opacity=".3"/>
      </g>`,
  },
  house_spaceship: {
    slug: 'house_spaceship',
    name: 'Star Cruiser',
    price: 420,
    rarity: 'gold',
    svg: `
      <g class="${house('spaceship')}">
        <rect width="200" height="200" fill="#10182B"/>
        <rect width="200" height="140" fill="#16203A"/>
        <g fill="#FFFFFF" opacity=".8">
          <circle cx="24" cy="22" r="1.6"/><circle cx="58" cy="14" r="1.2"/><circle cx="92" cy="30" r="1.4"/>
          <circle cx="132" cy="16" r="1.8"/><circle cx="172" cy="28" r="1.2"/><circle cx="44" cy="52" r="1"/>
          <circle cx="150" cy="54" r="1.3"/><circle cx="112" cy="50" r="1"/>
        </g>
        <g>
          <circle cx="100" cy="62" r="40" fill="#0C1424"/>
          <circle cx="100" cy="62" r="40" fill="none" stroke="#7EF0FF" stroke-width="4" opacity=".8"/>
          <circle cx="100" cy="62" r="34" fill="#1D3B66"/>
          <circle cx="88" cy="52" r="14" fill="#3E7CB1" opacity=".55"/>
          <circle cx="112" cy="74" r="9" fill="#3E7CB1" opacity=".4"/>
          <g fill="#FFFFFF">
            <circle cx="86" cy="46" r="1.6"/><circle cx="118" cy="52" r="1.2"/><circle cx="104" cy="80" r="1.4"/>
          </g>
          <circle cx="80" cy="60" r="3" fill="#7EF0FF" opacity=".55"/>
        </g>
        <g stroke="#2A4266" stroke-width="4" fill="none" opacity=".9">
          <path d="M0 26 h44 v20 h-44 M156 26 h44 v20 h-44 M0 104 h30 v24 h-30 M170 104 h30 v24 h-30"/>
        </g>
        <g>
          <rect x="14" y="96" width="40" height="22" rx="5" fill="#1B2A48" stroke="#7EF0FF" stroke-width="2" opacity=".9"/>
          <path d="M20 112 l6 -10 l5 7 l4 -5 l5 8" stroke="#7EF0FF" stroke-width="2" fill="none"/>
          <circle cx="46" cy="102" r="2.4" fill="#FF6B3D"/>
        </g>
        <rect y="136" width="200" height="64" fill="#1B2540"/>
        <g stroke="#2E4266" stroke-width="2" opacity=".8">
          <path d="M0 150 h200 M0 166 h200 M0 182 h200"/>
          <path d="M30 136 l-10 64 M70 136 l-10 64 M110 136 l-10 64 M150 136 l-10 64"/>
        </g>
        <ellipse cx="100" cy="176" rx="56" ry="14" fill="#7EF0FF" opacity=".18"/>
        <ellipse cx="100" cy="176" rx="40" ry="8" fill="#7EF0FF" opacity=".22"/>
      </g>`,
  },
  house_treehouse: {
    slug: 'house_treehouse',
    name: 'Treehouse Nook',
    price: 300,
    rarity: 'blue',
    svg: `
      <g class="${house('treehouse')}">
        <rect width="200" height="200" fill="#2E4A2C"/>
        <g opacity=".45" fill="#3C6038">
          <circle cx="20" cy="18" r="26"/><circle cx="72" cy="8" r="30"/><circle cx="128" cy="14" r="28"/>
          <circle cx="182" cy="10" r="30"/><circle cx="10" cy="70" r="20"/><circle cx="192" cy="74" r="22"/>
        </g>
        <rect x="0" y="34" width="200" height="100" fill="#7A5233"/>
        <g stroke="#66442A" stroke-width="3" opacity=".9">
          <path d="M0 52 h200 M0 72 h200 M0 92 h200 M0 112 h200"/>
          <path d="M36 34 v100 M92 34 v100 M148 34 v100"/>
        </g>
        <g>
          <rect x="22" y="52" width="44" height="48" rx="4" fill="#F7E2B8"/>
          <path d="M66 76 q14 -8 0 -18" fill="none" stroke="#8A5A2B" stroke-width="3"/>
          <path d="M22 76 h44 M44 52 v48" stroke="#8A5A2B" stroke-width="2.4" opacity=".7"/>
          <circle cx="34" cy="64" r="4" fill="#FFD166" opacity=".8"/>
        </g>
        <g>
          <path d="M156 34 v-14" stroke="#4A3018" stroke-width="3"/>
          <path d="M148 20 h18 l-4 12 h-10 Z" fill="#FFC93C" opacity=".85"/>
          <circle cx="157" cy="24" r="3" fill="#FFF3B0"/>
        </g>
        <g fill="#5C8F4A">
          <path d="M96 34 q-10 -18 4 -22 q12 4 6 22 Z"/>
          <path d="M120 34 q8 -16 20 -12 q-2 12 -14 16 Z"/>
        </g>
        <rect y="134" width="200" height="66" fill="#5E4026"/>
        <g stroke="#4A3018" stroke-width="3" opacity=".9">
          <path d="M0 152 h200 M0 170 h200 M0 188 h200 M44 134 v66 M104 134 v66 M164 134 v66"/>
        </g>
        <ellipse cx="100" cy="170" rx="54" ry="15" fill="#FFC93C" opacity=".2"/>
        <ellipse cx="100" cy="170" rx="38" ry="9" fill="#FFC93C" opacity=".25"/>
      </g>`,
  },
  house_gamer: {
    slug: 'house_gamer',
    name: 'Gamer Den',
    price: 460,
    rarity: 'purple',
    svg: `
      <g class="${house('gamer')}">
        <rect width="200" height="200" fill="#120E1E"/>
        <rect width="200" height="140" fill="#191231"/>
        <g class="kc-rgb-strip" opacity=".9">
          <rect x="0" y="0" width="200" height="4" fill="#C04BFF"/>
          <rect x="0" y="136" width="200" height="4" fill="#7EF0FF"/>
        </g>
        <g>
          <rect x="42" y="24" width="116" height="66" rx="6" fill="#0B0812" stroke="#3A2E55" stroke-width="3"/>
          <rect x="48" y="30" width="104" height="54" rx="3" fill="#1B2A48"/>
          <g class="kc-screen-glow" opacity=".95">
            <rect x="48" y="30" width="104" height="54" rx="3" fill="#2A1B4A"/>
            <path d="M56 74 l18 -22 l12 14 l10 -10 l16 18 Z" fill="#C04BFF" opacity=".55"/>
            <circle cx="128" cy="44" r="8" fill="#7EF0FF" opacity=".5"/>
            <rect x="56" y="36" width="30" height="4" rx="2" fill="#7EF0FF" opacity=".7"/>
            <rect x="56" y="44" width="18" height="3" rx="1.5" fill="#FFFFFF" opacity=".4"/>
          </g>
          <path d="M92 90 h16 l3 12 h-22 Z" fill="#3A2E55"/>
          <rect x="76" y="102" width="48" height="6" rx="3" fill="#3A2E55"/>
        </g>
        <g>
          <rect x="22" y="112" width="156" height="12" rx="4" fill="#2A2140" stroke="#3A2E55" stroke-width="2"/>
          <rect x="26" y="116" width="148" height="4" rx="2" fill="#C04BFF" opacity=".55"/>
        </g>
        <g>
          <rect x="26" y="86" width="18" height="26" rx="3" fill="#2A2140"/>
          <rect x="158" y="86" width="18" height="26" rx="3" fill="#2A2140"/>
          <circle cx="35" cy="96" r="3" fill="#7EF0FF"/>
          <circle cx="167" cy="96" r="3" fill="#C04BFF"/>
        </g>
        <rect y="140" width="200" height="60" fill="#1B1430"/>
        <g stroke="#2A2140" stroke-width="3">
          <path d="M0 156 h200 M0 172 h200 M0 188 h200 M40 140 v60 M100 140 v60 M160 140 v60"/>
        </g>
        <g class="kc-rgb-strip">
          <rect x="0" y="138" width="200" height="3" fill="#7EF0FF" opacity=".7"/>
          <rect x="0" y="196" width="200" height="4" fill="#C04BFF" opacity=".6"/>
        </g>
        <ellipse cx="100" cy="174" rx="56" ry="14" fill="#C04BFF" opacity=".14"/>
      </g>`,
  },
};

/* ============================================================== toys == */

/** Fun Stuff: small things a pet holds. Drawn, not emoji — the pet renders them. */
const toys: OutfitArt[] = [
  {
    slug: 'acc_toy_ball',
    name: 'Bouncy Ball',
    slot: 'held',
    z: 88,
    grip: [50, 50],
    rarity: 'white',
    price: 30,
    tags: ['held:toy'],
    excludes: [],
    blurb: 'Bounces forever. Never rolls under the same couch twice.',
    svg: `
      <circle cx="50" cy="50" r="16" fill="${A}" stroke="${B}" stroke-width="1.6"/>
      <path d="M38 42 a18 18 0 0 1 16 -8" fill="none" stroke="#FFFFFF" stroke-width="3" opacity=".55"/>
      <path d="M36 62 q14 8 28 0" fill="none" stroke="${B}" stroke-width="1.2" opacity=".35"/>
      <circle cx="45" cy="46" r="2.4" fill="#FFFFFF" opacity=".8"/>`,
  },
  {
    slug: 'acc_toy_kite',
    name: 'Backyard Kite',
    slot: 'held',
    z: 88,
    grip: [50, 50],
    rarity: 'white',
    price: 45,
    tags: ['held:toy'],
    excludes: [],
    blurb: 'Flies best right after the yard is done.',
    svg: `
      <path d="M50 18 L70 44 L50 70 L30 44 Z" fill="${A}" stroke="${B}" stroke-width="1.6"/>
      <path d="M50 18 L50 70 M30 44 L70 44" stroke="${B}" stroke-width="1" opacity=".45"/>
      <path d="M50 70 q-6 10 -12 14" fill="none" stroke="${B}" stroke-width="1.4"/>
      <path d="M62 50 q6 4 3 10 M38 50 q-6 4 -3 10" fill="none" stroke="${B}" stroke-width="1" opacity=".4"/>`,
  },
  {
    slug: 'acc_toy_yoyo',
    name: 'Glow Yo-Yo',
    slot: 'held',
    z: 88,
    grip: [50, 50],
    rarity: 'blue',
    price: 70,
    tags: ['held:toy', 'glows'],
    excludes: [],
    blurb: 'Walks the dog. Actually glows in the dark.',
    svg: `
      <path d="M50 34 v14" stroke="${B}" stroke-width="1.4"/>
      <circle cx="50" cy="60" r="12" fill="${A}" stroke="${B}" stroke-width="1.6"/>
      <circle cx="50" cy="60" r="7" fill="none" stroke="${C}" stroke-width="1.6" opacity=".8"/>
      <circle cx="50" cy="60" r="2.2" fill="${D}"/>
      <path d="M42 54 a12 12 0 0 1 6 -5" fill="none" stroke="#FFFFFF" stroke-width="2" opacity=".6"/>`,
  },
  {
    slug: 'acc_toy_skate',
    name: 'Tiny Skateboard',
    slot: 'held',
    z: 88,
    grip: [50, 50],
    rarity: 'blue',
    price: 85,
    tags: ['held:toy'],
    excludes: [],
    blurb: 'Half-pipe not included.',
    svg: `
      <rect x="30" y="52" width="40" height="7" rx="3.5" fill="${A}" stroke="${B}" stroke-width="1.4"/>
      <path d="M32 52 q4 -5 8 0 M60 52 q4 -5 8 0" fill="${A}" stroke="${B}" stroke-width="1.2"/>
      <circle cx="38" cy="63" r="3.4" fill="${C}" stroke="${B}" stroke-width="1"/>
      <circle cx="62" cy="63" r="3.4" fill="${C}" stroke="${B}" stroke-width="1"/>
      <path d="M34 55 h10 M56 55 h10" stroke="#FFFFFF" stroke-width="1.4" opacity=".5"/>`,
  },
  {
    slug: 'acc_toy_drum',
    name: 'Kitchen Drum Kit',
    slot: 'held',
    z: 88,
    grip: [50, 50],
    rarity: 'gold',
    price: 130,
    tags: ['held:toy', 'loud'],
    excludes: [],
    blurb: 'Two pots and a wooden spoon. The classic.',
    svg: `
      <ellipse cx="50" cy="56" rx="15" ry="5" fill="${A}" stroke="${B}" stroke-width="1.4"/>
      <path d="M35 56 v10 a15 5 0 0 0 30 0 v-10" fill="${A}" stroke="${B}" stroke-width="1.4"/>
      <path d="M35 61 a15 5 0 0 0 30 0" fill="none" stroke="${B}" stroke-width="1" opacity=".45"/>
      <path d="M50 44 L64 30" stroke="${B}" stroke-width="2.2"/>
      <circle cx="65" cy="29" r="4.6" fill="${C}" stroke="${B}" stroke-width="1.2"/>
      <path d="M40 58 h20" stroke="#FFFFFF" stroke-width="1.2" opacity=".4"/>`,
  },
  {
    slug: 'acc_toy_bubble',
    name: 'Bubble Wand',
    slot: 'held',
    z: 88,
    grip: [50, 50],
    rarity: 'blue',
    price: 95,
    tags: ['held:toy', 'floats'],
    excludes: [],
    blurb: 'Bubbles pop when a chore lands.',
    svg: `
      <path d="M46 68 q-8 -18 6 -26" fill="none" stroke="${B}" stroke-width="1.6"/>
      <circle cx="55" cy="34" r="9" fill="none" stroke="${A}" stroke-width="1.8"/>
      <path d="M49 30 a9 9 0 0 1 8 -2" fill="none" stroke="#FFFFFF" stroke-width="1.6" opacity=".55"/>
      <circle cx="68" cy="46" r="4" fill="none" stroke="${A}" stroke-width="1.2" opacity=".8"/>
      <circle cx="64" cy="56" r="2.6" fill="none" stroke="${A}" stroke-width="1.2" opacity=".6"/>
      <circle cx="71" cy="60" r="1.6" fill="${A}" opacity=".6"/>`,
  },
];

/* ================================================== food items (shop tiles) ==
   The Shop's Food & Snacks shelf drew emoji for every consumable because the
   item_* art keys were never in the client catalogue (audit Gap 9, 2026-11-14).
   These are shelf-tile art, not wearable layers: slot 'none', big centred
   shapes, tinted by --kc-item-a so variant foods read as distinct dishes.
   ============================================================================ */
const foods: OutfitArt[] = [
  {
    slug: 'item_gourmet',
    name: 'Gourmet Meal',
    slot: 'none',
    z: 0,
    grip: [50, 50],
    rarity: 'white',
    price: 0,
    tags: ['food'],
    excludes: [],
    svg: `
      <ellipse cx="50" cy="72" rx="26" ry="7" fill="${B}" opacity=".25"/>
      <path d="M28 68 a22 14 0 0 1 44 0 z" fill="#E9EDF5" stroke="${B}" stroke-width="1.6"/>
      <ellipse cx="50" cy="68" rx="22" ry="8" fill="${A}" stroke="${B}" stroke-width="1.6"/>
      <circle cx="43" cy="65" r="5" fill="#FFFFFF" opacity=".85"/>
      <circle cx="57" cy="66" r="4" fill="#FFFFFF" opacity=".7"/>
      <path d="M50 56 q3 -8 0 -14" stroke="${B}" stroke-width="1.4" fill="none" opacity=".5"/>`,
  },
  {
    slug: 'item_cake',
    name: 'Birthday Cake Slice',
    slot: 'none',
    z: 0,
    grip: [50, 50],
    rarity: 'white',
    price: 12,
    tags: ['food'],
    excludes: [],
    svg: `
      <ellipse cx="50" cy="74" rx="24" ry="6" fill="${B}" opacity=".25"/>
      <path d="M32 70 L32 46 Q50 36 68 46 L68 70 Z" fill="${A}" stroke="${B}" stroke-width="1.6"/>
      <path d="M32 60 Q50 52 68 60" fill="none" stroke="#FFFFFF" stroke-width="3" opacity=".8"/>
      <circle cx="50" cy="40" r="2.6" fill="#FFD43B"/>
      <path d="M50 40 q4 -4 1 -8" stroke="#FFD43B" stroke-width="1.6" fill="none"/>
      <circle cx="42" cy="44" r="1.4" fill="#FFFFFF" opacity=".8"/>
      <circle cx="58" cy="43" r="1.4" fill="#FFFFFF" opacity=".8"/>`,
  },
  {
    slug: 'item_kibble',
    name: 'Pet Kibble',
    slot: 'none',
    z: 0,
    grip: [50, 50],
    rarity: 'white',
    price: 0,
    tags: ['food'],
    excludes: [],
    svg: `
      <ellipse cx="50" cy="74" rx="24" ry="6" fill="${B}" opacity=".25"/>
      <path d="M30 70 Q50 58 70 70 L68 74 Q50 82 32 74 Z" fill="#E9EDF5" stroke="${B}" stroke-width="1.6"/>
      <ellipse cx="50" cy="68" rx="21" ry="8" fill="${A}" stroke="${B}" stroke-width="1.6"/>
      <ellipse cx="42" cy="66" rx="4.4" ry="2.8" fill="#8B5E3C" transform="rotate(-16 42 66)"/>
      <ellipse cx="52" cy="69" rx="4" ry="2.6" fill="#8B5E3C" transform="rotate(12 52 69)"/>
      <ellipse cx="60" cy="65" rx="3.6" ry="2.4" fill="#8B5E3C" transform="rotate(-8 60 65)"/>
      <ellipse cx="46" cy="71" rx="3.4" ry="2.2" fill="#A47148" transform="rotate(20 46 71)"/>
      <ellipse cx="56" cy="72" rx="3.2" ry="2.1" fill="#A47148" transform="rotate(-14 56 72)"/>`,
  },
];

/* =============================================================== registry */

export const OUTFITS: OutfitArt[] = [...hats, ...eyewear, ...face, ...body, ...back, ...held, ...feet, ...aura, ...toys, ...foods];

export const OUTFITS_BY_SLUG: Record<string, OutfitArt> = OUTFITS.reduce<Record<string, OutfitArt>>(
  (acc, o) => {
    acc[o.slug] = o;
    return acc;
  },
  {}
);

export function getOutfit(key: string | null | undefined): OutfitArt | undefined {
  if (!key) return undefined;
  return OUTFITS_BY_SLUG[key] ?? OUTFITS_BY_SLUG[`acc_${key}`] ?? OUTFITS_BY_SLUG[`fx_${key}`];
}

/**
 * DB `outfits.slug` -> art key. `pets.house_outfit_id` points at a row whose slug is a *store* slug
 * (`spaceship`, `dome-house`), while the art is keyed `house_spaceship` / `house_dome`. Without this
 * map `getHouse('spaceship')` silently fell through to the Cozy Room — so even a correctly-equipped
 * house rendered the default room. Enumerated (not guessed from the art key) because the slugs do
 * not follow one pattern: `gamer-setup` -> `house_gamer`, `castle-night` reuses the castle art.
 */
export const HOUSE_SLUG_ALIAS: Record<string, string> = {
  spaceship: 'house_spaceship',
  'dome-house': 'house_dome',
  castle: 'house_castle',
  'castle-night': 'house_castle',
  treehouse: 'house_treehouse',
  'gamer-setup': 'house_gamer',
  'cozy-room': 'house_default',
  default: 'house_default',
};

export function getHouse(key: string | null | undefined): HouseArt {
  if (!key) return HOUSES.house_default;
  return HOUSES[key] ?? HOUSES[HOUSE_SLUG_ALIAS[key]] ?? HOUSES.house_default;
}

/** Slot a loadout item reports, falling back to the catalogue. */
export function slotOf(item: { slot?: string; slug?: string; svgKey?: string }): Slot | undefined {
  if (item.slot && SLOT_KEYS.includes(item.slot as Slot)) return item.slot as Slot;
  const art = getOutfit(item.slug ?? item.svgKey);
  return art?.slot;
}

export const SLOT_KEYS: Slot[] = ['hat', 'eyewear', 'face', 'body', 'held', 'back', 'aura', 'feet'];

/** Items conflict when their tags intersect another item's `excludes`. */
export function findConflict(items: { slug?: string; svgKey?: string }[]): string | null {
  const arts = items.map((i) => getOutfit(i.slug ?? i.svgKey)).filter(Boolean) as OutfitArt[];
  for (const a of arts) {
    for (const tag of a.tags) {
      for (const b of arts) {
        if (a === b) continue;
        if (b.excludes.some((x) => x === tag || x.endsWith(':*'))) {
          return `${a.name} and ${b.name} want the same space — pick one!`;
        }
      }
    }
  }
  return null;
}

/* ------------------------------------------------------------- rendering */

export interface LoadoutItem {
  slug: string;
  svgKey?: string;
  slot?: string;
  colorHex?: string | null;
  rarity?: Rarity;
}

export interface RenderedOutfits {
  auraBack: string;
  back: string;
  body: string;
  feet: string;
  eyewear: string;
  face: string;
  hat: string;
  held: string;
  auraFront: string;
  /** z -> markup, for consumers that want the raw painter list */
  layers: { z: number; svg: string }[];
}

function tint(hex: string | null | undefined, inner: string): string {
  if (!hex) return inner;
  return `<g style="--kc-item-a:${hex}">${inner}</g>`;
}

/**
 * Place every equipped item. One transform per item, derived from anchors —
 * nothing about placement is stored per creature.
 */
export function renderOutfits(rig: RigManifest, items: LoadoutItem[] = []): RenderedOutfits {
  const out: RenderedOutfits = {
    auraBack: '',
    back: '',
    body: '',
    feet: '',
    eyewear: '',
    face: '',
    hat: '',
    held: '',
    auraFront: '',
    layers: [],
  };
  const occupied = new Set<Slot>();

  for (const item of items) {
    const art = getOutfit(item.svgKey ?? item.slug) ?? getOutfit(item.slug);
    if (!art) continue;
    occupied.add(art.slot);

    if (art.slot === 'aura') {
      const t = transformFor(rig, 'aura', art.grip);
      const inner = tint(item.colorHex, art.svg);
      out.auraBack += `<g class="kc-outfit kc-outfit-aura" transform="${t}" opacity=".55">${inner}</g>`;
      out.auraFront += `<g class="kc-outfit kc-outfit-aura" transform="${t}">${inner}</g>`;
      continue;
    }

    if (art.slot === 'feet') {
      const phrase = (side: 'L' | 'R'): string => {
        const t = feetTransform(rig, side);
        if (!t) return '';
        return `<g class="kc-outfit kc-outfit-feet" transform="${t}">${tint(item.colorHex, art.svg)}</g>`;
      };
      out.feet += phrase('L') + phrase('R');
      continue;
    }

    const t = transformFor(rig, art.slot, art.grip);
    const markup = `<g class="kc-outfit kc-outfit-${art.slot}" data-item="${art.slug}" transform="${t}">${tint(item.colorHex, art.svg)}</g>`;
    out[art.slot as 'hat' | 'body' | 'held' | 'back' | 'eyewear' | 'face'] += markup;

    // multi-part garments (a hood that also drapes behind the head)
    for (const part of art.parts ?? []) {
      if (part.optional && occupied.has(part.slot)) continue;
      const pt = transformFor(rig, part.slot, part.slot === 'body' ? [50, 0] : [50, 50]);
      const pm = `<g class="kc-outfit kc-outfit-${part.slot}" data-item="${art.slug}" transform="${pt}">${tint(item.colorHex, part.svg)}</g>`;
      if (part.slot === 'back') out.back += pm;
      else if (part.slot === 'hat') out.hat += pm;
      else if (part.slot === 'body') out.body += pm;
      else out.held += pm;
    }
  }

  const push = (z: number, svg: string): void => {
    if (svg) out.layers.push({ z, svg });
  };
  push(20, out.auraBack);
  push(30, out.back);
  push(58, out.body);
  push(66, out.feet);
  push(80, out.eyewear);
  push(82, out.face);
  push(84, out.hat);
  push(88, out.held);
  push(90, out.auraFront);

  return out;
}
