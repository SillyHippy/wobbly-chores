/* ==========================================================================
   rig.ts — the coordinate contract for the whole pet engine.

   Three spaces (copy these names into every file that touches geometry):
     canvas space   200 x 200, viewBox "0 0 200 200", ground y = 178
     creature space identical to canvas; each species declares anchors in it
     slot space     100 x 100 per cosmetic, with a declared grip point

   Everything downstream derives transforms from anchors. No per-creature
   accessory art, ever. See design/OUTFIT-LAYER-SYSTEM.md §4.
   ========================================================================== */

import type { PetStage } from '../lib/types';

export const CANVAS = 200;
export const GROUND_Y = 178;
export const CENTER_X = 100;
export const SHADOW_Y = 182;

export type Vec2 = [number, number];
export type BodyClass = 'blob' | 'biped' | 'quad';

/** The eight renderable cosmetic slots. `face`/`feet` are the extension slots. */
export type Slot =
  | 'hat'
  | 'eyewear'
  | 'face'
  | 'body'
  | 'held'
  | 'back'
  | 'aura'
  | 'feet'
  /** Shelf-tile art (food items) — never worn on the rig. */
  | 'none';

export interface RigOverride {
  dx?: number;
  dy?: number;
  sx?: number;
  sy?: number;
  rot?: number;
}

export interface RigManifest {
  species: string;
  stage: PetStage;
  bodyClass: BodyClass;
  /** creature height in canvas units */
  h: number;
  /** widest body span — drives back-item clearance */
  bodyW: number;
  head: { cx: number; cy: number; r: number };
  /** x1,y1,x2,y2 — pupil centres */
  eyes: [number, number, number, number];
  torso: { top: Vec2; topW: number; bottom: Vec2; bottomW: number };
  handL: Vec2;
  handR: Vec2;
  footL?: Vec2;
  footR?: Vec2;
  /** spine mount for capes / wings / packs */
  back: Vec2;
  /** ring centre */
  aura: Vec2;
  ears?: { x: number; y: number; r: number }[];
  overrides?: Partial<Record<Slot, RigOverride>>;
}

/** Grip points, in slot-space units. The grip is the contact point. */
export const SLOT_SPEC = {
  hat: { grip: [50, 70], kind: 'head' },
  eyewear: { grip: [50, 50], kind: 'head' },
  face: { grip: [50, 50], kind: 'head' },
  body: { grip: [50, 0], kind: 'torso' },
  held: { grip: [50, 50], kind: 'prop' },
  back: { grip: [50, 50], kind: 'prop' },
  aura: { grip: [50, 50], kind: 'prop' },
  feet: { grip: [50, 20], kind: 'prop' },
  none: { grip: [50, 50], kind: 'prop' },
} as const satisfies Record<Slot, { grip: Vec2; kind: string }>;

const f = (v: number): string => {
  const r = Math.round(v * 10000) / 10000;
  return Object.is(r, -0) ? '0' : String(r);
};

/**
 * The five formulas from OUTFIT-LAYER-SYSTEM.md §4.1, plus `face` and `feet`.
 * `grip` is supplied by the item so a tall crown doesn't push its brim down.
 */
