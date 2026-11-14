import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import {
  PET_SOUND,
  TAP_CALM_AT,
  TAP_WINDOW_MS,
  blinkTiming,
  careReaction,
  createRubDetector,
  nextTapStreak,
  tapReaction
} from './pet/interaction';

const read = (f: string) => readFileSync(join(import.meta.dir, f), 'utf8');

describe('tap escalation (not one bounce)', () => {
  test('reaction escalates then settles', () => {
    const anims = [1, 2, 3, 5, TAP_CALM_AT].map((n) => tapReaction(n).anim);
    expect(anims).toEqual(['bounce', 'wiggle', 'hop', 'giggle', 'calm']);
    expect(tapReaction(1).hearts).toBe(0);
    expect(tapReaction(3).hearts).toBeGreaterThan(0);
    expect(tapReaction(5).hearts).toBeGreaterThan(tapReaction(3).hearts);
    expect(tapReaction(TAP_CALM_AT + 4).hearts).toBe(0); // no endless spectacle
  });
  test('streak resets after the window', () => {
    let s = nextTapStreak(null, 1000);
    s = nextTapStreak(s, 1000 + TAP_WINDOW_MS - 1);
    expect(s.count).toBe(2);
    s = nextTapStreak(s, s.at + TAP_WINDOW_MS + 1);
    expect(s.count).toBe(1);
  });
});

describe('swipe / rub detector', () => {
  test('a sideways swipe is a pet stroke', () => {
    const d = createRubDetector();
    d.start(0, 0, 0);
    let hit = false;
    for (let x = 10; x <= 120; x += 10) hit = d.move(x, 2, x * 4) || hit;
    expect(hit).toBe(true);
  });
  test('rubbing back and forth is a pet stroke', () => {
    const d = createRubDetector();
    d.start(100, 0, 0);
    let hit = false;
    let t = 0;
    for (const x of [130, 100, 130, 100, 130, 100, 130]) { t += 120; hit = d.move(x, 1, t) || hit; }
    expect(hit).toBe(true);
  });
  test('a plain tap or tiny jitter is not a stroke; fires once per gesture', () => {
    const d = createRubDetector();
    d.start(50, 50, 0);
    expect(d.move(52, 50, 30)).toBe(false);
    expect(d.move(50, 51, 60)).toBe(false);
    const e = createRubDetector();
    e.start(0, 0, 0);
    let n = 0;
    for (let x = 10; x <= 400; x += 10) if (e.move(x, 0, x * 3)) n++;
    expect(n).toBe(1);
  });
});

describe('mood reactions, sound map, blink timing', () => {
  test('every care kind has its own reaction; sounds come from the existing sound map', () => {
    const kinds = (['feed', 'snack', 'play', 'pet'] as const).map((k) => careReaction(k));
    expect(new Set(kinds.map((k) => k.line)).size).toBe(4);
    const sound = read('lib/sound.ts');
    for (const name of Object.values(PET_SOUND)) expect(sound).toContain(`'${name}'`);
    for (const k of kinds) expect(Object.values(PET_SOUND)).toContain(k.sound);
  });
  test('blink: 2.8-5s interval, per-pet random start, slower when hungry/sleeping', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const b = blinkTiming(`pet-${i}`, 'idle');
      expect(b.durS).toBeGreaterThanOrEqual(2.8);
      expect(b.durS).toBeLessThanOrEqual(5.0);
      expect(b.delayS).toBeGreaterThanOrEqual(0);
      expect(b.delayS).toBeLessThanOrEqual(b.durS);
      seen.add(b.delayS);
    }
    expect(seen.size).toBeGreaterThan(30);
    expect(blinkTiming('x', 'hungry').durS).toBeGreaterThan(blinkTiming('x', 'idle').durS);
    expect(blinkTiming('same', 'idle')).toEqual(blinkTiming('same', 'idle'));
  });
  test('CSS: blink targets .kc-eyes, reduced-motion variants exist, no infinite reaction loops', () => {
    const stage = read('pet/PetStage.tsx');
    expect(stage).toContain('.kc-ps-wrap--anim .kc-eyes');
    expect(stage).toMatch(/prefers-reduced-motion: reduce[\s\S]*?animation: none/s);
    const css = read('screens/kid/kid.css');
    expect(css).toMatch(/prefers-reduced-motion[\s\S]*\.kc-pi--bounce[\s\S]*animation: none/);
    const pi = css.slice(css.indexOf('pet play (PetInteract)'));
    // kc-wander is a continuous idle loop by design (pets move around);
    // the one-shot rule applies to REACTION classes, not the idle wander.
    const reactions = pi.replace(/\.kc-pi__wander[^}]*}|@keyframes kc-wander[\s\S]*?^}/gm, '');
    expect(reactions).not.toMatch(/infinite/);
  });
  test('Home has a free Play button and uses PetInteract', () => {
    const home = read('screens/kid/HomeScreen.tsx');
    expect(home).toContain('data-testid="play-btn"');
    expect(home).toContain('<PetInteract');
  });
});

/* ------------------------------------------------------------ component (happy-dom) */
const win = new Window({ url: 'http://localhost/' });
const g = globalThis as any;
const KEYS = ['window', 'document', 'HTMLElement', 'Element', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'PointerEvent', 'HTMLInputElement', 'SVGElement', 'MutationObserver', 'CustomEvent', 'matchMedia', 'requestAnimationFrame', 'cancelAnimationFrame'];
const saved: Record<string, PropertyDescriptor | undefined> = {};
let reduced = false;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let render: any; let h: any; let PetInteract: any;

