/* ==========================================================================
   egg.ts — one parametric egg, four shells (blueprint §2.2).

   "Do not author four eggs." Every shell is the same 200×200 silhouette plus a
   tint and a pattern, so the four tiers can never drift apart geometrically.

   Two hard rules from the blueprint:
     - `shell` is the server's rolled rarity, passed straight through. Nothing
       here decides a tier.
     - every crack offset comes from `seed` (the server's per-draw value), so a
       replay of the same draw hatches an identical egg.

   The non-colour tells are not decoration: the shell must be distinguishable in
   greyscale, so blue carries two studs, gold a crown ridge, purple an etched
   star, and white nothing at all (smooth = common).
   ========================================================================== */

import { circ, gloss, pth, stroke } from './art';

export type EggShell = 'white' | 'blue' | 'gold' | 'purple';

export interface EggPalette {
  fill: string;
  shade: string;
  rim: string;
  /** the CSS token, so HTML chrome can match the shell without re-typing a hex */
  token: string;
  /** non-colour tell (colour-blind / photo-of-screen) */
  tell: 'none' | 'studs' | 'ridge' | 'star';
  pattern: 'speckle' | 'wave' | 'foil' | 'stars';
}

export const EGG_PALETTES: Record<EggShell, EggPalette> = {
  white: {
    fill: '#E9E4F5',
    shade: '#CFC7E2',
    rim: '#B4AACD',
    token: 'var(--kc-rarity-white)',
    tell: 'none',
    pattern: 'speckle'
  },
  blue: {
    fill: '#4EA8FF',
    shade: '#2C7FD1',
    rim: '#1D63A8',
    token: 'var(--kc-rarity-blue)',
    tell: 'studs',
    pattern: 'wave'
  },
  gold: {
    fill: '#FFC53D',
    shade: '#D79A18',
    rim: '#A97708',
    token: 'var(--kc-rarity-gold)',
    tell: 'ridge',
    pattern: 'foil'
  },
  purple: {
    fill: '#C04BFF',
    shade: '#8E2BC4',
    rim: '#6B1D97',
    token: 'var(--kc-rarity-purple)',
    tell: 'star',
    pattern: 'stars'
  }
};

export function isEggShell(v: unknown): v is EggShell {
  return v === 'white' || v === 'blue' || v === 'gold' || v === 'purple';
}

/** Egg silhouette: narrow top (y 52), widest ~x 56..144, flat-ish base at 152. */
export const EGG_PATH =
  'M100 52C127 52 144 84 144 114C144 141 126 152 100 152C74 152 56 141 56 114C56 84 73 52 100 52Z';

/** Deterministic bytes from the server seed — no Math.random anywhere in this file. */
function seedBytes(seed: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < seed.length; i++) out.push(seed.charCodeAt(i) & 0xff);
  if (!out.length) out.push(7, 41, 99);
  return out;
}

function byteAt(bytes: number[], i: number): number {
  return bytes[((i % bytes.length) + bytes.length) % bytes.length] / 255;
}

/** One crack: a short polyline from the shell edge inward, forked by stage. */
export function crackPath(seed: string, index: number): string {
  const b = seedBytes(seed);
  const angle = byteAt(b, index * 5) * Math.PI * 2;
  let x = 100 + Math.cos(angle) * 42;
  let y = 110 + Math.sin(angle) * 46;
  const pts: Array<[number, number]> = [[x, y]];
  for (let i = 1; i <= 4; i++) {
    const jx = (byteAt(b, index * 13 + i) - 0.5) * 15;
    const jy = (byteAt(b, index * 17 + i) - 0.5) * 15;
    x = x + (100 - x) * 0.33 + jx;
    y = y + (110 - y) * 0.33 + jy;
    pts.push([x, y]);
  }
  return pts.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
}

function speckles(seed: string, pal: EggPalette): string {
  const b = seedBytes(seed);
  let out = '';
  for (let i = 0; i < 7; i++) {
    const cx = 68 + byteAt(b, i * 3) * 64;
    const cy = 74 + byteAt(b, i * 3 + 1) * 62;
    const r = i % 3 === 0 ? 3.4 : 2.1;
    out += circ(cx, cy, r, pal.shade, 'opacity="0.55"');
  }
  return out;
}

function waveBand(pal: EggPalette): string {
  return pth('M58 116C72 104 88 128 102 116C116 104 132 126 143 116L143 128C132 138 116 116 102 128C88 140 72 116 58 128Z', pal.shade, 'opacity="0.55"');
}

function foilSweep(pal: EggPalette): string {
  return (
    pth('M132 58L96 152H120L146 70Z', '#FFF0BE', 'opacity="0.55"') +
    pth('M96 58L74 152H88L110 58Z', '#FFE79A', 'opacity="0.4"')
  );
}

