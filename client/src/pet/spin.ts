/* ==========================================================================
   turntable.ts — the maths behind drag-to-rotate, with no DOM in sight.

   A 200x200 SVG has no third dimension, so a "spin" is faked in three cheap
   layers that together read as a real turn:

     parallax  every paint layer is offset sideways by sin(yaw) x depth
     squash    the whole rig narrows by up to 12% at the 90s (foreshortening)
     crossfade species that can paint a back view dissolve to it past 90deg

   Everything here is pure so the gesture can be unit-tested without a browser,
   and so the component can own exactly ONE requestAnimationFrame loop.
   ========================================================================== */

export const YAW_PER_PX = 1.9; // 190px of drag = a full half turn
export const SNAP_MS = 520;
/** A bare tap on the knob or ring plays one full 360° turn over this long. */
export const TAP_SPIN_MS = 900;

/** Ease-out-cubic — fast start, gentle landing (the tap-spin curve). */
export function easeOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - x, 3);
}
/** Below this the drag is a wobble, not a turn. */
export const YAW_DEADZONE_PX = 3;

/** Wrap into (-180, 180]. */
export function clampYaw(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

export function yawFromDrag(startYaw: number, dxPx: number, perPx = YAW_PER_PX): number {
  return clampYaw(startYaw + dxPx / perPx);
}

/** Reduced motion: a turn happens in whole 90s, never smoothly. */
export function stepYaw(deg: number): number {
  return clampYaw(Math.round(deg / 90) * 90);
}

const smoothstep = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 1 = pure front, 0 = pure back. Swaps across the 90s (±10° of blend). */
export function frontOpacity(yaw: number): number {
  const a = Math.abs(clampYaw(yaw));
  return 1 - smoothstep(80, 100, a);
}

export interface YawVars {
  /** sin(yaw) — sign and strength of the parallax shift */
  s: number;
  /** cos(yaw) — 1 facing you, -1 facing away */
  c: number;
  /** whole-rig horizontal squash at the 90s */
  squash: number;
  /** whole-rig lean, degrees */
  tilt: number;
  front: number;
  back: number;
  /** CSS custom properties, ready to spread onto an element's style */
  vars: Record<string, string>;
}

export function yawVars(yaw: number): YawVars {
  const d = clampYaw(yaw);
  const rad = (d * Math.PI) / 180;
  const s = Math.sin(rad);
  const c = Math.cos(rad);
  const front = frontOpacity(d);
  return {
    s,
    c,
    squash: 1 - 0.12 * Math.abs(s),
    tilt: s * 1.1,
    front,
    back: 1 - front,
    vars: {
      '--kc-yaw': String(Math.round(d * 100) / 100),
      '--kc-yaw-s': String(Math.round(s * 1000) / 1000),
      '--kc-yaw-c': String(Math.round(c * 1000) / 1000),
      '--kc-yaw-squash': String(Math.round((1 - 0.12 * Math.abs(s)) * 1000) / 1000),
      '--kc-yaw-tilt': `${Math.round(s * 110) / 100}deg`,
      '--kc-yaw-front': String(Math.round(front * 1000) / 1000),
      '--kc-yaw-back': String(Math.round((1 - front) * 1000) / 1000),
    },
  };
}

/* --------------------------------------------------------------- snap-back */

/** Ease-out-back, so letting go feels like the toy springs back to face you. */
export function easeSnap(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  const c1 = 1.32;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/** One frame of the snap: `progress` 0..1 from `from` degrees back to 0. */
export function snapYaw(from: number, progress: number): number {
  if (progress >= 1) return 0;
  return clampYaw(from * (1 - easeSnap(progress)));
}

/* ----------------------------------------------------------------- wander */

export interface WanderSpec {
  /** horizontal loop radius, px */
  x: number;
  /** vertical loop radius, px */
  y: number;
  /** one full loop, seconds */
  dur: number;
  /** negative start so a parade never marches in lockstep */
  delay: number;
  /** body lean inside the loop, degrees */
  tilt: number;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

/**
 * HOW FAR a pet roams is a property of the room it lives in: a garden has room
 * to trot, a moon base floats, a castle is cramped. Same loop shape every time
 * so the pet never walks out of its stage.
 */
export function wanderSpec(houseSlug?: string | null, seed = 'pet'): WanderSpec {
  const slug = (houseSlug ?? 'house_default').toLowerCase();
  const h = hash(`${slug}:${seed}`);
  const h2 = hash(`${seed}:${slug}`);

  let amp = 16;
  let lift = 5;
  let dur = 22;
  let tilt = 2.4;

  if (/garden|park|yard|meadow|forest|outdoor/.test(slug)) {
    amp = 26; lift = 6; dur = 26; tilt = 3.2;
  } else if (/moon|space|orbit|star|galaxy|rocket/.test(slug)) {
    amp = 18; lift = 13; dur = 30; tilt = 1.4; // low gravity: it floats
  } else if (/castle|tower|throne|palace/.test(slug)) {
    amp = 11; lift = 4; dur = 20; tilt = 2;
  } else if (/beach|island|sea|ocean|pool/.test(slug)) {
    amp = 22; lift = 4; dur = 24; tilt = 3;
  }

  const jx = 0.75 + h * 0.5; // 0.75 - 1.25
  const jd = 0.85 + h2 * 0.3; // 0.85 - 1.15

  return {
    x: Math.round(amp * jx),
    y: Math.round(lift * (0.8 + h2 * 0.4)),
    dur: Math.round(dur * jd),
    delay: -Math.round(h * dur),
    tilt: Math.round(tilt * (0.85 + h2 * 0.3) * 10) / 10,
  };
}

/** Inline style for the wandering wrapper (kept as vars so CSS owns the keyframes). */
export function wanderVars(spec: WanderSpec): Record<string, string> {
  return {
    '--kc-wander-x': `${spec.x}px`,
    '--kc-wander-y': `${spec.y}px`,
    '--kc-wander-dur': `${spec.dur}s`,
    '--kc-wander-delay': `${spec.delay}s`,
    '--kc-wander-tilt': `${spec.tilt}deg`,
  };
}
