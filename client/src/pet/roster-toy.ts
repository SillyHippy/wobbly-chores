/* ==========================================================================
   roster-toy.ts — every species' SILHOUETTE on the Toy Render rig.

   A spec is a character sheet, not geometry: body mass, head shape, ears,
   muzzle, tail, limb style, marks, plus an overlay for the appendages that
   make the species itself (gills, horns, beak, pincers, sneakers). Material
   comes from material.ts; nothing here picks a light direction or a shadow
   colour.

   The 12 starters and the 8 wave-2 draw-pool species live here. Species not
   listed keep their hand-drawn build() until they are migrated.
   ========================================================================== */

import { GROUND_Y } from './rig';
import type { ArtCtx, CreatureLayers } from './species-types';
import type { ToyCtx, ToySpec } from './toy';
import { f, shift, noise } from './material';

const clipOf = (t: ToyCtx, part: string): string =>
  `${t.uid.replace(/[^a-zA-Z0-9_-]/g, '')}-clip-${part}`;

/* ---------------------------------------------------------------- helpers */

/** A tapered horn/claw/spike growing out of (x,y). */
function horn(
  x: number,
  y: number,
  len: number,
  w: number,
  rot: number,
  fill: string,
  rim: string,
  curve = 0.3
): string {
  const tipX = x + Math.sin((rot * Math.PI) / 180) * len;
  const tipY = y - Math.cos((rot * Math.PI) / 180) * len;
  const cx1 = x + Math.sin(((rot + curve * 40) * Math.PI) / 180) * len * 0.55;
  const cy1 = y - Math.cos(((rot + curve * 40) * Math.PI) / 180) * len * 0.55;
  return (
    `<path d="M${f(x - w)} ${f(y)} Q${f(cx1 - w * 0.3)} ${f(cy1)} ${f(tipX)} ${f(tipY)} Q${f(cx1 + w * 0.9)} ${f(cy1)} ${f(x + w)} ${f(y)} Z" fill="${fill}"/>` +
    `<path d="M${f(x - w * 0.4)} ${f(y - 1)} Q${f(cx1)} ${f(cy1)} ${f(tipX)} ${f(tipY)}" stroke="${rim}" stroke-width="${f(w * 0.28)}" fill="none" opacity=".55" stroke-linecap="round"/>`
  );
}

/** A rounded fin/ear blade. */
function blade(x: number, y: number, w: number, h: number, rot: number, fill: string, rim: string): string {
  return (
    `<g transform="rotate(${f(rot)} ${f(x)} ${f(y)})">` +
    `<path d="M${f(x - w * 0.5)} ${f(y)} Q${f(x - w * 0.1)} ${f(y - h * 0.8)} ${f(x + w * 0.5)} ${f(y - h)} Q${f(x + w * 0.7)} ${f(y - h * 0.35)} ${f(x + w * 0.4)} ${f(y)} Z" fill="${fill}"/>` +
    `<path d="M${f(x - w * 0.25)} ${f(y - 2)} Q${f(x)} ${f(y - h * 0.6)} ${f(x + w * 0.42)} ${f(y - h * 0.86)}" stroke="${rim}" stroke-width="1.8" fill="none" opacity=".5" stroke-linecap="round"/>` +
    `</g>`
  );
}

/** Three-toed claw / pincer finger. */
function claw(x: number, y: number, len: number, rot: number, fill: string): string {
  return horn(x, y, len, len * 0.24, rot, fill, '#00000000', 0.1);
}

/** Soft top-light on an appended form (keeps additions in the same light). */
function topLight(cx: number, cy: number, rx: number, ry: number, op = 0.26): string {
  return `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}" fill="#FFFFFF" opacity="${f(op)}" transform="rotate(-18 ${f(cx)} ${f(cy)})"/>`;
}

/* ---------------------------------------------------------------- species */

const capybara: ToySpec = {
  body: 'blob',
  head: 'boxy',
  headSx: 1.05,
  headSy: 0.95,
  muzzle: 'blunt',
  ears: 'round',
  earScale: 0.7,
  tail: 'none',
  legs: 'feet',
  arms: 'paws',
  marks: 'belly',
  eyeR: 0.12,
  mouth: 'smile',
  overlay: (t) => ({
    headBase:
      // low, flush ears read as capybara only when the skull is boxy — this
      // brow line and the hair strokes are the species tell.
      `<path d="M${f(t.rig.head.cx - t.rig.head.r * 0.5)} ${f(t.rig.head.cy - t.rig.head.r * 0.52)} q${f(t.rig.head.r * 0.5)} ${f(-t.rig.head.r * 0.12)} ${f(t.rig.head.r)} 0" stroke="${t.pal.accent}" stroke-width="1.6" fill="none" opacity=".28" stroke-linecap="round"/>`,
  }),
};

const axolotl: ToySpec = {
  body: 'egg',
  head: 'wide',
  headSx: 1.06,
  headSy: 0.9,
  muzzle: 'tiny',
  ears: 'none',
  tail: 'thin',
  legs: 'feet',
  legSx: 0.8,
  arms: 'tiny',
  marks: 'belly',
  eyeStyle: 'big',
  eyeR: 0.2,
  iris: '#B85C86',
  mouth: 'smile',
  overlay: (t) => {
    const { cx, cy, r } = t.rig.head;
    const gill = (dir: 1 | -1): string => {
      const x = cx + dir * r * 1.0;
      const y = cy - r * 0.04;
      const strands: [number, number, number, number][] = [
        [dir * 10, -18, dir * 24, -26],
        [dir * 14, -4, dir * 28, -6],
        [dir * 10, 10, dir * 22, 18],
      ];
      return strands
        .map(
          ([c1x, c1y, ex, ey]) =>
            `<path d="M${f(x)} ${f(y)} q${f(c1x)} ${f(c1y)} ${f(ex)} ${f(ey)}" fill="none" stroke="url(#${t.k.uid}-accent)" stroke-width="7" stroke-linecap="round" opacity=".95"/>` +
            `<path d="M${f(x)} ${f(y)} q${f(c1x)} ${f(c1y)} ${f(ex)} ${f(ey)}" fill="none" stroke="${t.pal.accent2}" stroke-width="2.4" stroke-linecap="round" opacity=".75"/>` +
            `<circle cx="${f(x + ex)}" cy="${f(y + ey)}" r="4.2" fill="${t.k.accent}"/>`
        )
        .join('');
    };
    return {
      ears: `<g class="kc-sway">${gill(-1)}${gill(1)}</g>`,
      headBase:
        `<path d="M${f(cx - r * 0.92)} ${f(cy - r * 0.3)} q${f(-r * 0.5)} ${f(-r * 0.5)} ${f(-r * 0.1)} ${f(-r * 0.8)}" stroke="${t.pal.accent}" stroke-width="6" fill="none" stroke-linecap="round" opacity=".8"/>` +
        `<path d="M${f(cx + r * 0.92)} ${f(cy - r * 0.3)} q${f(r * 0.5)} ${f(-r * 0.5)} ${f(r * 0.1)} ${f(-r * 0.8)}" stroke="${t.pal.accent}" stroke-width="6" fill="none" stroke-linecap="round" opacity=".8"/>`,
      bodyMarkings: `<ellipse cx="100" cy="${f(t.by + t.bry * 0.22)}" rx="${f(t.brx * 0.42)}" ry="${f(t.bry * 0.42)}" fill="${t.k.belly}" opacity=".75" filter="url(#${t.k.uid}-b5)"/>`,
    };
  },
};

const frog: ToySpec = {
  body: 'wide',
  bodySx: 1.06,
  head: 'wide',
  headSx: 1.12,
  headSy: 0.8,
  muzzle: 'none',
  ears: 'none',
  tail: 'none',
  legs: 'feet',
  legSx: 1.2,
  arms: 'paws',
  marks: 'spots',
  eyeStyle: 'big',
  eyeR: 0.26,
  eyeDy: -1,
  iris: '#3E7A2E',
  mouth: 'none',
  overlay: (t) => {
    const { cx, cy, r } = t.rig.head;
    const bump = (x: number): string =>
      `<circle cx="${f(x)}" cy="${f(cy - r * 0.34)}" r="${f(r * 0.44)}" fill="${t.k.head}"/>` +
      `<circle cx="${f(x - r * 0.1)}" cy="${f(cy - r * 0.44)}" r="${f(r * 0.16)}" fill="#FFF" opacity=".3"/>`;
    return {
      headBase: bump(t.rig.eyes[0]) + bump(t.rig.eyes[2]),
      mouth:
        `<path d="M${f(cx - r * 0.72)} ${f(cy + r * 0.5)} q${f(r * 0.72)} ${f(r * 0.62)} ${f(r * 1.44)} 0" fill="none" stroke="${t.k.ink}" stroke-width="3.2" stroke-linecap="round"/>` +
        `<path d="M${f(cx - r * 0.5)} ${f(cy + r * 0.62)} q${f(r * 0.5)} ${f(r * 0.3)} ${f(r)} 0" fill="#FFF" opacity=".14"/>`,
    };
  },
};

