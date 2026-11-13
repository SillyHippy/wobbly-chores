/**
 * Item 3 on the client: the Shop is sections with headers, not one grid behind chips.
 *
 * The shelf mapping used to live inside StoreAndGachaScreen.tsx, where it was impossible to
 * test and where a stray copy could drift. It lives in lib/shopSections.ts now, and these
 * tests check it against the kinds and outfit categories the server actually seeds — so a
 * prize the server ships can never fall off the shop.
 */
import { describe, expect, test } from 'bun:test';
import {
  bucketPrizes,
  countText,
  sectionOf,
  SHOP_SECTIONS,
  type ShelfPrize,
  type ShopSection
} from './lib/shopSections';

/** Server kinds (server/src/seed.ts) and outfit categories (server/src/outfits seed). */
const SERVER_KINDS = ['cosmetic', 'privilege', 'subscription', 'physical', 'cash', 'pet_food', 'title'];
const OUTFIT_CATEGORIES = ['hat', 'face', 'back', 'outfit', 'aura', 'house', 'consumable', 'skin'];

function prize(kind: string, category?: string | null): ShelfPrize {
  return { kind, category };
}

describe('shopSections — the shelf list', () => {
  test('five headed sections in presentation order, eggs first', () => {
    expect(SHOP_SECTIONS.map((s) => s.key)).toEqual(['eggs', 'clothes', 'houses', 'food', 'fun']);
    expect(SHOP_SECTIONS[0].label).toBe('Pets & Eggs');
  });

  test('every section has a label and a blurb a kid can read', () => {
    for (const s of SHOP_SECTIONS) {
      expect(s.label.length).toBeGreaterThan(2);
      expect(s.blurb.length).toBeGreaterThan(10);
      expect(s.blurb.endsWith('.')).toBe(true);
    }
  });

  test('section keys are unique (no section renders twice)', () => {
    const keys = SHOP_SECTIONS.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('shopSections — where a prize goes', () => {
  test('cosmetics are filed by what they are', () => {
    expect(sectionOf(prize('cosmetic', 'hat'))).toBe('clothes');
    expect(sectionOf(prize('cosmetic', 'face'))).toBe('clothes');
    expect(sectionOf(prize('cosmetic', 'back'))).toBe('clothes');
    expect(sectionOf(prize('cosmetic', 'outfit'))).toBe('clothes');
    expect(sectionOf(prize('cosmetic', 'aura'))).toBe('clothes');
    expect(sectionOf(prize('cosmetic', 'skin'))).toBe('clothes');
    expect(sectionOf(prize('cosmetic', 'house'))).toBe('houses');
    expect(sectionOf(prize('cosmetic', 'consumable'))).toBe('food');
  });

  test('a cosmetic with no category is still clothes, never fun', () => {
    expect(sectionOf(prize('cosmetic'))).toBe('clothes');
    expect(sectionOf(prize('cosmetic', null))).toBe('clothes');
  });

  test('pet food is food', () => {
    expect(sectionOf(prize('pet_food'))).toBe('food');
  });

  test('privileges, titles, subscriptions, physical and cash are Fun Stuff', () => {
    for (const kind of ['privilege', 'title', 'subscription', 'physical', 'cash']) {
      expect(sectionOf(prize(kind))).toBe('fun');
    }
  });

  test('an unknown kind still lands somewhere instead of vanishing', () => {
    expect(sectionOf(prize('mystery_thing'))).toBe('fun');
    expect(sectionOf(prize(''))).toBe('fun');
  });

  test('every server kind maps to a real section', () => {
    const valid: ShopSection[] = SHOP_SECTIONS.map((s) => s.key);
    for (const kind of SERVER_KINDS) {
      const cats = kind === 'cosmetic' ? [undefined, ...OUTFIT_CATEGORIES] : [undefined];
      for (const category of cats) {
        expect(valid).toContain(sectionOf(prize(kind, category)));
      }
    }
  });
});

describe('shopSections — counts are honest', () => {
  test('singular and plural, and zero still reads as a count', () => {
    expect(countText(1)).toBe('1 item');
    expect(countText(0)).toBe('0 items');
    expect(countText(3)).toBe('3 items');
    expect(countText(2)).toBe('2 items');
  });
});

describe('shopSections — bucketing', () => {
  test('keeps the four purchasable shelves and leaves eggs to the counter', () => {
    const buckets = bucketPrizes([]);
    expect(buckets.map((b) => b.spec.key)).toEqual(['clothes', 'houses', 'food', 'fun']);
  });

  test('empty sections are kept so the screen can say "Nothing here yet."', () => {
    const buckets = bucketPrizes([prize('pet_food')]);
    for (const b of buckets) expect(Array.isArray(b.items)).toBe(true);
    expect(buckets.find((b) => b.spec.key === 'food')!.items).toHaveLength(1);
    expect(buckets.find((b) => b.spec.key === 'houses')!.items).toHaveLength(0);
  });

  test('nothing is dropped and nothing is counted twice', () => {
    const prizes: Array<ShelfPrize & { id: string }> = [
      { id: 'a', kind: 'cosmetic', category: 'hat' },
      { id: 'b', kind: 'cosmetic', category: 'house' },
      { id: 'c', kind: 'pet_food' },
      { id: 'd', kind: 'privilege' },
      { id: 'e', kind: 'cosmetic', category: 'consumable' },
      { id: 'f', kind: 'cosmetic' }
    ];
    const buckets = bucketPrizes(prizes);
    const seen = buckets.flatMap((b) => b.items.map((p) => p.id));
    expect(seen.sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(new Set(seen).size).toBe(prizes.length);
  });

  test('a real-ish shop splits into the shelves a kid expects', () => {
    const prizes = [
      { id: 'hat', kind: 'cosmetic', category: 'hat' },
      { id: 'house', kind: 'cosmetic', category: 'house' },
      { id: 'kibble', kind: 'pet_food' },
      { id: 'gaming', kind: 'privilege' }
    ];
    const buckets = bucketPrizes(prizes);
    expect(buckets.map((b) => [b.spec.key, b.items.map((i) => i.id)])).toEqual([
      ['clothes', ['hat']],
      ['houses', ['house']],
      ['food', ['kibble']],
      ['fun', ['gaming']]
    ]);
  });
});
