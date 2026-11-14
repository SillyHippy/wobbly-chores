// Shared kid-screen primitives.
// Everything here references design tokens only (tokens.css layers 2–3).

import { Component, type ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CreatureThumbnail, PetStage as RawPetStage } from '../../pet/PetStage';
import { CelebrationOverlay as RawCelebrationOverlay } from '../../pet/CelebrationOverlay';
import type { PetSummary, TierKey } from '../../lib/types';
import { cn, initials, pct, safeAccent, tierLabel } from '../../lib/format';
import { speciesEmoji } from '../../lib/species';
import { isMuted, playSound, primeAudio, toggleMute } from '../../lib/sound';

export { cn };

/* ------------------------------------------------------------------ glyphs */

type GlyphName =
  | 'back' | 'close' | 'chevron' | 'check' | 'lock' | 'sound-on' | 'sound-off'
  | 'cloud-off' | 'refresh' | 'sparkle' | 'gift' | 'clock' | 'flame' | 'ticket'
  | 'heart' | 'star' | 'info' | 'plus' | 'minus' | 'arrow-right' | 'hanger';

const PATHS: Record<GlyphName, string> = {
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6L6 18',
  chevron: 'M9 6l6 6-6 6',
  check: 'M4 12.5l5 5L20 6.5',
  lock: 'M7 10V7a5 5 0 0110 0v3M5 10h14v10H5z',
  'sound-on': 'M4 9v6h4l5 4V5L8 9H4zM16.5 8.5a5 5 0 010 7',
  'sound-off': 'M4 9v6h4l5 4V5L8 9H4zM16 9l5 6M21 9l-5 6',
  'cloud-off': 'M4 4l16 16M7 8a5 5 0 00-1 9.9h9M17 8.5A4.5 4.5 0 0118 17',
  refresh: 'M20 12a8 8 0 11-3-6.2M20 4v5h-5',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
  gift: 'M4 9h16v3H4zM5 12h14v9H5zM12 9v12M8 9a2.5 2.5 0 010-5c2 0 4 5 4 5M16 9a2.5 2.5 0 000-5c-2 0-4 5-4 5',
  clock: 'M12 7v5l3 2M21 12a9 9 0 11-9-9 9 9 0 019 9z',
  flame: 'M12 3s5 4.5 5 9a5 5 0 01-10 0c0-2 1-3.5 2-4.5 0 2 1.5 3 2.5 3C13 8 12 5 12 3z',
  ticket: 'M4 8h16v3a2 2 0 000 4v3H4v-3a2 2 0 000-4zM9 8v10',
  heart: 'M12 20s-7-4.6-7-9.3A4 4 0 0112 8a4 4 0 017 2.7C19 15.4 12 20 12 20z',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z',
  info: 'M12 11v6M12 8h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  'arrow-right': 'M4 12h15M13 6l6 6-6 6',
  hanger: 'M12 7a2 2 0 10-2-2M12 7v3M3 17l9-7 9 7z'
};