const cat: ToySpec = {
  body: 'blob',
  head: 'round',
  headSx: 1.02,
  headSy: 0.94,
  muzzle: 'feline',
  ears: 'tri',
  earRot: 4,
  tail: 'long',
  legs: 'feet',
  arms: 'paws',
  marks: 'belly',
  eyeStyle: 'big',
  eyeR: 0.19,
  iris: '#6FB13F',
  mouth: 'cat',
  overlay: (t) => {
    const { cx, cy, r } = t.rig.head;
    const stripe = (dx: number, h: number): string =>
      `<path d="M${f(cx + dx)} ${f(cy - r * 0.74)} v${f(h)}" stroke="${shift(t.pal.shade, 2, 6, -12)}" stroke-width="3.4" stroke-linecap="round" opacity=".55"/>`;
    return {
      headBase: stripe(-r * 0.26, r * 0.34) + stripe(0, r * 0.44) + stripe(r * 0.26, r * 0.34),
      bodyMarkings:
        `<ellipse cx="100" cy="${f(t.by + t.bry * 0.24)}" rx="${f(t.brx * 0.4)}" ry="${f(t.bry * 0.4)}" fill="${t.k.belly}" opacity=".8" filter="url(#${t.k.uid}-b5)"/>` +
        `<path d="M${f(t.bx + t.brx * 0.72)} ${f(t.by - t.bry * 0.1)} q${f(t.brx * 0.3)} ${f(t.bry * 0.1)} ${f(t.brx * 0.42)} ${f(t.bry * 0.42)}" stroke="${shift(t.pal.shade, 2, 6, -12)}" stroke-width="4" fill="none" opacity=".5" stroke-linecap="round"/>`,
    };
  },
};

const corgi: ToySpec = {
  body: 'pear',
  bodySx: 1.05,
  head: 'round',
  headSx: 1.0,
  muzzle: 'snout',
  ears: 'tri',
  earRot: 8,
  earScale: 1.15,
  tail: 'stub',
  legs: 'feet',
  legSx: 0.86,
  arms: 'paws',
  marks: 'blaze',
  eyeStyle: 'big',
  eyeR: 0.18,
  iris: '#7A4A22',
  mouth: 'open',
  overlay: (t) => {
    const { cx, cy, r } = t.rig.head;
    return {
      headBase:
        `<path d="M${f(cx)} ${f(cy - r * 0.8)} C${f(cx - r * 0.16)} ${f(cy - r * 0.4)}, ${f(cx - r * 0.2)} ${f(cy + r * 0.2)}, ${f(cx)} ${f(cy + r * 0.5)} C${f(cx + r * 0.2)} ${f(cy + r * 0.2)}, ${f(cx + r * 0.16)} ${f(cy - r * 0.4)}, ${f(cx)} ${f(cy - r * 0.8)} Z" fill="${t.pal.belly}" opacity=".92"/>` +
        topLight(cx - r * 0.32, cy - r * 0.5, r * 0.2, r * 0.1, 0.3),
      bodyMarkings:
        `<ellipse cx="100" cy="${f(t.by + t.bry * 0.1)}" rx="${f(t.brx * 0.46)}" ry="${f(t.bry * 0.62)}" fill="${t.k.belly}" opacity=".92" filter="url(#${t.k.uid}-b5)"/>`,
    };
  },
};

const penguin: ToySpec = {
  body: 'tall',
  bodySx: 0.94,
  head: 'round',
  headSx: 1.02,
  headSy: 0.94,
  muzzle: 'beak',
  ears: 'none',
  tail: 'stub',
  legs: 'webbed',
  arms: 'flippers',
  marks: 'none',
  eyeR: 0.13,
  mouth: 'none',
  overlay: (t) => ({
    bodyMarkings:
      `<path d="M${f(t.bx - t.brx * 0.62)} ${f(t.by - t.bry * 0.62)} C${f(t.bx - t.brx * 0.5)} ${f(t.by + t.bry * 0.9)}, ${f(t.bx + t.brx * 0.5)} ${f(t.by + t.bry * 0.9)}, ${f(t.bx + t.brx * 0.62)} ${f(t.by - t.bry * 0.62)} C${f(t.bx + t.brx * 0.2)} ${f(t.by - t.bry * 0.78)}, ${f(t.bx - t.brx * 0.2)} ${f(t.by - t.bry * 0.78)}, ${f(t.bx - t.brx * 0.62)} ${f(t.by - t.bry * 0.62)} Z" fill="${t.k.belly}" opacity=".96"/>` +
      `<ellipse cx="${f(t.bx)}" cy="${f(t.by + t.bry * 0.1)}" rx="${f(t.brx * 0.44)}" ry="${f(t.bry * 0.62)}" fill="${t.k.belly}" opacity=".5"/>`,
  }),
};

const bunny: ToySpec = {
  body: 'blob',
  head: 'round',
  headSx: 1.0,
  muzzle: 'blunt',
  ears: 'tall',
  earScale: 1.1,
  earRot: 2,
  tail: 'stub',
  legs: 'feet',
  arms: 'paws',
  marks: 'belly',
  eyeStyle: 'big',
  eyeR: 0.19,
  iris: '#C77A96',
  mouth: 'smile',
  overlay: (t) => {
    const { cx, cy, r } = t.rig.head;
    return {
      mouth:
        `<rect x="${f(cx - r * 0.1)}" y="${f(cy + r * 0.5)}" width="${f(r * 0.09)}" height="${f(r * 0.14)}" rx="1.8" fill="#FFFDF8" stroke="${t.k.ink}" stroke-width="1"/>` +
        `<rect x="${f(cx + r * 0.01)}" y="${f(cy + r * 0.5)}" width="${f(r * 0.09)}" height="${f(r * 0.14)}" rx="1.8" fill="#FFFDF8" stroke="${t.k.ink}" stroke-width="1"/>`,
      tailBack: `<circle cx="${f(t.bx + t.brx * 0.92)}" cy="${f(t.by + t.bry * 0.22)}" r="${f(t.brx * 0.2)}" fill="${t.k.belly}"/>` + topLight(t.bx + t.brx * 0.86, t.by + t.bry * 0.12, t.brx * 0.07, t.brx * 0.05, 0.5),
    };
  },
};

const shark: ToySpec = {
  body: 'blob',
  head: 'wedge',
  headSx: 1.04,
  headSy: 0.88,
  muzzle: 'grin',
  ears: 'none',
  tail: 'fin',
  legs: 'none',
  arms: 'flippers',
  marks: 'belly',
  eyeR: 0.17,
  mouth: 'none',
  overlay: (t) => {
    const { cx, cy, r } = t.rig.head;
    const fin = shift(t.pal.shade, -4, 2, -10);
    // A sneaker is part of the character, so it gets the same material pass as
    // the body: ramp fill, sealed toe cap, sole rim, eyelets and a contact AO.
    const sneaker = (x: number, y: number, flip: 1 | -1): string =>
      `<g transform="translate(${f(x)} ${f(y)}) scale(${f(flip)} 1)">` +
      `<ellipse cx="0" cy="10" rx="20" ry="4.5" fill="${t.k.crease}" opacity=".3" filter="url(#${t.k.uid}-b5)"/>` +
      `<path d="M-17 -8 q0 -12 11 -12 h10 q8 0 9 9 l2 12 q0 6 -8 6 h-17 q-7 0 -7 -6 Z" fill="url(#${t.k.uid}-belly)"/>` +
      `<path d="M-17 -8 q0 -12 11 -12 h5 q-3 6 -3 12 l1 15 h-9 q-5 0 -5 -6 Z" fill="#FFFFFF" opacity=".55"/>` +
      `<path d="M-17 3 h31 q4 0 4 4 q0 5 -7 5 h-21 q-8 0 -7 -6 Z" fill="${t.pal.accent2}"/>` +
      `<path d="M-18 8 h34 q2 0 2 3 q0 3 -4 3 h-30 q-4 0 -4 -3 q0 -3 4 -3 Z" fill="#F4F7FA"/>` +
      `<path d="M-19 11 h36" stroke="${shift(t.pal.accent2, 0, 0, -22)}" stroke-width="1.4" opacity=".8"/>` +
      `<path d="M-6 -6 h10 M-6 -2 h10 M-6 2 h7" stroke="${t.k.ink}" stroke-width="1.2" opacity=".45" stroke-linecap="round"/>` +
      `<ellipse cx="4" cy="-6" rx="4.6" ry="2.6" fill="#FFF" opacity=".5"/>` +
      `<circle cx="10" cy="-1" r="2.2" fill="${t.pal.accent}"/>` +
      `</g>`;
    return {
      tailBack:
        // caudal fin behind the body
        `<g class="kc-sway kc-tail">` +
        `<path d="M${f(t.bx + t.brx * 0.6)} ${f(t.by + t.bry * 0.12)} C${f(t.bx + t.brx * 1.25)} ${f(t.by + t.bry * 0.2)}, ${f(t.bx + t.brx * 1.5)} ${f(t.by - t.bry * 0.4)}, ${f(t.bx + t.brx * 1.34)} ${f(t.by - t.bry * 0.9)} L${f(t.bx + t.brx * 0.86)} ${f(t.by - t.bry * 0.34)} C${f(t.bx + t.brx * 1.1)} ${f(t.by - t.bry * 0.1)}, ${f(t.bx + t.brx * 0.9)} ${f(t.by + t.bry * 0.16)}, ${f(t.bx + t.brx * 0.6)} ${f(t.by + t.bry * 0.12)} Z" fill="${fin}"/>` +
        `<path d="M${f(t.bx + t.brx * 0.9)} ${f(t.by - t.bry * 0.2)} C${f(t.bx + t.brx * 1.15)} ${f(t.by - t.bry * 0.34)}, ${f(t.bx + t.brx * 1.24)} ${f(t.by - t.bry * 0.56)}, ${f(t.bx + t.brx * 1.28)} ${f(t.by - t.bry * 0.78)}" stroke="${t.k.rim}" stroke-width="2.4" fill="none" opacity=".4"/>` +
        `</g>`,
      ears:
        // the species tell is a dorsal fin on the back, not horns on the head
        `<g class="kc-sway kc-tail"><path d="M${f(t.bx + t.brx * 0.16)} ${f(t.by - t.bry * 0.84)} L${f(t.bx + t.brx * 0.4)} ${f(t.by - t.bry * 1.66)} L${f(t.bx + t.brx * 0.62)} ${f(t.by - t.bry * 0.7)} Z" fill="${fin}"/>` +
        `<path d="M${f(t.bx + t.brx * 0.3)} ${f(t.by - t.bry * 0.94)} L${f(t.bx + t.brx * 0.4)} ${f(t.by - t.bry * 1.5)}" stroke="${t.k.rim}" stroke-width="2.2" fill="none" opacity=".38"/></g>` +
        // gill slits, tucked at the jaw line
        `<g stroke="${t.k.crease}" stroke-width="2.2" opacity=".5" stroke-linecap="round">` +
        `<path d="M${f(cx - r * 0.9)} ${f(cy + r * 0.24)} q${f(-3)} ${f(r * 0.14)} 0 ${f(r * 0.28)}"/>` +
        `<path d="M${f(cx - r * 0.78)} ${f(cy + r * 0.28)} q${f(-3)} ${f(r * 0.13)} 0 ${f(r * 0.26)}"/>` +
        `<path d="M${f(cx - r * 0.66)} ${f(cy + r * 0.32)} q${f(-3)} ${f(r * 0.12)} 0 ${f(r * 0.24)}"/>` +
        `</g>`,
      legs: sneaker(76, 174, -1) + sneaker(124, 174, 1) + sneaker(100, 170, 1),
      muzzle:
        `<path d="M${f(cx - r * 0.58)} ${f(cy + r * 0.28)} Q${f(cx)} ${f(cy + r * 0.66)} ${f(cx + r * 0.58)} ${f(cy + r * 0.28)} Q${f(cx)} ${f(cy + r * 0.94)} ${f(cx - r * 0.58)} ${f(cy + r * 0.28)} Z" fill="${shift(t.k.ink, 0, 0, 6)}"/>` +
        `<path d="M${f(cx - r * 0.5)} ${f(cy + r * 0.36)} L${f(cx + r * 0.5)} ${f(cy + r * 0.36)} L${f(cx + r * 0.36)} ${f(cy + r * 0.56)} L${f(cx - r * 0.36)} ${f(cy + r * 0.56)} Z" fill="#FFFDF8"/>` +
        `<path d="M${f(cx - r * 0.36)} ${f(cy + r * 0.56)} L${f(cx + r * 0.36)} ${f(cy + r * 0.56)}" stroke="${t.k.crease}" stroke-width="1.2" opacity=".5"/>` +
        `<ellipse cx="${f(cx)}" cy="${f(cy + r * 0.42)}" rx="${f(r * 0.3)}" ry="${f(r * 0.07)}" fill="#FFF" opacity=".25"/>`,
    };
  },
};

