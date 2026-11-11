/* ==========================================================================
   art.ts — vector primitives shared by every creature.

   All coordinates are canvas units (200 x 200). Every colour is a CSS value so
   a palette skin can re-tint a whole roster through custom properties.
   ========================================================================== */

import { GROUND_Y, SHADOW_Y, type RigManifest } from './rig';

export const INK = '#241533';

export interface Palette {
  /** main body */
  base: string;
  /** underside / far-side shadow */
  shade: string;
  /** top highlight */
  light: string;
  /** belly / muzzle patch */
  belly: string;
  /** signature accent (gills, spikes, shell) */
  accent: string;
  accent2: string;
  /** eye / line colour */
  ink: string;
  cheek: string;
  nose: string;
  inner: string;
}

export const BONE = {
  base: '#EFE7D4',
  mid: '#C9BFA6',
  dark: '#8D8577',
  socket: '#3B3546',
  glow: '#FFF6D8',
} as const;

export const n = (v: number): number => Math.round(v * 100) / 100;

const o = (v: number): string => String(n(v));

export function ell(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fill: string,
  extra = ''
): string {
  return `<ellipse cx="${o(cx)}" cy="${o(cy)}" rx="${o(rx)}" ry="${o(ry)}" fill="${fill}"${extra ? ' ' + extra : ''}/>`;
}

export function circ(cx: number, cy: number, r: number, fill: string, extra = ''): string {
  return `<circle cx="${o(cx)}" cy="${o(cy)}" r="${o(r)}" fill="${fill}"${extra ? ' ' + extra : ''}/>`;
}

export function pth(d: string, fill: string, extra = ''): string {
  return `<path d="${d}" fill="${fill}"${extra ? ' ' + extra : ''}/>`;
}

export function stroke(d: string, color: string, w: number, extra = ''): string {
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${o(w)}" stroke-linecap="round" stroke-linejoin="round"${extra ? ' ' + extra : ''}/>`;
}

/** Soft contact shadow, always at the same place so the parade row aligns. */
export function groundShadow(rig: RigManifest, opacity = 0.22): string {
  return `<ellipse class="kc-pet-shadow" cx="100" cy="${SHADOW_Y}" rx="${o(Math.max(26, rig.bodyW * 0.52))}" ry="7" fill="#241533" opacity="${opacity}"/>`;
}

/* -------------------------------------------------------------------- eyes */

export interface EyeOpts {
  /** extra iris ring colour */
  iris?: string;
  /** show the catch-light dots */
  shine?: boolean;
  /** heavy upper lid line */
  lid?: boolean;
  /** add a tiny sparkle star (elite / mythic) */
  sparkle?: boolean;
}

/**
 * The cute default: sclera, iris, pupil, two catch-lights. Grouped as
 * `.kc-eyes` so the CSS blink can squash the pair together.
 */
export function cuteEyes(
  lx: number,
  rx: number,
  y: number,
  r: number,
  ink: string,
  opts: EyeOpts = {}
): string {
  const e = (cx: number, mirror: 1 | -1): string => {
    const s =
      `<ellipse cx="${o(cx)}" cy="${o(y)}" rx="${o(r)}" ry="${o(r * 1.06)}" fill="#FFFFFF"/>` +
      `<ellipse cx="${o(cx)}" cy="${o(y + r * 0.08)}" rx="${o(r * 0.74)}" ry="${o(r * 0.82)}" fill="${ink}"/>` +
      (opts.iris
        ? `<ellipse cx="${o(cx)}" cy="${o(y + r * 0.26)}" rx="${o(r * 0.5)}" ry="${o(r * 0.42)}" fill="${opts.iris}" opacity=".85"/>`
        : '') +
      `<circle cx="${o(cx + r * 0.26 * mirror)}" cy="${o(y - r * 0.3)}" r="${o(r * 0.2)}" fill="#FFFFFF"/>` +
      `<circle cx="${o(cx - r * 0.38 * mirror)}" cy="${o(y + r * 0.42)}" r="${o(r * 0.12)}" fill="#FFFFFF" opacity=".8"/>`;
    const lid = opts.lid
      ? stroke(`M${o(cx - r * 1.08)} ${o(y - r * 0.92)} q${o(r * 1.08)} ${o(-r * 0.34)} ${o(r * 2.16)} 0`, ink, r * 0.22)
      : '';
    const spark = opts.sparkle
      ? `<path d="M${o(cx + r * 0.72)} ${o(y - r * 0.86)} l${o(r * 0.2)} ${o(r * 0.46)} l${o(r * 0.46)} ${o(r * 0.2)} l${o(-r * 0.46)} ${o(r * 0.2)} l${o(-r * 0.2)} ${o(r * 0.46)} l${o(-r * 0.2)} ${o(-r * 0.46)} l${o(-r * 0.46)} ${o(-r * 0.2)} l${o(r * 0.46)} ${o(-r * 0.2)} Z" fill="#FFF6C9"/>`
      : '';
    return s + lid + spark;
  };
  return `<g class="kc-eyes">${e(lx, -1)}${e(rx, 1)}</g>`;
}

