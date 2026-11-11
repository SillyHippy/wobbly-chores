/* ==========================================================================
   builders.ts — shared silhouette construction.

   A creature's build() composes these. Keeping the mass/limb helpers here is
   what makes the roster cheap to extend: a new species is a palette, a rig and
   a handful of distinct extras, not a redrawn body.
   ========================================================================== */

import {
  ell,
  pth,
  stroke,
  circ,
  underShade,
  gloss,
  stubLeg,
  noodleArm,
  type Palette,
} from './art';
import { GROUND_Y, type RigManifest } from './rig';
import type { ArtCtx } from './species-types';

const n = (v: number): string => String(Math.round(v * 100) / 100);

export interface TorsoOpts {
  rx?: number;
  ry?: number;
  fill?: string;
  belly?: boolean;
  bellyColor?: string;
  bellyScale?: number;
  shine?: boolean;
  shade?: boolean;
  dy?: number;
}

/** The body mass. Returns the belly patch separately so it can sit at z54. */
export function torso(a: ArtCtx, o: TorsoOpts = {}): {
  body: string;
  belly: string;
  shading: string;
} {
  const t = a.rig.torso;
  const cx = t.top[0];
  const topY = t.top[1];
  const botY = t.bottom[1];
  const rx = o.rx ?? (t.topW * 0.5 + t.bottomW * 0.5) / 2;
  const ry = o.ry ?? (botY - topY) * 0.56;
  const cy = (topY + botY) / 2 + (o.dy ?? 0);
  const fill = o.fill ?? a.pal.base;

  const body = ell(cx, cy, rx, ry, fill);
  const belly =
    o.belly === false
      ? ''
      : ell(
          cx,
          cy + ry * 0.26,
          rx * (o.bellyScale ?? 0.6),
          ry * (o.bellyScale ?? 0.6) * 0.92,
          o.bellyColor ?? a.pal.belly,
          'opacity=".92"'
        );
  const shading =
    (o.shade === false ? '' : underShade(cx, cy, rx, ry, a.pal.shade, 0.55)) +
    (o.shine === false ? '' : gloss(cx, cy, rx, ry));
  return { body, belly, shading };
}

/** Two stubby legs planted on the ground line. */
export function feetPair(
  a: ArtCtx,
  o: { w?: number; spread?: number; top?: number; fill?: string; paw?: string } = {}
): string {
  const cx = a.rig.torso.top[0];
  const bot = GROUND_Y;
  const w = o.w ?? Math.max(9, a.rig.torso.bottomW * 0.15);
  const spread = o.spread ?? a.rig.torso.bottomW * 0.24;
  const top = o.top ?? a.rig.torso.bottom[1] - 8;
  const fill = o.fill ?? a.pal.shade;
  const paw = o.paw ?? a.pal.base;
  return stubLeg(cx - spread, top, bot, w, fill, paw) + stubLeg(cx + spread, top, bot, w, fill, paw);
}

/** Little front paws hanging from the rig's hand anchors. */
export function pawArms(
  a: ArtCtx,
  o: { w?: number; fill?: string; paw?: string; className?: string; reach?: number } = {}
): string {
  const w = o.w ?? Math.max(5, a.rig.torso.topW * 0.16);
  const fill = o.fill ?? a.pal.shade;
  const paw = o.paw ?? a.pal.base;
  const reach = o.reach ?? 6;
  const cx = a.rig.torso.top[0];
  const sy = a.rig.torso.top[1] + 8;
  const l = a.rig.handL;
  const r = a.rig.handR;
  const one = (hx: number, hy: number, sx: number): string =>
    stroke(`M${n(sx)} ${n(sy)} Q${n(sx + (hx - sx) * 0.4)} ${n(sy + reach)} ${n(hx)} ${n(hy)}`, fill, w) +
    ell(hx, hy, w * 0.78, w * 0.66, paw);
  return (
    `<g${o.className ? ` class="${o.className}"` : ''}>` +
    one(l[0], l[1], cx - a.rig.torso.topW * 0.42) +
    one(r[0], r[1], cx + a.rig.torso.topW * 0.42) +
    `</g>`
  );
}