const ballerina: ToySpec = {
  body: 'tall',
  bodySx: 0.9,
  head: 'round',
  headSx: 1.04,
  headSy: 0.96,
  muzzle: 'tiny',
  ears: 'none',
  tail: 'none',
  legs: 'feet',
  legSx: 0.8,
  arms: 'paws',
  marks: 'none',
  eyeStyle: 'big',
  eyeR: 0.2,
  iris: '#7A4A2A',
  mouth: 'smile',
  blush: true,
  overlay: (t) => {
    const cupPink = shift(t.pal.accent, 0, 2, -4);
    const tutu = (y: number, w: number, h: number, op: number): string =>
      `<path d="M${f(t.bx - w)} ${f(y)} Q${f(t.bx)} ${f(y + h)} ${f(t.bx + w)} ${f(y)} Q${f(t.bx + w * 1.12)} ${f(y - h * 0.16)} ${f(t.bx + w * 0.82)} ${f(y - h * 0.24)} Q${f(t.bx)} ${f(y + h * 0.28)} ${f(t.bx - w * 0.82)} ${f(y - h * 0.24)} Q${f(t.bx - w * 1.12)} ${f(y - h * 0.16)} ${f(t.bx - w)} ${f(y)} Z" fill="${op < 1 ? '#FFFFFF' : cupPink}" opacity="${f(op)}"/>`;
    return {
      // cup handle, rim and mocha crema — she is a cappuccino first
      bodyBase:
        `<path d="M${f(t.bx + t.brx * 0.86)} ${f(t.by - t.bry * 0.5)} q${f(t.brx * 0.52)} ${f(t.bry * 0.06)} ${f(t.brx * 0.42)} ${f(t.bry * 0.5)} q${f(-t.brx * 0.06)} ${f(t.bry * 0.34)} ${f(-t.brx * 0.44)} ${f(t.bry * 0.3)}" fill="none" stroke="url(#${t.k.uid}-accent)" stroke-width="${f(t.brx * 0.13)}" stroke-linecap="round" opacity=".95"/>` +
        `<ellipse cx="${f(t.bx)}" cy="${f(t.by - t.bry * 0.82)}" rx="${f(t.brx * 0.66)}" ry="${f(t.brx * 0.22)}" fill="${shift(t.pal.base, 0, -8, 6)}"/>` +
        `<ellipse cx="${f(t.bx)}" cy="${f(t.by - t.bry * 0.86)}" rx="${f(t.brx * 0.56)}" ry="${f(t.brx * 0.17)}" fill="${t.pal.belly}"/>` +
        `<ellipse cx="${f(t.bx - t.brx * 0.16)}" cy="${f(t.by - t.bry * 0.9)}" rx="${f(t.brx * 0.24)}" ry="${f(t.brx * 0.07)}" fill="#FFF" opacity=".35"/>`,
      bodyMarkings:
        // mocha band with the heart in the crema + layered saucer tutu
        `<path d="M${f(t.bx - t.brx * 0.96)} ${f(t.by - t.bry * 0.46)} q${f(t.brx * 0.96)} ${f(t.bry * 0.18)} ${f(t.brx * 1.92)} 0 l0 ${f(t.bry * 0.3)} q${f(-t.brx * 0.96)} ${f(t.bry * 0.18)} ${f(-t.brx * 1.92)} 0 Z" fill="${t.pal.belly}" opacity=".95"/>` +
        `<path d="M${f(t.bx)} ${f(t.by - t.bry * 0.24)} c-8 -7 -13 1 -8 7 c2 2 5 4 8 6 c2 -2 5 -4 7 -6 c5 -6 0 -14 -7 -7 Z" fill="${shift(t.pal.base, 0, -10, 10)}" opacity=".92"/>` +
        tutu(t.by + t.bry * 0.54, t.brx * 1.5, t.bry * 0.46, 0.5) +
        tutu(t.by + t.bry * 0.48, t.brx * 1.26, t.bry * 0.38, 0.75) +
        tutu(t.by + t.bry * 0.42, t.brx * 1.0, t.bry * 0.3, 1) +
        `<ellipse cx="${f(t.bx)}" cy="${f(t.by + t.bry * 0.62)}" rx="${f(t.brx * 1.55)}" ry="${f(t.bry * 0.14)}" fill="${t.pal.accent2}" opacity=".55"/>`,
      legs:
        `<g>` +
        `<ellipse cx="${f(86)}" cy="${f(174)}" rx="10" ry="6" fill="${cupPink}"/>` +
        `<ellipse cx="${f(114)}" cy="${f(174)}" rx="10" ry="6" fill="${cupPink}"/>` +
        `<path d="M82 154 l-3 16 M90 154 l3 16 M118 154 l-3 16 M126 154 l3 16" stroke="${cupPink}" stroke-width="2" opacity=".85"/>` +
        `<ellipse cx="84" cy="171" rx="4" ry="1.8" fill="#FFF" opacity=".45"/>` +
        `</g>`,
      fx:
        // steam curls: the one motion cue that says "hot drink ballerina"
        `<g fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" opacity=".55">` +
        `<path d="M${f(t.rig.head.cx - 14)} ${f(t.rig.head.cy - t.rig.head.r * 1.2)} q-6 -8 0 -16 q6 -8 0 -14"/>` +
        `<path d="M${f(t.rig.head.cx + 10)} ${f(t.rig.head.cy - t.rig.head.r * 1.28)} q6 -8 0 -15 q-6 -7 0 -12"/>` +
        `</g>`,
    };
  },
};

