/* ==========================================================================
   clock.ts — ONE requestAnimationFrame for the whole page, and it sleeps.

   The idle (breathe / blink / ear sway / tail) is pure CSS, so it costs no JS
   at all. The only thing this loop integrates is the tap reaction: a
   critically-damped spring on the pet wrapper. When every spring has settled
   the loop stops scheduling itself; the next poke restarts it.

   It writes CSS variables only — never layout, never SVG attributes — so the
   compositor does the work.
   ========================================================================== */

interface Spring {
  el: HTMLElement;
  /** current value (px of vertical offset) */
  y: number;
  /** velocity */
  v: number;
  /** when the spring was last integrated (ms) */
  t: number;
}

const springs = new Map<HTMLElement, Spring>();
let raf = 0;

const STIFFNESS = 210;
const DAMPING = 19;

function integrate(s: Spring, now: number): boolean {
  // clamp dt so a backgrounded tab doesn't explode the spring on return
  const dt = Math.min(0.032, Math.max(0, (now - s.t) / 1000));
  s.t = now;
  const force = -STIFFNESS * s.y - DAMPING * s.v;
  s.v += force * dt;
  s.y += s.v * dt;
  if (Math.abs(s.y) < 0.05 && Math.abs(s.v) < 0.05) {
    s.y = 0;
    s.v = 0;
    s.el.style.setProperty('--kc-hop', '0px');
    s.el.style.setProperty('--kc-squash', '1');
    return false;
  }
  // squash follows compression: the pet flattens as it lands
  const squash = 1 - Math.max(-0.06, Math.min(0.06, s.y * 0.012));
  s.el.style.setProperty('--kc-hop', `${s.y.toFixed(2)}px`);
  s.el.style.setProperty('--kc-squash', squash.toFixed(3));
  return true;
}

function tick(now: number): void {
  raf = 0;
  let busy = false;
  for (const s of springs.values()) if (integrate(s, now)) busy = true;
  if (busy) raf = requestAnimationFrame(tick);
  else {
    // drop settled springs so a long session doesn't leak wrappers
    for (const [el, s] of springs) if (s.y === 0 && s.v === 0) springs.delete(el);
  }
}

/**
 * Kick a pet. Downward press compresses (positive y), release lets the spring
 * overshoot upward. Called from a pointer handler — never from render.
 */
export function pokePet(el: HTMLElement | null | undefined, strength = 1): void {
  if (!el || typeof requestAnimationFrame !== 'function') return;
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const s = springs.get(el) ?? { el, y: 0, v: 0, t: performance.now() };
  s.y += 2.2 * strength;
  s.v -= 26 * strength;
  s.t = performance.now();
  springs.set(el, s);
  if (!raf) raf = requestAnimationFrame(tick);
}

/** True while the loop is awake — used by tests and the perf probe. */
export function clockAwake(): boolean {
  return raf !== 0;
}

export function stopClock(): void {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  springs.clear();
}