export function Glyph(props: { name: GlyphName; size?: number; strokeWidth?: number; class?: string }) {
  const { name, size = 22, strokeWidth = 2.2, class: klass } = props;
  return (
    <svg
      class={cn('kc-glyph', klass)}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width={strokeWidth}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/* ------------------------------------------------------------------ button */

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'soft' | 'danger' | 'mint';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl';

export interface ButtonProps {
  children?: ComponentChildren;
  variant?: ButtonVariant;
  size?: ButtonSize;
  full?: boolean;
  disabled?: boolean;
  loading?: boolean;
  type?: 'button' | 'submit';
  class?: string;
  ariaLabel?: string;
  title?: string;
  testId?: string;
  onClick?: (e: MouseEvent) => void;
}

export function Button(props: ButtonProps) {
  const {
    children, variant = 'primary', size = 'md', full, disabled, loading, type = 'button',
    class: klass, ariaLabel, title, testId, onClick
  } = props;
  const handle = (e: MouseEvent) => {
    if (disabled || loading) return;
    primeAudio();
    playSound(variant === 'ghost' ? 'step' : 'tap');
    onClick?.(e);
  };
  return (
    <button
      type={type}
      class={cn('kc-btn', `kc-btn--${variant}`, `kc-btn--${size}`, full && 'kc-btn--full', loading && 'is-loading', klass)}
      disabled={disabled || loading}
      aria-label={ariaLabel}
      title={title}
      data-testid={testId}
      onClick={handle}
    >
      {loading ? <span class="kc-btn__spinner" aria-hidden="true" /> : children}
    </button>
  );
}

/* -------------------------------------------------------------------- card */

export function Card(props: {
  children?: ComponentChildren;
  class?: string;
  tone?: 'default' | 'brand' | 'mint' | 'grape' | 'lemon' | 'sky' | 'bubble';
  as?: 'div' | 'section' | 'article';
  onClick?: () => void;
}) {
  const { children, class: klass, tone = 'default', as = 'div', onClick } = props;
  const Tag = as;
  return (
    <Tag
      class={cn('kc-card', tone !== 'default' && `kc-card--${tone}`, onClick && 'kc-card--tap', klass)}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabindex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') onClick(); } : undefined}
    >
      {children}
    </Tag>
  );
}

/* ------------------------------------------------------------------- pills */

export function Pill(props: { children?: ComponentChildren; tone?: string; class?: string; icon?: ComponentChildren }) {
  return (
    <span class={cn('kc-pill', props.tone && `kc-pill--${props.tone}`, props.class)}>
      {props.icon}
      {props.children}
    </span>
  );
}

export function Chip(props: {
  children?: ComponentChildren;
  active?: boolean;
  onClick?: () => void;
  class?: string;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      class={cn('kc-chip', props.active && 'is-active', props.class)}
      onClick={props.onClick}
      aria-pressed={props.active}
      aria-label={props.ariaLabel}
    >
      {props.children}
    </button>
  );
}

/* --------------------------------------------------------------- progress */

export function ProgressBar(props: {
  value: number;
  max?: number;
  tone?: 'brand' | 'ep' | 'mint' | 'sc' | 'sky';
  height?: number;
  label?: string;
  showValue?: boolean;
}) {
  const { value, max = 100, tone = 'brand', height = 14, label, showValue } = props;
  const width = pct(value, max);
  return (
    <div class={cn('kc-progress', `kc-progress--${tone}`)}>
      <div
        class="kc-progress__track"
        style={{ height: `${height}px` }}
        role="progressbar"
        aria-valuenow={Math.round(value)}
        aria-valuemin={0}
        aria-valuemax={Math.round(max)}
        aria-label={label}
      >
        <span class="kc-progress__fill" style={{ width: `${width}%` }} />
        <span class="kc-progress__shine" style={{ width: `${width}%` }} />
      </div>
      {showValue && <span class="kc-progress__value kc-num">{Math.round(width)}%</span>}
    </div>
  );
}

/* -------------------------------------------------------------------- tier */

const TIER_EMOJI: Record<string, string> = {
  bronze: '🥉', silver: '🥈', gold: '🥇', platinum: '💠', diamond: '💎'
};

export function TierBadge(props: { tier: TierKey | string | null | undefined; label?: string; size?: 'sm' | 'md' | 'lg' }) {
  const { tier, label, size = 'md' } = props;
  const key = (tier ?? 'bronze') as string;
  return (
    <span class={cn('kc-tier', `kc-tier--${key}`, `kc-tier--${size}`)} title={label ?? tierLabel(key)}>
      <span class="kc-tier__gem" aria-hidden="true">{TIER_EMOJI[key] ?? '🥉'}</span>
      <span class="kc-tier__text">{label ?? tierLabel(key)}</span>
    </span>
  );
}

/* ------------------------------------------------------------------ avatar */

export function Avatar(props: {
  name: string;
  accentColor?: string | null;
  size?: number;
  ring?: 'tier' | 'brand' | 'none';
  tier?: TierKey | string | null;
  emoji?: string | null;
  class?: string;
}) {
  const { name, accentColor, size = 44, ring = 'none', tier, emoji, class: klass } = props;
  const color = safeAccent(accentColor, name);
  return (
    <span
      class={cn('kc-avatar', ring !== 'none' && `kc-avatar--ring-${ring}`, tier && `kc-avatar--tier-${tier}`, klass)}
      style={{ width: `${size}px`, height: `${size}px`, background: `linear-gradient(160deg, ${color}33, ${color}22)`, color, borderColor: `${color}55` }}
      aria-hidden="true"
    >
      {emoji ? <span class="kc-avatar__emoji" style={{ fontSize: `${Math.round(size * 0.5)}px` }}>{emoji}</span> : <span class="kc-avatar__initials">{initials(name)}</span>}
    </span>
  );
}

/* -------------------------------------------------------------- pet art */

interface PetBoundaryProps {
  children?: ComponentChildren;
  fallback: ComponentChildren;
}

class PetBoundary extends Component<PetBoundaryProps, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  componentDidCatch() {
    /* art layer failed — keep the screen usable */
  }
  render() {
    if (this.state.broken) return this.props.fallback;
    return this.props.children;
  }
}

export function petFallback(pet: PetSummary | null | undefined, size = 180): ComponentChildren {
  return (
    <div class="kc-pet-fallback" style={{ width: `${size}px`, height: `${size}px` }}>
      <span class="kc-pet-fallback__emoji" style={{ fontSize: `${Math.round(size * 0.46)}px` }}>
        {speciesEmoji(pet?.speciesSlug)}
      </span>
    </div>
  );
}

export interface PetViewProps {
  pet: PetSummary | null;
  size?: number;
  mood?: PetSummary['mood'];
  interactive?: boolean;
  onTap?: () => void;
  class?: string;
  celebrate?: boolean;
  /** paint the rear view too, so <Turntable> can dissolve to it */
  turnable?: boolean;
}

/**
 * Single integration point for the pet art lane. Props are spread so the SVG
 * component can accept its own extras (anchors, palette, etc.) without this
 * screen layer needing to know them.
 */
export function PetView(props: PetViewProps) {
  const { pet, size = 220, mood, interactive, onTap, class: klass, celebrate, turnable } = props;
  const stageProps = useMemo(
    () =>
      ({
        pet,
        petId: pet?.id,
        speciesSlug: pet?.speciesSlug,
        species: pet?.speciesSlug,
        stage: pet?.stage,
        mood: mood ?? pet?.mood ?? 'idle',
        isSkeleton: pet?.isSkeleton ?? false,
        hunger: pet?.hunger,
        equipped: pet?.equipped ?? [],
        houseSlug: pet?.houseSlug ?? null,
        size,
        width: size,
        height: size,
        animate: !celebrate,
        celebrating: Boolean(celebrate),
        className: cn('kc-pet-art', klass),
        turnable: Boolean(turnable),
        /* no onClick here: the wrapper div below owns the tap (it fired twice before) */
        onClick: undefined
      }) as Record<string, unknown>,
    [pet, mood, size, interactive, onTap, klass, celebrate, turnable]
  );

  return (
    <PetBoundary fallback={petFallback(pet, size)}>
      <div
        class={cn('kc-pet-wrap', interactive && 'is-interactive', pet?.isSkeleton && 'is-skeleton')}
        style={{ width: `${size}px`, height: `${size}px` }}
        onClick={interactive ? onTap : undefined}
        role={interactive ? 'button' : undefined}
        tabindex={interactive ? 0 : undefined}
        aria-label={interactive ? `Pet ${pet?.name ?? ''}. Tap to say hi.` : undefined}
      >
        <RawPetStage {...(stageProps as any)} />
      </div>
    </PetBoundary>
  );
}

export function PetThumb(props: { pet?: PetSummary | null; speciesSlug?: string | null; size?: number; class?: string }) {
  const { pet, speciesSlug, size = 48, class: klass } = props;
  const slug = speciesSlug ?? pet?.speciesSlug ?? null;
  return (
    <span class={cn('kc-pet-thumb', klass)} style={{ width: `${size}px`, height: `${size}px` }}>
      <PetBoundary fallback={petFallback(pet, size)}>
        <CreatureThumbnail {...({ speciesSlug: slug, species: slug, pet: pet ?? null, size, width: size, height: size } as any)} />
      </PetBoundary>
    </span>
  );
}

export function Celebration(props: {
  show: boolean;
  kind?: 'approval' | 'code' | 'evolve' | 'draw' | 'checkin' | 'claim';
  title?: string;
  subtitle?: string;
  emoji?: string;
  coins?: number;
  ep?: number;
  pet?: PetSummary | null;
  onDone?: () => void;
  onSkip?: () => void;
}) {
  if (!props.show) return null;
  const overlayProps = {
    show: props.show,
    open: props.show,
    kind: props.kind ?? 'approval',
    type: props.kind ?? 'approval',
    title: props.title,
    subtitle: props.subtitle,
    emoji: props.emoji,
    coins: props.coins,
    sc: props.coins,
    ep: props.ep,
    pet: props.pet ?? null,
    onDone: props.onDone,
    onComplete: props.onDone,
    onSkip: props.onSkip ?? props.onDone,
    onClose: props.onSkip ?? props.onDone,
    skippable: true
  };
  return (
    <PetBoundary fallback={<FallbackCelebration {...props} />}>
      <RawCelebrationOverlay {...(overlayProps as any)} />
    </PetBoundary>
  );
}

function FallbackCelebration(props: { kind?: string; title?: string; subtitle?: string; emoji?: string; coins?: number; ep?: number; onDone?: () => void; onSkip?: () => void }) {
  return (
    <div class="kc-celebration-fallback" role="dialog" aria-modal="true" data-testid="celebration" data-kind={props.kind ?? 'approval'}>
      <ConfettiBurst count={54} />
      <div class="kc-celebration-fallback__card">
        <div class="kc-celebration-fallback__emoji">{props.emoji ?? '🎉'}</div>
        <h2>{props.title ?? 'Nice work!'}</h2>
        {props.subtitle && <p>{props.subtitle}</p>}
        {typeof props.coins === 'number' && <div class="kc-celebration-fallback__award">+{props.coins} 🪙</div>}
        {typeof props.ep === 'number' && <div class="kc-celebration-fallback__award">+{props.ep} ✨</div>}
        <Button full size="lg" testId="celebration-skip" onClick={props.onSkip ?? props.onDone}>Keep going</Button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- confetti */

export function ConfettiBurst(props: { count?: number; tone?: 'brand' | 'rare' | 'mint' }) {
  const { count = 40, tone = 'brand' } = props;
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const left = Math.random() * 100;
        const delay = Math.random() * 0.4;
        const dur = 1.1 + Math.random() * 0.9;
        const drift = (Math.random() - 0.5) * 140;
        const rot = Math.random() * 720 - 360;
        const colors = tone === 'rare'
          ? ['#C04BFF', '#FFC53D', '#4EA8FF', '#FFFFFF']
          : tone === 'mint'
            ? ['#2FD3B4', '#6EE39C', '#FFC93C', '#FFFFFF']
            : ['#FF6B3D', '#6C5CE7', '#2FD3B4', '#FFC93C', '#FF7BB0'];
        return {
          key: i,
          left,
          delay,
          dur,
          drift,
          rot,
          color: colors[i % colors.length],
          size: 6 + Math.random() * 8,
          round: Math.random() > 0.6
        };
      }),
    [count, tone]
  );
  return (
    <div class="kc-confetti" aria-hidden="true">
      {pieces.map((p) => (
        <span
          key={p.key}
          class={cn('kc-confetti__piece', p.round && 'is-round')}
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
  );
}

/* ------------------------------------------------------------------- sheet */

export function Sheet(props: {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children?: ComponentChildren;
  footer?: ComponentChildren;
  full?: boolean;
  class?: string;
  hideClose?: boolean;
}) {
  const { open, onClose, title, subtitle, children, footer, full, class: klass, hideClose } = props;
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div class={cn('kc-sheet-layer', full && 'is-full')} role="presentation">
      <div class="kc-sheet-scrim" onClick={onClose} />
      <div
        class={cn('kc-sheet', full && 'kc-sheet--full', klass)}
        role="dialog"
        aria-modal="true"
        aria-label={title ?? 'Panel'}
        tabindex={-1}
        ref={panelRef}
      >
        {!full && <div class="kc-sheet__handle" aria-hidden="true" />}
        {(title || !hideClose) && (
          <header class="kc-sheet__head">
            <div class="kc-sheet__titles">
              {title && <h2>{title}</h2>}
              {subtitle && <p>{subtitle}</p>}
            </div>
            {!hideClose && (
              <button type="button" class="kc-icon-btn" onClick={onClose} aria-label="Close">
                <Glyph name="close" />
              </button>
            )}
          </header>
        )}
        <div class="kc-sheet__body">{children}</div>
        {footer && <footer class="kc-sheet__footer">{footer}</footer>}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- headings */

export function SectionTitle(props: { children?: ComponentChildren; action?: ComponentChildren; class?: string }) {
  return (
    <div class={cn('kc-section-title', props.class)}>
      <h2>{props.children}</h2>
      {props.action}
    </div>
  );
}

export function EmptyState(props: { emoji?: string; title: string; body?: string; action?: ComponentChildren }) {
  return (
    <div class="kc-empty">
      <div class="kc-empty__emoji" aria-hidden="true">{props.emoji ?? '🌤️'}</div>
      <h3>{props.title}</h3>
      {props.body && <p>{props.body}</p>}
      {props.action}
    </div>
  );
}

/* ------------------------------------------------------------------ toasts */

export function ToastStack(props: { toasts: { id: string; message: string; tone: string }[]; onDismiss: (id: string) => void }) {
  return (
    <div class="kc-toasts" aria-live="polite" aria-atomic="false">
      {props.toasts.map((t) => (
        <button key={t.id} type="button" class={cn('kc-toast', `kc-toast--${t.tone}`)} onClick={() => props.onDismiss(t.id)}>
          <span class="kc-toast__dot" aria-hidden="true" />
          <span>{t.message}</span>
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------- misc */

export function MuteButton(props: { class?: string }) {
  const [muted, setMuted] = useState(isMuted());
  return (
    <button
      type="button"
      class={cn('kc-icon-btn', props.class)}
      aria-label={muted ? 'Turn sounds on' : 'Mute sounds'}
      aria-pressed={muted}
      onClick={() => {
        primeAudio();
        setMuted(toggleMute());
      }}
    >
      <Glyph name={muted ? 'sound-off' : 'sound-on'} />
    </button>
  );
}

export function Toggle(props: { checked: boolean; onChange: (next: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      class={cn('kc-toggle', props.checked && 'is-on')}
      role="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      onClick={() => props.onChange(!props.checked)}
    >
      <span class="kc-toggle__knob" />
    </button>
  );
}

export function Segmented<T extends string>(props: {
  options: { value: T; label: string; emoji?: string; badge?: number }[];
  value: T;
  onChange: (v: T) => void;
  class?: string;
}) {
  return (
    <div class={cn('kc-segmented', props.class)} role="tablist">
      {props.options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={props.value === o.value}
          class={cn('kc-segmented__btn', props.value === o.value && 'is-active')}
          onClick={() => props.onChange(o.value)}
        >
          {o.emoji && <span aria-hidden="true">{o.emoji}</span>}
          <span>{o.label}</span>
          {typeof o.badge === 'number' && o.badge > 0 && <span class="kc-segmented__badge">{o.badge}</span>}
        </button>
      ))}
    </div>
  );
}

/** Offline / stale marker used in headers. */
export function OfflineChip(props: { online: boolean; pending?: number; stale?: boolean }) {
  if (props.online && !props.pending && !props.stale) return null;
  const label = !props.online
    ? props.pending
      ? `Offline · ${props.pending} saved`
      : 'Saved offline'
    : props.pending
      ? `Sending ${props.pending}…`
      : 'Showing saved copy';
  return (
    <span class={cn('kc-offline-chip', !props.online && 'is-offline')}>
      <Glyph name="cloud-off" size={16} />
      {label}
    </span>
  );
}