const chimp: ToySpec = {
  body: 'blob',
  head: 'round',
  headSx: 1.0,
  muzzle: 'snout',
  ears: 'round',
  earScale: 1.1,
  tail: 'none',
  legs: 'feet',
  arms: 'paws',
  marks: 'none',
  eyeStyle: 'big',
  eyeR: 0.17,
  iris: '#5A3A1C',
  mouth: 'grin',
  overlay: (t) => {
    const { cx, cy, r } = t.rig.head;
    const fur = t.pal.accent;
    const skin = t.pal.belly;
    return {
      headBase:
        // brown fur cap and the tan face mask that makes a chimp a chimp
        `<path d="M${f(cx - r * 0.96)} ${f(cy - r * 0.1)} C${f(cx - r * 0.96)} ${f(cy - r * 1.06)}, ${f(cx + r * 0.96)} ${f(cy - r * 1.06)}, ${f(cx + r * 0.96)} ${f(cy - r * 0.1)} C${f(cx + r * 0.7)} ${f(cy - r * 0.62)}, ${f(cx - r * 0.7)} ${f(cy - r * 0.62)}, ${f(cx - r * 0.96)} ${f(cy - r * 0.1)} Z" fill="${fur}" opacity=".95"/>` +
        `<path d="M${f(cx - r * 0.6)} ${f(cy + r * 0.06)} C${f(cx - r * 0.58)} ${f(cy - r * 0.56)}, ${f(cx + r * 0.58)} ${f(cy - r * 0.56)}, ${f(cx + r * 0.6)} ${f(cy + r * 0.06)} C${f(cx + r * 0.5)} ${f(cy + r * 0.62)}, ${f(cx - r * 0.5)} ${f(cy + r * 0.62)}, ${f(cx - r * 0.6)} ${f(cy + r * 0.06)} Z" fill="${skin}"/>` +
        `<path d="M${f(cx - r * 0.42)} ${f(cy - r * 0.4)} q${f(r * 0.42)} ${f(-r * 0.2)} ${f(r * 0.84)} 0" stroke="${shift(fur, 0, 0, -16)}" stroke-width="3.4" fill="none" stroke-linecap="round" opacity=".6"/>` +
        `<ellipse cx="${f(cx - r * 0.46)}" cy="${f(cy - r * 0.34)}" rx="${f(r * 0.2)}" ry="${f(r * 0.08)}" fill="#FFF" opacity=".18"/>`,
      ears:
        // ears sit at the SIDE of the skull, not on top
        `<circle cx="${f(cx - r * 0.98)}" cy="${f(cy + r * 0.02)}" r="${f(r * 0.24)}" fill="${fur}"/>` +
        `<circle cx="${f(cx - r * 0.96)}" cy="${f(cy + r * 0.04)}" r="${f(r * 0.13)}" fill="${shift(skin, 0, 0, -8)}" opacity=".85"/>` +
        `<circle cx="${f(cx + r * 0.98)}" cy="${f(cy + r * 0.02)}" r="${f(r * 0.24)}" fill="${fur}"/>` +
        `<circle cx="${f(cx + r * 0.96)}" cy="${f(cy + r * 0.04)}" r="${f(r * 0.13)}" fill="${shift(skin, 0, 0, -8)}" opacity=".85"/>`,
      bodyMarkings:
        // the banana peel: yellow outer panels, brown chimp torso showing through
        `<ellipse cx="${f(t.bx)}" cy="${f(t.by + t.bry * 0.06)}" rx="${f(t.brx * 0.46)}" ry="${f(t.bry * 0.52)}" fill="${fur}"/>` +
        `<path d="M${f(t.bx - t.brx * 1.0)} ${f(t.by - t.bry * 0.5)} C${f(t.bx - t.brx * 1.22)} ${f(t.by + t.bry * 0.5)}, ${f(t.bx - t.brx * 0.56)} ${f(t.by + t.bry * 0.74)}, ${f(t.bx - t.brx * 0.34)} ${f(t.by + t.bry * 0.4)} C${f(t.bx - t.brx * 0.66)} ${f(t.by + t.bry * 0.1)}, ${f(t.bx - t.brx * 0.7)} ${f(t.by - t.bry * 0.3)}, ${f(t.bx - t.brx * 1.0)} ${f(t.by - t.bry * 0.5)} Z" fill="url(#${t.k.uid}-accent)" opacity=".97"/>` +
        `<path d="M${f(t.bx + t.brx * 1.0)} ${f(t.by - t.bry * 0.5)} C${f(t.bx + t.brx * 1.22)} ${f(t.by + t.bry * 0.5)}, ${f(t.bx + t.brx * 0.56)} ${f(t.by + t.bry * 0.74)}, ${f(t.bx + t.brx * 0.34)} ${f(t.by + t.bry * 0.4)} C${f(t.bx + t.brx * 0.66)} ${f(t.by + t.bry * 0.1)}, ${f(t.bx + t.brx * 0.7)} ${f(t.by - t.bry * 0.3)}, ${f(t.bx + t.brx * 1.0)} ${f(t.by - t.bry * 0.5)} Z" fill="url(#${t.k.uid}-accent)" opacity=".97"/>` +
        `<path d="M${f(t.bx - t.brx * 0.94)} ${f(t.by - t.bry * 0.42)} C${f(t.bx - t.brx * 1.06)} ${f(t.by + t.bry * 0.2)}, ${f(t.bx - t.brx * 0.7)} ${f(t.by + t.bry * 0.5)}, ${f(t.bx - t.brx * 0.58)} ${f(t.by + t.bry * 0.42)}" stroke="${shift(t.pal.accent2, 0, 0, 8)}" stroke-width="2" fill="none" opacity=".55"/>` +
        `<path d="M${f(t.bx + t.brx * 0.94)} ${f(t.by - t.bry * 0.42)} C${f(t.bx + t.brx * 1.06)} ${f(t.by + t.bry * 0.2)}, ${f(t.bx + t.brx * 0.7)} ${f(t.by + t.bry * 0.5)}, ${f(t.bx + t.brx * 0.58)} ${f(t.by + t.bry * 0.42)}" stroke="${shift(t.pal.accent2, 0, 0, 8)}" stroke-width="2" fill="none" opacity=".55"/>` +
        `<ellipse cx="${f(t.bx)}" cy="${f(t.by + t.bry * 0.3)}" rx="${f(t.brx * 0.3)}" ry="${f(t.bry * 0.3)}" fill="${shift(skin, 0, 4, 6)}" opacity=".8"/>`,
    };
  },
};

const pug: ToySpec = {
  body: 'blob',
  bodySx: 1.02,
  head: 'wide',
  headSx: 1.06,
  headSy: 0.94,
  muzzle: 'flat',
  ears: 'flop',
  tail: 'curl',
  legs: 'feet',
  arms: 'paws',
  marks: 'mask',
  eyeStyle: 'none',
  mouth: 'open',
  overlay: (t) => {
    const { cx, cy, r } = t.rig.head;
    // Derpy on purpose, but the eyes are still material: radial iris, lid
    // shadow, and two ranked catch-lights so they belong to the set.
    const eye = (x: number, rr: number, px: number): string =>
      `<ellipse cx="${f(x)}" cy="${f(cy + r * 0.04)}" rx="${f(rr * 1.04)}" ry="${f(rr * 1.1)}" fill="#000" opacity=".12" filter="url(#${t.k.uid}-b2)"/>` +
      `<circle cx="${f(x)}" cy="${f(cy + r * 0.02)}" r="${f(rr)}" fill="#FFFDF8" stroke="${t.k.ink}" stroke-width="1.3"/>` +
      `<circle cx="${f(x + px)}" cy="${f(cy + r * 0.06)}" r="${f(rr * 0.52)}" fill="url(#${t.k.uid}-eye)"/>` +
      `<circle cx="${f(x + px - rr * 0.18)}" cy="${f(cy - rr * 0.16)}" r="${f(rr * 0.2)}" fill="#FFF"/>` +
      `<circle cx="${f(x + px + rr * 0.2)}" cy="${f(cy + rr * 0.22)}" r="${f(rr * 0.1)}" fill="#FFF" opacity=".8"/>`;
    return {
      eyes:
        `<g class="kc-eyes">` +
        eye(t.rig.eyes[0], r * 0.24, -r * 0.05) +
        eye(t.rig.eyes[2], r * 0.19, r * 0.06) +
        `</g>`,
      headBase:
        `<path d="M${f(cx - r * 0.5)} ${f(cy - r * 0.5)} q${f(r * 0.2)} ${f(-r * 0.14)} ${f(r * 0.4)} 0 M${f(cx - r * 0.44)} ${f(cy - r * 0.3)} q${f(r * 0.18)} ${f(-r * 0.12)} ${f(r * 0.36)} 0" stroke="${shift(t.pal.shade, 0, 0, -14)}" stroke-width="3.2" fill="none" stroke-linecap="round" opacity=".55"/>`,
      muzzle: `<ellipse cx="${f(cx)}" cy="${f(cy + r * 0.42)}" rx="${f(r * 0.4)}" ry="${f(r * 0.26)}" fill="${t.k.muz}"/>`,
    };
  },
};