/** Simple solid dot eyes — capybara, sloth, blobfish. */
export function dotEyes(
  lx: number,
  rx: number,
  y: number,
  r: number,
  ink: string,
  shine = true
): string {
  const e = (cx: number, mirror: 1 | -1): string =>
    circ(cx, y, r, ink) +
    (shine ? circ(cx + r * 0.34 * mirror, y - r * 0.36, r * 0.3, '#FFFFFF', 'opacity=".95"') : '');
  return `<g class="kc-eyes">${e(lx, -1)}${e(rx, 1)}</g>`;
}

/** Content / sleepy arc eyes. */
export function happyEyes(lx: number, rx: number, y: number, r: number, color: string): string {
  const arc = (cx: number) =>
    stroke(`M${o(cx - r)} ${o(y + r * 0.18)} q${o(r)} ${o(-r * 0.95)} ${o(r * 2)} 0`, color, Math.max(2, r * 0.42));
  return `<g class="kc-eyes">${arc(lx)}${arc(rx)}</g>`;
}

/** Half-lidded: an open lower eye with a heavy lid across the top. */
export function sleepyEyes(
  lx: number,
  rx: number,
  y: number,
  r: number,
  ink: string
): string {
  const e = (cx: number): string =>
    `<path d="M${o(cx - r)} ${o(y)} a${o(r)} ${o(r * 0.92)} 0 0 0 ${o(r * 2)} 0 Z" fill="#FFFFFF"/>` +
    `<circle cx="${o(cx)}" cy="${o(y + r * 0.16)}" r="${o(r * 0.55)}" fill="${ink}"/>` +
    `<circle cx="${o(cx + r * 0.22)}" cy="${o(y - r * 0.05)}" r="${o(r * 0.14)}" fill="#FFFFFF"/>` +
    stroke(`M${o(cx - r * 1.12)} ${o(y - r * 0.02)} q${o(r * 1.12)} ${o(r * 0.4)} ${o(r * 2.24)} 0`, ink, r * 0.3);
  return `<g class="kc-eyes">${e(lx)}${e(rx)}</g>`;
}

/** Derpy googly: different sizes, pupils pointing different ways. */
export function googlyEyes(
  lx: number,
  rx: number,
  y: number,
  r: number,
  ink: string
): string {
  const big = (cx: number, rr: number, px: number, py: number): string =>
    `<circle cx="${o(cx)}" cy="${o(y)}" r="${o(rr)}" fill="#FFFFFF" stroke="${ink}" stroke-width="1.4"/>` +
    `<circle cx="${o(cx + px * rr)}" cy="${o(y + py * rr)}" r="${o(rr * 0.42)}" fill="${ink}"/>` +
    `<circle cx="${o(cx + px * rr + rr * 0.14)}" cy="${o(y + py * rr - rr * 0.14)}" r="${o(rr * 0.13)}" fill="#FFFFFF"/>`;
  return (
    `<g class="kc-eyes">` +
    big(lx, r * 1.02, -0.16, 0.3) +
    big(rx, r * 0.72, 0.3, -0.24) +
    `</g>`
  );
}

