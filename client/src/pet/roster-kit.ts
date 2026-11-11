/* ==========================================================================
   roster-kit.ts — sugar for declaring a species.
   A roster entry should read like a character sheet, not like geometry code.
   ========================================================================== */

import type { Palette } from './art';
import { GROUND_Y, type BodyClass, type RigManifest, type Vec2 } from './rig';

export function P(p: Partial<Palette> & { base: string }): Palette {
  const light = p.light ?? '#FFFFFF';
  const accent = p.accent ?? p.base;
  return {
    ...p,
    base: p.base,
    shade: p.shade ?? p.base,
    light,
    belly: p.belly ?? light,
    accent,
    accent2: p.accent2 ?? accent,
    ink: p.ink ?? '#241533',
    cheek: p.cheek ?? '#FF8FB8',
    nose: p.nose ?? '#4A2E3A',
    inner: p.inner ?? '#FFC2D4',
  };
}

export interface RigExtra {
  eyes?: [number, number, number, number];
  eyeSpread?: number;
  eyeDy?: number;
  bodyW?: number;
  handY?: number;
  handSpread?: number;
  ears?: { x: number; y: number; r: number }[];
  back?: Vec2;
  aura?: Vec2;
  footL?: Vec2;
  footR?: Vec2;
  overrides?: RigManifest['overrides'];
}

/**
 * Standard anchor set: head circle, torso from `topY` to the ground, hands at
 * 56% of torso length, feet under the hips. Everything is symmetric about x=100
 * so hat placement never drifts.
 */
export function mkRig(
  slug: string,
  bodyClass: BodyClass,
  headCy: number,
  headR: number,
  topY: number,
  topW: number,
  bottomW: number,
  extra: RigExtra = {}
): RigManifest {
  const cx = 100;
  const botY = GROUND_Y;
  const handY = extra.handY ?? topY + (botY - topY) * 0.56;
  const handSpread = extra.handSpread ?? topW * 0.62;
  const eyeSpread = extra.eyeSpread ?? headR * 0.34;
  const eyeDy = extra.eyeDy ?? headR * 0.08;
  return {
    species: slug,
    stage: 'adult',
    bodyClass,
    h: botY - (headCy - headR),
    bodyW: extra.bodyW ?? Math.max(bottomW, headR * 2),
    head: { cx, cy: headCy, r: headR },
    eyes: extra.eyes ?? [
      cx - eyeSpread,
      headCy + eyeDy,
      cx + eyeSpread,
      headCy + eyeDy,
    ],
    torso: {
      top: [cx, topY],
      topW,
      bottom: [cx, botY],
      bottomW,
    },
    handL: [cx - handSpread, handY],
    handR: [cx + handSpread, handY],
    footL: extra.footL ?? [cx - bottomW * 0.22, GROUND_Y],
    footR: extra.footR ?? [cx + bottomW * 0.22, GROUND_Y],
    back: extra.back ?? [cx, topY + (botY - topY) * 0.16],
    aura: extra.aura ?? [cx, topY + (botY - topY) * 0.44],
    ears: extra.ears,
    overrides: extra.overrides,
  };
}

/** Convenience for ear pairs mirrored about the centre line. */
export function earsAt(cxOff: number, y: number, r: number): { x: number; y: number; r: number }[] {
  return [
    { x: 100 - cxOff, y, r },
    { x: 100 + cxOff, y, r },
  ];
}
