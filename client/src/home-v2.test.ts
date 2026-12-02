import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { normalizeChore } from './lib/api';
import { nextChore } from './screens/kid/home/next-chore';

const job = (id: string, overrides = {}) => normalizeChore({
  id, title: id, pointsBase: 10, estimatedMinutes: 5, ...overrides
});
const suggest = (jobs: ReturnType<typeof job>[], queued = new Set<string>()) => nextChore(jobs, 'me', queued);

describe('one actionable next job', () => {
  test('returns no suggestion for an empty list', () => expect(suggest([])).toBeNull());
  test('does not suggest approved or pending claims', () => {
    expect(suggest([job('paid', { myClaimStatus: 'approved' }), job('held', { myClaimStatus: 'pending' })])).toBeNull();
  });
  test('does not suggest unavailable, locked or penalty-blocked jobs', () => {
    expect(suggest([job('unavailable', { available: false }), job('locked', { lockedReason: 'wait' }),
      job('blocked', { hasUnsettledPenalty: true })])).toBeNull();
  });
  test('excludes jobs already queued offline or submitted this session', () => {
    expect(suggest([job('queued'), job('open')], new Set(['queued']))?.id).toBe('open');
  });
  test('respects sibling ownership unless the parent marked it shared', () => {
    const takenBy = { userId: 'sibling', displayName: 'Sibling', status: 'pending' };
    expect(suggest([job('taken', { takenBy })])).toBeNull();
    expect(suggest([job('shared', { takenBy, shared: true })])?.id).toBe('shared');
  });
  test('allows the current kid to return to their own sent-back job', () => {
    expect(suggest([job('fix', { myClaimStatus: 'sent_back', takenBy: { userId: 'me', displayName: 'Me' } })])?.id).toBe('fix');
  });
  test('prioritizes a fix before another job', () => {
    expect(suggest([job('quick', { estimatedMinutes: 1 }), job('fix', { myClaimStatus: 'sent_back', estimatedMinutes: 10 })])?.id).toBe('fix');
  });
  test('prefers a shorter known time without optimizing for payout', () => {
    expect(suggest([job('big', { pointsBase: 1000, estimatedMinutes: 60 }), job('small', { pointsBase: 2, estimatedMinutes: 2 })])?.id).toBe('small');
  });
  test('unknown duration does not outrank a known small step', () => {
    expect(suggest([job('unknown', { estimatedMinutes: null }), job('known')])?.id).toBe('known');
  });
  test('ties are deterministic and source data is not reordered', () => {
    const jobs = [job('z'), job('a')];
    expect(suggest(jobs)?.id).toBe('a');
    expect(jobs.map((c) => c.id)).toEqual(['z', 'a']);
  });
});

const win = new Window({ url: 'http://localhost/' });
const globals = globalThis as any;
const keys = ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Event', 'MouseEvent', 'CustomEvent'];
const saved = new Map<string, PropertyDescriptor | undefined>();
let render: typeof import('preact')['render'];
let h: typeof import('preact')['h'];
let view: typeof import('./screens/kid/home/HomeV2');
beforeAll(async () => {
  for (const key of keys) {
    saved.set(key, Object.getOwnPropertyDescriptor(globals, key));
    Object.defineProperty(globals, key, { value: key === 'window' ? win : key === 'document' ? win.document : (win as any)[key], configurable: true, writable: true });
  }
  ({ render, h } = await import('preact'));
  view = await import('./screens/kid/home/HomeV2');
});
afterAll(() => {
  render(null, win.document.body as any);
  for (const key of keys) {
    const descriptor = saved.get(key);
    if (descriptor) Object.defineProperty(globals, key, descriptor);
    else delete globals[key];
  }
  win.happyDOM.abort();
});
const mount = (node: any) => {
  render(null, win.document.body as any);
  render(node, win.document.body as any);
  return win.document.body;
};

describe('Home v2 presentation preserves existing controllers', () => {
  test('DOM order follows the task card, not CSS order', () => {
    const names = ['hud', 'hero', 'checkin', 'care', 'parade', 'draw', 'reminders', 'jobs', 'secret', 'next'] as const;
    const children = names.map((name) => h(view.HomeBlock, { name }, h('span', { 'data-block': name }, name)));
    const body = mount(h(view.HomeV2, {}, children));
    expect([...body.querySelectorAll('[data-block]')].map((el) => el.getAttribute('data-block')))
      .toEqual(['hero', 'care', 'next', 'checkin', 'draw', 'parade', 'reminders', 'secret', 'hud']);
  });
  test('legacy content keeps its original order without slot wrapper DOM', () => {
    const body = mount(h(view.LegacyHomeContent, {},
      h(view.HomeBlock, { name: 'hud' }, h('b', {}, 'Coins')),
      h(view.HomeBlock, { name: 'hero' }, h('i', {}, 'Pet'))));
    expect(body.querySelector('.kc-content')?.innerHTML).toBe('<b>Coins</b><i>Pet</i>');
    expect(body.querySelector('[data-testid="home-v2"]')).toBeNull();
  });
  test('Start opens the selected job callback without submitting a claim', () => {
    const chore = job('Dust shelves');
    let selected: unknown = null;
    const body = mount(h(view.NextStepCard, {
      chore, loading: false, error: null, stale: false, onRetry() {}, onStart(value) { selected = value; }
    }));
    expect(selected).toBeNull();
    (body.querySelector('[aria-label="Start Dust shelves"]') as any).click();
    expect(selected).toBe(chore);
  });
  test('loading and error are not described as no jobs', () => {
    const props = { chore: null, loading: true, error: null, stale: false, onRetry() {}, onStart() {} };
    expect(mount(h(view.NextStepCard, props)).querySelector('[role="status"]')?.textContent).toContain('Finding');
    const body = mount(h(view.NextStepCard, { ...props, loading: false, error: 'offline' }));
    expect(body.textContent).toContain("couldn't load");
    expect(body.textContent).not.toContain('No open jobs');
  });
  test('an empty available list uses calm copy, not a false completion claim', () => {
    const body = mount(h(view.NextStepCard, { chore: null, loading: false, error: null, stale: false, onRetry() {}, onStart() {} }));
    expect(body.textContent).toContain('No open jobs right now');
    expect(body.textContent).not.toContain('All done');
  });
});
