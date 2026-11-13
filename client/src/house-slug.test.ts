/**
 * Item 12(b) — the art key.
 *
 * `pets.house_outfit_id` stores `outfits.id`, and the house slug comes from `outfits.slug`, which is a
 * *store* slug (`spaceship`, `dome-house`, `gamer-setup`) — not the art key (`house_spaceship`, …).
 * `getHouse()` used to return the Cozy Room for every one of those, so a correctly bought and
 * correctly equipped house still rendered the default room. These tests pin every sellable house to
 * a real, distinct piece of art, and pin the fallback so an unknown slug can never render `undefined`.
 */
import { describe, expect, test } from 'bun:test';
import { HOUSE_SLUG_ALIAS, HOUSES, getHouse } from './pet/outfits';

/** Every house slug the server can put on a pet (seed.ts + marketplace.ts + SCHEMA.sql). */
const DB_HOUSE_SLUGS = ['castle', 'spaceship', 'treehouse', 'gamer-setup', 'dome-house', 'castle-night'];

describe('house slug -> art key', () => {
  test('every house the server sells resolves to its own art, not the default room', () => {
    for (const slug of DB_HOUSE_SLUGS) {
      const art = getHouse(slug);
      expect(art).toBeTruthy();
      expect(art.slug).not.toBe('house_default');
    }
  });

  test('the alias map is exhaustive for the six DB slugs', () => {
    for (const slug of DB_HOUSE_SLUGS) expect(HOUSE_SLUG_ALIAS[slug]).toBeTruthy();
  });

  test('distinct slugs get distinct art (castle-night deliberately reuses the castle)', () => {
    const keys = DB_HOUSE_SLUGS.map((s) => getHouse(s).slug);
    expect(new Set(keys).size).toBe(5);
    expect(getHouse('castle-night').slug).toBe(getHouse('castle').slug);
    expect(getHouse('gamer-setup').slug).not.toBe(getHouse('spaceship').slug);
  });

  test('an art key still works directly (closet/legacy rows)', () => {
    expect(getHouse('house_spaceship').slug).toBe('house_spaceship');
    expect(getHouse('house_dome').slug).toBe('house_dome');
  });

  test('no house: the Cozy Room, never undefined', () => {
    expect(getHouse(null).slug).toBe('house_default');
    expect(getHouse(undefined).slug).toBe('house_default');
    expect(getHouse('').slug).toBe('house_default');
    expect(getHouse('not-a-house').slug).toBe('house_default');
    expect(HOUSES.house_default).toBeTruthy();
  });
});
