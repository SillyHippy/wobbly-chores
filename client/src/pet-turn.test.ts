import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import {
  SNAP_MS,
  TAP_SPIN_MS,
  clampYaw,
  easeOutCubic,
  easeSnap,
  frontOpacity,
  snapYaw,
  stepYaw,
  wanderSpec,
  wanderVars,
  yawFromDrag,
  yawVars
} from './pet/spin';

/* ------------------------------------------------------------------- maths */

describe('turntable maths', () => {
  test('yaw wraps into (-180, 180]', () => {
    expect(clampYaw(0)).toBe(0);
    expect(clampYaw(190)).toBe(-170);
    expect(clampYaw(-190)).toBe(170);
    expect(clampYaw(540)).toBe(180);
    expect(clampYaw(Number.NaN)).toBe(0);
  });

  test('a drag of one half-turn-worth of pixels is 180 degrees', () => {
    expect(yawFromDrag(0, 190)).toBe(100);
    expect(yawFromDrag(180, 19)).toBe(-170); // wraps rather than overshooting
    expect(yawFromDrag(0, -190)).toBe(-100);
  });

  test('reduced motion turns in whole 90s', () => {
    expect(stepYaw(44)).toBe(0);
    expect(stepYaw(46)).toBe(90);
    expect(stepYaw(135)).toBe(180);
    expect(stepYaw(-50)).toBe(-90);
    expect(stepYaw(200)).toBe(180); // 200 wraps to -160, rounds to -180, wraps to 180
  });

  test('tap-spin: ease-out-cubic sweeps a full 360 and lands back on the start (JOE-1)', () => {
    expect(TAP_SPIN_MS).toBe(900);
    // Start at a yaw the kid dragged to (wrapped form), tap, and sample the arc.
    const from = clampYaw(37);
    let landed = -1;
    for (let i = 0; i <= 100; i++) {
      const yaw = from + 360 * easeOutCubic(i / 100);
      if (i === 0) expect(yaw).toBe(from); // tap starts where the pet is
      if (i === 100) landed = yaw;
    }
    // 360° on from lands a full circle later — identical heading (397 ≡ 37).
    expect(landed % 360).toBeCloseTo(from % 360, 6);
    // The curve is fast early, gentle late (ease-out, not linear).
    const quarter = from + 360 * easeOutCubic(0.25);
    expect(quarter - from).toBeGreaterThan(90); // >90° in the first 25% of time
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
  });

  test('the front dissolves to the back across the 90s', () => {
    expect(frontOpacity(0)).toBe(1);
    expect(frontOpacity(80)).toBe(1);
    expect(frontOpacity(90)).toBeCloseTo(0.5, 5);
    expect(frontOpacity(100)).toBe(0);
    expect(frontOpacity(180)).toBe(0);
    expect(frontOpacity(-90)).toBeCloseTo(0.5, 5);
  });

  test('yawVars produce the numbers the CSS actually reads', () => {
    const v0 = yawVars(0);
    expect(v0.s).toBe(0);
    expect(v0.squash).toBe(1);
    expect(v0.vars['--kc-yaw-front']).toBe('1');
    expect(v0.vars['--kc-yaw-back']).toBe('0');

    const v90 = yawVars(90);
    expect(v90.s).toBeCloseTo(1, 5);
    expect(v90.squash).toBeCloseTo(0.88, 5); // foreshortened at the profile
    expect(v90.back).toBeCloseTo(0.5, 5);

    const v180 = yawVars(180);
    expect(v180.vars['--kc-yaw-back']).toBe('1');
  });

  test('snap-back eases home and lands exactly on 0', () => {
    expect(snapYaw(120, 0)).toBeCloseTo(120, 5);
    expect(Math.abs(snapYaw(120, 0.5))).toBeLessThan(120);
    expect(snapYaw(120, 1)).toBe(0);
    // ease-out-back overshoots a little on purpose, so it feels springy
    expect(easeSnap(0)).toBeCloseTo(0, 10);
    expect(easeSnap(1)).toBeCloseTo(1, 5);
    expect(SNAP_MS).toBeGreaterThan(300);
  });
});