const trex: ToySpec = {
  body: 'tall',
  bodySx: 0.94,
  head: 'boxy',
  headSx: 1.12,
  headSy: 0.9,
  muzzle: 'grin',
  ears: 'none',
  tail: 'club',
  legs: 'feet',
  legSx: 1.1,
  arms: 'tiny',
  marks: 'belly',
  eyeR: 0.16,
  mouth: 'none',
  overlay: (t) => {
    const { cx, cy, r } = t.rig.head;
    const spike = (x: number, h: number): string =>
      `<path d="M${f(x - h * 0.34)} ${f(cy - r * 0.9)} L${f(x)} ${f(cy - r * 0.9 - h)} L${f(x + h * 0.34)} ${f(cy - r * 0.9)} Z" fill="${shift(t.pal.accent, -6, 4, -8)}"/>`;
    return {
      headBase: spike(cx - r * 0.34, r * 0.3) + spike(cx + r * 0.3, r * 0.24),
      ears:
        `<path d="M${f(t.bx - t.brx * 0.6)} ${f(t.by - t.bry * 0.8)} L${f(t.bx - t.brx * 0.5)} ${f(t.by - t.bry * 1.3)} L${f(t.bx - t.brx * 0.3)} ${f(t.by - t.bry * 0.9)} Z" fill="${shift(t.pal.accent, -6, 4, -8)}"/>` +
        `<path d="M${f(t.bx - t.brx * 0.2)} ${f(t.by - t.bry * 0.94)} L${f(t.bx)} ${f(t.by - t.bry * 1.42)} L${f(t.bx + t.brx * 0.2)} ${f(t.by - t.bry * 0.94)} Z" fill="${shift(t.pal.accent, -6, 4, -8)}"/>`,
      // A mouth, not a sticker: dark cavity with its own shading, an upper
      // tooth row that follows the jaw curve, and a tongue in the shadow.
      muzzle:
        `<path d="M${f(cx - r * 0.56)} ${f(cy + r * 0.22)} Q${f(cx)} ${f(cy + r * 0.56)} ${f(cx + r * 0.56)} ${f(cy + r * 0.22)} Q${f(cx + r * 0.46)} ${f(cy + r * 0.92)} ${f(cx)} ${f(cy + r * 0.96)} Q${f(cx - r * 0.46)} ${f(cy + r * 0.92)} ${f(cx - r * 0.56)} ${f(cy + r * 0.22)} Z" fill="${shift(t.pal.ink, 0, 0, 10)}"/>` +
        `<path d="M${f(cx - r * 0.4)} ${f(cy + r * 0.66)} Q${f(cx)} ${f(cy + r * 0.82)} ${f(cx + r * 0.4)} ${f(cy + r * 0.66)} Q${f(cx)} ${f(cy + r * 0.9)} ${f(cx - r * 0.4)} ${f(cy + r * 0.66)} Z" fill="${shift(t.pal.cheek, 0, 4, -18)}" opacity=".7"/>` +
        `<path d="M${f(cx - r * 0.5)} ${f(cy + r * 0.28)} Q${f(cx)} ${f(cy + r * 0.6)} ${f(cx + r * 0.5)} ${f(cy + r * 0.28)} Q${f(cx + r * 0.42)} ${f(cy + r * 0.42)} ${f(cx + r * 0.3)} ${f(cy + r * 0.44)} L${f(cx + r * 0.2)} ${f(cy + r * 0.34)} L${f(cx + r * 0.1)} ${f(cy + r * 0.46)} L${f(cx)} ${f(cy + r * 0.36)} L${f(cx - r * 0.1)} ${f(cy + r * 0.46)} L${f(cx - r * 0.2)} ${f(cy + r * 0.34)} L${f(cx - r * 0.3)} ${f(cy + r * 0.44)} Q${f(cx - r * 0.42)} ${f(cy + r * 0.42)} ${f(cx - r * 0.5)} ${f(cy + r * 0.28)} Z" fill="#FFFDF3"/>` +
        `<path d="M${f(cx - r * 0.3)} ${f(cy + r * 0.34)} l${f(r * 0.06)} ${f(r * 0.1)} M${f(cx)} ${f(cy + r * 0.36)} l0 ${f(r * 0.1)} M${f(cx + r * 0.3)} ${f(cy + r * 0.34)} l${f(-r * 0.06)} ${f(r * 0.1)}" stroke="${t.k.crease}" stroke-width="1.2" opacity=".4"/>`,
      fx: `<path d="M${f(cx - r * 0.34)} ${f(cy + r * 0.3)} q${f(r * 0.34)} ${f(r * 0.18)} ${f(r * 0.68)} 0" fill="none" stroke="${t.k.ink}" stroke-width="2" stroke-linecap="round" opacity=".5"/>`,
    };
  },
};

/* ---------------------------------------------------------------- wave 2 */

const duck: ToySpec = {
  body: 'pear',
  bodySx: 1.0,
  head: 'round',
  headSx: 1.02,
  muzzle: 'beak',
  ears: 'none',
  tail: 'stub',
  legs: 'webbed',
  arms: 'flippers',
  marks: 'belly',
  eyeR: 0.14,
  iris: '#3A2A18',
  mouth: 'none',
  overlay: (t) => {
    const { cx, cy, r } = t.rig.head;
    return {
      headBase:
        `<path d="M${f(cx - r * 0.12)} ${f(cy - r * 0.94)} q${f(-r * 0.05)} ${f(-r * 0.42)} ${f(r * 0.1)} ${f(-r * 0.5)} q${f(r * 0.2)} ${f(r * 0.24)} ${f(r * 0.12)} ${f(r * 0.52)} Z" fill="${t.k.head}"/>` +
        `<path d="M${f(cx + r * 0.1)} ${f(cy - r * 0.96)} q${f(r * 0.2)} ${f(-r * 0.3)} ${f(r * 0.34)} ${f(-r * 0.34)} q${f(-r * 0.02)} ${f(r * 0.3)} ${f(-r * 0.16)} ${f(r * 0.44)} Z" fill="${shift(t.pal.base, 0, 0, -8)}"/>`,
      bodyMarkings:
        `<ellipse cx="${f(t.bx - t.brx * 0.02)}" cy="${f(t.by + t.bry * 0.16)}" rx="${f(t.brx * 0.46)}" ry="${f(t.bry * 0.5)}" fill="${t.k.belly}" opacity=".88" filter="url(#${t.k.uid}-b5)"/>`,
      // A duck bill is wide and flat: give it mass and a nostril, not a wedge.
      muzzle:
        `<path d="M${f(cx - r * 0.46)} ${f(cy + r * 0.2)} Q${f(cx)} ${f(cy + r * 0.04)} ${f(cx + r * 0.46)} ${f(cy + r * 0.2)} Q${f(cx + r * 0.4)} ${f(cy + r * 0.62)} ${f(cx)} ${f(cy + r * 0.66)} Q${f(cx - r * 0.4)} ${f(cy + r * 0.62)} ${f(cx - r * 0.46)} ${f(cy + r * 0.2)} Z" fill="url(#${t.k.uid}-accent)"/>` +
        `<path d="M${f(cx - r * 0.4)} ${f(cy + r * 0.36)} Q${f(cx)} ${f(cy + r * 0.24)} ${f(cx + r * 0.4)} ${f(cy + r * 0.36)} Q${f(cx + r * 0.3)} ${f(cy + r * 0.48)} ${f(cx)} ${f(cy + r * 0.5)} Q${f(cx - r * 0.3)} ${f(cy + r * 0.48)} ${f(cx - r * 0.4)} ${f(cy + r * 0.36)} Z" fill="${shift(t.pal.accent, 0, 0, -18)}" opacity=".75"/>` +
        `<ellipse cx="${f(cx - r * 0.14)}" cy="${f(cy + r * 0.26)}" rx="${f(r * 0.06)}" ry="${f(r * 0.04)}" fill="${shift(t.pal.accent, 0, 0, -28)}" opacity=".7"/>` +
        `<ellipse cx="${f(cx + r * 0.14)}" cy="${f(cy + r * 0.26)}" rx="${f(r * 0.06)}" ry="${f(r * 0.04)}" fill="${shift(t.pal.accent, 0, 0, -28)}" opacity=".7"/>` +
        `<ellipse cx="${f(cx - r * 0.2)}" cy="${f(cy + r * 0.2)}" rx="${f(r * 0.14)}" ry="${f(r * 0.04)}" fill="#FFF" opacity=".35"/>`,
    };
  },
};

const goat: ToySpec = {
  body: 'blob',
  head: 'wedge',
  headSx: 0.98,
  muzzle: 'snout',
  ears: 'flop',
  earScale: 1.45,
  earRot: 34,
  tail: 'stub',
  legs: 'hoof',
  arms: 'paws',
  marks: 'blaze',
  eyeStyle: 'big',
  eyeR: 0.15,
  iris: '#8A7A2E',
  mouth: 'smile',
  overlay: (t) => {
    const { cx, cy, r } = t.rig.head;
    const hornCol = shift(t.pal.accent, 4, 6, -18);
    return {
      headBase:
        // goat horns are the species marker, so they get real contrast against
        // the cream fur instead of blending in
        horn(cx - r * 0.42, cy - r * 0.8, r * 0.94, r * 0.22, -26, hornCol, '#FFF3DC', 0.7) +
        horn(cx + r * 0.42, cy - r * 0.8, r * 0.94, r * 0.22, 26, hornCol, '#FFF3DC', 0.7) +
        `<path d="M${f(cx - r * 0.6)} ${f(cy - r * 0.66)} q${f(r * 0.24)} ${f(-r * 0.16)} ${f(r * 0.46)} ${f(-r * 0.04)} M${f(cx + r * 0.14)} ${f(cy - r * 0.7)} q${f(r * 0.24)} ${f(-r * 0.12)} ${f(r * 0.46)} ${f(0)}" stroke="${shift(hornCol, 0, 0, -10)}" stroke-width="2" fill="none" opacity=".6"/>`,
      mouth:
        // chin beard, in the darker horn tone so it reads as hair not a tooth
        `<path d="M${f(cx - r * 0.16)} ${f(cy + r * 0.64)} q${f(r * 0.04)} ${f(r * 0.3)} ${f(r * 0.16)} ${f(r * 0.36)} q${f(r * 0.12)} ${f(-r * 0.02)} ${f(r * 0.14)} ${f(-r * 0.34)} q${f(-r * 0.06)} ${f(r * 0.1)} ${f(-r * 0.3)} ${f(-r * 0.02)} Z" fill="${shift(hornCol, 0, -6, 14)}"/>`,
      fx:
        `<path d="M${f(cx + r * 0.5)} ${f(cy - r * 0.52)} q${f(r * 0.12)} ${f(-r * 0.06)} ${f(r * 0.16)} ${f(r * 0.04)}" stroke="${shift(t.pal.shade, 0, 0, -12)}" stroke-width="2" fill="none" opacity=".5"/>`,
    };
  },
};