function starField(seed: string, pal: EggPalette): string {
  const b = seedBytes(seed);
  let out = '';
  for (let i = 0; i < 6; i++) {
    const cx = 70 + byteAt(b, i * 4 + 2) * 60;
    const cy = 70 + byteAt(b, i * 4 + 3) * 66;
    out += circ(cx, cy, 2.2, '#F4E2FF', 'opacity="0.85"');
  }
  return out;
}

function tell(pal: EggPalette): string {
  if (pal.tell === 'studs') {
    // two round studs on the shoulder
    return circ(86, 88, 5.2, pal.shade, 'stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="1.4"') +
      circ(114, 88, 5.2, pal.shade, 'stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="1.4"');
  }
  if (pal.tell === 'ridge') {
    // crown ridge: five small bumps along the top
    let out = '';
    for (let i = 0; i < 5; i++) out += circ(88 + i * 6, 60 - (i === 2 ? 3 : 0), 3.2, pal.shade);
    return out;
  }
  if (pal.tell === 'star') {
    // a four-point crack-star etched on the front
    return stroke('M100 96L104 110L118 114L104 118L100 132L96 118L82 114L96 110Z', pal.shade, 1.8, 'opacity="0.9"');
  }
  return '';
}

export interface EggSvgOptions {
  shell: EggShell;
  /** 0 whole · 1 one crack · 2 two · 3 three + silhouette showing through */
  stage?: 0 | 1 | 2 | 3;
  seed: string;
  /** unique per mounted egg, so clip paths never collide */
  idPrefix?: string;
  /** 4 = burst: two hemispheres, so CSS can fly them apart */
  split?: boolean;
}

/**
 * Returns SVG children (not a <svg>): the caller owns the frame, so the egg can
 * be dropped into any 200×200 viewBox and scaled by CSS.
 */
export function eggSvg(opts: EggSvgOptions): string {
  const pal = EGG_PALETTES[opts.shell];
  const stage = opts.stage ?? 0;
  const seed = opts.seed || 'seed';
  const prefix = opts.idPrefix ?? 'egg';

  let body = pth(EGG_PATH, pal.fill);
  // shading down one flank — one band, no gradients (art rule)
  body += pth(EGG_PATH, pal.shade, 'opacity="0.28" clip-path="url(#' + prefix + '-right)"');
  if (pal.pattern === 'speckle') body += speckles(seed, pal);
  if (pal.pattern === 'wave') body += waveBand(pal);
  if (pal.pattern === 'foil') body += foilSweep(pal);
  if (pal.pattern === 'stars') body += starField(seed, pal);
  body += gloss(100, 92, 44, 30, '#FFFFFF', 0.34);

  let cracks = '';
  if (stage >= 1) cracks += stroke(crackPath(seed, 0), pal.rim, 2.4);
  if (stage >= 2) {
    cracks += stroke(crackPath(seed, 1), pal.rim, 2.1);
    // light leaks through the seam in the shell's own colour
    cracks += stroke(crackPath(seed, 1), '#FFFFFF', 1.1, 'opacity="0.75"');
  }
  if (stage >= 3) {
    cracks += stroke(crackPath(seed, 2), pal.rim, 2.1);
    // the silhouette inside the shell
    cracks += `<g opacity="0.42">${circ(100, 122, 15, '#241533')}</g>`;
  }

  const shellGroup = body + tell(pal) + cracks;

  if (!opts.split) {
    return `<g class="kc-egg__shell">${shellGroup}</g>`;
  }

  // Burst: top and bottom hemispheres, clipped from the SAME art so the split
  // never reveals a different shell than the one the kid watched.
  return `
    <defs>
      <clipPath id="${prefix}-top"><path d="M0 0H200V112H0Z"/></clipPath>
      <clipPath id="${prefix}-bot"><path d="M0 112H200V200H0Z"/></clipPath>
      <clipPath id="${prefix}-right"><path d="M100 0H200V200H100Z"/></clipPath>
    </defs>
    <g class="kc-egg__half kc-egg__half--top" clip-path="url(#${prefix}-top)">${shellGroup}</g>
    <g class="kc-egg__half kc-egg__half--bot" clip-path="url(#${prefix}-bot)">${shellGroup}</g>`;
}

/** Shard fan for the burst — deterministic, so a screenshot is reproducible. */
export function eggShards(seed: string, count = 12): Array<{ dx: number; dy: number; rot: number; delay: number }> {
  const b = seedBytes(seed);
  const out: Array<{ dx: number; dy: number; rot: number; delay: number }> = [];
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count - Math.PI / 2;
    const reach = 26 + byteAt(b, i) * 22;
    out.push({
      dx: Math.round(Math.cos(angle) * reach * 10) / 10,
      dy: Math.round((Math.sin(angle) * reach + 14) * 10) / 10,
      rot: Math.round((byteAt(b, i + 1) - 0.5) * 220),
      delay: Math.round(byteAt(b, i + 2) * 60)
    });
  }
  return out;
}