describe('wander specs follow the room', () => {
  test('deterministic per pet + house', () => {
    const a = wanderSpec('house_treehouse', 'p1');
    expect(wanderSpec('house_treehouse', 'p1')).toEqual(a);
    expect(wanderSpec('house_treehouse', 'p2')).not.toEqual(a);
  });

  test('a garden roams wider than a castle; a moon base floats higher', () => {
    const garden = wanderSpec('house_garden', 'p1');
    const castle = wanderSpec('house_castle', 'p1');
    const moon = wanderSpec('house_spaceship', 'p1');
    expect(garden.x).toBeGreaterThan(castle.x);
    expect(moon.y).toBeGreaterThan(castle.y);
    for (const s of [garden, castle, moon]) {
      expect(s.dur).toBeGreaterThan(14);
      expect(s.dur).toBeLessThan(40);
      expect(s.delay).toBeLessThanOrEqual(0); // negative: parades never march in lockstep
      expect(s.x).toBeGreaterThan(0);
    }
  });

  test('vars are CSS-ready', () => {
    const v = wanderVars(wanderSpec('house_default', 'p'));
    expect(v['--kc-wander-x']).toMatch(/^\d+px$/);
    expect(v['--kc-wander-dur']).toMatch(/^\d+s$/);
    expect(v['--kc-wander-tilt']).toMatch(/^-?[\d.]+deg$/);
  });
});

/* --------------------------------------------------- component (happy-dom) */

const win = new Window({ url: 'http://localhost/' });
const g = globalThis as any;
const KEYS = [
  'window',
  'document',
  'HTMLElement',
  'Element',
  'Node',
  'Event',
  'KeyboardEvent',
  'MouseEvent',
  'PointerEvent',
  'SVGElement',
  'MutationObserver',
  'CustomEvent',
  'matchMedia',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'performance'
];
const saved: Record<string, PropertyDescriptor | undefined> = {};
let reduced = false;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let render: any;
let h: any;
let PetInteract: any;
let act: any;

beforeAll(async () => {
  for (const k of KEYS) {
    saved[k] = Object.getOwnPropertyDescriptor(g, k);
    const v =
      k === 'window'
        ? win
        : k === 'document'
          ? win.document
          : k === 'matchMedia'
            ? () => ({ matches: reduced })
            : (win as any)[k] ?? g[k];
    try {
      Object.defineProperty(g, k, { value: v, configurable: true, writable: true });
    } catch {
      /* readonly global */
    }
  }
  ({ render, h } = await import('preact'));
  ({ act } = await import('preact/test-utils'));
  ({ PetInteract } = await import('./screens/kid/PetInteract'));
});

afterAll(() => {
  for (const k of KEYS) {
    if (saved[k]) Object.defineProperty(g, k, saved[k]!);
    else delete g[k];
  }
});

const pet: any = {
  id: 'p1',
  name: 'Bolt',
  speciesSlug: 'wobbly-avatar',
  speciesName: 'Wobbly',
  stage: 'adult',
  mood: 'idle',
  isSkeleton: false,
  equipped: [],
  hunger: 80,
  houseSlug: 'house_treehouse'
};

const mount = (props: any = {}) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  render(h(PetInteract, { pet, size: 232, ...props }), root);
  return root;
};
/** Preact flushes effects (which zero the yaw on mount) after render returns. */
const mountReady = async (props: any = {}) => {
  let root!: HTMLElement;
  // Flush mount effects deterministically instead of racing Preact's next
  // animation frame under load (the mount effect resets the turntable yaw).
  await act(async () => { root = mount(props); });
  return root;
};

const spin = (root: HTMLElement) => root.querySelector('.kc-tt__spin') as HTMLElement;
const yawOf = (root: HTMLElement) => Number(spin(root).style.getPropertyValue('--kc-yaw') || 0);

