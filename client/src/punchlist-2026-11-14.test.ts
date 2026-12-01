/**
 * PUNCH LIST 2026-11-14 (Joe's live phone walk, verdict "overall app is trash").
 *
 * Six defects, each one proven here at the level it actually failed:
 *   1. a bought house never painted its room (PetStage suppressed the house for every species
 *      that cannot turn, then never painted the room separately either);
 *   2. Play threw a tennis emoji (🎾) instead of a drawn ball with a pet reaction;
 *   3. every hat on the shelf rendered the SAME category emoji (🎩);
 *   4. switching among owned pets was blocked by the Adult gate;
 *   5. the worn stack was invisible / capped at five chips with no aura slot;
 *   6. the turntable knob read as a browser refresh button on an invisible ring.
 *
 *   cd client && bun test src/punchlist-2026-11-14.test.ts
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { previewLoadout } from './lib/closet-loadout';

const read = (p: string) => readFileSync(join(import.meta.dir, p), 'utf8');

let win = new Window({ url: 'http://localhost/' });
const g = globalThis as any;
const KEYS = [
  'window',
  'document',
  'HTMLElement',
  'Element',
  'Node',
  'Event',
  'KeyboardEvent',
  'MouseEvent',
  'PointerEvent',
  'SVGElement',
  'MutationObserver',
  'CustomEvent',
  'matchMedia',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'performance'
];
const saved: Record<string, PropertyDescriptor | undefined> = {};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let render: any;
let h: any;
let PetStage: any;
let PetInteract: any;
let ShopItemArt: any;
let BallIcon: any;
const mountedRoots: HTMLElement[] = [];

afterEach(() => {
  for (const root of mountedRoots.splice(0)) {
    render(null, root);
    root.remove();
  }
});

/**
 * Re-install a FRESH happy-dom into the globals before every test. Other client suites each swap
 * `window`/`document` for their own Window, so a file that stubs once in `beforeAll` can end up
 * rendering into another file's detached document once the whole suite runs in one process.
 */
function installGlobals() {
  win = new Window({ url: 'http://localhost/' });
  if (!win.document.body) win.document.write('<html><body></body></html>');
  for (const k of KEYS) {
    if (!(k in saved)) saved[k] = Object.getOwnPropertyDescriptor(g, k);
    const v =
      k === 'window'
        ? win
        : k === 'document'
          ? win.document
          : k === 'matchMedia'
            ? () => ({ matches: false })
            : (win as any)[k] ?? g[k];
    try {
      Object.defineProperty(g, k, { value: v, configurable: true, writable: true });
    } catch {
      /* readonly global */
    }
  }
}

beforeAll(async () => {
  installGlobals();
  ({ render, h } = await import('preact'));
  ({ PetStage } = await import('./pet/PetStage'));
  ({ PetInteract } = await import('./screens/kid/PetInteract'));
  ({ ShopItemArt } = await import('./screens/kid/ShopItemArt'));
  ({ BallIcon } = await import('./screens/kid/BallIcon'));
});

beforeEach(() => {
  installGlobals();
});

afterAll(() => {
  for (const k of KEYS) {
    if (saved[k]) Object.defineProperty(g, k, saved[k]!);
    else delete g[k];
  }
});

const mount = (Comp: any, props: any) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  mountedRoots.push(root);
  render(h(Comp, props), root);
  return root;
};

/* ---------------------------------------------------------------- item 1 */

describe('item 1: a bought house paints its room', () => {
  test('a species WITHOUT a rear view still renders the spaceship room', () => {
    // capybara has no back view, so `turn` is false — this is the exact path Joe walked
    const root = mount(PetStage, { speciesSlug: 'capybara', stage: 'adult', houseSlug: 'spaceship', turnable: true, size: 232 });
    const html = root.innerHTML;
    expect(html).toContain('kc-house-spaceship');
    expect(html).not.toContain('kc-house-default');
  });

  test('every seeded house slug reaches its own art through the alias map', () => {
    const pairs: [string, string][] = [
      ['spaceship', 'kc-house-spaceship'],
      ['dome-house', 'kc-house-dome'],
      ['castle', 'kc-house-castle'],
      ['castle-night', 'kc-house-castle'],
      ['treehouse', 'kc-house-treehouse'],
      ['gamer-setup', 'kc-house-gamer']
    ];
    for (const [slug, klass] of pairs) {
      const root = mount(PetStage, { speciesSlug: 'capybara', stage: 'adult', houseSlug: slug, size: 200 });
      expect({ slug, has: root.innerHTML.includes(klass) }).toEqual({ slug, has: true });
    }
  });

  test('a turnable species keeps the room outside the cross-fading sides', () => {
    const root = mount(PetStage, { speciesSlug: 'wobbly-avatar', stage: 'adult', houseSlug: 'house_spaceship', turnable: true, size: 232 });
    const room = root.querySelector('.kc-ps__room');
    expect(room).toBeTruthy();
    expect(room!.innerHTML).toContain('kc-house-spaceship');
  });
});

