/**
 * home-me.ts — freshness resolution for the /me snapshot a screen renders.
 *
 * WHY THIS EXISTS (item 13, equip→render sync): App passes every screen a
 * `me` prop — a snapshot taken when App's own useMe() last refreshed. When the
 * Closet wears an item, only the Closet's useMe + the Dexie cache learn about
 * it; App's prop stays behind, and a screen that blindly trusted its prop kept
 * rendering the pet bare after navigation. The rule that fixes it: among the
 * candidates a screen holds (its own optimistic edit, the prop, its own fetch),
 * the one with the newest `syncedAt` wins — regardless of channel.
 *
 * Kept as a pure function so the precedence rule is unit-testable without
 * mounting HomeScreen (HomeScreen.tsx imports this exact function).
 */
import type { MePayload } from '../../lib/types';

/**
 * Return the freshest non-null candidate. Ties and stamp-less payloads
 * (hand-built fixtures) fall back to the legacy precedence: first non-null in
 * argument order (localMe → props.me → hook.me at the call site).
 */
export function newestMe(
  localMe: MePayload | null | undefined,
  propsMe: MePayload | null | undefined,
  hookMe: MePayload | null | undefined
): MePayload | null {
  const candidates = [localMe, propsMe, hookMe];
  let best: MePayload | null = null;
  for (const c of candidates) {
    if (!c) continue;
    if (!best || (c.syncedAt ?? 0) > (best.syncedAt ?? 0)) best = c;
  }
  return best;
}
