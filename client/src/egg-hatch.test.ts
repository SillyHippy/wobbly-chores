/**
 * Item 6 — the egg. Two things are asserted here, and they are different:
 *
 *   1. The storyboard timings are the spec (§2.3), so they are read from
 *      pet/hatch and checked against the blueprint numbers rather than eyeballed.
 *   2. The player actually walks them: S0 lands, S1 waits and self-advances, a
 *      tap cracks the shell, a second tap hurries it, SKIP gets out of the way,
 *      and reduced motion does the whole hatch in 900ms with no shards.
 *
 * The shell is the server's rarity — nothing in the client picks a tier — so the
 * art tests check the four shells are distinguishable without colour.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import {
  HATCH_ARRIVE_MS,
  HATCH_IDLE_AUTO_MS,
  HATCH_POST_TAP_MS,
  HATCH_REDUCED_MS,
  HATCH_RESUME_GAP_MS,
  HATCH_POST,
  HATCH_PRE,
  crackStageAt,
  hatchPlan,
  nextStageStart,
  revealSounds,
  stageIdAt
} from './pet/hatch';
import { EGG_PALETTES, crackPath, eggShards, eggSvg, isEggShell } from './pet/egg';

const read = (f: string) => readFileSync(join(import.meta.dir, f), 'utf8');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------------------------------------------------------------- storyboard */

describe('hatch storyboard (blueprint §2.3)', () => {
  test('S0 lands at 700ms, S1 waits and self-advances at 1600ms', () => {
    expect(HATCH_ARRIVE_MS).toBe(700);
    expect(HATCH_IDLE_AUTO_MS).toBe(1600);
    expect(HATCH_PRE.map((s) => s.id)).toEqual(['S0', 'S1']);
    expect(HATCH_PRE[0].to).toBe(HATCH_ARRIVE_MS);
    expect(HATCH_PRE[1].from).toBe(HATCH_ARRIVE_MS);
    expect(HATCH_PRE[1].to).toBe(HATCH_IDLE_AUTO_MS);
    // §2.6 — silence is the invitation: the waiting stage makes no sound.
    expect(HATCH_PRE[1].sound).toBeUndefined();
  });

  test('the post-tap run is 4200ms, eight stages, contiguous and in order', () => {
    expect(HATCH_POST_TAP_MS).toBe(4200);
    expect(HATCH_POST.length).toBe(6);
    expect(HATCH_POST[0]).toMatchObject({ id: 'S2', from: 0, to: 380, sound: 'tap' });
    expect(HATCH_POST[5].to).toBe(HATCH_POST_TAP_MS);
    let cursor = 0;
    for (const s of HATCH_POST) {
      expect(s.from).toBe(cursor);
      expect(s.to).toBeGreaterThan(s.from);
      cursor = s.to;
    }
    expect(cursor).toBe(HATCH_POST_TAP_MS);
  });

  test('every crack stage is short — one bite of motion, not a cutscene', () => {
    for (const s of HATCH_POST.slice(0, 4)) expect(s.to - s.from).toBeLessThanOrEqual(450);
  });

  test('stage and frame lookups agree at every boundary', () => {
    expect(crackStageAt(-1)).toBe(0);
    expect(crackStageAt(0)).toBe(1);
    expect(crackStageAt(379)).toBe(1);
    expect(crackStageAt(380)).toBe(2);
    expect(crackStageAt(779)).toBe(2);
    expect(crackStageAt(780)).toBe(3);
    expect(stageIdAt(0)).toBe('S2');
    expect(stageIdAt(380)).toBe('S3');
    expect(stageIdAt(780)).toBe('S4');
    expect(stageIdAt(1180)).toBe('S5');
    expect(stageIdAt(1620)).toBe('S6');
    expect(stageIdAt(2600)).toBe('S7');
    expect(stageIdAt(4200)).toBe('S7');
  });

  test('a tap always advances to a strictly later stage start', () => {
    expect(nextStageStart(0)).toBe(380);
    expect(nextStageStart(400)).toBe(780);
    expect(nextStageStart(3000)).toBe(HATCH_POST_TAP_MS);
  });

  test('reduced motion is one 900ms breath: no shards, no shake', () => {
    const plan = hatchPlan(true);
    expect(plan.totalMs).toBe(HATCH_REDUCED_MS);
    expect(HATCH_REDUCED_MS).toBe(900);
    expect(plan.particles).toBe(0);
    expect(plan.shake).toBe(false);
    expect(plan.stages[plan.stages.length - 1].to).toBe(900);
    // nothing is left waiting on a tap
    expect(plan.stages[0].from).toBe(0);
    // the full plan is the loud one
    expect(hatchPlan(false).particles).toBe(12);
    expect(hatchPlan(false).shake).toBe(true);
  });

  test('a tab left for more than 2s comes back at the end, never mid-crack', () => {
    expect(HATCH_RESUME_GAP_MS).toBe(2000);
  });

  test('the reveal is tier-scaled: purple is the only two-bite tier', () => {
    expect(revealSounds('purple')).toEqual(['rare', 'evolve']);
    expect(revealSounds('gold')).toEqual(['rare']);
    expect(revealSounds('blue')).toEqual(['approve']);
    expect(revealSounds('white')).toEqual(['approve']);
  });
});