/* ---------------------------------------------------------------- item 2 */

describe('item 2: Play is a drawn ball, not a tennis emoji', () => {
  const pet: any = {
    id: 'p1',
    name: 'Bolt',
    speciesSlug: 'capybara',
    speciesName: 'Capybara',
    stage: 'adult',
    mood: 'idle',
    isSkeleton: false,
    equipped: [],
    hunger: 80,
    houseSlug: null
  };

  test('the ball is drawn: an SVG ball with seams, never the tennis emoji', () => {
    const root = mount(BallIcon, { size: 26 });
    const svg = root.querySelector('svg')!;
    expect(svg).toBeTruthy();
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    // a ball, not a dot: two panel seams plus a specular highlight
    expect(root.innerHTML).toContain('<circle');
    expect(root.innerHTML.match(/<path/g)?.length).toBeGreaterThanOrEqual(2);
    expect(root.innerHTML).toContain('ellipse');
    expect(root.innerHTML).not.toContain('\u{1F3BE}');
  });

  test('PetInteract throws that drawn ball with a per-throw direction', () => {
    const src = read('screens/kid/PetInteract.tsx');
    expect(src).toContain("data-testid=\"pet-ball\"");
    expect(src).toContain('data-ball-kind="svg"');
    expect(src).toContain('<BallIcon');
    expect(src).toContain("const dir: 1 | -1 = n % 2 === 0 ? 1 : -1");
    expect(src).toContain("play(dir === 1 ? 'chase-r' : 'chase-l')");
    expect(src).not.toContain('\u{1F3BE}');
  });

  test('the Play button icon is the same drawn ball', () => {
    const home = read('screens/kid/HomeScreen.tsx');
    const playBtn = home.slice(home.indexOf('data-testid="play-btn"') - 260, home.indexOf('data-testid="play-btn"') + 320);
    expect(playBtn).toContain('<BallIcon');
    expect(playBtn).not.toContain('\u{1F3BE}');
  });

  test('the pet reacts: crouch → chase → catch classes exist and are reduced-motion safe', () => {
    const css = read('screens/kid/kid.css');
    for (const cls of ['.kc-pi--crouch', '.kc-pi--chase-r', '.kc-pi--chase-l', '.kc-pi--catch']) {
      expect(css).toContain(cls);
    }
    expect(css).toContain('@keyframes kc-pi-crouch');
    expect(css).toContain('@keyframes kc-pi-catch');
    // the reduced-motion block must switch all four off
    const rm = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(rm).toContain('.kc-pi--crouch');
    expect(rm).toContain('.kc-pi--catch');
  });
});

/* ---------------------------------------------------------------- item 3 */