/** Head mass, defaulting to the declared head circle. */
export function headMass(
  a: ArtCtx,
  o: { rx?: number; ry?: number; cy?: number; cx?: number; fill?: string; extra?: string } = {}
): string {
  const h = a.rig.head;
  return ell(
    o.cx ?? h.cx,
    o.cy ?? h.cy,
    o.rx ?? h.r,
    o.ry ?? h.r * 0.96,
    o.fill ?? a.pal.base,
    o.extra
  );
}

/** Ear pair from the rig's declared ear anchors (so hats can notch later). */
export function rigEars(a: ArtCtx, style: 'round' | 'triangle' = 'round'): string {
  if (!a.rig.ears?.length) return '';
  const [l, r] = a.rig.ears;
  const rr = Math.max(6, l.r);
  if (style === 'triangle') {
    const tri = (x: number, y: number, flip: number): string =>
      pth(
        `M${n(x - rr * 1.1 * flip)} ${n(y + rr * 0.4)} L${n(x)} ${n(y - rr * 1.8)} L${n(x + rr * 1.1 * flip)} ${n(y + rr * 0.4)} Z`,
        a.pal.base
      ) +
      pth(
        `M${n(x - rr * 0.5 * flip)} ${n(y + rr * 0.1)} L${n(x)} ${n(y - rr * 1.2)} L${n(x + rr * 0.5 * flip)} ${n(y + rr * 0.1)} Z`,
        a.pal.inner,
        'opacity=".9"'
      );
    return tri(l.x, l.y, 1) + tri(r.x, r.y, -1);
  }
  return (
    circ(l.x, l.y, rr, a.pal.base) +
    circ(l.x, l.y + rr * 0.1, rr * 0.58, a.pal.inner) +
    circ(r.x, r.y, rr, a.pal.base) +
    circ(r.x, r.y + rr * 0.1, rr * 0.58, a.pal.inner)
  );
}

/** Wide low body for quadrupeds, with four visible legs. */
export function quadBody(
  a: ArtCtx,
  o: { rx?: number; ry?: number; cy?: number; fill?: string; belly?: boolean; legW?: number } = {}
): { body: string; belly: string; legs: string; shading: string } {
  const cx = a.rig.torso.top[0];
  const cy = o.cy ?? a.rig.torso.bottom[1] - 20;
  const rx = o.rx ?? a.rig.bodyW * 0.52;
  const ry = o.ry ?? 24;
  const fill = o.fill ?? a.pal.base;
  const legW = o.legW ?? Math.max(8, a.rig.bodyW * 0.12);
  const body = ell(cx, cy, rx, ry, fill);
  const belly =
    o.belly === false
      ? ''
      : ell(cx, cy + ry * 0.42, rx * 0.62, ry * 0.44, a.pal.belly, 'opacity=".9"');
  const legX = [cx - rx * 0.66, cx - rx * 0.28, cx + rx * 0.28, cx + rx * 0.66];
  const legs = legX
    .map((x, i) => stubLeg(x, cy + ry * 0.5, GROUND_Y - (i === 1 || i === 2 ? 0 : 2), legW, a.pal.shade, a.pal.base))
    .join('');
  const shading = underShade(cx, cy, rx, ry, a.pal.shade, 0.45) + gloss(cx, cy, rx, ry, '#FFFFFF', 0.2);
  return { body, belly, legs, shading };
}

/** Noodle arms used by the avatar and other looser characters. */
export function noodleArms(
  a: ArtCtx,
  o: { w?: number; fill?: string; lx?: number; ly?: number; rx?: number; ry?: number } = {}
): { left: string; right: string } {
  const w = o.w ?? 8;
  const fill = o.fill ?? a.pal.base;
  const l = [o.lx ?? a.rig.handL[0], o.ly ?? a.rig.handL[1]] as const;
  const r = [o.rx ?? a.rig.handR[0], o.ry ?? a.rig.handR[1]] as const;
  const sy = a.rig.torso.top[1] + 4;
  const sx = a.rig.torso.topW * 0.42;
  return {
    left: noodleArm(100 - sx, sy, l[0], l[1], w, fill, 'kc-limb kc-limb-l'),
    right: noodleArm(100 + sx, sy, r[0], r[1], w, fill, 'kc-limb kc-limb-r'),
  };
}
