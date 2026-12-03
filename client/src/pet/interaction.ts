/* ==========================================================================
   interaction.ts - pure logic for pet play (no DOM, unit-testable).

   ADHD motion budget (instant-gratification-spec section 3): every reaction is a ONE-SHOT
   (no autoplay loops). The only idle motion is bob + blink (joseph-adhd-graphics A3).
   Reduced motion is decided at TRIGGER time (iOS can flip it mid-session).
   ========================================================================== */
import type { PlayableSound } from '../lib/sound';

/* ------------------------------------------------------------------ sound map */
/** Every pet reaction maps to an EXISTING sound-map entry (lib/sound.ts); nothing new is synthesised. */
export const PET_SOUND: Record<'bounce' | 'wiggle' | 'hop' | 'giggle' | 'rub' | 'fed' | 'played' | 'ball', PlayableSound> = {
  bounce: 'tap',
  wiggle: 'tap',
  hop: 'step',
  giggle: 'approve',
  rub: 'step',
  fed: 'coin',
  played: 'approve',
  ball: 'whoosh'
};

/* ------------------------------------------------------------------ escalating taps */
export type TapAnim = 'bounce' | 'wiggle' | 'hop' | 'giggle' | 'calm';

export interface TapReaction {
  count: number;
  anim: TapAnim;
  hearts: number;
  sound: PlayableSound;
  line: string | null;
}

/** Taps closer together than this belong to the same streak. */
export const TAP_WINDOW_MS = 2200;
/** After this many taps in one streak the pet settles down (no endless spectacle). */
export const TAP_CALM_AT = 9;

export interface TapStreak {
  count: number;
  at: number;
}

export function nextTapStreak(prev: TapStreak | null, now: number): TapStreak {
  return prev && now - prev.at <= TAP_WINDOW_MS ? { count: prev.count + 1, at: now } : { count: 1, at: now };
}

export function tapReaction(count: number): TapReaction {
  if (count >= TAP_CALM_AT) return { count, anim: 'calm', hearts: 0, sound: PET_SOUND.bounce, line: 'Okay okay, I am so happy. Let me rest a sec.' };
  if (count >= 5) return { count, anim: 'giggle', hearts: 6, sound: PET_SOUND.giggle, line: 'Hehehe! I love you!' };
  if (count >= 3) return { count, anim: 'hop', hearts: 3, sound: PET_SOUND.hop, line: 'Again again!' };
  if (count === 2) return { count, anim: 'wiggle', hearts: 0, sound: PET_SOUND.wiggle, line: 'Hehe!' };
  return { count, anim: 'bounce', hearts: 0, sound: PET_SOUND.bounce, line: null };
}

/* ------------------------------------------------------------------ swipe / rub to pet */
export interface RubOptions {
  /** Direction changes needed for a rub (back-and-forth). */
  reversals?: number;
  /** Minimum total path length (px) for a rub. */
  minTravel?: number;
  /** One straight swipe at least this long (px) also counts as a pet stroke. */
  swipePx?: number;
  /** A stroke must complete within this many ms. */
  windowMs?: number;
  /** Ignore jitter below this movement (px). */
  jitterPx?: number;
}

export interface RubDetector {
  start(x: number, y: number, t: number): void;
  /** Feed a pointer move. Returns true the moment a rub / swipe is recognised (once per gesture). */
  move(x: number, y: number, t: number): boolean;
  end(): void;
  /** Total distance moved in this gesture; used to tell a tap from a stroke. */
  readonly travel: number;
  readonly recognised: boolean;
}

export function createRubDetector(opts: RubOptions = {}): RubDetector {
  const need = opts.reversals ?? 3;
  const minTravel = opts.minTravel ?? 110;
  const swipePx = opts.swipePx ?? 90;
  const windowMs = opts.windowMs ?? 2500;
  const jitter = opts.jitterPx ?? 6;
  let active = false;
  let startX = 0;
  let startT = 0;
  let lastX = 0;
  let lastY = 0;
  let dir = 0;
  let extremeX = 0;
  let reversals = 0;
  let travel = 0;
  let done = false;
  const api: RubDetector = {
    start(x, y, t) {
      active = true; startX = x; startT = t; lastX = x; lastY = y; dir = 0; extremeX = x; reversals = 0; travel = 0; done = false;
    },
    move(x, y, t) {
      if (!active) return false;
      travel += Math.hypot(x - lastX, y - lastY);
      const dx = x - lastX;
      lastX = x; lastY = y;
      if (done) return false;
      if (t - startT > windowMs) { // stale gesture: restart the window here
        startX = x; startT = t; extremeX = x; reversals = 0; dir = 0;
        return false;
      }
      if (Math.abs(dx) > 0) {
        const d = dx > 0 ? 1 : -1;
        if (dir === 0) { dir = d; extremeX = x; }
        else if (d === dir) extremeX = x;
        else if (Math.abs(x - extremeX) > jitter) { reversals += 1; dir = d; extremeX = x; }
      }
      if (Math.abs(x - startX) >= swipePx || (reversals >= need && travel >= minTravel)) {
        done = true;
        return true;
      }
      return false;
    },
    end() { active = false; },
    get travel() { return travel; },
    get recognised() { return done; }
  };
  return api;
}

/* ------------------------------------------------------------------ care reactions */
export type CareKind = 'feed' | 'snack' | 'play' | 'pet' | 'rest';
export interface CareReaction {
  anim: 'chomp' | 'hop' | 'purr';
  emoji: string;
  line: string;
  sound: PlayableSound;
  hearts: number;
}

export function careReaction(kind: CareKind): CareReaction {
  switch (kind) {
    case 'feed': return { anim: 'chomp', emoji: '\u{1F60B}', line: 'Yum! That was delicious!', sound: PET_SOUND.fed, hearts: 3 };
    case 'snack': return { anim: 'chomp', emoji: '\u{1F60A}', line: 'Snack time! Thank you!', sound: PET_SOUND.fed, hearts: 2 };
    case 'play': return { anim: 'hop', emoji: '\u{1F606}', line: 'That was SO fun! Again later?', sound: PET_SOUND.played, hearts: 4 };
    case 'rest': return { anim: 'purr', emoji: '\u{1F634}', line: 'A little rest. I’ll be right here.', sound: PET_SOUND.rub, hearts: 1 };
    default: return { anim: 'purr', emoji: '\u{1F970}', line: 'That feels so nice...', sound: PET_SOUND.rub, hearts: 5 };
  }
}

/* ------------------------------------------------------------------ blink (spec A3) */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967295;
}

/** 2.8-5s interval, randomised start per pet id; hungry/sleeping blink slower. */
export function blinkTiming(uid: string, mood?: string): { durS: number; delayS: number } {
  const base = 2.8 + hash(`${uid}:dur`) * 2.2;
  const slow = mood === 'hungry' || mood === 'sleeping' ? 2 : 0;
  const durS = Math.round((base + slow) * 100) / 100;
  const delayS = Math.round(hash(`${uid}:delay`) * durS * 100) / 100;
  return { durS, delayS };
}

/* ------------------------------------------------------------------ reduced motion */
export function prefersReducedMotion(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}