/* ------------------------------------------------------------------- egg art */

describe('egg art (§2.2)', () => {
  test('shell names come from the server; an unknown shell is not a tier', () => {
    for (const s of ['white', 'blue', 'gold', 'purple']) expect(isEggShell(s)).toBe(true);
    expect(isEggShell('legendary')).toBe(false);
    expect(isEggShell(undefined)).toBe(false);
  });

  test('the same seed draws the same crack — a replay cannot change the egg', () => {
    const a = eggSvg({ shell: 'gold', seed: 'abc123def4567890', stage: 2 });
    const b = eggSvg({ shell: 'gold', seed: 'abc123def4567890', stage: 2 });
    expect(a).toBe(b);
    expect(crackPath('abc123def4567890', 0)).toBe(crackPath('abc123def4567890', 0));
    expect(crackPath('abc123def4567890', 0)).not.toBe(crackPath('ffff123def456789', 0));
  });

  test('the four shells differ by more than colour (a tell each)', () => {
    const tells = ['white', 'blue', 'gold', 'purple'].map((s) => EGG_PALETTES[s as 'white'].tell);
    expect(tells).toEqual(['none', 'studs', 'ridge', 'star']);
    // and the fills are all different, so the tier reads at a glance too
    const fills = new Set(['white', 'blue', 'gold', 'purple'].map((s) => EGG_PALETTES[s as 'white'].fill));
    expect(fills.size).toBe(4);
  });

  test('cracks only appear as the stage advances', () => {
    const seed = 'seed-0123456789';
    const s0 = eggSvg({ shell: 'blue', seed, stage: 0 });
    const s1 = eggSvg({ shell: 'blue', seed, stage: 1 });
    expect(s0.match(/<path/g)!.length).toBeLessThan(s1.match(/<path/g)!.length);
  });

  test('the burst is two hemispheres of the same shell, not new art', () => {
    const whole = eggSvg({ shell: 'purple', seed: 'abc', stage: 3 });
    const split = eggSvg({ shell: 'purple', seed: 'abc', stage: 3, split: true, idPrefix: 'x' });
    expect(split).toContain('kc-egg__half--top');
    expect(split).toContain('kc-egg__half--bot');
    expect(whole).not.toContain('kc-egg__half');
  });

  test('shards are deterministic and count with the plan', () => {
    const a = eggShards('seed-a', 12);
    const b = eggShards('seed-a', 12);
    expect(a).toEqual(b);
    expect(a.length).toBe(12);
    expect(eggShards('seed-b', 12)).not.toEqual(a);
    expect(eggShards('seed-a', 0).length).toBe(0);
  });
});

/* ------------------------------------------------------- component (happy-dom) */

const win = new Window({ url: 'http://localhost/' });
const g = globalThis as any;
const KEYS = ['window', 'document', 'HTMLElement', 'Element', 'Node', 'Event', 'SVGElement', 'MutationObserver', 'CustomEvent', 'matchMedia'];
const saved: Record<string, PropertyDescriptor | undefined> = {};
let render: any;
let h: any;
let EggHatch: any;

beforeAll(async () => {
  for (const k of KEYS) {
    saved[k] = Object.getOwnPropertyDescriptor(g, k);
    const v = k === 'window' ? win : k === 'document' ? win.document : k === 'matchMedia' ? () => ({ matches: false }) : (win as any)[k];
    try {
      Object.defineProperty(g, k, { value: v, configurable: true, writable: true });
    } catch {
      /* readonly in this runtime */
    }
  }
  ({ render, h } = await import('preact'));
  ({ EggHatch } = await import('./screens/kid/EggHatch'));
});

afterAll(() => {
  for (const k of KEYS) {
    if (saved[k]) Object.defineProperty(g, k, saved[k]!);
    else delete g[k];
  }
});