const puffin: ToySpec = {
  body: 'tall',
  bodySx: 0.92,
  head: 'round',
  headSx: 1.04,
  muzzle: 'beak',
  ears: 'none',
  tail: 'stub',
  legs: 'webbed',
  arms: 'flippers',
  marks: 'none',
  eyeStyle: 'big',
  eyeR: 0.15,
  iris: '#2A1A14',
  mouth: 'none',
  overlay: (t) => {
    const { cx, cy, r } = t.rig.head;
    const by = cy + r * 0.3;
    const billW = r * 0.86;
    const billH = r * 0.92;
    return {
      // Big triangular bill with a blue-grey base and a yellow ridge — the
      // puffin's identity is beak size, not eye rings.
      muzzle:
        `<path d="M${f(cx - r * 0.06)} ${f(by - billH * 0.52)} L${f(cx + billW)} ${f(by + billH * 0.14)} L${f(cx - r * 0.06)} ${f(by + billH * 0.46)} Z" fill="url(#${t.k.uid}-accent)"/>` +
        `<path d="M${f(cx - r * 0.06)} ${f(by - billH * 0.52)} L${f(cx + billW * 0.72)} ${f(by + billH * 0.02)} L${f(cx - r * 0.06)} ${f(by - billH * 0.16)} Z" fill="${t.pal.accent2}" opacity=".9"/>` +
        `<path d="M${f(cx - r * 0.08)} ${f(by - billH * 0.2)} q${f(billW * 0.24)} ${f(-billH * 0.16)} ${f(billW * 0.5)} ${f(billH * 0.16)} q${f(-billW * 0.3)} ${f(billH * 0.1)} ${f(-billW * 0.5)} ${f(-billH * 0.04)} Z" fill="${shift(t.pal.base, 0, -10, 26)}" opacity=".65"/>` +
        `<path d="M${f(cx - r * 0.02)} ${f(by + billH * 0.02)} L${f(cx + billW * 0.92)} ${f(by + billH * 0.14)}" stroke="${shift(t.pal.accent, 0, 0, -24)}" stroke-width="1.8" opacity=".55"/>` +
        `<ellipse cx="${f(cx + billW * 0.34)}" cy="${f(by - billH * 0.12)}" rx="${f(billW * 0.18)}" ry="${f(billH * 0.05)}" fill="#FFF" opacity=".35"/>`,
      headBase:
        `<path d="M${f(cx - r * 0.86)} ${f(cy + r * 0.04)} C${f(cx - r * 0.8)} ${f(cy - r * 0.86)}, ${f(cx + r * 0.8)} ${f(cy - r * 0.86)}, ${f(cx + r * 0.86)} ${f(cy + r * 0.04)} C${f(cx + r * 0.6)} ${f(cy + r * 0.5)}, ${f(cx - r * 0.6)} ${f(cy + r * 0.5)}, ${f(cx - r * 0.86)} ${f(cy + r * 0.04)} Z" fill="${t.k.belly}" opacity=".95"/>` +
        `<path d="M${f(cx - r * 0.86)} ${f(cy + r * 0.04)} C${f(cx - r * 0.8)} ${f(cy - r * 0.3)}, ${f(cx - r * 0.4)} ${f(cy - r * 0.52)}, ${f(cx)} ${f(cy - r * 0.54)}" fill="none" stroke="${t.k.crease}" stroke-width="3" opacity=".35"/>`,
      bodyMarkings:
        `<path d="M${f(t.bx - t.brx * 0.66)} ${f(t.by - t.bry * 0.6)} C${f(t.bx - t.brx * 0.6)} ${f(t.by + t.bry * 0.9)}, ${f(t.bx + t.brx * 0.6)} ${f(t.by + t.bry * 0.9)}, ${f(t.bx + t.brx * 0.66)} ${f(t.by - t.bry * 0.6)} C${f(t.bx + t.brx * 0.2)} ${f(t.by - t.bry * 0.76)}, ${f(t.bx - t.brx * 0.2)} ${f(t.by - t.bry * 0.76)}, ${f(t.bx - t.brx * 0.66)} ${f(t.by - t.bry * 0.6)} Z" fill="${t.k.belly}" opacity=".96"/>` +
        `<ellipse cx="${f(t.bx)}" cy="${f(t.by + t.bry * 0.1)}" rx="${f(t.brx * 0.5)}" ry="${f(t.bry * 0.6)}" fill="${t.k.belly}" opacity=".55"/>`,
    };
  },
};

const toucan: ToySpec = {
  body: 'tall',
  bodySx: 0.9,
  head: 'round',
  headSx: 1.06,
  muzzle: 'beak',
  ears: 'none',
  tail: 'long',
  legs: 'webbed',
  arms: 'flippers',
  marks: 'none',
  eyeStyle: 'big',
  eyeR: 0.16,
  iris: '#1E2A3A',
  mouth: 'none',
  overlay: (t) => {
    const { cx, cy, r } = t.rig.head;
    const by = cy + r * 0.3;
    return {
      muzzle:
        // the beak is the whole species: oversized, four colour bands
        `<path d="M${f(cx - r * 0.1)} ${f(by - r * 0.34)} C${f(cx + r * 0.9)} ${f(by - r * 0.42)}, ${f(cx + r * 1.35)} ${f(by - r * 0.16)}, ${f(cx + r * 1.42)} ${f(by + r * 0.06)} C${f(cx + r * 1.0)} ${f(by + r * 0.3)}, ${f(cx + r * 0.2)} ${f(by + r * 0.4)}, ${f(cx - r * 0.1)} ${f(by + r * 0.3)} Z" fill="${t.k.accent}"/>` +
        `<path d="M${f(cx + r * 0.24)} ${f(by - r * 0.3)} C${f(cx + r * 0.8)} ${f(by - r * 0.3)}, ${f(cx + r * 1.2)} ${f(by - r * 0.14)}, ${f(cx + r * 1.4)} ${f(by + r * 0.02)} L${f(cx + r * 1.2)} ${f(by + r * 0.1)} C${f(cx + r * 0.8)} ${f(by - r * 0.02)}, ${f(cx + r * 0.4)} ${f(by - r * 0.04)}, ${f(cx + r * 0.24)} ${f(by - r * 0.1)} Z" fill="${t.pal.accent2}" opacity=".85"/>` +
        `<circle cx="${f(cx + r * 1.28)}" cy="${f(by - r * 0.02)}" r="${f(r * 0.13)}" fill="${t.k.ink}"/>` +
        `<path d="M${f(cx + r * 0.06)} ${f(by + r * 0.2)} L${f(cx + r * 1.1)} ${f(by + r * 0.14)}" stroke="${shift(t.pal.accent, 0, 0, -22)}" stroke-width="1.8" opacity=".6"/>`,
      bodyMarkings:
        `<path d="M${f(t.bx - t.brx * 0.52)} ${f(t.by - t.bry * 0.72)} C${f(t.bx - t.brx * 0.5)} ${f(t.by + t.bry * 0.4)}, ${f(t.bx - t.brx * 0.2)} ${f(t.by + t.bry * 0.8)}, ${f(t.bx)} ${f(t.by + t.bry * 0.86)} C${f(t.bx + t.brx * 0.2)} ${f(t.by + t.bry * 0.8)}, ${f(t.bx + t.brx * 0.5)} ${f(t.by + t.bry * 0.4)}, ${f(t.bx + t.brx * 0.52)} ${f(t.by - t.bry * 0.72)} Z" fill="${t.k.belly}" opacity=".94"/>`,
    };
  },
};

const fennec: ToySpec = {
  body: 'blob',
  bodySx: 0.94,
  head: 'wedge',
  headSx: 1.0,
  muzzle: 'snout',
  ears: 'tri',
  earScale: 2.05,
  earRot: 6,
  tail: 'plume',
  legs: 'feet',
  legSx: 0.86,
  arms: 'paws',
  marks: 'mask',
  eyeStyle: 'big',
  eyeR: 0.19,
  iris: '#B8742A',
  mouth: 'cat',
  overlay: (t) => {
    const { cx, cy, r } = t.rig.head;
    return {
      headBase:
        `<path d="M${f(cx - r * 0.48)} ${f(cy + r * 0.1)} C${f(cx - r * 0.44)} ${f(cy - r * 0.3)}, ${f(cx + r * 0.44)} ${f(cy - r * 0.3)}, ${f(cx + r * 0.48)} ${f(cy + r * 0.1)} C${f(cx + r * 0.3)} ${f(cy + r * 0.5)}, ${f(cx - r * 0.3)} ${f(cy + r * 0.5)}, ${f(cx - r * 0.48)} ${f(cy + r * 0.1)} Z" fill="${shift(t.pal.belly, 0, 4, 8)}" opacity=".9"/>`,
      fx: `<path d="M${f(cx - r * 0.1)} ${f(cy + r * 0.36)} L${f(cx)} ${f(cy + r * 0.42)} L${f(cx + r * 0.1)} ${f(cy + r * 0.36)}" fill="none" stroke="${t.k.ink}" stroke-width="1.8" stroke-linecap="round"/>`,
    };
  },
};