/** Two arcs — the "> <" squee of a very happy creature. */
export function squeeEyes(lx: number, rx: number, y: number, r: number, color: string): string {
  const arc = (cx: number): string =>
    stroke(
      `M${o(cx - r)} ${o(y + r * 0.4)} q${o(r)} ${o(-r * 1.05)} ${o(r * 2)} 0`,
      color,
      Math.max(2.2, r * 0.5)
    );
  return `<g class="kc-eyes">${arc(lx)}${arc(rx)}</g>`;
}

/* ------------------------------------------------------------------- mouths */

export function smile(x: number, y: number, w: number, ink: string, sw = 2.6): string {
  return stroke(`M${o(x - w / 2)} ${o(y)} q${o(w / 2)} ${o(w * 0.34)} ${o(w)} 0`, ink, sw);
}

export function catMouth(x: number, y: number, w: number, ink: string, sw = 2.4): string {
  const h = w * 0.26;
  return stroke(
    `M${o(x - w / 2)} ${o(y)} q${o(w / 4)} ${o(h)} ${o(w / 2)} 0 q${o(w / 4)} ${o(h)} ${o(w / 2)} 0`,
    ink,
    sw
  );
}

export function openMouth(
  x: number,
  y: number,
  w: number,
  h: number,
  ink: string,
  tongue?: string
): string {
  const t = tongue
    ? `<path d="M${o(x - w * 0.26)} ${o(y + h * 0.34)} q${o(w * 0.26)} ${o(h * 0.62)} ${o(w * 0.52)} 0 q${o(-w * 0.26)} ${o(h * 0.2)} ${o(-w * 0.52)} 0 Z" fill="${tongue}"/>`
    : '';
  return (
    `<path d="M${o(x - w / 2)} ${o(y)} q${o(w / 2)} ${o(h * 1.5)} ${o(w)} 0 q${o(-w / 2)} ${o(h * 0.5)} ${o(-w)} 0 Z" fill="${ink}"/>` +
    t
  );
}

/** Fuggler grin: too many teeth, slightly crooked, deeply charming. */
export function toothyGrin(
  x: number,
  y: number,
  w: number,
  h: number,
  ink: string,
  teeth = '#FFFDF3'
): string {
  const count = 5;
  const tw = (w * 0.9) / count;
  let t = '';
  for (let i = 0; i < count; i++) {
    const tx = x - (w * 0.9) / 2 + i * tw;
    const th = h * (i % 2 === 0 ? 0.58 : 0.42);
    t += `<path d="M${o(tx)} ${o(y + h * 0.1)} h${o(tw * 0.86)} v${o(th)} h${o(-tw * 0.86)} Z" fill="${teeth}"/>`;
  }
  return (
    `<path d="M${o(x - w / 2)} ${o(y - h * 0.12)} q${o(w / 2)} ${o(-h * 0.5)} ${o(w)} 0 q${o(-w * 0.06)} ${o(h * 1.15)} ${o(-w / 2)} ${o(h * 1.15)} q${o(-w * 0.44)} 0 ${o(-w / 2)} ${o(-h * 1.15)} Z" fill="${ink}"/>` +
    t
  );
}

export function fangs(
  lx: number,
  rx: number,
  y: number,
  size: number,
  color = '#FFFDF3'
): string {
  return (
    `<path d="M${o(lx)} ${o(y)} l${o(size * 0.5)} ${o(size)} l${o(size * 0.5)} ${o(-size)} Z" fill="${color}"/>` +
    `<path d="M${o(rx)} ${o(y)} l${o(size * 0.5)} ${o(size)} l${o(size * 0.5)} ${o(-size)} Z" fill="${color}"/>`
  );
}

export function blush(lx: number, rx: number, y: number, r: number, color: string): string {
  return (
    `<ellipse cx="${o(lx)}" cy="${o(y)}" rx="${o(r)}" ry="${o(r * 0.66)}" fill="${color}" opacity=".55"/>` +
    `<ellipse cx="${o(rx)}" cy="${o(y)}" rx="${o(r)}" ry="${o(r * 0.66)}" fill="${color}" opacity=".55"/>`
  );
}

