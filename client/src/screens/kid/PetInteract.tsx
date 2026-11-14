// PetInteract - the interactive pet stage on Home.
//  - tap: escalating reactions (bounce -> wiggle -> hop -> giggle -> calm), never one bounce forever
//  - swipe / rub: stroke the pet sideways (or rub back and forth) for a happy purr + hearts,
//    and the stroke itself throws little hearts that travel the way your finger is going
//  - turn: drag the ring (or the ↻ knob) to spin the pet around; it springs back to face you
//  - wander: while nothing is happening the pet trots a small loop around its room spot
//  - care reactions: fed / snack / play each get their own mood reaction
//  - Play: a free mini ball-throw (ball arcs out and back, pet hops when it returns)
// Motion budget: every effect is a ONE-SHOT. Reduced motion is read at trigger time and swaps
// movement for a short opacity-only badge, and kills the wander loop entirely.

import { useEffect, useRef, useState } from 'preact/hooks';
import { playSound, primeAudio } from '../../lib/sound';
import type { PetSummary } from '../../lib/types';
import {
  PET_SOUND,
  careReaction,
  createRubDetector,
  nextTapStreak,
  prefersReducedMotion,
  tapReaction,
  type CareKind,
  type TapStreak
} from '../../pet/interaction';
import { Turntable } from '../../pet/Turntable';
import { wanderSpec, wanderVars } from '../../pet/spin';
import { PetView } from './ui';
import { BallIcon } from './BallIcon';

export interface PetReactionTrigger {
  kind: CareKind | 'ball';
  /** Increments on every trigger so the same kind can fire twice in a row. */
  n: number;
}

export interface PetInteractProps {
  pet: PetSummary;
  size?: number;
  celebrate?: boolean;
  /** Called on every real tap (Home marks the pet happy and opens the speech bubble). */
  onTap?: () => void;
  /** Called when a stroke / rub is recognised. */
  onRub?: () => void;
  /** A line the pet says for this reaction (Home shows it in the speech bubble). */
  onLine?: (line: string) => void;
  reaction?: PetReactionTrigger | null;
}

const ANIMS = ['bounce', 'wiggle', 'hop', 'giggle', 'calm', 'chomp', 'purr', 'crouch', 'chase-l', 'chase-r', 'catch'];

/** One heart every N px of travel — dense enough to follow, sparse enough not to spam. */
const STROKE_STEP_PX = 46;
const STROKE_MAX = 12;

function Hearts(props: { count: number; still: boolean }) {
  return (
    <div class={props.still ? 'kc-pi-hearts is-still' : 'kc-pi-hearts'} aria-hidden="true" data-testid="pet-hearts">
      {Array.from({ length: props.count }, (_, i) => (
        <span key={i} style={{ '--kc-i': i, '--kc-n': props.count } as any}>{'\u{1F49B}'}</span>
      ))}
    </div>
  );
}

interface Stroke {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  still: boolean;
}

