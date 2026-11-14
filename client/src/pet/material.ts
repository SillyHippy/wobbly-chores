/* ==========================================================================
   material.ts — THE LIGHT MODEL. The only place colour is allowed to be
   transformed for shading.

   One key light, fixed at upper-left (~315° / 34%, 24% of a form). Every
   species derives the same four-stop warm ramp, the same hue-shifted
   occlusion, the same warm-white rim on the shadow side, the same soft
   specular, and the same two-part contact shadow. A species declares a
   Palette; it never declares a light.

   Contract (see reports/high-end-graphics-pipeline.md §1.3):
     1. ramp: highlight → base → mid-shade → dark (hue-shifted, never grey-dark)
     2. occlusion only where forms meet, clipped to the form
     3. rim on the edge opposite the key, warm-white, never a closed outline
     4. one specular blob per major form, top-left of centre
     5. contact shadow: tight core + wide falloff (blur beyond the filter box
        clips — the regions below are expanded on purpose)
   ========================================================================== */

import type { Palette } from './art';

export const KEY = { x: 0.34, y: 0.24 } as const;

/* ------------------------------------------------------------ colour maths */

export function clamp(v: number, lo = 0, hi = 1): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const v = Number.parseInt(h, 16);
  if (!Number.isFinite(v)) return [128, 128, 128];
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

export function hexToHsl(hex: string): [number, number, number] {
  const [r0, g0, b0] = hexToRgb(hex);
  const r = r0 / 255;
  const g = g0 / 255;
  const b = b0 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return [h * 360, s * 100, l * 100];
}

export function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360 / 360;
  const ss = clamp(s, 0, 100) / 100;
  const ll = clamp(l, 0, 100) / 100;
  if (ss === 0) {
    const v = ll * 255;
    return rgbToHex(v, v, v);
  }
  const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss;
  const p = 2 * ll - q;
  const hue = (t0: number): number => {
    let t = t0;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return rgbToHex(hue(hh + 1 / 3) * 255, hue(hh) * 255, hue(hh - 1 / 3) * 255);
}

/** Hue-shift + sat/light delta. Shadows move warm-brown, never to grey. */
export function shift(hex: string, dH = 0, dS = 0, dL = 0): string {
  const [h, s, l] = hexToHsl(hex);
  return hslToHex(h + dH, clamp(s + dS, 4, 100), clamp(l + dL, 2, 99));
}

export function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const k = clamp(t);
  return rgbToHex(ar + (br - ar) * k, ag + (bg - ag) * k, ab + (bb - ab) * k);
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** Ink that belongs to a palette: dark, warm, never pure black. */
export function inkFor(pal: Palette): string {
  const base = pal.ink || '#241533';
  return luminance(base) > 0.35 ? shift(base, 0, 0, -38) : base;
}

/* ------------------------------------------------------------------- ramps */

export interface Ramp {
  light: string;
  base: string;
  mid: string;
  dark: string;
  /** deepest crease / occlusion tint */
  crease: string;
  /** warm rim colour for this material */
  rim: string;
}

/**
 * Four stops from a palette: light → base → shade (hue shifted warmer) →
 * dark (shade hue shifted again and deepened). The shift is what stops a
 * shaded form from turning grey at the bottom.
 */
export function rampFor(pal: Palette, opts: { rim?: string } = {}): Ramp {
  const light = pal.light && pal.light !== '#FFFFFF' ? pal.light : shift(pal.base, -2, 2, 16);
  const base = pal.base;
  const shadeSrc = pal.shade && pal.shade !== pal.base ? pal.shade : shift(pal.base, 6, -4, -14);
  const mid = shift(shadeSrc, -4, 2, -3);
  const dark = shift(shadeSrc, -9, -2, -15);
  const crease = shift(shadeSrc, -14, -6, -24);
  // The rim has to sit clearly above the base value or it reads as "more fur"
  // rather than as light. Pull it most of the way to warm white.
  const rim = opts.rim ?? mix(shift(light, 4, -6, 14), '#FFF9EE', 0.7);
  return { light, base, mid, dark, crease, rim };
}

