/* ==========================================================================
   whoa.ts — the 420ms "whoa" beat that fires when an outfit lands.

   Blueprint §5.5. It is one shot, it fires on EVERY successful equip (not just
   the first), and it is the same two-bite reward shape the hatch and the chore
   approval use: `coin` ("it's yours") then `approve` 300ms later ("you look
   great"). Keeping the beat table here — pure, no DOM — means the timings are
   unit-tested instead of re-typed into three screens.
   ========================================================================== */

/** Total beat length, non-reduced. */
export const WHOA_TOTAL_MS = 420;
/** Reduced-motion: a 140ms cross-fade, no particles, no movement. */
export const WHOA_REDUCED_MS = 140;
/** Sparkles come from the slot's own anchor, so wide bodies don't sparkle off-screen. */
export const WHOA_PARTICLES = 12;

export type WhoaBeatKind = 'drop' | 'sparkles' | 'flash' | 'giggle' | 'chip' | 'chime' | 'settle';

export interface WhoaBeat {
  /** ms from the equip landing */
  at: number;
  kind: WhoaBeatKind;
}

/** §5.5, verbatim. The last entry is the settle, so `WHOA_TOTAL_MS` is the beat length. */
export const WHOA_BEATS: WhoaBeat[] = [
  { at: 0, kind: 'drop' },
  { at: 60, kind: 'sparkles' },
  { at: 120, kind: 'flash' },
  { at: 180, kind: 'giggle' },
  { at: 240, kind: 'chip' },
  { at: 300, kind: 'chime' },
  { at: 420, kind: 'settle' }
];

/** Two bites, always — including under reduced motion (mute is a separate control). */
export const WHOA_SOUNDS: Array<{ at: number; name: 'coin' | 'approve' }> = [
  { at: 0, name: 'coin' },
  { at: 300, name: 'approve' }
];

export interface WhoaAnchor {
  /** % across the 200×200 creature canvas */
  x: number;
  /** % down the canvas */
  y: number;
}

/**
 * Where the sparkle burst starts: the slot's own grip, not screen centre
 * (`art.ts` grips — hat brim y≈16, collar y≈62, ankle y≈88).
 */
const ANCHORS: Record<string, WhoaAnchor> = {
  head: { x: 50, y: 16 },
  hat: { x: 50, y: 16 },
  eyewear: { x: 50, y: 44 },
  face: { x: 50, y: 44 },
  body: { x: 50, y: 62 },
  outfit: { x: 50, y: 62 },
  back: { x: 50, y: 58 },
  held: { x: 74, y: 64 },
  feet: { x: 50, y: 88 },
  aura: { x: 50, y: 50 },
  room: { x: 50, y: 60 }
};

export function whoaAnchor(slot?: string | null): WhoaAnchor {
  if (!slot) return ANCHORS.body;
  return ANCHORS[slot] ?? ANCHORS.body;
}

export interface WhoaPlan {
  totalMs: number;
  /** 0 under reduced motion — the reward still lands via label + sound. */
  particles: number;
  /** false under reduced motion: cross-fade only. */
  drop: boolean;
  durationMs: number;
  beats: WhoaBeat[];
  sounds: Array<{ at: number; name: 'coin' | 'approve' }>;
  anchor: WhoaAnchor;
}

/**
 * @param slot          the slot that just changed (`hat`, `feet`, …)
 * @param reducedMotion `prefers-reduced-motion` read at equip time (iOS can flip it mid-session)
 */
export function whoaPlan(slot?: string | null, reducedMotion = false): WhoaPlan {
  const anchor = whoaAnchor(slot);
  if (reducedMotion) {
    return {
      totalMs: WHOA_REDUCED_MS,
      particles: 0,
      drop: false,
      durationMs: WHOA_REDUCED_MS,
      beats: [
        { at: 0, kind: 'drop' },
        { at: WHOA_REDUCED_MS, kind: 'settle' }
      ],
      // both bites still play: the beat must read with the sound, not the motion
      sounds: WHOA_SOUNDS,
      anchor
    };
  }
  return {
    totalMs: WHOA_TOTAL_MS,
    particles: WHOA_PARTICLES,
    drop: true,
    durationMs: WHOA_TOTAL_MS,
    beats: WHOA_BEATS,
    sounds: WHOA_SOUNDS,
    anchor
  };
}

/** Particle layout for the burst — deterministic, so a screenshot is reproducible. */
export function whoaParticles(anchor: WhoaAnchor, count = WHOA_PARTICLES): Array<{ dx: number; dy: number; delay: number; scale: number }> {
  const out: Array<{ dx: number; dy: number; delay: number; scale: number }> = [];
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count - Math.PI / 2;
    const reach = 26 + (i % 3) * 9;
    out.push({
      dx: Math.round(Math.cos(angle) * reach * 10) / 10,
      dy: Math.round(Math.sin(angle) * reach * 10) / 10,
      delay: (i % 4) * 18,
      scale: 0.7 + (i % 3) * 0.2
    });
  }
  void anchor;
  return out;
}