export function PetInteract(props: PetInteractProps) {
  const { pet, size = 232 } = props;
  const boxRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const streak = useRef<TapStreak | null>(null);
  const rub = useRef(createRubDetector());
  const moved = useRef(false);
  const lastRubAt = useRef(0);
  const timers = useRef<number[]>([]);
  const [hearts, setHearts] = useState<{ n: number; count: number; still: boolean } | null>(null);
  const [badge, setBadge] = useState<{ n: number; emoji: string } | null>(null);
  const [ball, setBall] = useState<{ n: number; still: boolean; dir: 1 | -1 } | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const seq = useRef(0);
  const strokeSeq = useRef(0);
  const strokeRun = useRef({ x: 0, y: 0, travel: 0, live: false });

  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timers.current.push(id);
  };
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

  /** Restart a one-shot CSS animation on the wrapper (class swap + forced reflow). */
  const play = (anim: string) => {
    const el = boxRef.current;
    if (!el) return;
    ANIMS.forEach((a) => el.classList.remove(`kc-pi--${a}`));
    if (prefersReducedMotion()) return; // reduced motion: no movement at all
    void el.offsetWidth;
    el.classList.add(`kc-pi--${anim}`);
    later(() => el.classList.remove(`kc-pi--${anim}`), 1500);
  };

  const burst = (count: number) => {
    if (count <= 0) return;
    seq.current += 1;
    const n = seq.current;
    setHearts({ n, count, still: prefersReducedMotion() });
    later(() => setHearts((h) => (h && h.n === n ? null : h)), 1500);
  };

  const showBadge = (emoji: string) => {
    seq.current += 1;
    const n = seq.current;
    setBadge({ n, emoji });
    later(() => setBadge((b) => (b && b.n === n ? null : b)), 1400);
  };

  /** A heart born under the finger, thrown the way the finger is going. */
  const spawnStroke = (x: number, y: number, dx: number, dy: number) => {
    strokeSeq.current += 1;
    const id = strokeSeq.current;
    const still = prefersReducedMotion();
    setStrokes((list) => {
      const next = [...list, { id, x, y, dx, dy, still }];
      return next.length > STROKE_MAX ? next.slice(next.length - STROKE_MAX) : next;
    });
    later(() => setStrokes((list) => list.filter((s) => s.id !== id)), 900);
  };

  const handleTap = () => {
    if (moved.current) {
      moved.current = false;
      return; // that pointer-up ended a stroke, not a tap
    }
    primeAudio();
    const now = Date.now();
    streak.current = nextTapStreak(streak.current, now);
    const r = tapReaction(streak.current.count);
    playSound(r.sound);
    play(r.anim);
    burst(r.hearts);
    if (r.line) props.onLine?.(r.line);
    props.onTap?.();
  };

  const onPointerDown = (e: PointerEvent) => {
    // The spin ring is a different gesture on a different surface — never both.
    const t = e.target as HTMLElement | null;
    if (t && t.closest && t.closest('.kc-tt__zone, .kc-tt__knob')) return;
    moved.current = false;
    strokeRun.current = { x: e.clientX, y: e.clientY, travel: 0, live: true };
    rub.current.start(e.clientX, e.clientY, e.timeStamp || Date.now());
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!(e.buttons || e.pointerType === 'touch')) return;
    const run = strokeRun.current;
    const hit = rub.current.move(e.clientX, e.clientY, e.timeStamp || Date.now());
    if (rub.current.travel > 10) moved.current = true;

    if (run.live) {
      const dx = e.clientX - run.x;
      const dy = e.clientY - run.y;
      const dist = Math.hypot(dx, dy);
      run.travel += dist;
      if (run.travel >= STROKE_STEP_PX && !prefersReducedMotion()) {
        run.travel = 0;
        const rect = rootRef.current?.getBoundingClientRect();
        const len = Math.hypot(dx, dy) || 1;
        if (rect) spawnStroke(e.clientX - rect.left, e.clientY - rect.top, dx / len, dy / len);
      }
      run.x = e.clientX;
      run.y = e.clientY;
    }

    if (hit && Date.now() - lastRubAt.current > 1200) {
      lastRubAt.current = Date.now();
      primeAudio();
      const r = careReaction('pet');
      playSound(r.sound);
      play(r.anim);
      burst(r.hearts);
      showBadge(r.emoji);
      props.onLine?.(r.line);
      props.onRub?.();
    }
  };

  const onPointerEnd = () => {
    rub.current.end();
    strokeRun.current.live = false;
    // a stroke leaves moved=true until the trailing click is swallowed; clear it if no click follows
    later(() => { moved.current = false; }, 60);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === ' ') { e.preventDefault(); handleTap(); }
  };

  // care reactions + the ball throw, driven by Home
  const lastN = useRef(0);
  useEffect(() => {
    const r = props.reaction;
    if (!r || r.n === lastN.current) return;
    lastN.current = r.n;
    if (r.kind === 'ball') {
      const still = prefersReducedMotion();
      seq.current += 1;
      const n = seq.current;
      // Alternate the throw side every time: the same arc twice in a row reads canned.
      const dir: 1 | -1 = n % 2 === 0 ? 1 : -1;
      setBall({ n, still, dir });
      playSound(PET_SOUND.ball);
      later(() => setBall((b) => (b && b.n === n ? null : b)), still ? 900 : 1000);
      if (!still) {
        // crouch → chase the throw → pounce. Timed against the 900ms ball flight.
        later(() => play('crouch'), 0);
        later(() => play(dir === 1 ? 'chase-r' : 'chase-l'), 150);
        later(() => play('catch'), 720);
      }
      // the pet catches it and celebrates when it comes back
      later(() => {
        const c = careReaction('play');
        playSound(c.sound);
        play(c.anim);
        burst(c.hearts);
        showBadge(c.emoji);
        props.onLine?.(c.line);
      }, still ? 500 : 1000);
      return;
    }
    const c = careReaction(r.kind);
    playSound(c.sound);
    play(c.anim);
    burst(c.hearts);
    showBadge(c.emoji);
    props.onLine?.(c.line);
  }, [props.reaction?.n]);

  // Where this pet is allowed to roam is a property of the room, not the pet.
  const roam = wanderSpec(pet.houseSlug, pet.id ?? pet.name);
  const reduced = prefersReducedMotion();

  return (
    <div
      class="kc-pi"
      ref={rootRef}
      style={{ width: `${size}px`, height: `${size}px`, touchAction: 'pan-y' }}
      data-testid="pet-interact"
      onPointerDown={onPointerDown as any}
      onPointerMove={onPointerMove as any}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onKeyDown={onKeyDown as any}
    >
      <Turntable
        size={size}
        testId="pet-rotate"
        label={`Turn ${pet.name} around`}
        className={reduced ? 'kc-tt--still' : undefined}
      >
        <div
          class={reduced ? 'kc-pi__wander is-still' : 'kc-pi__wander'}
          data-testid="pet-wander"
          style={wanderVars(roam) as any}
        >
          <div class="kc-pi__pet" ref={boxRef}>
            <PetView pet={pet} size={size} interactive onTap={handleTap} celebrate={Boolean(props.celebrate)} turnable />
          </div>
        </div>
      </Turntable>

      {strokes.map((s) => (
        <span
          key={s.id}
          class={s.still ? 'kc-pi__stroke is-still' : 'kc-pi__stroke'}
          aria-hidden="true"
          style={{
            left: `${s.x}px`,
            top: `${s.y}px`,
            '--kc-dx': `${Math.round(s.dx * 26)}px`,
            '--kc-dy': `${Math.round(s.dy * 26)}px`,
            '--kc-lean': `${Math.round(s.dx * 18)}deg`
          } as any}
        >
          {'\u{1F49B}'}
        </span>
      ))}
      {hearts && <Hearts key={hearts.n} count={hearts.count} still={hearts.still} />}
      {badge && (
        <span key={badge.n} class="kc-pi__badge" aria-hidden="true" data-testid="pet-mood-badge">{badge.emoji}</span>
      )}
      {ball && (
        <span
          key={ball.n}
          class={ball.still ? 'kc-pi__ball is-still' : 'kc-pi__ball'}
          aria-hidden="true"
          data-testid="pet-ball"
          data-ball-kind="svg"
          style={{ '--kc-dir': String(ball.dir) } as any}
        >
          <BallIcon size={26} />
        </span>
      )}
    </div>
  );
}

export default PetInteract;