describe('item 3: shop cards draw the real item', () => {
  test('two different hats produce different art, not the same emoji', () => {
    const a = mount(ShopItemArt, { svgKey: 'acc_disco_hat', slug: 'disco-hat-night', category: 'hat', slot: 'head', size: 64 });
    const b = mount(ShopItemArt, { svgKey: 'acc_cheese_hat', slug: 'cheese-hat-pepper', category: 'hat', slot: 'head', size: 64 });
    expect(a.querySelector('svg')).toBeTruthy();
    expect(b.querySelector('svg')).toBeTruthy();
    expect(a.querySelector('svg')!.getAttribute('data-art-key')).not.toBe(b.querySelector('svg')!.getAttribute('data-art-key'));
    expect(a.innerHTML).not.toBe(b.innerHTML);
    expect(a.innerHTML).not.toContain('\u{1F3A9}');
  });

  test('a house row draws the room art', () => {
    const root = mount(ShopItemArt, { svgKey: 'house_spaceship', slug: 'spaceship', category: 'house', slot: 'room', size: 64 });
    const svg = root.querySelector('svg')!;
    expect(svg.getAttribute('data-art-kind')).toBe('room');
    expect(svg.innerHTML).toContain('kc-house-spaceship');
  });

  test('an unknown art key returns null so the tile can fall back to the emoji', () => {
    const root = mount(ShopItemArt, { svgKey: 'acc_does_not_exist', slug: 'nope', category: 'hat', slot: 'head', size: 64 });
    expect(root.querySelector('svg')).toBeNull();
  });

  test('the shelf tile prefers art and keeps the emoji only as fallback', () => {
    const src = read('screens/kid/StoreAndGachaScreen.tsx');
    expect(src).toContain('ShopItemArt');
    expect(src).toContain('art ?? <span class="kc-prize__emoji">{prize.emoji}</span>');
  });
});

/* ---------------------------------------------------------------- items 4 + 5 */

describe('item 4: owned pets can be switched', () => {
  test('switchPet carries no Adult gate', () => {
    const src = read('screens/kid/ClosetAndPetsScreen.tsx');
    const fn = src.slice(src.indexOf('const switchPet'), src.indexOf('if (!activePet && !pets.length)'));
    expect(fn).not.toContain('multiUnlocked');
    expect(fn).toContain('api.activatePet');
  });

  test('no pet tile renders a Locked pill', () => {
    const src = read('screens/kid/ClosetAndPetsScreen.tsx');
    expect(src).not.toContain("'Locked'");
    expect(src).toContain('Tap to switch');
  });
});

describe('item 5: the worn stack is visible, slot by slot', () => {
  test('the chips cover hat, glasses, body, back, aura and feet', () => {
    const src = read('screens/kid/ClosetAndPetsScreen.tsx');
    const chips = src.slice(src.indexOf('kc-slot-chips'), src.indexOf('Category tabs'));
    for (const slot of ["'head'", "'face'", "'body'", "'back'", "'aura'", "'feet'"]) {
      expect(chips).toContain(slot);
    }
    expect(chips).not.toContain('.slice(0, 5)');
  });

  test('the preview keeps every other slot while swapping one', () => {
    const hat = {
      inventoryId: 'inv-hat', outfitId: 'cap', slug: 'cap', name: 'Cap',
      slot: 'head', svgKey: 'acc_cap', colorHex: null, rarity: 'white' as const
    };
    const result = previewLoadout([hat], {
      id: 'shades', slug: 'sunglasses', name: 'Sunglasses', slot: 'face', rarity: 'blue'
    }, { id: 'inv-shades', outfitId: 'shades', svgKey: 'acc_sunglasses' });
    expect(result).toContainEqual(hat);
    expect(result.map((item) => item.slot)).toEqual(['head', 'face']);
  });

  test('the equip route only replaces the SAME slot', () => {
    const src = readFileSync(join(import.meta.dir, '../../server/src/rewards.routes.ts'), 'utf8');
    const equip = src.slice(src.indexOf("route('POST', '/api/v1/store/equip'"), src.indexOf("route('POST', '/api/v1/store/redeem'"));
    expect(equip).toContain('AND slot = ?');
    expect(equip).toContain("if (outfit.category === 'house' && targetId)");
  });
});

/* ---------------------------------------------------------------- item 6 */

describe('item 6: the turntable reads as a spin control', () => {
  test('the knob is drawn arrows plus a Spin label, not the ↻ glyph', () => {
    const src = read('pet/Turntable.tsx');
    expect(src).toContain('kc-tt__knob-icon');
    expect(src).toContain('Spin');
    expect(src).not.toContain('>↻<');
    expect(src).toContain('kc-tt__ring-arrows');
  });

  test('the ring is visible and brand-coloured', () => {
    const css = read('screens/kid/kid.css');
    const orbit = css.slice(css.indexOf('.kc-tt__orbit'), css.indexOf('.kc-tt__ring-arrows'));
    expect(orbit).toContain('opacity: 0.42');
    expect(orbit).toContain('var(--kc-brand');
    expect(orbit).not.toContain('opacity: 0.16');
  });
});
