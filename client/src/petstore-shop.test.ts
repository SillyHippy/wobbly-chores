/**
 * The client half of "buy every single type of pet in the store" (Joe, 2026-11-14).
 *
 * Three things are checked here and they are the ones that can silently rot:
 *   1. the section mapping — a `kind: 'pet'` prize is filed under "Pets & Eggs",
 *      never under Fun Stuff and never nowhere;
 *   2. the wire shape — normalizePrize keeps speciesId/slug/rarity/family/art keys,
 *      because the card cannot draw a creature it has never heard of;
 *   3. the card itself, mounted in happy-dom: it renders the real rig art, the
 *      rarity band, the price the server sent, and it asks before buying.
 *
 * Every species the schema seeds must also exist in the client roster, otherwise the
 * shelf would offer a creature that renders as the capybara fallback.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { normalizePrize } from './lib/api';
import { sectionOf, SHOP_SECTIONS } from './lib/shopSections';
import { SPECIES } from './pet/creatures';

/* -------------------------------------------------------- section mapping */

describe('shopSections — pets are "Pets & Eggs"', () => {
  test('a pet shelf row files under eggs, whatever else it carries', () => {
    expect(sectionOf({ kind: 'pet' })).toBe('eggs');
    expect(sectionOf({ kind: 'pet', category: 'pet' })).toBe('eggs');
    expect(sectionOf({ kind: 'pet', category: 'house' })).toBe('eggs'); // category never overrides kind
  });

  test('egg is a real, labelled section — the pet cards have somewhere to land', () => {
    const eggs = SHOP_SECTIONS.find((s) => s.key === 'eggs');
    expect(eggs?.label).toBe('Pets & Eggs');
    expect(SHOP_SECTIONS.map((s) => s.key)).toContain(sectionOf({ kind: 'pet' }));
  });

  test('the pet kind does not steal cosmetics, food or fun', () => {
    expect(sectionOf({ kind: 'cosmetic', category: 'hat' })).toBe('clothes');
    expect(sectionOf({ kind: 'pet_food' })).toBe('food');
    expect(sectionOf({ kind: 'privilege' })).toBe('fun');
  });
});

/* --------------------------------------------------------------- wire shape */

const SHELF_ROW = {
  id: 'pz_pet_sp_dragon',
  slug: 'dragon',
  name: 'Dragon',
  description: 'Epic · mythic · from the draw pool',
  section: 'digital',
  kind: 'pet',
  emoji: '🐾',
  priceSc: 500,
  effectivePriceSc: 475,
  minTier: null,
  stock: null,
  perUserLimit: null,
  locked: false,
  lockedReason: null,
  affordable: true,
  owned: false,
  category: 'pet',
  speciesId: 'sp_dragon',
  speciesSlug: 'dragon',
  rarity: 'gold',
  family: 'mythic',
  svgBodyKey: 'body_dragon',
  paletteKey: 'gold_scale',
  powerKey: 'flight',
  powerDescription: 'Fly over one chore a week.',
  ownedCount: 0
};

describe('normalizePrize — a pet row survives the trip from the server', () => {
  test('art and species keys are kept', () => {
    const p = normalizePrize(SHELF_ROW);
    expect(p.kind).toBe('pet');
    expect(p.section).toBe('digital');
    expect(p.speciesId).toBe('sp_dragon');
    expect(p.speciesSlug).toBe('dragon');
    expect(p.rarity).toBe('gold');
    expect(p.family).toBe('mythic');
    expect(p.svgBodyKey).toBe('body_dragon');
    expect(p.paletteKey).toBe('gold_scale');
    expect(p.priceSc).toBe(500);
    expect(p.effectivePriceSc).toBe(475);
    expect(p.ownedCount).toBe(0);
  });

  test('a non-pet prize gains no pet fields and keeps its own price', () => {
    const p = normalizePrize({ id: 'pz_hat', slug: 'cowboy-hat', name: 'Cowboy Hat', kind: 'cosmetic', priceSc: 80 });
    expect(p.speciesId).toBeUndefined();
    expect(p.rarity).toBeUndefined();
    expect(p.effectivePriceSc).toBe(80); // falls back to the list price
  });

  test('an unknown rarity never yields a NaN price', () => {
    const p = normalizePrize({ ...SHELF_ROW, rarity: undefined, effectivePriceSc: undefined });
    expect(p.priceSc).toBe(500);
    expect(p.effectivePriceSc).toBe(500);
  });
});

/* ---------------------------------------------------- every species draws */