/** Ramp for a non-fur material (beak, horn, metal, shell). */
export function hardRamp(base: string, opts: { rim?: string } = {}): Ramp {
  return rampFor(
    {
      base,
      shade: shift(base, -4, 0, -18),
      light: shift(base, 0, -6, 18),
      belly: base,
      accent: base,
      accent2: base,
      ink: '#241533',
      cheek: base,
      nose: base,
      inner: base,
    },
    opts
  );
}

export function stopsOf(r: Ramp): string[] {
  return [r.light, r.base, r.mid, r.dark];
}

/* ------------------------------------------------------------- svg helpers */

export const f = (v: number): string => {
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
};

export function uidOf(uid: string): string {
  return String(uid || 'pet').replace(/[^a-zA-Z0-9_-]/g, '') || 'pet';
}

export function m(id: string): string {
  return `url(#${id})`;
}

/** Gradients only — never a filter — so a re-tint is a class swap. */
export function radialGrad(
  id: string,
  stops: string[],
  o: { cx?: number; cy?: number; r?: number; offsets?: number[] } = {}
): string {
  const off = o.offsets ?? [0, 0.46, 0.78, 1];
  return (
    `<radialGradient id="${id}" cx="${f((o.cx ?? KEY.x) * 100)}%" cy="${f((o.cy ?? KEY.y) * 100)}%" r="${f((o.r ?? 0.86) * 100)}%">` +
    stops.map((c, i) => `<stop offset="${off[i] ?? i / (stops.length - 1)}" stop-color="${c}"/>`).join('') +
    `</radialGradient>`
  );
}

export function linearGrad(
  id: string,
  stops: string[],
  o: { x1?: number; y1?: number; x2?: number; y2?: number } = {}
): string {
  return (
    `<linearGradient id="${id}" x1="${f(o.x1 ?? 0)}" y1="${f(o.y1 ?? 0)}" x2="${f(o.x2 ?? 0.2)}" y2="${f(o.y2 ?? 1)}">` +
    stops.map((c, i) => `<stop offset="${f(i / (stops.length - 1))}" stop-color="${c}"/>`).join('') +
    `</linearGradient>`
  );
}

export function blurFilter(id: string, sd: number, pad = 60): string {
  return `<filter id="${id}" x="-${pad}%" y="-${pad}%" width="${100 + pad * 2}%" height="${100 + pad * 2}%"><feGaussianBlur stdDeviation="${f(sd)}"/></filter>`;
}

export interface MatKit {
  uid: string;
  defs: string;
  fur: string;
  head: string;
  belly: string;
  muz: string;
  nose: string;
  eye: string;
  accent: string;
  ink: string;
  rim: string;
  crease: string;
  b2: string;
  b5: string;
  b8: string;
}

/**
 * The per-instance material kit: three blur filters (2 soft, 5 crease, 8
 * contact) and the gradient family every layer references. One kit per pet.
 */
