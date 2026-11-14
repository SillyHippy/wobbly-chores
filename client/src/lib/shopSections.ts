/* ==========================================================================
   shopSections.ts — which shelf a prize belongs on (item 3).

   The Shop is sections with headers, not one grid behind a chip row. The
   mapping lives here, apart from the screen, so it can be tested against the
   categories the server actually ships instead of being eyeballed in JSX.

   Rule: a section never invents an item and never hides a real one. Every prize
   the server returns lands in exactly one section, and a section with nothing on
   it says so instead of disappearing quietly.
   ========================================================================== */

export type ShopSection = 'eggs' | 'clothes' | 'houses' | 'food' | 'fun';

export interface ShopSectionSpec {
  key: ShopSection;
  label: string;
  blurb: string;
}

/**
 * Presentation order is deliberate: eggs first (that is where pets come from),
 * then what the pet wears, where it lives, what it eats, and the odds and ends.
 * `eggs` is not a purchasable shelf — it states the live draw counters.
 */
export const SHOP_SECTIONS: ShopSectionSpec[] = [
  { key: 'eggs', label: 'Pets & Eggs', blurb: 'Pets hatch out of eggs, and eggs come from the Card Machine.' },
  { key: 'clothes', label: 'Clothes & Hats', blurb: 'Hats, faces, outfits, capes and auras. Every item fits every creature.' },
  { key: 'houses', label: 'Houses', blurb: 'A room of your own. Buying one moves you in.' },
  { key: 'food', label: 'Food & Snacks', blurb: 'Treats for a hungry pet.' },
  { key: 'fun', label: 'Fun Stuff', blurb: 'Privileges and one-offs that are not something you wear.' }
];

/** The minimum a prize must say about itself to be filed correctly. */
export interface ShelfPrize {
  kind: string;
  category?: string | null;
  /** DB slug — used to route toy- slugs to Fun Stuff. */
  slug?: string | null;
}

/**
 * From the server's own `kind` (and, for cosmetics, the outfit's `category`).
 * Unknown shapes go to 'fun' rather than vanishing: a prize the server sent is
 * always shown somewhere.
 *
 * `pet` is the direct-purchase shelf (server/src/petStore.ts): every active species,
 * buyable outright. It belongs in 'Pets & Eggs' next to the egg counters — that is
 * where a kid looks for a creature, and Joe asked to buy pets "in the store".
 */
export function sectionOf(p: ShelfPrize): ShopSection {
  if (p.kind === 'pet') return 'eggs';
  if (p.kind === 'cosmetic') {
    if (p.category === 'house') return 'houses';
    if (p.category === 'consumable') return 'food';
    // Toys live in Fun Stuff, not on the clothes shelf — a toy slug is not something you wear.
    if (typeof p.slug === 'string' && p.slug.startsWith('toy-')) return 'fun';
    return 'clothes';
  }
  if (p.kind === 'pet_food') return 'food';
  return 'fun';
}

/** Honest count text — "1 item" / "3 items", or null when there is nothing to count. */
export function countText(n: number): string {
  return `${n} ${n === 1 ? 'item' : 'items'}`;
}

/** Section buckets for a server response, in presentation order, empty sections kept.
 *
 * `eggs` is deliberately absent: the screen renders that section itself (live draw
 * counters + the direct-purchase pet cards), and including it here would render the
 * counter block twice. Pet rows still belong to `eggs` via sectionOf — the screen reads
 * them with `prizes.filter((p) => sectionOf(p) === 'eggs')`.
 */
export function bucketPrizes<T extends ShelfPrize>(prizes: T[]): Array<{ spec: ShopSectionSpec; items: T[] }> {
  return SHOP_SECTIONS.filter((s) => s.key !== 'eggs').map((spec) => ({
    spec,
    items: prizes.filter((p) => sectionOf(p) === spec.key)
  }));
}
