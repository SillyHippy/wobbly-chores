/**
 * store-tab.ts — remembers which Shop tab the kid was last on (item JOE-4).
 *
 * App unmounts the store screen on every tab change, so the store's own
 * `useState` cannot survive a round-trip (Home → Store → Home → Store used to
 * land back on the Card Machine root). This module keeps the last tab in
 * sessionStorage — per-visit, like kc.housePending — so re-entering the Shop
 * restores the shelf the kid was browsing. Storage is best-effort: private
 * modes that throw fall through to the defaults.
 */

export type StoreTab = 'draw' | 'shop' | 'real';

const KEY = 'kc.storeTab';

const LEGAL: StoreTab[] = ['draw', 'shop', 'real'];

/** Read the remembered tab. Anything not a legal tab string returns null. */
export function readStoreTab(storage: Pick<Storage, 'getItem'>): StoreTab | null {
  try {
    const raw = storage.getItem(KEY);
    return LEGAL.includes(raw as StoreTab) ? (raw as StoreTab) : null;
  } catch {
    return null;
  }
}

/** Remember the tab the kid is leaving. Never throws. */
export function writeStoreTab(storage: Pick<Storage, 'setItem' | 'removeItem'>, tab: StoreTab): void {
  try {
    storage.setItem(KEY, tab);
  } catch {
    /* private mode: the room still changes, the memory just doesn't persist */
  }
}