export function kit(uidRaw: string, pal: Palette, opts: { eye?: string; accent?: string } = {}): MatKit {
  const u = uidOf(uidRaw);
  const body = rampFor(pal);
  const headR = rampFor(pal, { rim: shift(body.rim, 2, 0, 2) });
  const belly = rampFor({
    ...pal,
    base: pal.belly || shift(pal.base, 0, -6, 10),
    shade: shift(pal.belly || pal.base, 4, -2, -10),
    light: shift(pal.belly || pal.base, 0, -8, 12),
  });
  const muz = rampFor({
    ...pal,
    base: pal.inner || pal.belly || pal.base,
    shade: shift(pal.inner || pal.belly || pal.base, 5, -2, -12),
    light: shift(pal.inner || pal.belly || pal.base, 0, -8, 14),
  });
  const accentBase = opts.accent || pal.accent || pal.base;
  const accent = rampFor({
    ...pal,
    base: accentBase,
    shade: shift(accentBase, 6, 0, -16),
    light: shift(accentBase, 0, -6, 16),
  });
  const nose = hardRamp(pal.nose || shift(pal.base, 8, 6, -28));
  const eyeBase = opts.eye || shift(inkFor(pal), 12, 8, 6);

  const defs =
    `<defs>` +
    blurFilter(`${u}-b2`, 1.7, 45) +
    blurFilter(`${u}-b5`, 4.2, 60) +
    blurFilter(`${u}-b8`, 8, 80) +
    radialGrad(`${u}-fur`, stopsOf(body)) +
    radialGrad(`${u}-head`, stopsOf(headR), { cx: 0.38, cy: 0.22, r: 0.86 }) +
    radialGrad(`${u}-belly`, stopsOf(belly), { cx: 0.46, cy: 0.32, r: 0.8 }) +
    linearGrad(`${u}-muz`, [muz.light, muz.base, muz.dark], { x1: 0, y1: 0, x2: 0.16, y2: 1 }) +
    radialGrad(`${u}-nose`, [nose.light, nose.base, nose.dark, shift(nose.dark, -6, 0, -10)], {
      cx: 0.38,
      cy: 0.3,
      r: 0.8,
      offsets: [0, 0.4, 0.8, 1],
    }) +
    radialGrad(`${u}-accent`, stopsOf(accent), { cx: 0.36, cy: 0.28, r: 0.82 }) +
    radialGrad(
      `${u}-eye`,
      [shift(eyeBase, 0, -6, 22), eyeBase, shift(eyeBase, -6, 4, -14), shift(eyeBase, -10, 0, -26)],
      { cx: 0.38, cy: 0.28, r: 0.78, offsets: [0, 0.34, 0.74, 1] }
    ) +
    radialGrad(`${u}-glow`, ['#FFFFFF', 'rgba(255,255,255,0.55)', 'rgba(255,255,255,0)'], {
      cx: 0.5,
      cy: 0.5,
      r: 0.5,
      offsets: [0, 0.5, 1],
    }) +
    `</defs>`;

  return {
    uid: u,
    defs,
    fur: m(`${u}-fur`),
    head: m(`${u}-head`),
    belly: m(`${u}-belly`),
    muz: m(`${u}-muz`),
    nose: m(`${u}-nose`),
    eye: m(`${u}-eye`),
    accent: m(`${u}-accent`),
    ink: inkFor(pal),
    rim: body.rim,
    crease: shift(body.dark, -6, -4, -10),
    b2: m(`${u}-b2`),
    b5: m(`${u}-b5`),
    b8: m(`${u}-b8`),
  };
}

/* --------------------------------------------------------------- surfaces */

export function clipPathId(uid: string, part: string): string {
  return `${uidOf(uid)}-clip-${part}`;
}

export function clip(id: string, d: string): string {
  return `<clipPath id="${id}"><path d="${d}"/></clipPath>`;
}

/**
 * Rim light: stroke the silhouette, nudge it toward the shadow side, keep only
 * what lands inside the clip. Warm-white, round caps, never a closed outline.
 */
export function rim(
  d: string,
  clipId: string,
  kitRef: Pick<MatKit, 'rim' | 'b2'>,
  o: { w?: number; opacity?: number; dx?: number; dy?: number; color?: string } = {}
): string {
  const w = o.w ?? 4.6;
  const color = o.color ?? kitRef.rim;
  const dx = o.dx ?? -3.4;
  const dy = o.dy ?? 2.8;
  const blurId = String(kitRef.b2).replace('url(#', '').replace(')', '');
  return (
    `<g clip-path="url(#${clipId})">` +
    // wide soft bounce first, crisp rim on top: one line reads as an outline,
    // two read as light
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="${f(w * 2.6)}" stroke-linecap="round" stroke-linejoin="round" opacity="${f((o.opacity ?? 0.82) * 0.26)}" transform="translate(${f(dx)} ${f(dy)})" filter="url(#${blurId})"/>` +
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="${f(w)}" stroke-linecap="round" stroke-linejoin="round" opacity="${f(o.opacity ?? 0.82)}" transform="translate(${f(dx)} ${f(dy)})" filter="url(#${blurId})"/>` +
    `</g>`
  );
}