/* --------------------------------------------------------------- anatomy */

/** Inner-shadow crescent on the lower-right of a body mass. */
export function underShade(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  opacity = 0.5
): string {
  return `<path d="M${o(cx - rx * 0.9)} ${o(cy + ry * 0.2)} a${o(rx)} ${o(ry)} 0 0 0 ${o(rx * 1.8)} 0 q${o(-rx * 0.2)} ${o(-ry * 0.92)} ${o(-rx * 1.8)} 0 Z" fill="${color}" opacity="${opacity}"/>`;
}

/** Specular sweep across the top-left of a mass. */
export function gloss(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color = '#FFFFFF',
  opacity = 0.28
): string {
  return `<ellipse cx="${o(cx - rx * 0.34)}" cy="${o(cy - ry * 0.44)}" rx="${o(rx * 0.42)}" ry="${o(ry * 0.26)}" fill="${color}" opacity="${opacity}" transform="rotate(-18 ${o(cx - rx * 0.34)} ${o(cy - ry * 0.44)})"/>`;
}

/** Stubby leg with a darker paw. */
export function stubLeg(
  x: number,
  top: number,
  bottom: number,
  w: number,
  fill: string,
  paw: string
): string {
  return (
    `<rect x="${o(x - w / 2)}" y="${o(top)}" width="${o(w)}" height="${o(bottom - top)}" rx="${o(w * 0.46)}" fill="${fill}"/>` +
    `<ellipse cx="${o(x)}" cy="${o(bottom - w * 0.16)}" rx="${o(w * 0.56)}" ry="${o(w * 0.34)}" fill="${paw}"/>`
  );
}

/** Rounded noodle arm from shoulder to hand, with a spherical hand. */
export function noodleArm(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  w: number,
  fill: string,
  className = ''
): string {
  const mx = (x1 + x2) / 2 + (x2 - x1) * 0.12;
  const my = (y1 + y2) / 2 + Math.abs(x2 - x1) * 0.16;
  return (
    `<g${className ? ` class="${className}"` : ''}>` +
    stroke(`M${o(x1)} ${o(y1)} Q${o(mx)} ${o(my)} ${o(x2)} ${o(y2)}`, fill, w) +
    circ(x2, y2, w * 0.62, fill) +
    `</g>`
  );
}

/** Ears: triangle, round, tall rabbit, fin. */
export function triEar(
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  inner: string,
  rot = 0
): string {
  const d = `M${o(x - w / 2)} ${o(y)} L${o(x)} ${o(y - h)} L${o(x + w / 2)} ${o(y)} Z`;
  const di = `M${o(x - w * 0.22)} ${o(y - h * 0.1)} L${o(x)} ${o(y - h * 0.72)} L${o(x + w * 0.22)} ${o(y - h * 0.1)} Z`;
  return (
    `<g transform="rotate(${o(rot)} ${o(x)} ${o(y)})">` +
    pth(d, fill) +
    pth(di, inner, 'opacity=".85"') +
    `</g>`
  );
}

export function roundEar(
  x: number,
  y: number,
  r: number,
  fill: string,
  inner?: string
): string {
  return circ(x, y, r, fill) + (inner ? circ(x, y + r * 0.06, r * 0.58, inner) : '');
}

/* --------------------------------------------------------------- skeleton */

export interface SkeletonLayers {
  bodyBase: string;
  bodyMarkings: string;
  legs: string;
  bodyShading: string;
  headBase: string;
  ears: string;
  muzzle: string;
  eyes: string;
  mouth: string;
  armFront: string;
}

/**
 * Cartoon skeleton overlay. Never scary: round skull, big friendly sockets with
 * warm pupils, a goofy grin and bones that rattle rather than menace.
 *
 * Rule from OUTFIT-LAYER-SYSTEM.md §14.3 — the skull must stay inside the head
 * bounding circle and the ribcage inside the torso, so hats/glasses/outfits keep
 * registering while the body is bones.
 */
