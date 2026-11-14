/* ==========================================================================
   Turntable.tsx — drag-to-rotate, wrapped around anything.

   WHY A RING AND NOT THE WHOLE PET: the pet also does something else with a
   drag (stroking it makes hearts). Two gestures on one surface means one of
   them always fires by accident, so the turn lives on the ring around the
   subject — the same place your thumb already expects a turntable knob — and
   the middle of the stage stays free for petting. `<Turntable surface="all">`
   is there for showcases with nothing to pet.

   Budget: exactly ONE requestAnimationFrame loop, and it only runs while the
   spring-back is animating. Dragging writes CSS variables directly (no state,
   no re-render), so a 60fps drag costs nothing.

   Reduced motion: no spring, no smoothing — dragging snaps in whole 90° steps
   and letting go jumps straight back to the front.
   ========================================================================== */

import { useEffect, useRef } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { prefersReducedMotion } from './interaction';
import { SNAP_MS, TAP_SPIN_MS, YAW_DEADZONE_PX, YAW_PER_PX, clampYaw, snapYaw, stepYaw, yawVars } from './spin';

export interface TurntableProps {
  children?: ComponentChildren;
  /** Painted rear view (only when the subject can actually turn around). */
  back?: ComponentChildren;
  size?: number;
  className?: string;
  testId?: string;
  label?: string;
  /** 'ring' (default) keeps the middle free for taps/strokes; 'all' grabs the surface too. */
  surface?: 'ring' | 'all';
  disabled?: boolean;
}

const KEY_STEP = 18;