/** Occlusion where two forms meet. Always clipped to the form above/below. */
export function occl(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  blur: string,
  opacity = 0.36
): string {
  return `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}" fill="${color}" opacity="${f(opacity)}" filter="url(#${String(blur).replace('url(#', '').replace(')', '')})"/>`;
}

/** One specular blob, top-left of a form's centre. */
export function spec(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  o: { rot?: number; opacity?: number; color?: string; blur?: string } = {}
): string {
  return `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}" fill="${o.color ?? '#FFFFFF'}" opacity="${f(o.opacity ?? 0.3)}" transform="rotate(${f(o.rot ?? -18)} ${f(cx)} ${f(cy)})"${o.blur ? ` filter="url(#${String(o.blur).replace('url(#', '').replace(')', '')})"` : ''}/>`;
}

/**
 * Contact shadow: tight dark core + wide soft falloff. Must live OUTSIDE any
 * animated group (blur re-rasterises). Filter regions are expanded by
 * blurFilter() or the soft edge is clipped flat — the classic cheap look.
 */
export function contactShadow(
  k: Pick<MatKit, 'b2' | 'b5' | 'b8'>,
  cx: number,
  cy: number,
  rx: number,
  o: { ry?: number; color?: string; opacity?: number; sway?: string } = {}
): string {
  const ry = o.ry ?? Math.max(5.5, rx * 0.13);
  const color = o.color ?? '#46220F';
  const cls = o.sway ? ` class="${o.sway}"` : '';
  return (
    `<g class="kc-contact-shadow"${cls}>` +
    `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}" fill="${color}" opacity="${f((o.opacity ?? 0.3) * 0.8)}" filter="url(#${String(k.b8).replace('url(#', '').replace(')', '')})"/>` +
    `<ellipse cx="${f(cx)}" cy="${f(cy - ry * 0.18)}" rx="${f(rx * 0.7)}" ry="${f(ry * 0.56)}" fill="${color}" opacity="${f(o.opacity ?? 0.3)}" filter="url(#${String(k.b5).replace('url(#', '').replace(')', '')})"/>` +
    `<ellipse cx="${f(cx)}" cy="${f(cy - ry * 0.24)}" rx="${f(rx * 0.44)}" ry="${f(ry * 0.3)}" fill="${shift(color, 0, 0, -14)}" opacity="${f((o.opacity ?? 0.3) * 1.15)}" filter="url(#${String(k.b2).replace('url(#', '').replace(')', '')})"/>` +
    `</g>`
  );
}

/* ------------------------------------------------------------------- eyes */

export interface EyeOpts {
  /** white sclera + iris instead of the glossy bead */
  style?: 'bead' | 'big';
  iris?: string;
  /** heavy upper lid */
  lid?: boolean;
  /** tiny star for elite/mythic */
  sparkle?: boolean;
  /** looking up-left at the key light */
  gaze?: [number, number];
  r?: number;
}

/**
 * The eye is the single strongest "premium toy" tell: a shadowed socket, a
 * radial iris, a lower-light crescent, and three ranked catch-lights. Wrapped
 * in .kc-eyes so the shared blink squashes the pair around its centre.
 */