export function transformFor(
  rig: RigManifest,
  slot: Slot,
  grip: Vec2 = SLOT_SPEC[slot].grip
): string {
  const [gx, gy] = grip;
  const { cx, cy, r } = rig.head;
  const o = rig.overrides?.[slot] ?? {};
  const dx = o.dx ?? 0;
  const dy = o.dy ?? 0;
  const rot = o.rot ?? 0;

  switch (slot) {
    case 'hat': {
      // 100 slot units == one head width; 1.02 gives the brim a touch of sit-over.
      const k = ((2 * r) / 100) * 1.02 * (o.sx ?? 1);
      return `translate(${f(cx + dx)},${f(cy - 0.8 * r + dy)}) rotate(${f(rot)}) scale(${f(k)}) translate(${f(-gx)},${f(-gy)})`;
    }
    case 'eyewear':
    case 'face': {
      const k = ((2 * r) / 100) * (o.sx ?? 1);
      const ex = (rig.eyes[0] + rig.eyes[2]) / 2;
      const ey = (rig.eyes[1] + rig.eyes[3]) / 2 + (slot === 'face' ? 0.42 * r : 0);
      return `translate(${f(ex + dx)},${f(ey + dy)}) rotate(${f(rot)}) scale(${f(k)}) translate(${f(-gx)},${f(-gy)})`;
    }
    case 'body': {
      // non-uniform on purpose: a capybara torso is 34 long and 80 wide.
      const sx = (rig.torso.topW / 100) * (o.sx ?? 1);
      const len = rig.torso.bottom[1] - rig.torso.top[1];
      const sy = (len / 100) * (o.sy ?? 1);
      return `translate(${f(rig.torso.top[0] + dx)},${f(rig.torso.top[1] + dy)}) rotate(${f(rot)}) scale(${f(sx)},${f(sy)}) translate(${f(-gx)},${f(-gy)})`;
    }
    case 'held': {
      const k = (rig.h / 100) * 0.6 * (o.sx ?? 1);
      return `translate(${f(rig.handR[0] + dx)},${f(rig.handR[1] + dy)}) rotate(${f(rot)}) scale(${f(k)}) translate(${f(-gx)},${f(-gy)})`;
    }
    case 'back': {
      // Width is derived from bodyW with clearance, never from height alone
      // (§14.2). The 92 divisor is the art's real span inside slot space, so
      // "1.25 x body" survives a drawn margin — without it a cape renders
      // exactly body-width and disappears.
      const sx = (rig.bodyW / 92) * 1.25 * (o.sx ?? 1);
      const sy = (rig.h / 100) * 0.62 * (o.sy ?? 1);
      return `translate(${f(rig.back[0] + dx)},${f(rig.back[1] + dy)}) rotate(${f(rot)}) scale(${f(sx)},${f(sy)}) translate(${f(-gx)},${f(-gy)})`;
    }
    case 'aura': {
      const k = (rig.h / 100) * 0.92 * (o.sx ?? 1);
      return `translate(${f(rig.aura[0] + dx)},${f(rig.aura[1] + dy)}) rotate(${f(rot)}) scale(${f(k)}) translate(${f(-gx)},${f(-gy)})`;
    }
    case 'feet': {
      const k = (rig.h / 100) * 0.62 * (o.sx ?? 1);
      return `translate(${f(rig.handR[0] + dx)},${f(rig.handR[1] + dy)}) rotate(${f(rot)}) scale(${f(k)}) translate(${f(-gx)},${f(-gy)})`;
    }
    case 'none': {
      // Shelf-tile art (food items) is never worn on the rig; identity transform
      // keeps the type honest if a caller ever passes one through.
      return 'translate(0,0)';
    }
  }
}

/**
 * Boots. One authored boot, drawn twice: the grip is the ankle line and the
 * art hangs to the sole. Mirrored on the left foot so the pair reads as a pair.
 */
export function feetTransform(rig: RigManifest, side: 'L' | 'R'): string {
  const foot = side === 'L' ? rig.footL : rig.footR;
  if (!foot) return '';
  const k = (rig.h / 100) * 0.16;
  const soleDrop = 78 * k; // art runs y20 (ankle) -> y98 (sole)
  const x = foot[0];
  const y = GROUND_Y - soleDrop;
  const flip = side === 'L' ? -1 : 1;
  const o = rig.overrides?.feet ?? {};
  return `translate(${f(x + (o.dx ?? 0))},${f(y + (o.dy ?? 0))}) rotate(${f(o.rot ?? 0)}) scale(${f(k * flip * (o.sx ?? 1))},${f(k * (o.sy ?? 1))}) translate(-50,-20)`;
}

/* ------------------------------------------------------------------ stages */

interface StageShape {
  head: number;
  body: number;
  leg: number;
  /** 0 = flat shapes only, 1 = line detail, 2 = full detail + crest */
  detail: 0 | 1 | 2;
}

