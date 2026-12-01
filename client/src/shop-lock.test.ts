/**
 * The client half of the invisible-lock fix (Joe, 2026-11-14: "I bought the
 * cheese hat and it doesn't show" — the sync half is fixed, but a Bronze kid
 * tapping a Gold-locked tile still got NO feedback at all; the tap hit the
 * onClick guard and vanished).
 *
 *   1. the math — pointsToReach is the gap the sheet quotes, so it must agree
 *      with the tier ladder (design/SCHEMA.sql §tiers) and never go negative;
 *   2. the sheet — mounted in happy-dom: it names the tier, quotes the exact
 *      gap, closes on "Not now", and the Jobs CTA closes THEN hands off;
 *   3. the wiring — StoreAndGachaScreen hands locked taps to the sheet (the
 *      old silent guard is gone) and the lock badge invites the tap.
 */
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';

const win = new Window({ url: 'http://localhost/' });
const g = globalThis as any;
const KEYS = ['window', 'document', 'HTMLElement', 'Element', 'Node', 'Event', 'SVGElement', 'MutationObserver', 'CustomEvent', 'matchMedia'];
const saved: Record<string, PropertyDescriptor | undefined> = {};
let shopLock: typeof import('./screens/kid/ShopLockFeedback');
let render: any;
let h: any;
const mountedRoots: HTMLElement[] = [];

afterEach(() => {
  for (const root of mountedRoots.splice(0)) {
    render(null, root);
    root.remove();
  }
});

beforeAll(async () => {
  for (const k of KEYS) {
    saved[k] = Object.getOwnPropertyDescriptor(g, k);
    const v = k === 'window' ? win : k === 'document' ? win.document : k === 'matchMedia' ? () => ({ matches: true }) : (win as any)[k];
    try {
      Object.defineProperty(g, k, { value: v, configurable: true, writable: true });
    } catch {
      /* readonly */
    }
  }
  ({ render, h } = await import('preact'));
  shopLock = await import('./screens/kid/ShopLockFeedback');
});

afterAll(() => {
  for (const k of KEYS) {
    if (saved[k]) Object.defineProperty(g, k, saved[k]!);
    else delete g[k];
  }
});

const pointsToReach = (...args: Parameters<typeof shopLock.pointsToReach>) => shopLock.pointsToReach(...args);

function mountLocked(minTier: any, cpMonth: number, handlers: { onClose?: () => void; onOpenJobs?: () => void } = {}) {
  const root = document.createElement('div');
  document.body.appendChild(root);
  mountedRoots.push(root);
  render(
    h(shopLock.ShopLockFeedback, {
      locked: minTier === null ? null : { minTier, cpMonth },
      onClose: handlers.onClose ?? (() => {}),
      onOpenJobs: handlers.onOpenJobs
    }),
    root
  );
  return root;
}

/* -------------------------------------------------------- the tier-gap math */

describe('pointsToReach — the gap a locked tile explains', () => {
  test('a Bronze kid with 40 pts needs 210 more for Gold (the cheese-hat case)', () => {
    expect(pointsToReach('gold', 0)).toBe(250);
    expect(pointsToReach('gold', 40)).toBe(210);
  });

  test('each rung quotes the next ladder minimum (design/SCHEMA.sql §tiers)', () => {
    expect(pointsToReach('silver', 99)).toBe(1);
    expect(pointsToReach('silver', 100)).toBe(0);
    expect(pointsToReach('platinum', 250)).toBe(250);
    expect(pointsToReach('diamond', 500)).toBe(400);
  });

  test('at or past the threshold the gap is 0 — never negative', () => {
    expect(pointsToReach('gold', 250)).toBe(0);
    expect(pointsToReach('diamond', 900)).toBe(0);
    expect(pointsToReach('silver', 5000)).toBe(0);
  });

  test('junk input clamps to the full gap instead of quoting a negative or NaN', () => {
    expect(pointsToReach('gold', Number.NaN)).toBe(250);
    expect(pointsToReach('gold', -20)).toBe(250);
  });
});

/* ------------------------------------------------------------- the sheet */

describe('ShopLockFeedback (mounted in happy-dom)', () => {
  test('names the tier and the exact points still to go', () => {
    const root = mountLocked('gold', 40);
    const sheet = root.querySelector('[data-testid="shop-lock-sheet"]');
    expect(sheet).toBeTruthy();
    const msg = root.querySelector('[data-testid="shop-lock-message"]');
    expect(msg?.textContent).toContain('Gold');
    expect(msg?.textContent).toContain('210 more pts');
    // it is a real dialog on top of the shop, not a stray paragraph
    expect(root.querySelector('.kc-sheet')?.getAttribute('aria-label')).toContain('Gold');
  });

  test('"Not now" closes the sheet', () => {
    const events: string[] = [];
    const root = mountLocked('silver', 0, { onClose: () => events.push('close') });
    (root.querySelector('[data-testid="shop-lock-close"]') as HTMLElement).click();
    expect(events).toEqual(['close']);
  });

  test('the Jobs CTA closes first, then hands off to the Jobs board', () => {
    const events: string[] = [];
    const root = mountLocked('gold', 40, {
      onClose: () => events.push('close'),
      onOpenJobs: () => events.push('jobs')
    });
    (root.querySelector('[data-testid="shop-lock-jobs"]') as HTMLElement).click();
    expect(events).toEqual(['close', 'jobs']);
  });

  test('no Jobs hand-off prop → no CTA, but the sheet still closes', () => {
    const root = mountLocked('gold', 40);
    expect(root.querySelector('[data-testid="shop-lock-jobs"]')).toBeNull();
    expect(root.querySelector('[data-testid="shop-lock-close"]')).toBeTruthy();
  });

  test('nothing locked → no sheet at all', () => {
    const root = mountLocked(null, 0);
    expect(root.querySelector('[data-testid="shop-lock-sheet"]')).toBeNull();
  });
});

/* --------------------------------------------------------- screen wiring */

describe('the Shop screen routes locked taps to the sheet', () => {
  const src = readFileSync(join(import.meta.dir, 'screens/kid/StoreAndGachaScreen.tsx'), 'utf8');
  const css = readFileSync(join(import.meta.dir, 'screens/kid/kid.css'), 'utf8');

  test('locked tiles call onLockedPick, which opens ShopLockFeedback', () => {
    expect(src).toContain("import { ShopLockFeedback } from './ShopLockFeedback'");
    expect(src).toContain('<ShopLockFeedback');
    expect(src).toContain('onLockedPick={chooseLocked}');
    expect(src).toContain('props.onLockedPick?.(prize)');
  });

  test('the old silent guard is gone — a locked tap never just no-ops', () => {
    expect(src).not.toContain('onClick={() => !locked && !prize.owned && props.onPick(prize)}');
  });

  test('the lock badge invites the tap ("tap to see when") and has styles', () => {
    expect(src).toContain('tap to see when');
    expect(src).toContain('shop-lock-badge-');
    expect(css).toContain('.kc-prize__lock-hint');
    expect(css).toContain('.kc-lock-sheet');
  });
});