export function eyes(
  lx: number,
  rx: number,
  y: number,
  radius: number,
  k: Pick<MatKit, 'eye' | 'b2' | 'ink'>,
  opts: EyeOpts = {}
): string {
  const r = opts.r ?? radius;
  const gx = (opts.gaze?.[0] ?? 0.12) * r;
  const gy = (opts.gaze?.[1] ?? -0.08) * r;
  const bead = (cx: number, mirror: 1 | -1): string => {
    if (opts.style === 'big') {
      return (
        `<ellipse cx="${f(cx)}" cy="${f(y + r * 0.06)}" rx="${f(r * 1.12)}" ry="${f(r * 1.2)}" fill="#000" opacity=".1" filter="url(#${String(k.b2).replace('url(#', '').replace(')', '')})"/>` +
        `<ellipse cx="${f(cx)}" cy="${f(y)}" rx="${f(r * 1.04)}" ry="${f(r * 1.12)}" fill="#FFFDF7"/>` +
        `<ellipse cx="${f(cx + gx)}" cy="${f(y + gy)}" rx="${f(r * 0.78)}" ry="${f(r * 0.86)}" fill="${opts.iris ?? k.eye}"/>` +
        `<ellipse cx="${f(cx + gx * 1.3)}" cy="${f(y + gy + r * 0.1)}" rx="${f(r * 0.42)}" ry="${f(r * 0.5)}" fill="#120A10" opacity=".92"/>` +
        `<circle cx="${f(cx + gx + r * 0.26 * mirror)}" cy="${f(y - r * 0.32)}" r="${f(r * 0.34)}" fill="#FFFFFF"/>` +
        `<circle cx="${f(cx - r * 0.4 * mirror)}" cy="${f(y + r * 0.5)}" r="${f(r * 0.14)}" fill="#FFFFFF" opacity=".8"/>` +
        (opts.lid
          ? `<path d="M${f(cx - r * 1.12)} ${f(y - r * 0.86)} q${f(r * 1.12)} ${f(-r * 0.5)} ${f(r * 2.24)} 0" fill="none" stroke="${k.ink}" stroke-width="${f(Math.max(1.4, r * 0.22))}" stroke-linecap="round"/>`
          : '')
      );
    }
    return (
      `<ellipse cx="${f(cx + r * 0.06)}" cy="${f(y + r * 0.14)}" rx="${f(r * 1.06)}" ry="${f(r * 1.16)}" fill="#000" opacity=".16" filter="url(#${String(k.b2).replace('url(#', '').replace(')', '')})"/>` +
      `<ellipse cx="${f(cx)}" cy="${f(y)}" rx="${f(r * 0.94)}" ry="${f(r * 1.05)}" fill="${opts.iris ?? k.eye}"/>` +
      `<ellipse cx="${f(cx)}" cy="${f(y + r * 0.58)}" rx="${f(r * 0.58)}" ry="${f(r * 0.28)}" fill="#FFF6E0" opacity=".18"/>` +
      `<circle cx="${f(cx - r * 0.3 * mirror)}" cy="${f(y - r * 0.4)}" r="${f(r * 0.38)}" fill="#FFFFFF"/>` +
      `<circle cx="${f(cx + r * 0.36 * mirror)}" cy="${f(y + r * 0.42)}" r="${f(r * 0.16)}" fill="#FFFFFF" opacity=".88"/>` +
      `<circle cx="${f(cx + r * 0.1 * mirror)}" cy="${f(y - r * 0.12)}" r="${f(r * 0.09)}" fill="#FFFFFF" opacity=".7"/>`
    );
  };
  const spark = opts.sparkle
    ? `<path d="M${f(rx + r * 1.1)} ${f(y - r * 1.2)} l${f(r * 0.22)} ${f(r * 0.5)} l${f(r * 0.5)} ${f(r * 0.22)} l${f(-r * 0.5)} ${f(r * 0.22)} l${f(-r * 0.22)} ${f(r * 0.5)} l${f(-r * 0.22)} ${f(-r * 0.5)} l${f(-r * 0.5)} ${f(-r * 0.22)} l${f(r * 0.5)} ${f(-r * 0.22)} Z" fill="#FFF6C9"/>`
    : '';
  return `<g class="kc-eyes">${bead(lx, -1)}${bead(rx, 1)}${spark}</g>`;
}

/* -------------------------------------------------------------- utilities */

/** Deterministic 0..1 noise — stable markup across renders (memo-safe). */
export function noise(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return (): number => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** A soft brushed-plush texture: short strokes that follow the form. */
export function flecks(
  seed: string,
  d: string,
  color: string,
  count = 7,
  opacity = 0.3,
  w = 1.5
): string {
  const rnd = noise(seed);
  const pts = Array.from({ length: count })
    .map(() => `<circle cx="${f(10 + rnd() * 180)}" cy="${f(10 + rnd() * 180)}" r="${f(1.1 + rnd())}"/>`)
    .join('');
  return `<g clip-path="url(#${d})" fill="${color}" opacity="${f(opacity)}">${pts}</g>`;
}
