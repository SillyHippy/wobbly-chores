/* ==========================================================================
   hatch.ts — the egg storyboard from blueprint §2.3, as pure data.

   The client must not invent these numbers per component: the timings are the
   spec (every pre-burst stage ≤ 400ms, S1 is the only stage that waits on the
   kid, purple is the only two-bite tier). Keeping them here means they are
   unit-tested instead of re-typed, and the reduced-motion variant is a table
   too rather than a scatter of `if (reduced)` branches.

   S0–S1 are absolute from t=0 (the egg starts to drop). S2–S7 are relative to
   the tap, because the kid decides when the hatch starts.
   ========================================================================== */

import type { PlayableSound } from '../lib/sound';

export type HatchStageId = 'S0' | 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'S6' | 'S7';

export interface HatchStage {
  id: HatchStageId;
  /** what the kid sees — also the aria text while the hatch runs */
  label: string;
  from: number;
  to: number;
  sound?: PlayableSound;
}

/** S0 arrive & settle → S1 idle wobble. Absolute from mount. */
export const HATCH_PRE: HatchStage[] = [
  { id: 'S0', label: 'The egg lands', from: 0, to: 700, sound: 'checkin_soft' },
  // Silence is the invitation (§2.6) — S1 has no sound on purpose.
  { id: 'S1', label: 'Tap the egg', from: 700, to: 1600 }
];

/** S2–S7, relative to the tap. Post-tap run is 4200ms. */
export const HATCH_POST: HatchStage[] = [
  { id: 'S2', label: 'Crack!', from: 0, to: 380, sound: 'tap' },
  { id: 'S3', label: 'Cracking…', from: 380, to: 780, sound: 'step' },
  { id: 'S4', label: 'Something is in there', from: 780, to: 1180, sound: 'coin' },
  { id: 'S5', label: 'It is hatching', from: 1180, to: 1620, sound: 'whoosh' },
  { id: 'S6', label: 'Meet your pet', from: 1620, to: 2600 },
  { id: 'S7', label: 'Yours to keep', from: 2600, to: 4200 }
];

export const HATCH_ARRIVE_MS = 700;
/** S1 self-advances here if the kid does nothing — no stage can hang. */
export const HATCH_IDLE_AUTO_MS = 1600;
export const HATCH_POST_TAP_MS = 4200;
/** Reduced motion: the whole hatch, egg → pet, in one breath (§2.5). */
export const HATCH_REDUCED_MS = 900;
/** A backgrounded tab longer than this resumes at S7, never mid-crack (§2.4). */
export const HATCH_RESUME_GAP_MS = 2000;

/** Shell frame index for `eggSvg` at a given elapsed post-tap time. */
export function crackStageAt(postTapMs: number): 0 | 1 | 2 | 3 {
  if (postTapMs < 0) return 0;
  if (postTapMs < 380) return 1;
  if (postTapMs < 780) return 2;
  return 3;
}

export function stageIdAt(postTapMs: number): HatchStageId {
  if (postTapMs < 380) return 'S2';
  if (postTapMs < 780) return 'S3';
  if (postTapMs < 1180) return 'S4';
  if (postTapMs < 1620) return 'S5';
  if (postTapMs < 2600) return 'S6';
  return 'S7';
}

/** Index of the stage that starts next — a tap advances to it (§2.4). */
export function nextStageStart(postTapMs: number): number {
  for (const s of HATCH_POST) if (s.from > postTapMs) return s.from;
  return HATCH_POST_TAP_MS;
}

/**
 * §2.6 — tier-scaled reveal. Gold and below get one bite; purple is the only
 * tier that gets two, or every hatch starts to sound like a casino.
 */
export function revealSounds(rarity: string): PlayableSound[] {
  if (rarity === 'purple') return ['rare', 'evolve'];
  if (rarity === 'gold') return ['rare'];
  return ['approve'];
}

export interface HatchPlan {
  reducedMotion: boolean;
  /** ms from the tap (or from mount under reduced motion) to S7 */
  totalMs: number;
  /** 0 under reduced motion */
  particles: number;
  /** false under reduced motion: static shell frames cross-faded, no shake */
  shake: boolean;
  stages: HatchStage[];
}

export function hatchPlan(reducedMotion = false): HatchPlan {
  if (reducedMotion) {
    return {
      reducedMotion: true,
      totalMs: HATCH_REDUCED_MS,
      particles: 0,
      shake: false,
      // One 900ms breath: three shell frames (120 each), the flash, the pet fade.
      stages: [
        { id: 'S2', label: 'Crack!', from: 0, to: 120 },
        { id: 'S3', label: 'Cracking…', from: 120, to: 240 },
        { id: 'S4', label: 'Something is in there', from: 240, to: 360 },
        { id: 'S5', label: 'It is hatching', from: 360, to: 500, sound: 'whoosh' },
        { id: 'S6', label: 'Meet your pet', from: 500, to: 740 },
        { id: 'S7', label: 'Yours to keep', from: 740, to: HATCH_REDUCED_MS }
      ]
    };
  }
  return {
    reducedMotion: false,
    totalMs: HATCH_POST_TAP_MS,
    particles: 12,
    shake: true,
    stages: HATCH_POST
  };
}