const scorpion: ToySpec = {
  body: 'wide',
  bodySx: 1.0,
  head: 'wide',
  headSx: 0.94,
  headSy: 0.78,
  muzzle: 'none',
  ears: 'none',
  tail: 'none',
  legs: 'none',
  arms: 'none',
  marks: 'none',
  eyeStyle: 'bead',
  eyeR: 0.09,
  mouth: 'none',
  overlay: (t) => {
    const { cx, cy, r } = t.rig.head;
    const seg = (x: number, y: number, rr: number, rot: number): string =>
      `<g transform="rotate(${f(rot)} ${f(x)} ${f(y)})">` +
      `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rr * 1.2)}" ry="${f(rr)}" fill="url(#${t.k.uid}-accent)"/>` +
      `<ellipse cx="${f(x - rr * 0.2)}" cy="${f(y - rr * 0.34)}" rx="${f(rr * 0.44)}" ry="${f(rr * 0.26)}" fill="#FFF" opacity=".35"/>` +
      `<path d="M${f(x - rr * 0.9)} ${f(y + rr * 0.4)} q${f(rr * 0.9)} ${f(rr * 0.3)} ${f(rr * 1.8)} 0" stroke="${t.k.rim}" stroke-width="1.6" fill="none" opacity=".4"/>` +
      `</g>`;
    const leg = (x: number, dir: 1 | -1, y: number): string =>
      `<path d="M${f(x)} ${f(y)} q${f(dir * 12)} ${f(4)} ${f(dir * 16)} ${f(12)}" fill="none" stroke="${shift(t.pal.shade, 0, 0, -6)}" stroke-width="5" stroke-linecap="round"/>` +
      `<path d="M${f(x + dir * 16)} ${f(y + 12)} l${f(dir * 4)} ${f(6)}" stroke="${t.k.crease}" stroke-width="3" stroke-linecap="round"/>`;
    const pincer = (x: number, dir: 1 | -1): string => {
      const px = x + dir * 32;
      const py = cy + r * 0.6;
      return (
        `<g class="kc-arm">` +
        `<path d="M${f(x)} ${f(cy + r * 0.92)} Q${f(x + dir * 16)} ${f(cy + r * 1.06)} ${f(px - dir * 8)} ${f(py + 9)}" fill="none" stroke="${shift(t.pal.base, -2, 4, -8)}" stroke-width="8" stroke-linecap="round"/>` +
        `<ellipse cx="${f(px)}" cy="${f(py)}" rx="14" ry="10" fill="url(#${t.k.uid}-accent)"/>` +
        `<path d="M${f(px + dir * 2)} ${f(py - 1)} q${f(dir * 15)} ${f(-10)} ${f(dir * 19)} ${f(-3)} q${f(-dir * 4)} ${f(8)} ${f(-dir * 15)} ${f(10)} Z" fill="${shift(t.pal.base, 0, 6, -4)}"/>` +
        `<path d="M${f(px + dir * 2)} ${f(py + 8)} q${f(dir * 13)} ${f(4)} ${f(dir * 16)} ${f(11)} q${f(-dir * 9)} ${f(2)} ${f(-dir * 16)} ${f(-3)} Z" fill="${shift(t.pal.shade, 0, 0, -4)}"/>` +
        `<ellipse cx="${f(px - dir * 3)}" cy="${f(py - 5)}" rx="5" ry="2.4" fill="#FFF" opacity=".45"/>` +
        `<path d="M${f(px + dir * 6)} ${f(py + 11)} q${f(dir * 6)} ${f(3)} ${f(dir * 8)} ${f(7)}" stroke="${t.k.rim}" stroke-width="1.6" fill="none" opacity=".35"/>` +
        `</g>`
      );
    };
    return {
      // The tail lives ABOVE the body (ears slot, z72) so the arc and stinger
      // actually enter the silhouette — behind the body it vanished at 300px.
      ears:
        `<g class="kc-sway kc-tail">` +
        seg(t.bx + t.brx * 0.5, t.by - t.bry * 0.42, r * 0.4, -56) +
        seg(t.bx + t.brx * 0.8, t.by - t.bry * 1.0, r * 0.35, -28) +
        seg(t.bx + t.brx * 0.76, t.by - t.bry * 1.54, r * 0.3, 8) +
        `<path d="M${f(t.bx + t.brx * 0.66)} ${f(t.by - t.bry * 1.76)} q${f(r * 0.16)} ${f(-r * 0.44)} ${f(r * 0.46)} ${f(-r * 0.48)} q${f(-r * 0.02)} ${f(r * 0.32)} ${f(-r * 0.18)} ${f(r * 0.46)} l${f(r * 0.12)} ${f(r * 0.18)} q${f(-r * 0.22)} ${f(-r * 0.02)} ${f(-r * 0.4)} ${f(-r * 0.16)} Z" fill="${shift(t.pal.ink, 0, 0, 8)}"/>` +
        `<ellipse cx="${f(t.bx + t.brx * 0.82)}" cy="${f(t.by - t.bry * 1.98)}" rx="${f(r * 0.1)}" ry="${f(r * 0.06)}" fill="#FFF" opacity=".25"/>` +
        `</g>`,
      legs: leg(cx - r * 0.9, -1, t.by + t.bry * 0.1) + leg(cx - r * 0.6, -1, t.by + t.bry * 0.3) + leg(cx + r * 0.6, 1, t.by + t.bry * 0.3) + leg(cx + r * 0.9, 1, t.by + t.bry * 0.1),
      armFront: pincer(cx - r * 0.7, -1) + pincer(cx + r * 0.7, 1),
      bodyMarkings:
        `<ellipse cx="${f(t.bx)}" cy="${f(t.by - t.bry * 0.1)}" rx="${f(t.brx * 0.5)}" ry="${f(t.bry * 0.5)}" fill="${t.k.belly}" opacity=".35"/>` +
        `<path d="M${f(t.bx - t.brx * 0.5)} ${f(t.by - t.bry * 0.1)} q${f(t.brx * 0.5)} ${f(-t.bry * 0.3)} ${f(t.brx)} 0" fill="none" stroke="${t.k.crease}" stroke-width="2" opacity=".4"/>`,
    };
  },
};

