/**
 * JOE-4 — buying must not dump the kid back at the Shop root.
 *
 * The store screen unmounts on every App-level nav, so its tab useState dies
 * with it. The remembered-tab module is the fix; these tests pin the contract:
 * only real tab strings round-trip, garbage reads as null, and a hostile or
 * broken storage never throws into the render path.
 */
import { describe, expect, test } from 'bun:test';
import { readStoreTab, writeStoreTab } from './lib/store-tab';

/** Minimal Storage double over an in-memory map (same shape as sessionStorage). */
function fakeStorage(throwing = false) {
  const map = new Map<string, string>();
  return {
    map,
    getItem(k: string) {
      if (throwing) throw new Error('blocked');
      return map.has(k) ? map.get(k)! : null;
    },
    setItem(k: string, v: string) {
      if (throwing) throw new Error('blocked');
      map.set(k, v);
    },
    removeItem(k: string) {
      if (throwing) throw new Error('blocked');
      map.delete(k);
    }
  };
}

describe('store tab memory (JOE-4)', () => {
  test('a remembered tab survives an unmount/remount cycle', () => {
    const s = fakeStorage();
    // Kid browses to the Items shelf, buys, navigates home, comes back.
    writeStoreTab(s, 'shop');
    expect(readStoreTab(s)).toBe('shop');
    writeStoreTab(s, 'draw');
    expect(readStoreTab(s)).toBe('draw');
  });

  test('garbage in storage reads as null, not as a tab', () => {
    const s = fakeStorage();
    s.map.set('kc.storeTab', 'javascript:alert(1)');
    expect(readStoreTab(s)).toBeNull();
    s.map.set('kc.storeTab', 'SHOP'); // case-sensitive on purpose: only our writes count
    expect(readStoreTab(s)).toBeNull();
  });

  test('a throwing storage (private mode) never breaks the screen', () => {
    const s = fakeStorage(true);
    expect(() => writeStoreTab(s, 'shop')).not.toThrow();
    expect(readStoreTab(s)).toBeNull();
  });

  test('empty storage reads as null', () => {
    expect(readStoreTab(fakeStorage())).toBeNull();
  });
});
