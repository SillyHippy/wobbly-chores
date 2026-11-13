import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const read = (f: string) => readFileSync(join(import.meta.dir, f), 'utf8');

describe('Shop / Closet / Card Machine naming (one name everywhere)', () => {
  const app = read('App.tsx');
  test('bottom nav: the tab that holds everything purchasable is Shop with a shopping-bag icon; Closet has a shirt icon', () => {
    expect(app).toContain("{ key: 'store', label: 'Shop', emoji: '🛍️' }");
    expect(app).toContain("{ key: 'closet', label: 'Closet', emoji: '👕' }");
    expect(app).not.toContain('🎒');
    expect(app).not.toContain("label: 'Store'");
  });
  test('#/shop and #/store both open the Shop', () => {
    expect(app).toContain("shop: 'store'");
    expect(app).toContain("store: 'store'");
  });
  const screen = read('screens/kid/StoreAndGachaScreen.tsx');
  test('Shop header, Card Machine tab, no wheel/spin vocabulary', () => {
    expect(screen).toContain('<h1>Shop</h1>');
    expect(screen).toContain("label: 'Card Machine'");
    expect(screen).toContain('DRAW ·');
    expect(screen).not.toMatch(/SPIN|kc-gacha__wheel|'spinning'|Spin & Win/i);
    expect(read('screens/kid/DailyDrawCard.tsx')).not.toMatch(/spin/i);
  });
  test('css has a card deck, no wheel, and a reduced-motion variant', () => {
    const css = read('screens/kid/kid.css');
    expect(css).toContain('.kc-gacha__deck');
    expect(css).not.toContain('kc-gacha__wheel');
    expect(css).toMatch(/prefers-reduced-motion[\s\S]*kc-gacha__deck\.is-dealing/);
  });
  test('Closet screen sends buyers to the Shop (no "store" wording left in kid copy)', () => {
    const closet = read('screens/kid/ClosetAndPetsScreen.tsx');
    expect(closet).toContain('Open Shop');
    expect(closet).not.toMatch(/in the store|check the store|Open store/);
  });
});
