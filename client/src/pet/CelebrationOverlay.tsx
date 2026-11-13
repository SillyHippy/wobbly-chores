/* ==========================================================================
   CelebrationOverlay.tsx — the full-screen "you did it" moment.

   Used for approvals, chore check-offs (claim submit, online or queued offline),
   secret codes, evolution, gacha draws and check-ins.
   Reuses the shared confetti + celebration card styles from kid.css so the
   overlay matches the screens; the only thing it adds is the pet art.
   ========================================================================== */

import { useEffect, useMemo, useState } from 'preact/hooks';
import type { PetSummary } from '../lib/types';
import { PetStage } from './PetStage';

export type CelebrationKind = 'approval' | 'code' | 'evolve' | 'draw' | 'checkin' | 'claim';

export interface CelebrationOverlayProps {
  show?: boolean;
  /** Alias for `show` — both names are accepted. */
  open?: boolean;
  kind?: CelebrationKind;
  /** Alias for `kind`. */
  type?: CelebrationKind;
  title?: string;
  subtitle?: string;
  emoji?: string;
  /** Store coins earned. */
  coins?: number;
  /** Alias for `coins`. */
  sc?: number;
  ep?: number;
  pet?: PetSummary | null;
  onDone?: () => void;
  /** Alias for `onDone`. */
  onComplete?: () => void;
  onSkip?: () => void;
  /** Alias for `onSkip`. */
  onClose?: () => void;
  skippable?: boolean;
  /** Auto-advance delay in ms. 0 keeps it open until the user taps. */
  autoAdvanceMs?: number;
}

const COPY: Record<CelebrationKind, { emoji: string; title: string }> = {
  approval: { emoji: '🎉', title: 'Approved!' },
  code: { emoji: '🔑', title: 'Secret code!' },
  evolve: { emoji: '✨', title: 'Evolution!' },
  draw: { emoji: '🎁', title: 'You pulled…' },
  checkin: { emoji: '🔥', title: 'Checked in!' },
  claim: { emoji: '✅', title: 'Checked off!' }
};

export function CelebrationOverlay(props: CelebrationOverlayProps) {
  const show = props.show ?? props.open ?? false;
  const kind: CelebrationKind = props.kind ?? props.type ?? 'approval';
  const coins = props.coins ?? props.sc;
  const done = props.onDone ?? props.onComplete;
  const skip = props.onSkip ?? props.onClose ?? props.onDone ?? props.onComplete;
  const [burstKey] = useState(() => Math.random().toString(36).slice(2));

  /* Confetti is generated once per open so it doesn't re-shuffle on re-render. */
  const pieces = useMemo(() => {
    if (!show) return [];
    const colors = ['#FF6B3D', '#6C5CE7', '#2FD3B4', '#FFC93C', '#FF7BB0'];
    return Array.from({ length: 48 }, (_, i) => ({
      key: `${burstKey}-${i}`,
      left: Math.random() * 100,
      delay: Math.random() * 0.35,
      dur: 1.1 + Math.random() * 0.9,
      drift: (Math.random() - 0.5) * 140,
      rot: Math.random() * 720 - 360,
      size: 6 + Math.random() * 8,
      round: Math.random() > 0.6,
      color: colors[i % colors.length]
    }));
  }, [show, burstKey]);

  /* Auto-advance: celebrations must never trap a kid on a modal. */
  useEffect(() => {
    if (!show || !done) return;
    const ms = props.autoAdvanceMs ?? 3200;
    if (ms <= 0) return;
    const timer = window.setTimeout(() => done(), ms);
    return () => window.clearTimeout(timer);
  }, [show, done, props.autoAdvanceMs]);

  if (!show) return null;

  const fallback = COPY[kind];

  return (
    <div class="kc-celebration-fallback" role="dialog" aria-modal="true" aria-label={props.title ?? fallback.title} data-testid="celebration" data-kind={kind}>
      <div class="kc-confetti" aria-hidden="true">
        {pieces.map((p) => (
          <span
            key={p.key}
            class={p.round ? 'kc-confetti__piece is-round' : 'kc-confetti__piece'}
            style={{
              left: `${p.left}%`,
              background: p.color,
              width: `${p.size}px`,
              height: `${p.size * (p.round ? 1 : 1.6)}px`,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.dur}s`,
              '--kc-drift': `${p.drift}px`,
              '--kc-rot': `${p.rot}deg`
            }}
          />
        ))}
      </div>

      <div class="kc-celebration-fallback__card">
        {props.pet ? (
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '8px' }}>
            <PetStage pet={props.pet} size={150} celebrating />
          </div>
        ) : (
          <div class="kc-celebration-fallback__emoji">{props.emoji ?? fallback.emoji}</div>
        )}
        <h2>{props.title ?? fallback.title}</h2>
        {props.subtitle && <p>{props.subtitle}</p>}
        {typeof coins === 'number' && coins !== 0 && <div class="kc-celebration-fallback__award">+{coins} 🪙</div>}
        {typeof props.ep === 'number' && props.ep !== 0 && <div class="kc-celebration-fallback__award">+{props.ep} ✨</div>}
        {skip && (
          <button type="button" class="kc-btn kc-btn--full kc-btn--lg" data-testid="celebration-skip" onClick={() => skip()}>
            Keep going
          </button>
        )}
      </div>
    </div>
  );
}

export default CelebrationOverlay;