export function Turntable(props: TurntableProps) {
  const size = props.size ?? 232;
  const spin = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const yaw = useRef(0);
  const drag = useRef<{ id: number; x: number; y: number; yaw: number; moved: boolean } | null>(null);
  const raf = useRef(0);

  const apply = (next: number) => {
    yaw.current = next;
    const el = spin.current;
    if (!el) return;
    const vars = yawVars(next).vars;
    for (const k of Object.keys(vars)) el.style.setProperty(k, vars[k]);
    if (knob.current) knob.current.setAttribute('aria-valuenow', String(Math.round(next)));
  };

  useEffect(() => {
    apply(0);
    return () => cancelAnimationFrame(raf.current);
  }, []);

  const cancelSnap = () => {
    cancelAnimationFrame(raf.current);
    raf.current = 0;
  };

  /** Spring back to face the viewer. This is the only rAF loop in the pet UI. */
  const snapBack = () => {
    const from = yaw.current;
    if (prefersReducedMotion() || Math.abs(from) < 0.5) {
      apply(0);
      return;
    }
    const t0 = performance.now();
    cancelSnap();
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / SNAP_MS);
      apply(snapYaw(from, t));
      raf.current = t < 1 ? requestAnimationFrame(tick) : 0;
    };
    raf.current = requestAnimationFrame(tick);
  };

  /** One full 360° turn, ~900ms ease-out-cubic, ending exactly where it started. */
  const spin360 = () => {
    if (prefersReducedMotion()) {
      // No animation: a tap still does something visible — one instant 90°
      // step, the same unit the arrow keys use in reduced motion.
      apply(stepYaw(yaw.current + 90));
      return;
    }
    const from = yaw.current;
    const t0 = performance.now();
    cancelSnap();
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / TAP_SPIN_MS);
      apply(from + 360 * (1 - Math.pow(1 - t, 3)));
      if (t < 1) raf.current = requestAnimationFrame(tick);
      else {
        apply(from);
        raf.current = 0;
      }
    };
    raf.current = requestAnimationFrame(tick);
  };

  const begin = (e: PointerEvent) => {
    if (props.disabled) return;
    const target = e.currentTarget as HTMLElement;
    try {
      target.setPointerCapture(e.pointerId);
    } catch {
      /* older Safari: capture is best-effort */
    }
    cancelSnap();
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: yaw.current, moved: false };
  };

  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < YAW_DEADZONE_PX) return;
    d.moved = true;
    const next = clampYaw(d.yaw + dx / YAW_PER_PX);
    apply(prefersReducedMotion() ? stepYaw(next) : next);
    e.preventDefault();
  };

  const end = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    /* A bare tap (JOE-1: "the knob does nothing when I tap it") is its own
       gesture: under the drag deadzone and barely moved vertically too, so it
       never confused the dragger. One full show-off spin, ending where the
       subject was left. A real drag keeps its spring-back. */
    if (!d.moved) {
      const dy = Math.abs(e.clientY - d.y);
      if (dy < YAW_DEADZONE_PX) {
        spin360();
        return;
      }
    }
    snapBack();
  };

  const onKey = (e: KeyboardEvent) => {
    if (props.disabled) return;
    const k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowUp') {
      e.preventDefault();
      cancelSnap();
      apply(clampYaw(yaw.current + KEY_STEP));
    } else if (k === 'ArrowLeft' || k === 'ArrowDown') {
      e.preventDefault();
      cancelSnap();
      apply(clampYaw(yaw.current - KEY_STEP));
    } else if (k === 'Home' || k === 'Escape') {
      e.preventDefault();
      cancelSnap();
      apply(0);
    } else if (k === 'End') {
      e.preventDefault();
      cancelSnap();
      apply(180);
    } else if (k === 'Enter' || k === ' ') {
      e.preventDefault();
      // Enter/Space on the knob = a tap: the same show-off spin.
      spin360();
    }
  };

  const zone = {
    onPointerDown: begin as any,
    onPointerMove: move as any,
    onPointerUp: end as any,
    onPointerCancel: end as any
  };
  const strip = props.surface === 'all' ? {} : zone;

  return (
    <div
      class={['kc-tt', props.back ? 'kc-tt--sided' : '', props.surface === 'all' ? 'kc-tt--all' : '', props.className ?? ''].filter(Boolean).join(' ')}
      style={{ width: `${size}px`, height: `${size}px` }}
    >
      <div class="kc-tt__spin" ref={spin} {...(props.surface === 'all' ? zone : {})}>
        <div class="kc-tt__front">{props.children}</div>
        {props.back ? (
          <div class="kc-tt__back" aria-hidden="true">
            {props.back}
          </div>
        ) : null}
      </div>

      {/* the ring: four thin hit strips, so the middle of the stage is untouched */}
      <div class="kc-tt__ring" data-testid={props.testId ?? 'pet-rotate'}>
        <span class="kc-tt__orbit" aria-hidden="true" />
        {/* Two arrowheads on the ring say "this circle turns" without a word. */}
        <svg class="kc-tt__ring-arrows" viewBox="0 0 100 100" aria-hidden="true">
          <path d="M6 50 l6 -5 v10 Z" />
          <path d="M94 50 l-6 -5 v10 Z" />
        </svg>
        <div class="kc-tt__zone kc-tt__zone--top" {...strip} />
        <div class="kc-tt__zone kc-tt__zone--left" {...strip} />
        <div class="kc-tt__zone kc-tt__zone--right" {...strip} />
        <div class="kc-tt__zone kc-tt__zone--bottom" {...strip} data-testid={`${props.testId ?? 'pet-rotate'}-zone`}>
          <div
            class="kc-tt__knob"
            ref={knob}
            role="slider"
            tabindex={props.disabled ? -1 : 0}
            aria-label={props.label ?? 'Turn around'}
            aria-valuemin={-180}
            aria-valuemax={180}
            aria-valuenow={0}
            aria-valuetext="Facing you"
            onKeyDown={onKey as any}
          >
            {/* Drawn circular arrows, not the ↻ glyph — the glyph reads as browser-reload. */}
            <svg class="kc-tt__knob-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4.2 10.4a7.6 7.6 0 0 1 12.6-4.2" />
              <path d="M16.2 2.9v3.8h-3.8" />
              <path d="M19.8 13.6A7.6 7.6 0 0 1 7.2 17.8" />
              <path d="M7.8 21.1v-3.8h3.8" />
            </svg>
            <span class="kc-tt__knob-label">Spin</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Turntable;