describe('Turntable in the pet stage', () => {
  test('the ring, the knob and the wander wrapper are all mounted', () => {
    reduced = false;
    const root = mount();
    const ring = root.querySelector('[data-testid=pet-rotate]') as HTMLElement;
    expect(ring).toBeTruthy();
    expect(ring.querySelector('.kc-tt__knob')).toBeTruthy();
    expect(root.querySelector('[data-testid=pet-rotate-zone]')).toBeTruthy();
    const wander = root.querySelector('[data-testid=pet-wander]') as HTMLElement;
    expect(wander).toBeTruthy();
    expect(wander.style.getPropertyValue('--kc-wander-x')).toMatch(/px$/);
    render(null, root);
  });

  test('dragging the ring turns the pet, and letting go springs it back to face you', async () => {
    reduced = false;
    const root = await mountReady();
    const zone = root.querySelector('[data-testid=pet-rotate-zone]') as HTMLElement;
    const P = (win as any).PointerEvent;
    zone.dispatchEvent(new P('pointerdown', { clientX: 100, clientY: 220, buttons: 1, bubbles: true }));
    zone.dispatchEvent(new P('pointermove', { clientX: 190, clientY: 220, buttons: 1, bubbles: true }));
    await sleep(10);
    const turned = yawOf(root);
    expect(turned).toBeGreaterThan(20); // 90px / 1.9
    expect(spin(root).style.getPropertyValue('--kc-yaw-front')).toBe('1'); // still facing you

    // keep dragging past 90deg: the painted back view takes over
    zone.dispatchEvent(new P('pointermove', { clientX: 300, clientY: 220, buttons: 1, bubbles: true }));
    await sleep(10);
    expect(yawOf(root)).toBeGreaterThan(90);
    expect(Number(spin(root).style.getPropertyValue('--kc-yaw-back'))).toBeGreaterThan(0.5);

    zone.dispatchEvent(new P('pointerup', { clientX: 300, clientY: 220, bubbles: true }));
    await sleep(SNAP_MS + 250);
    expect(yawOf(root)).toBe(0);
    render(null, root);
  });

  test('a tap in the middle still pets the pet — the ring only takes the edges', async () => {
    reduced = false;
    let taps = 0;
    const root = mount({ onTap: () => { taps += 1; } });
    (root.querySelector('.kc-pet-wrap') as HTMLElement).click();
    await sleep(5);
    expect(taps).toBe(1);
    expect(yawOf(root)).toBe(0);
    render(null, root);
  });

  test('stroking throws hearts that travel the way the finger goes', async () => {
    reduced = false;
    const root = mount();
    const box = root.querySelector('[data-testid=pet-interact]') as HTMLElement;
    const P = (win as any).PointerEvent;
    box.dispatchEvent(new P('pointerdown', { clientX: 20, clientY: 100, buttons: 1, bubbles: true }));
    for (let x = 40; x <= 200; x += 20) {
      box.dispatchEvent(new P('pointermove', { clientX: x, clientY: 104, buttons: 1, bubbles: true }));
    }
    await sleep(10);
    const hearts = root.querySelectorAll('.kc-pi__stroke');
    expect(hearts.length).toBeGreaterThan(1);
    const dx = parseFloat((hearts[0] as HTMLElement).style.getPropertyValue('--kc-dx'));
    expect(dx).toBeGreaterThan(0); // moving right => hearts fly right
    expect((hearts[0] as HTMLElement).style.getPropertyValue('--kc-lean')).not.toBe('');
    box.dispatchEvent(new P('pointerup', { clientX: 200, clientY: 104, bubbles: true }));
    render(null, root);
  });

  test('reduced motion: no wander, and a drag snaps in 90 degree steps', async () => {
    reduced = true;
    const root = await mountReady();
    const wander = root.querySelector('[data-testid=pet-wander]') as HTMLElement;
    expect(wander.classList.contains('is-still')).toBe(true);

    const zone = root.querySelector('[data-testid=pet-rotate-zone]') as HTMLElement;
    const P = (win as any).PointerEvent;
    zone.dispatchEvent(new P('pointerdown', { clientX: 100, clientY: 220, buttons: 1, bubbles: true }));
    zone.dispatchEvent(new P('pointermove', { clientX: 200, clientY: 220, buttons: 1, bubbles: true }));
    await sleep(10);
    expect(Math.abs(yawOf(root)) % 90).toBe(0); // whole steps only
    expect(yawOf(root)).not.toBe(0);

    zone.dispatchEvent(new P('pointerup', { clientX: 200, clientY: 220, bubbles: true }));
    await sleep(20);
    expect(yawOf(root)).toBe(0); // instant, no spring
    reduced = false;
    render(null, root);
  });
});