beforeAll(async () => {
  for (const k of KEYS) {
    saved[k] = Object.getOwnPropertyDescriptor(g, k);
    const v = k === 'window' ? win : k === 'document' ? win.document : k === 'matchMedia' ? () => ({ matches: reduced }) : (win as any)[k];
    try { Object.defineProperty(g, k, { value: v, configurable: true, writable: true }); } catch { /* readonly */ }
  }
  ({ render, h } = await import('preact'));
  ({ PetInteract } = await import('./screens/kid/PetInteract'));
});
afterAll(() => {
  for (const k of KEYS) { if (saved[k]) Object.defineProperty(g, k, saved[k]!); else delete g[k]; }
});

const pet: any = { id: 'p1', name: 'Bolt', speciesSlug: 'capybara', stage: 'adult', mood: 'idle', isSkeleton: false, equipped: [], hunger: 80, houseSlug: null };
const mount = (props: any = {}) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  render(h(PetInteract, { pet, size: 200, ...props }), root);
  return root;
};
const petBox = (root: HTMLElement) => root.querySelector('.kc-pi__pet') as HTMLElement;
const has = (root: HTMLElement, a: string) => petBox(root).classList.contains(`kc-pi--${a}`);

describe('PetInteract component', () => {
  test('tapping escalates: bounce, wiggle, hop (+hearts), giggle (+more hearts), calm; onTap fires once per tap', async () => {
    reduced = false;
    let taps = 0;
    const root = mount({ onTap: () => { taps += 1; } });
    const wrap = root.querySelector('.kc-pet-wrap') as HTMLElement;
    expect(wrap).toBeTruthy();
    const seen: string[] = [];
    const heartCounts: number[] = [];
    for (let i = 1; i <= 9; i++) {
      wrap.click();
      await sleep(5);
      const a = ['bounce', 'wiggle', 'hop', 'giggle', 'calm'].find((x) => has(root, x));
      seen.push(a || 'none');
      heartCounts.push(root.querySelectorAll('[data-testid=pet-hearts] span').length);
    }
    expect(taps).toBe(9);
    expect(seen[0]).toBe('bounce');
    expect(seen[1]).toBe('wiggle');
    expect(seen[2]).toBe('hop');
    expect(seen[4]).toBe('giggle');
    expect(seen[8]).toBe('calm');
    expect(heartCounts[2]).toBe(3);
    expect(heartCounts[4]).toBe(6);
    expect(tapReaction(TAP_CALM_AT).hearts).toBe(0); // calm: no new burst
    render(null, root);
  });

  test('swipe across the pet = happy purr with hearts; the trailing click is not a tap', async () => {
    reduced = false;
    let rubs = 0; let taps = 0;
    const root = mount({ onRub: () => { rubs += 1; }, onTap: () => { taps += 1; } });
    const box = root.querySelector('[data-testid=pet-interact]') as HTMLElement;
    const P = (win as any).PointerEvent;
    box.dispatchEvent(new P('pointerdown', { clientX: 10, clientY: 50, buttons: 1, bubbles: true }));
    for (let x = 20; x <= 160; x += 20) box.dispatchEvent(new P('pointermove', { clientX: x, clientY: 52, buttons: 1, bubbles: true }));
    box.dispatchEvent(new P('pointerup', { clientX: 160, clientY: 52, bubbles: true }));
    (root.querySelector('.kc-pet-wrap') as HTMLElement).click();
    await sleep(5);
    expect(rubs).toBe(1);
    expect(taps).toBe(0);
    expect(has(root, 'purr')).toBe(true);
    expect(root.querySelectorAll('[data-testid=pet-hearts] span').length).toBe(5);
    expect(root.querySelector('[data-testid=pet-mood-badge]')).toBeTruthy();
    render(null, root);
  });

  test('fed / played mood reactions and the ball throw', async () => {
    reduced = false;
    const root = document.createElement('div');
    document.body.appendChild(root);
    const lines: string[] = [];
    const go = (reaction: any) => render(h(PetInteract, { pet, size: 200, reaction, onLine: (l: string) => lines.push(l) }), root);
    go({ kind: 'feed', n: 1 });
    await sleep(150); // preact flushes effects after paint
    expect(has(root, 'chomp')).toBe(true);
    expect(root.querySelector('[data-testid=pet-mood-badge]')).toBeTruthy();
    go({ kind: 'ball', n: 2 });
    await sleep(150);
    expect(root.querySelector('[data-testid=pet-ball]')).toBeTruthy();
    expect(lines[0]).toContain('Yum');
    await sleep(1300); // the pet catches the ball and cheers
    expect(lines.some((l) => /fun/i.test(l))).toBe(true);
    render(null, root);
  });

  test('reduced motion: no movement classes, hearts and ball are static fades', async () => {
    reduced = true;
    const root = mount();
    (root.querySelector('.kc-pet-wrap') as HTMLElement).click();
    (root.querySelector('.kc-pet-wrap') as HTMLElement).click();
    (root.querySelector('.kc-pet-wrap') as HTMLElement).click();
    await sleep(5);
    expect(petBox(root).className).not.toMatch(/kc-pi--/);
    expect(root.querySelector('.kc-pi-hearts')?.classList.contains('is-still')).toBe(true);
    reduced = false;
    render(null, root);
  });
});
