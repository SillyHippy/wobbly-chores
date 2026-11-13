// EggHatch — the draw result as an egg the kid cracks (blueprint §2.1–2.6).
//
// The storyboard lives in ../../pet/hatch (timings) and the art in ../../pet/egg
// (geometry + the server's seed). This file is only the player: it walks the
// stage table, plays exactly the sounds the table names, and gets out of the way
// when the kid taps ahead or skips.
//
// Nothing here chooses a tier. `shell` is the server's rolled rarity, so the
// shell the kid watches is the tier they actually won.

import { useEffect, useRef, useState } from 'preact/hooks';
import { cn } from '../../lib/format';
import { playSound, primeAudio } from '../../lib/sound';
import { eggShards, eggSvg, isEggShell, EGG_PALETTES, type EggShell } from '../../pet/egg';
import {
  HATCH_ARRIVE_MS,
  HATCH_IDLE_AUTO_MS,
  HATCH_RESUME_GAP_MS,
  crackStageAt,
  hatchPlan,
  revealSounds,
  stageIdAt
} from '../../pet/hatch';

export interface EggHatchProps {
  /** straight from the server's draw response */
  shell: string;
  seed: string;
  isNew?: boolean;
  /** the rolled rarity, for the tier-scaled reveal sound */
  rarity: string;
  petEmoji: string;
  petName: string;
  /** read at mount: iOS can flip this mid-session, and the plan is fixed once played */
  reducedMotion?: boolean;
  /** the hatch finished (or was skipped) — the caller shows the real result */
  onRevealed: (skipped: boolean) => void;
  class?: string;
}

export function EggHatch(props: EggHatchProps) {
  const shell: EggShell = isEggShell(props.shell) ? props.shell : 'white';
  const plan = useRef(hatchPlan(Boolean(props.reducedMotion))).current;
  /** null = not tapped yet (S0/S1). Otherwise ms since the tap. */
  const [post, setPost] = useState<number | null>(null);
  const [arrived, setArrived] = useState(plan.reducedMotion);
  const timers = useRef<number[]>([]);
  const hiddenAt = useRef<number | null>(null);
  const revealed = useRef(false);

  const clearTimers = () => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
  };

  const finish = (skipped: boolean) => {
    if (revealed.current) return;
    revealed.current = true;
    clearTimers();
    props.onRevealed(skipped);
  };

  const later = (ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  /** Start the post-tap timeline. Safe to call twice (a fast double tap). */
  const start = () => {
    if (revealed.current || post !== null) return;
    primeAudio();
    setPost(0);
    for (const stage of plan.stages) {
      if (stage.sound) later(stage.from, () => playSound(stage.sound!));
      // §2.6 tier-scaled reveal: one bite for gold and below, two for purple.
      if (stage.id === 'S6') {
        later(stage.from, () => {
          const sounds = revealSounds(props.rarity);
          sounds.forEach((name, i) => later(i * 220, () => playSound(name)));
        });
      }
    }
    later(plan.totalMs, () => finish(false));
  };

  /* S0: the egg lands. S1: it waits, and self-advances so no stage can hang. */
  useEffect(() => {
    if (plan.reducedMotion) {
      // §2.5: no dolly, no tap — the whole hatch in one 900ms breath.
      start();
      return;
    }
    later(HATCH_ARRIVE_MS, () => setArrived(true));
    later(HATCH_IDLE_AUTO_MS, () => start());
    return clearTimers;
  }, []);

  /* §2.4 — a backgrounded tab longer than the resume gap comes back at S7. */
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now();
        return;
      }
      const away = hiddenAt.current ? Date.now() - hiddenAt.current : 0;
      hiddenAt.current = null;
      if (away > HATCH_RESUME_GAP_MS && post !== null) finish(false);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [post]);

  useEffect(() => clearTimers, []);

  const hatching = post !== null;
  const shownPost = post ?? 0;
  const stage = hatching ? stageIdAt(shownPost) : arrived ? 'S1' : 'S0';
  const label = hatching ? plan.stages.find((s) => s.id === stage)?.label : arrived ? 'Tap the egg' : 'The egg lands';
  const split = hatching && shownPost >= 1620;
  const shards = split ? eggShards(props.seed, plan.particles) : [];

  /** A tap advances to the next stage start; the last tap lands on the reveal. */
  const advance = () => {
    if (!hatching) {
      start();
      return;
    }
    const next = plan.stages.find((s) => s.from > shownPost)?.from ?? plan.totalMs;
    if (next >= plan.totalMs) finish(false);
    else setPost(next);
  };

  return (
    <div class={cn('kc-hatch', plan.reducedMotion && 'is-still', props.class)} data-testid="egg-hatch" data-stage={stage} data-post={shownPost}>
      <div
        class={cn('kc-hatch__stage', hatching && 'is-hatching', split && 'is-split')}
        role="button"
        tabIndex={0}
        aria-label={hatching ? 'Tap to skip ahead' : 'Tap the egg'}
        onClick={advance}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            advance();
          }
        }}
      >
        {split && (
          <div class="kc-hatch__pet" data-testid="egg-pet" aria-hidden="true">
            {props.petEmoji}
          </div>
        )}
        <svg class="kc-hatch__egg" viewBox="0 0 200 200" role="img" aria-label={`${stage}: ${label}`}>
          <g dangerouslySetInnerHTML={{ __html: eggSvg({ shell, seed: props.seed, stage: hatching ? crackStageAt(shownPost) : 0, idPrefix: 'hatch', split }) }} />
        </svg>
        {shards.length > 0 && (
          <div class="kc-hatch__shards" aria-hidden="true">
            {shards.map((s, i) => (
              <span
                key={i}
                class="kc-hatch__shard"
                style={{
                  '--dx': `${s.dx}px`,
                  '--dy': `${s.dy}px`,
                  '--rot': `${s.rot}deg`,
                  animationDelay: `${s.delay}ms`,
                  background: EGG_PALETTES[shell].fill
                }}
              />
            ))}
          </div>
        )}
      </div>

      <p class="kc-hatch__label" aria-live="polite" data-testid="hatch-label">
        {label}
      </p>
      {!hatching && <p class="kc-hatch__hint">Tap the egg</p>}
      {hatching && (
        <p class="kc-hatch__hint" data-testid="hatch-skip-hint">
          {props.petName} is almost here — tap to hurry
        </p>
      )}

      <button type="button" class="kc-hatch__skip" data-testid="hatch-skip" onClick={() => finish(true)}>
        SKIP →
      </button>
    </div>
  );
}

export default EggHatch;
