/**
 * Item 13 — the pet on Home wears what the Closet put on it.
 *
 * Two facts are asserted here, and they are different:
 *
 *   1. The compose path is honest: a pet payload carrying `equipped`
 *      (hat + face, the exact shape GET /me returns — slug + svgKey per the
 *      server contract) paints both kc-outfit markers. This pins the render
 *      side so the sync bug can never be "fixed" by breaking compose.
 *   2. The stale-prop race is closed: HomeScreen picks the candidate with the
 *      newest `syncedAt`, so a fresh /me payload (Dexie cache or refetch)
 *      replaces an older props.me snapshot instead of being shadowed by it.
 *      This is the regression: it fails on the old `localMe ?? props.me ??
 *      hook.me` chain the moment props.me is stale (syncedAt 1) and the hook
 *      is fresh (syncedAt 2).
 */
import { describe, expect, test } from 'bun:test';
import { composePet } from './pet/compose';
import { newestMe } from './screens/kid/home-me';

const equipped = [
  {
    inventoryId: 'inv-hat',
    outfitId: 'acc_cap',
    slug: 'acc_cap',
    name: 'Backwards Cap',
    slot: 'hat',
    svgKey: 'acc_cap',
    colorHex: null,
    rarity: 'white'
  },
  {
    inventoryId: 'inv-blush',
    outfitId: 'acc_blush',
    slug: 'acc_blush',
    name: 'Blush',
    slot: 'face',
    svgKey: 'acc_blush',
    colorHex: null,
    rarity: 'white'
  }
];

describe('equipped outfits land on the composed pet', () => {
  test('a hat and a face item both paint their kc-outfit markers', () => {
    const svg = composePet({
      speciesSlug: 'wobbly-avatar',
      uid: 'kid',
      equipped: equipped as any,
      showHouse: false
    }).svg;
    expect(svg).toContain('kc-outfit-hat');
    expect(svg).toContain('kc-outfit-face');
    expect(svg).toContain('data-item="acc_cap"');
    expect(svg).toContain('data-item="acc_blush"');
  });

  test('svgKey fallbacks still resolve (server row, not a client guess)', () => {
    // The server sends svgKey='acc_sunglasses' for slug 'sunglasses' — the
    // getOutfit chain (OUTFITS_BY_SLUG → acc_ → fx_) must take the svgKey.
    const svg = composePet({
      speciesSlug: 'wobbly-avatar',
      uid: 'kid',
      equipped: [
        {
          inventoryId: 'inv-shades',
          outfitId: 'sunglasses',
          slug: 'sunglasses',
          name: 'Sunglasses',
          slot: 'eyewear',
          svgKey: 'acc_sunglasses',
          colorHex: null,
          rarity: 'blue'
        }
      ] as any,
      showHouse: false
    }).svg;
    expect(svg).toContain('kc-outfit-eyewear');
    expect(svg).toContain('data-item="acc_sunglasses"');
  });
});

describe('home picks the freshest /me snapshot', () => {
  const base = () => ({
    user: { id: 'u1', username: 'joe', displayName: 'Joe', role: 'member', avatarKey: null, accentColor: '#6C5CE7', mustChangePin: false, multiPetUnlocked: false, chatOptIn: true },
    balances: {
      cpEarned: 0, cpHeld: 0, cpProjected: 0, epEarned: 0, scBalance: 0, cpMonth: 0,
      tier: 'bronze', tierLabel: 'Bronze', nextTier: null, cpToNextTier: 0,
      allowsRealStore: false, allowsDailyCashout: false, storeDiscountPct: 0,
      drawTickets: 0, freeDrawsLeftToday: 1, purchasedDrawsLeftToday: 0, pityCount: 0
    },
    activePet: { id: 'p1', equipped: [] },
    pets: [],
    avatarEquipped: [],
    hasWobblyAvatar: false,
    streak: { currentLen: 0, longestLen: 0, checkedInToday: false, freezeTokens: 0 },
    unreadNotifications: 0,
    parade: [],
    localDay: '2026-11-14',
    monthKey: '2026-11',
    pendingReviewCount: 0,
    aiEnabled: true
  });

  test('a fresh payload replaces a stale one regardless of channel', () => {
    const stale = { ...base(), syncedAt: 1000, activePet: { id: 'p1', equipped: [] } } as any;
    const fresh = { ...base(), syncedAt: 2000, activePet: { id: 'p1', equipped } } as any;
    // props.me arrived first and is stale; hook.me fetched after the wear.
    expect(newestMe(stale, null, fresh)).toBe(fresh);
    // and the reverse order — channel never matters, only the stamp.
    expect(newestMe(fresh, null, stale)).toBe(fresh);
  });

  test('payloads without a stamp keep the old precedence (local > props > hook)', () => {
    const a = base() as any;
    const b = base() as any;
    // No syncedAt anywhere: first non-null candidate in call order wins.
    expect(newestMe(a, b, null)).toBe(a);
    expect(newestMe(null, b, a)).toBe(b);
  });

  test('null candidates are skipped, all-null stays null', () => {
    const a = base() as any;
    expect(newestMe(null, a, null)).toBe(a);
    expect(newestMe(null, null, null)).toBeNull();
  });
});