describe('every species on the shelf has roster art', () => {
  const schema = readFileSync(join(import.meta.dir, '../../design/SCHEMA.sql'), 'utf8');
  const speciesBlock = schema.slice(schema.indexOf('INSERT INTO species'));
  const slugs = Array.from(
    speciesBlock.slice(0, speciesBlock.indexOf(';')).matchAll(/\('sp_[a-z0-9_]+',\s*'([a-z0-9-]+)'/g)
  ).map((m) => m[1]);

  test('the schema seeds 36 creatures and the client roster can draw every one', () => {
    expect(slugs.length).toBe(36);
    const missing = slugs.filter((slug) => !SPECIES[slug]);
    expect(missing).toEqual([]);
  });
});

/* ----------------------------------------------------- the card (happy-dom) */

const win = new Window({ url: 'http://localhost/' });
const g = globalThis as any;
const KEYS = ['window', 'document', 'HTMLElement', 'Element', 'Node', 'Event', 'SVGElement', 'MutationObserver', 'CustomEvent', 'matchMedia'];
const saved: Record<string, PropertyDescriptor | undefined> = {};
let render: any;
let h: any;
let PetShopCard: any;

beforeAll(async () => {
  for (const k of KEYS) {
    saved[k] = Object.getOwnPropertyDescriptor(g, k);
    const v = k === 'window' ? win : k === 'document' ? win.document : k === 'matchMedia' ? () => ({ matches: true }) : (win as any)[k];
    try {
      Object.defineProperty(g, k, { value: v, configurable: true, writable: true });
    } catch {
      /* readonly */
    }
  }
  ({ render, h } = await import('preact'));
  ({ PetShopCard } = await import('./screens/kid/PetShopCard'));
});

afterAll(() => {
  for (const k of KEYS) {
    if (saved[k]) Object.defineProperty(g, k, saved[k]!);
    else delete g[k];
  }
});

function mount(prize: any, balance = 5000, onPick: (p: any) => void = () => {}) {
  const root = document.createElement('div');
  document.body.appendChild(root);
  render(h(PetShopCard, { prize: normalizePrize(prize), balance, onPick }), root);
  return root;
}

describe('PetShopCard', () => {
  test('draws the real creature, its rarity and the price the server sent', () => {
    const root = mount(SHELF_ROW);
    const card = root.querySelector('[data-testid="shop-pet-dragon"]') as HTMLElement;
    expect(card).toBeTruthy();
    expect(card.getAttribute('data-rarity')).toBe('gold');
    expect(card.textContent).toContain('Dragon');
    expect(card.textContent).toContain('Epic');
    expect(card.textContent).toContain('475'); // the discounted price, not the list price
    expect(card.getAttribute('aria-label')).toContain('475'); // aria reads the price the kid pays
    // the rig art, not an emoji stand-in
    const svg = card.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(card.querySelector('.kc-pet-card__art')).toBeTruthy();
  });

  test('tapping asks the screen to open the confirm sheet (the card never buys by itself)', () => {
    const picked: any[] = [];
    const root = mount(SHELF_ROW, 5000, (p) => picked.push(p));
    (root.querySelector('[data-testid="shop-pet-dragon"]') as HTMLElement).click();
    expect(picked.length).toBe(1);
    expect(picked[0].speciesId).toBe('sp_dragon');
    expect(picked[0].kind).toBe('pet');
  });

  test('a pet the kid cannot afford is dimmed but still readable and still tappable', () => {
    const root = mount(SHELF_ROW, 10);
    const card = root.querySelector('[data-testid="shop-pet-dragon"]') as HTMLElement;
    expect(card.className).toContain('is-poor');
    expect(card.textContent).toContain('475'); // price is never hidden
  });

  test('owning one already is shown, and it does not block a second purchase', () => {
    const picked: any[] = [];
    const root = mount({ ...SHELF_ROW, ownedCount: 2 }, 5000, (p) => picked.push(p));
    const card = root.querySelector('[data-testid="shop-pet-dragon"]') as HTMLElement;
    expect(card.textContent).toContain('You have 2');
    card.click();
    expect(picked.length).toBe(1);
  });
});

/* --------------------------------------------------------- screen wiring */

describe('the Shop screen renders the pet shelf inside Pets & Eggs', () => {
  const src = readFileSync(join(import.meta.dir, 'screens/kid/StoreAndGachaScreen.tsx'), 'utf8');

  test('ShopTab imports and renders PetShopCard from the egg section', () => {
    expect(src).toContain("import { PetShopCard } from './PetShopCard'");
    expect(src).toContain('<PetShopCard');
    const eggs = src.slice(src.indexOf("section.key === 'eggs'"), src.indexOf("data-testid={`shop-section-${section.key}`}"));
    expect(eggs).toContain('shop-pet-grid');
    expect(eggs).toContain('PetShopCard');
  });

  test('a pet purchase goes to /store/buy-pet, not to the redemption shelf', () => {
    expect(src).toContain("if (prize.kind === 'pet')");
    expect(src).toContain('api.buyPet(');
    const petBranch = src.slice(src.indexOf("if (prize.kind === 'pet')"), src.indexOf('api.redeemPrize'));
    expect(petBranch).not.toContain('redeemPrize');
  });

  test('the confirm sheet says "Buy · N 🪙" with the charged price', () => {
    expect(src).toContain('Buy · {formatNumber(selected?.effectivePriceSc ?? selected?.priceSc ?? 0)} 🪙');
  });
});