export const STAGE_SHAPE: Record<PetStage, StageShape> = {
  // Baby must read as "younger", not merely "smaller": a 1.34x head over a
  // 54% torso is a different silhouette, not a downscaled adult.
  baby: { head: 1.34, body: 0.54, leg: 0.6, detail: 0 },
  teen: { head: 1.12, body: 0.85, leg: 0.9, detail: 1 },
  adult: { head: 1.0, body: 1.0, leg: 1.0, detail: 2 },
  elite: { head: 0.99, body: 1.1, leg: 1.05, detail: 2 },
};

/**
 * Derive a stage rig from the authored adult rig, keeping the feet on the
 * ground line. A Baby T-Rex genuinely has different anchors than an Adult one
 * (bigger head, shorter torso), which is why the manifest is keyed by stage.
 */
export function rigForStage(base: RigManifest, stage: PetStage): RigManifest {
  const s = STAGE_SHAPE[stage];
  const botY = base.torso.bottom[1];
  const topY = base.torso.top[1];
  const len = botY - topY;
  const topY2 = botY - len * s.body;

  const headR = base.head.r * s.head;
  const chinGap = topY - (base.head.cy + base.head.r);
  const headCy = topY2 - chinGap - headR;

  const rel = (v: number, anchor: number, span: number, nextAnchor: number, nextSpan: number) =>
    nextAnchor + ((v - anchor) / span) * nextSpan;

  const eyeDx = ((base.eyes[0] - base.head.cx) / base.head.r) * headR;
  const eyeDy = ((base.eyes[1] - base.head.cy) / base.head.r) * headR;

  const handY = rel(base.handR[1], topY, len, topY2, len * s.body);
  const handSpan = (base.torso.topW / 2) * (0.98 + 0.04 * s.body);

  const rig: RigManifest = {
    ...base,
    stage,
    h: botY - (headCy - headR),
    head: { cx: base.head.cx, cy: headCy, r: headR },
    eyes: [
      base.head.cx - eyeDx,
      headCy + eyeDy,
      base.head.cx + eyeDx,
      headCy + eyeDy,
    ],
    torso: {
      top: [base.torso.top[0], topY2],
      topW: base.torso.topW * (0.96 + 0.04 * s.body),
      bottom: [base.torso.bottom[0], botY],
      bottomW: base.torso.bottomW,
    },
    handL: [base.head.cx - handSpan, handY],
    handR: [base.head.cx + handSpan, handY],
    back: [base.back[0], rel(base.back[1], topY, len, topY2, len * s.body)],
    aura: [base.aura[0], rel(base.aura[1], topY, len, topY2, len * s.body)],
  };

  if (base.footL) rig.footL = [base.footL[0], GROUND_Y];
  if (base.footR) rig.footR = [base.footR[0], GROUND_Y];

  if (base.ears?.length) {
    rig.ears = base.ears.map((ear) => ({
      x: base.head.cx + ((ear.x - base.head.cx) / base.head.r) * headR,
      y: headCy + ((ear.y - base.head.cy) / base.head.r) * headR,
      r: ear.r * (headR / base.head.r),
    }));
  }

  return rig;
}

/* ----------------------------------------------------- fit classes & ears */

export type FitClass = 'S' | 'M' | 'L';

/** §7 — derived from head width, used to drop detail groups on small bodies. */
export function fitClassFor(rig: RigManifest): FitClass {
  const w = rig.head.r * 2;
  if (w < 52) return 'S';
  if (w <= 80) return 'M';
  return 'L';
}

/**
 * §7.1 — hats sit on the crown line and collide with ears. Hats that need it
 * ship a `notch` variant; this is the test for whether to pick it.
 */
export function needsNotch(rig: RigManifest): boolean {
  if (!rig.ears?.length) return false;
  const brimY = rig.head.cy - 0.8 * rig.head.r;
  return rig.ears.some((e) => Math.abs(e.y - brimY) < e.r + 4);
}

/** Cheap, stable loadout hash — the memo key for composed SVG. */
export function loadoutHash(items: { svgKey?: string; slug?: string }[]): string {
  return items
    .map((i) => i.svgKey || i.slug || '')
    .filter(Boolean)
    .sort()
    .join('|');
}
