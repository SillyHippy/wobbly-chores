/**
 * Item 8 of the admin rebuild: below 980px `.wc-rail` is display:none, so the rail's
 * "Leave admin" does not exist on a phone. The topbar is present at every width, so it must
 * carry the (only) reachable exit there — gated on the real `props.onExit` prop — and both
 * brand blocks must read "Wobbly Chores - Parent Admin" rather than the old "Wobbly Admin".
 *
 * Source-level assertions, same style as dualreward.test.ts: no DOM, just the shipped files.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string) => readFileSync(join(import.meta.dir, p), 'utf8');
const dashboard = read('screens/admin/AdminDashboard.tsx');
const css = read('screens/admin/admin.css');

/** Inclusive slice from `start` to the end of the first `end` after it. */
function slice(src: string, start: string, end: string) {
  const i = src.indexOf(start);
  if (i < 0) throw new Error(`missing marker: ${start}`);
  const j = src.indexOf(end, i);
  if (j < 0) throw new Error(`missing closing marker: ${end}`);
  return src.slice(i, j + end.length);
}

/** One whole @media block, brace-matched (so we test the breakpoint, not the whole sheet). */
function mediaBlock(src: string, header: string) {
  const start = src.indexOf(header);
  if (start < 0) throw new Error(`missing media query: ${header}`);
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`unbalanced media query: ${header}`);
}

/** Text a JSX fragment would render (tags dropped, whitespace collapsed). */
const asText = (jsx: string) => jsx.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

const topbar = slice(dashboard, '<header class="wc-topbar">', '</header>');
const desktop = mediaBlock(css, '@media (min-width: 980px)');

describe('admin exit is reachable on a phone', () => {
  test('the topbar (present at every width) renders a Leave admin exit', () => {
    expect(topbar).toContain('data-testid="admin-exit"');
    expect(topbar).toContain('class="wc-topbar__exit"');
    expect(topbar).toContain('Leave admin');
    expect(topbar).toContain('<LogOut size={16} />');
  });

  test('the topbar exit is gated on props.onExit and calls it', () => {
    const gated = slice(topbar, '{props.onExit ? (', ') : null}');
    expect(gated).toContain('data-testid="admin-exit"');
    expect(gated).toContain('onClick={props.onExit}');
    // exactly one exit control in the topbar — no duplicate side-by-side buttons
    expect(topbar.split('data-testid="admin-exit"').length - 1).toBe(1);
  });

  test('the desktop rail exit is still there, and is what covers >=980px', () => {
    expect(dashboard).toContain('class="wc-rail__exit"');
    expect(slice(dashboard, 'class="wc-rail__exit"', '</button>')).toContain('Leave admin');
    expect(dashboard).toContain('<LogOut size={15} /> Leave admin');
  });

  test('exactly one exit is visible per width: topbar exit shown below 980px, hidden at >=980px', () => {
    const base = css.match(/\.wc-topbar__exit\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(base).toContain('display: inline-flex');
    expect(base).toContain('min-height: 44px');
    expect(base).toContain('min-width: 44px');
    // the rail is gone below 980px, so the topbar copy is the only one a phone can see
    expect(css).toMatch(/\.wc-rail\s*\{\s*display:\s*none;/);
    expect(desktop).toMatch(/\.wc-rail\s*\{[^}]*display:\s*flex/);
    expect(desktop).toMatch(/\.wc-topbar__exit\s*\{\s*display:\s*none/);
  });

  test('the long brand cannot wrap or blow out the phone topbar', () => {
    const brand = css.match(/\.wc-topbar__brand\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(brand).toContain('white-space: nowrap');
    expect(brand).toContain('text-overflow: ellipsis');
    expect(brand).toMatch(/font-size:\s*clamp\(/);
  });
});

describe('brand reads "Wobbly Chores - Parent Admin"', () => {
  test('the old "Wobbly Admin" wordmark is gone from the dashboard source', () => {
    expect(dashboard).not.toContain('Wobbly Admin');
    expect(dashboard).not.toContain('Wobbly <b>Admin</b>');
    expect(dashboard).not.toContain('wc-rail__word">Wobbly<');
  });

  test('topbar brand renders the full string', () => {
    const brand = slice(topbar, '<span class="wc-topbar__brand">', '</span>');
    expect(asText(brand)).toBe('Wobbly Chores - Parent Admin');
  });

  test('rail brand renders the same string split across word + sub', () => {
    const word = slice(dashboard, '<span class="wc-rail__word">', '</span>');
    const sub = slice(dashboard, '<span class="wc-rail__sub">', '</span>');
    expect(asText(word)).toBe('Wobbly Chores');
    expect(asText(sub)).toBe('- Parent Admin');
  });
});