export function skeletonLayers(rig: RigManifest): SkeletonLayers {
  const { cx, cy, r } = rig.head;
  const top = rig.torso.top[1];
  const bot = rig.torso.bottom[1];
  const spineTop = cy + r * 0.62;
  const spineBot = bot - 6;
  const ribTop = Math.max(spineTop + 6, top - 2);
  const span = rig.torso.topW * 0.5;

  const skull =
    `<g class="kc-bone kc-bone-skull" id="skull">` +
    `<path d="M${o(cx - r * 0.74)} ${o(cy - r * 0.1)} C${o(cx - r * 0.76)} ${o(cy - r * 0.96)} ${o(cx + r * 0.76)} ${o(cy - r * 0.96)} ${o(cx + r * 0.74)} ${o(cy - r * 0.1)} C${o(cx + r * 0.74)} ${o(cy + r * 0.3)} ${o(cx + r * 0.4)} ${o(cy + r * 0.44)} ${o(cx + r * 0.32)} ${o(cy + r * 0.58)} L${o(cx - r * 0.32)} ${o(cy + r * 0.58)} C${o(cx - r * 0.4)} ${o(cy + r * 0.44)} ${o(cx - r * 0.74)} ${o(cy + r * 0.3)} ${o(cx - r * 0.74)} ${o(cy - r * 0.1)} Z" fill="${BONE.base}" stroke="${BONE.dark}" stroke-width="2.2"/>` +
    `<path d="M${o(cx - r * 0.6)} ${o(cy - r * 0.72)} C${o(cx - r * 0.4)} ${o(cy - r * 0.94)} ${o(cx + r * 0.5)} ${o(cy - r * 0.9)} ${o(cx + r * 0.62)} ${o(cy - r * 0.6)}" fill="none" stroke="${BONE.base}" stroke-width="4" opacity=".9"/>` +
    // sockets
    `<ellipse cx="${o(cx - r * 0.3)}" cy="${o(cy - r * 0.12)}" rx="${o(r * 0.22)}" ry="${o(r * 0.26)}" fill="${BONE.socket}"/>` +
    `<ellipse cx="${o(cx + r * 0.3)}" cy="${o(cy - r * 0.12)}" rx="${o(r * 0.22)}" ry="${o(r * 0.26)}" fill="${BONE.socket}"/>` +
    `<circle cx="${o(cx - r * 0.26)}" cy="${o(cy - r * 0.08)}" r="${o(r * 0.075)}" fill="${BONE.glow}"/>` +
    `<circle cx="${o(cx + r * 0.34)}" cy="${o(cy - r * 0.08)}" r="${o(r * 0.075)}" fill="${BONE.glow}"/>` +
    // nose + grin
    `<path d="M${o(cx)} ${o(cy + r * 0.14)} l${o(r * 0.09)} ${o(r * 0.16)} h${o(-r * 0.18)} Z" fill="${BONE.socket}"/>` +
    `<path d="M${o(cx - r * 0.34)} ${o(cy + r * 0.36)} q${o(r * 0.34)} ${o(r * 0.16)} ${o(r * 0.68)} 0" fill="none" stroke="${BONE.socket}" stroke-width="2" stroke-linecap="round"/>` +
    `<g fill="${BONE.base}" stroke="${BONE.dark}" stroke-width="1">` +
    [-0.24, 0, 0.24]
      .map(
        (t) =>
          `<rect x="${o(cx + r * t - r * 0.09)}" y="${o(cy + r * 0.44)}" width="${o(r * 0.18)}" height="${o(r * 0.14)}" rx="${o(r * 0.03)}"/>`
      )
      .join('') +
    `</g>` +
    `</g>`;

  // Ribs: arcs that hug the torso silhouette, front view.
  let ribs = '';
  const ribCount = 4;
  for (let i = 0; i < ribCount; i++) {
    const t = i / (ribCount - 1);
    const y = ribTop + t * Math.min(34, spineBot - ribTop - 14);
    const w = span * (0.98 - t * 0.24);
    ribs +=
      `<path d="M${o(cx)} ${o(y)} q${o(-w * 0.9)} ${o(6)} ${o(-w)} ${o(13)}" fill="none" stroke="${BONE.base}" stroke-width="6" stroke-linecap="round"/>` +
      `<path d="M${o(cx)} ${o(y)} q${o(w * 0.9)} ${o(6)} ${o(w)} ${o(13)}" fill="none" stroke="${BONE.base}" stroke-width="6" stroke-linecap="round"/>`;
  }

  const spine =
    `<g class="kc-bone kc-bone-ribs" id="ribs">` +
    `<path d="M${o(cx)} ${o(spineTop)} L${o(cx)} ${o(spineBot)}" stroke="${BONE.mid}" stroke-width="7" stroke-linecap="round"/>` +
    ribs +
    // pelvis
    `<path d="M${o(cx - span * 0.42)} ${o(spineBot - 12)} q${o(span * 0.42)} ${o(16)} ${o(span * 0.84)} 0" fill="none" stroke="${BONE.base}" stroke-width="7" stroke-linecap="round"/>` +
    `<ellipse cx="${o(cx)}" cy="${o(spineBot - 4)}" rx="${o(span * 0.3)}" ry="${o(span * 0.2)}" fill="${BONE.base}" stroke="${BONE.dark}" stroke-width="1.6"/>` +
    `</g>`;

  const legBone = (x: number, from: number, to: number): string => {
    const knee = (from + to) / 2;
    return (
      `<path d="M${o(x)} ${o(from)} L${o(x - 3)} ${o(knee)} L${o(x)} ${o(to - 4)}" fill="none" stroke="${BONE.base}" stroke-width="7" stroke-linecap="round"/>` +
      circ(x - 3, knee, 4.2, BONE.mid) +
      `<ellipse cx="${o(x + 3)}" cy="${o(to)}" rx="9" ry="4.6" fill="${BONE.base}" stroke="${BONE.dark}" stroke-width="1.4"/>`
    );
  };

  const legs =
    `<g class="kc-bone kc-bone-legs">` +
    legBone(rig.footL?.[0] ?? cx - 16, spineBot, GROUND_Y) +
    legBone(rig.footR?.[0] ?? cx + 16, spineBot, GROUND_Y) +
    `</g>`;

  const armBone = (hx: number, hy: number, sx: number): string => {
    const shoulderY = top + 8;
    const elbowX = sx + (hx - sx) * 0.45;
    const elbowY = shoulderY + (hy - shoulderY) * 0.5 + 6;
    return (
      `<path d="M${o(sx)} ${o(shoulderY)} Q${o(elbowX)} ${o(elbowY)} ${o(hx)} ${o(hy)}" fill="none" stroke="${BONE.base}" stroke-width="6.4" stroke-linecap="round"/>` +
      circ(elbowX, elbowY, 3.8, BONE.mid) +
      circ(hx, hy, 5.2, BONE.base, `stroke="${BONE.dark}" stroke-width="1.2"`)
    );
  };

  return {
    headBase: skull,
    ears: '',
    muzzle: '',
    eyes: '',
    mouth: '',
    bodyBase: spine,
    bodyMarkings: '',
    bodyShading: '',
    legs,
    armFront:
      `<g class="kc-bone kc-bone-arms">` +
      armBone(rig.handL[0], rig.handL[1], cx - rig.torso.topW * 0.42) +
      armBone(rig.handR[0], rig.handR[1], cx + rig.torso.topW * 0.42) +
      `</g>`,
  };
}

/** Clipboard-free helper for the "I am alive" eye reactions. */
export function moodEyes(
  mood: string,
  lx: number,
  rx: number,
  y: number,
  r: number,
  ink: string,
  pal: Palette
): string | null {
  switch (mood) {
    case 'happy':
    case 'celebrating':
      return happyEyes(lx, rx, y, r, ink);
    case 'sleeping':
      return happyEyes(lx, rx, y + r * 0.2, r * 0.9, ink);
    case 'hungry':
      return cuteEyes(lx, rx, y, r, ink, { lid: true });
    default:
      return null;
  }
}

export const paletteInk = (p: Palette): string => p.ink || INK;