const narwhal: ToySpec = {
  body: 'tall',
  bodySx: 0.96,
  head: 'round',
  headSx: 1.06,
  muzzle: 'tiny',
  ears: 'none',
  tail: 'none',
  legs: 'none',
  arms: 'flippers',
  marks: 'spots',
  eyeStyle: 'big',
  eyeR: 0.19,
  iris: '#2A4A6A',
  mouth: 'smile',
  overlay: (t) => {
    const { cx, cy, r } = t.rig.head;
    const fin = shift(t.pal.shade, -4, 4, -6);
    const tuskX = cx + r * 0.56;
    const tuskY = cy + r * 0.16;
    return {
      headBase:
        // the tusk is a tooth from the snout, angled forward — not a horn on top
        `<g class="kc-horn">` +
        `<path d="M${f(tuskX - r * 0.19)} ${f(tuskY + r * 0.2)} Q${f(tuskX + r * 0.42)} ${f(tuskY - r * 0.7)} ${f(tuskX + r * 0.9)} ${f(tuskY - r * 1.78)} Q${f(tuskX + r * 0.46)} ${f(tuskY - r * 0.66)} ${f(tuskX + r * 0.18)} ${f(tuskY - r * 0.04)} Z" fill="url(#${t.k.uid}-accent)"/>` +
        `<path d="M${f(tuskX - r * 0.19)} ${f(tuskY + r * 0.2)} Q${f(tuskX + r * 0.42)} ${f(tuskY - r * 0.7)} ${f(tuskX + r * 0.9)} ${f(tuskY - r * 1.78)} Q${f(tuskX + r * 0.46)} ${f(tuskY - r * 0.66)} ${f(tuskX + r * 0.18)} ${f(tuskY - r * 0.04)} Z" fill="none" stroke="${shift(t.pal.shade, 0, 0, -30)}" stroke-width="1.6" opacity=".45"/>` +
        `<path d="M${f(tuskX - r * 0.1)} ${f(tuskY + r * 0.06)} Q${f(tuskX + r * 0.44)} ${f(tuskY - r * 0.62)} ${f(tuskX + r * 0.82)} ${f(tuskY - r * 1.56)}" stroke="#FFFFFF" stroke-width="3.4" fill="none" opacity=".85"/>` +
        `<path d="M${f(tuskX + r * 0.1)} ${f(tuskY - r * 0.22)} q${f(r * 0.12)} ${f(-r * 0.2)} ${f(r * 0.07)} ${f(-r * 0.36)} M${f(tuskX + r * 0.34)} ${f(tuskY - r * 0.74)} q${f(r * 0.11)} ${f(-r * 0.2)} ${f(r * 0.06)} ${f(-r * 0.34)} M${f(tuskX + r * 0.56)} ${f(tuskY - r * 1.18)} q${f(r * 0.09)} ${f(-r * 0.16)} ${f(r * 0.05)} ${f(-r * 0.26)}" stroke="${shift(t.pal.shade, 0, 0, -30)}" stroke-width="1.8" fill="none" opacity=".6"/>` +
        `</g>` +
        // blowhole
        `<ellipse cx="${f(cx - r * 0.2)}" cy="${f(cy - r * 0.94)}" rx="${f(r * 0.12)}" ry="${f(r * 0.05)}" fill="${shift(t.pal.shade, 0, 0, -22)}" opacity=".55"/>`,
      tailBack:
        // horizontal fluke, the one silhouette that says "whale"
        `<g class="kc-sway kc-tail">` +
        `<path d="M${f(t.bx)} ${f(t.by + t.bry * 0.66)} C${f(t.bx - t.brx * 0.2)} ${f(t.by + t.bry * 0.94)}, ${f(t.bx - t.brx * 0.72)} ${f(t.by + t.bry * 1.06)}, ${f(t.bx - t.brx * 0.86)} ${f(t.by + t.bry * 0.92)} C${f(t.bx - t.brx * 0.46)} ${f(t.by + t.bry * 0.74)}, ${f(t.bx - t.brx * 0.24)} ${f(t.by + t.bry * 0.56)}, ${f(t.bx)} ${f(t.by + t.bry * 0.4)} C${f(t.bx + t.brx * 0.24)} ${f(t.by + t.bry * 0.56)}, ${f(t.bx + t.brx * 0.46)} ${f(t.by + t.bry * 0.74)}, ${f(t.bx + t.brx * 0.86)} ${f(t.by + t.bry * 0.92)} C${f(t.bx + t.brx * 0.72)} ${f(t.by + t.bry * 1.06)}, ${f(t.bx + t.brx * 0.2)} ${f(t.by + t.bry * 0.94)}, ${f(t.bx)} ${f(t.by + t.bry * 0.66)} Z" fill="${fin}"/>` +
        `<path d="M${f(t.bx)} ${f(t.by + t.bry * 0.52)} v${f(t.bry * 0.32)}" stroke="${t.k.rim}" stroke-width="2" opacity=".35"/>` +
        `</g>`,
      ears:
        // a low dorsal ridge, not ear-fins
        `<path d="M${f(t.bx - t.brx * 0.1)} ${f(t.by - t.bry * 0.96)} q${f(t.brx * 0.16)} ${f(-t.bry * 0.3)} ${f(t.brx * 0.34)} ${f(t.bry * 0.02)} q${f(-t.brx * 0.16)} ${f(t.bry * 0.1)} ${f(-t.brx * 0.34)} ${f(-t.bry * 0.02)} Z" fill="${fin}"/>`,
      bodyMarkings:
        `<ellipse cx="${f(t.bx)}" cy="${f(t.by + t.bry * 0.16)}" rx="${f(t.brx * 0.5)}" ry="${f(t.bry * 0.46)}" fill="${t.k.belly}" opacity=".88" filter="url(#${t.k.uid}-b5)"/>` +
        `<ellipse cx="${f(t.bx - t.brx * 0.3)}" cy="${f(t.by - t.bry * 0.3)}" rx="${f(t.brx * 0.11)}" ry="${f(t.brx * 0.08)}" fill="${t.k.crease}" opacity=".3"/>` +
        `<ellipse cx="${f(t.bx + t.brx * 0.26)}" cy="${f(t.by - t.bry * 0.4)}" rx="${f(t.brx * 0.08)}" ry="${f(t.brx * 0.06)}" fill="${t.k.crease}" opacity=".26"/>` +
        `<ellipse cx="${f(t.bx + t.brx * 0.38)}" cy="${f(t.by + t.bry * 0.06)}" rx="${f(t.brx * 0.05)}" ry="${f(t.brx * 0.04)}" fill="${t.k.crease}" opacity=".22"/>` +
        // flipper shading where the arm meets the body
        `<ellipse cx="${f(t.bx - t.brx * 0.7)}" cy="${f(t.by - t.bry * 0.1)}" rx="${f(t.brx * 0.2)}" ry="${f(t.bry * 0.3)}" fill="${t.k.crease}" opacity=".16"/>` +
        `<ellipse cx="${f(t.bx + t.brx * 0.7)}" cy="${f(t.by - t.bry * 0.1)}" rx="${f(t.brx * 0.2)}" ry="${f(t.bry * 0.3)}" fill="${t.k.crease}" opacity=".16"/>`,
    };
  },
};

const unicorn: ToySpec = {
  body: 'blob',
  head: 'round',
  headSx: 1.02,
  muzzle: 'snout',
  ears: 'tri',
  tail: 'plume',
  legs: 'hoof',
  arms: 'paws',
  marks: 'belly',
  eyeStyle: 'big',
  eyeR: 0.19,
  iris: '#8A5AC8',
  mouth: 'smile',
  overlay: (t) => {
    const { cx, cy, r } = t.rig.head;
    // Solid, tapered locks with a second colour inside — the old squiggles
    // read as placeholder strokes at thumbnail size.
    const lock = (x: number, y: number, len: number, w: number, rot: number, fill: string, shadeCol: string): string =>
      `<g transform="rotate(${f(rot)} ${f(x)} ${f(y)})">` +
      `<path d="M${f(x - w)} ${f(y)} C${f(x - w * 1.3)} ${f(y + len * 0.4)}, ${f(x - w * 0.4)} ${f(y + len * 0.8)}, ${f(x + w * 0.1)} ${f(y + len)} C${f(x + w * 0.5)} ${f(y + len * 0.6)}, ${f(x + w)} ${f(y + len * 0.3)}, ${f(x + w)} ${f(y)} Z" fill="${fill}"/>` +
      `<path d="M${f(x - w * 0.1)} ${f(y + len * 0.16)} C${f(x - w * 0.2)} ${f(y + len * 0.44)}, ${f(x + w * 0.1)} ${f(y + len * 0.64)}, ${f(x + w * 0.24)} ${f(y + len * 0.8)}" stroke="${shadeCol}" stroke-width="${f(w * 0.5)}" fill="none" stroke-linecap="round" opacity=".55"/>` +
      `</g>`;
    return {
      headBase:
        `<path d="M${f(cx - r * 0.15)} ${f(cy - r * 0.88)} L${f(cx + r * 0.06)} ${f(cy - r * 2.16)} L${f(cx + r * 0.3)} ${f(cy - r * 0.82)} Z" fill="url(#${t.k.uid}-accent)"/>` +
        `<path d="M${f(cx - r * 0.08)} ${f(cy - r * 1.02)} q${f(r * 0.14)} ${f(-r * 0.3)} ${f(r * 0.14)} ${f(-r * 0.52)} M${f(cx - r * 0.02)} ${f(cy - r * 1.44)} q${f(r * 0.12)} ${f(-r * 0.26)} ${f(r * 0.12)} ${f(-r * 0.44)}" stroke="#FFF6D8" stroke-width="2" fill="none" opacity=".8"/>` +
        `<path d="M${f(cx - r * 0.1)} ${f(cy - r * 1.1)} l${f(r * 0.16)} ${f(-r * 0.18)} M${f(cx - r * 0.04)} ${f(cy - r * 1.5)} l${f(r * 0.14)} ${f(-r * 0.16)}" stroke="${shift(t.pal.accent, 0, 0, -26)}" stroke-width="1.6" opacity=".55"/>` +
        lock(cx - r * 0.82, cy - r * 0.42, r * 0.86, r * 0.18, 16, t.pal.accent, shift(t.pal.accent, 0, 0, -18)) +
        lock(cx - r * 0.9, cy - r * 0.06, r * 0.66, r * 0.15, 28, t.pal.accent2, shift(t.pal.accent2, 0, 0, -20)) +
        // forelock between the ears
        lock(cx + r * 0.02, cy - r * 0.86, r * 0.34, r * 0.11, -8, t.pal.accent, shift(t.pal.accent, 0, 0, -18)),
      ears:
        lock(cx + r * 0.88, cy - r * 0.46, r * 0.8, r * 0.17, -16, t.pal.accent, shift(t.pal.accent, 0, 0, -18)) +
        lock(cx + r * 0.94, cy - r * 0.04, r * 0.6, r * 0.14, -28, t.pal.accent2, shift(t.pal.accent2, 0, 0, -20)),
      fx: `<path d="M${f(t.rig.eyes[0])} ${f(cy + r * 0.36)} L${f(100)} ${f(cy + r * 0.44)} L${f(t.rig.eyes[2])} ${f(cy + r * 0.36)}" fill="none" stroke="${t.k.ink}" stroke-width="1.9" stroke-linecap="round"/>`,
    };
  },
};

/* ---------------------------------------------------------------- export */

export const TOY_SPECS: Record<string, ToySpec> = {
  capybara,
  axolotl,
  frog,
  cat,
  corgi,
  penguin,
  bunny,
  'sneaker-shark': shark,
  'ballerina-mocha': ballerina,
  'bananzi-chimp': chimp,
  'ugly-pug': pug,
  't-rex': trex,
  duck,
  goat,
  puffin,
  toucan,
  fennec,
  scorpion,
  narwhal,
  unicorn,
};

export type ToySlug = keyof typeof TOY_SPECS;

/** Slugs that render on the Toy Render rig. */
export const TOY_SLUGS = Object.keys(TOY_SPECS);

export function hasToy(slug: string): boolean {
  return Object.prototype.hasOwnProperty.call(TOY_SPECS, slug);
}