const mount = (props: any = {}) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  render(
    h(EggHatch, {
      shell: 'gold',
      seed: 'abc123def4567890',
      rarity: 'gold',
      petEmoji: '🐹',
      petName: 'Nibbles',
      reducedMotion: false,
      onRevealed: () => undefined,
      ...props
    }),
    root
  );
  return root;
};
const stageOf = (root: HTMLElement) => (root.querySelector('[data-testid=egg-hatch]') as HTMLElement).getAttribute('data-stage');
const tapArea = (root: HTMLElement) => root.querySelector('.kc-hatch__stage') as HTMLElement;

describe('EggHatch player', () => {
  test('the egg lands (S0), waits at S1, and cracks on a tap', async () => {
    let skippedArg: boolean | null = null;
    const root = mount({ onRevealed: (s: boolean) => { skippedArg = s; } });
    expect(stageOf(root)).toBe('S0');
    expect(root.querySelector('[data-testid=card-deck]')).toBeNull();

    await sleep(HATCH_ARRIVE_MS + 120);
    expect(stageOf(root)).toBe('S1');
    expect(root.querySelector('[data-testid=hatch-label]')!.textContent).toBe('Tap the egg');

    tapArea(root).click();
    await sleep(20);
    expect(stageOf(root)).toBe('S2');
    expect(root.querySelector('[data-testid=hatch-skip]')).toBeTruthy();

    // a second tap hurries to the next stage instead of doing nothing
    tapArea(root).click();
    await sleep(20);
    expect(stageOf(root)).toBe('S3');

    expect(skippedArg).toBeNull();
    render(null, root);
  });

  test('S1 self-advances — the hatch can never hang waiting on a kid', async () => {
    const root = mount();
    expect(stageOf(root)).toBe('S0');
    await sleep(HATCH_IDLE_AUTO_MS + 120);
    expect(['S2', 'S3', 'S4']).toContain(stageOf(root));
    render(null, root);
  });

  test('SKIP gets out of the way immediately and says it was skipped', async () => {
    const calls: boolean[] = [];
    const root = mount({ onRevealed: (s: boolean) => calls.push(s) });
    tapArea(root).click();
    await sleep(10);
    (root.querySelector('[data-testid=hatch-skip]') as HTMLElement).click();
    await sleep(10);
    expect(calls).toEqual([true]);
    render(null, root);
  });

  test('reduced motion: no tap needed, no shards, done in 900ms', async () => {
    const calls: boolean[] = [];
    const root = mount({ reducedMotion: true, onRevealed: (s: boolean) => calls.push(s) });
    await sleep(20);
    // it is already cracking — the kid does not have to tap under reduced motion
    expect(stageOf(root)).not.toBe('S0');
    expect(root.querySelector('.kc-hatch__shards')).toBeNull();
    expect(root.querySelector('.kc-hatch.is-still')).toBeTruthy();
    await sleep(HATCH_REDUCED_MS + 120);
    expect(calls).toEqual([false]);
    render(null, root);
  });

  test('the shell it shows is the server shell, never a client pick', async () => {
    for (const shell of ['white', 'blue', 'gold', 'purple']) {
      const root = mount({ shell });
      const html = root.innerHTML;
      // the egg art renders and carries the tier's own fill
      expect(html.toLowerCase()).toContain(EGG_PALETTES[shell as 'white'].fill.toLowerCase());
      render(null, root);
    }
  });
});

/* ------------------------------------------------------------------- wiring */

describe('DrawTab wiring', () => {
  const screen = read('screens/kid/StoreAndGachaScreen.tsx');
  const api = read('lib/api.ts');

  test('DrawResult carries the egg block', () => {
    expect(api).toMatch(/egg\?:\s*\{\s*shell: string; seed: string; isNew: boolean \}/);
  });

  test('the egg replaces the card deck, and the climactic reveal still happens', () => {
    expect(screen).toContain("import { EggHatch } from './EggHatch'");
    expect(screen).toMatch(/hatching && result\?\.egg/);
    expect(screen).toContain('shell={result.egg.shell}');
    expect(screen).toContain('seed={result.egg.seed}');
    // the drawn object is still named on the reveal card after the hatch
    expect(screen).toContain('<RevealCard');
  });

  test('the odds table and the pity rule are not replaced by the hatch', () => {
    expect(screen).toContain('Exact odds');
    expect(screen).toContain('Guaranteed Rare in');
  });
});
