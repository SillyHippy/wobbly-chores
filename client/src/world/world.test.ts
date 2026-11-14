/**
 * World client lane tests — placement maths + WorldRoomBox render smoke.
 *
 * Pure-function tests mirror server/src/rooms.ts validation (OUT_OF_BOUNDS,
 * OVERLAP); the render smoke follows the happy-dom harness style of
 * punchlist-2026-11-14.test.ts (fresh Window per test, preact render).
 * WorldRoomBox is stateless: the parent owns world state, so the fixture just
 * passes a slice of a WorldResponse.
 */
import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { footprint, overlaps, validatePlacement, firstFreeSpot, placementProblemCopy, DEFAULT_GRID, roomCellPx, gridInnerPx, MIN_CELL_PX, MAX_CELL_PX } from './placement';
import { themeFor, ROOM_THEMES } from './themes';
import { WorldRoomBox } from './WorldRoomBox';
import type { FurnitureItem, WorldPlacement, WorldRoom } from '../lib/worldTypes';

const GRID = { w: 6, h: 6 };

function item(slug: string, w: number, h: number, reaction: FurnitureItem['reaction'] = 'none'): FurnitureItem {
  return { slug, name: slug, w, h, reaction } as unknown as FurnitureItem;
}

function room(themeSlug = 'house_default'): WorldRoom {
  return { id: 'r1', themeSlug, name: 'My Room' } as unknown as WorldRoom;
}

const CATALOG = [item('furn_bed', 2, 1, 'nap'), item('furn_bowl', 1, 1, 'eat'), item('furn_rug', 2, 2, 'spin')];

function place(id: string, slug: string, gx: number, gy: number, flipped = false): WorldPlacement {
  return { id, itemSlug: slug, gx, gy, flipped } as unknown as WorldPlacement;
}

describe('footprint', () => {
  test('flip swaps w/h only for non-square items', () => {
    expect(footprint(item('a', 2, 1)).w).toBe(2);
    expect(footprint(item('a', 2, 1)).h).toBe(1);
    expect(footprint(item('a', 2, 1), true).w).toBe(1);
    expect(footprint(item('a', 2, 1), true).h).toBe(2);
    // square items never change
    expect(footprint(item('b', 2, 2), true)).toEqual({ w: 2, h: 2 });
  });
});

describe('overlaps', () => {
  test('half-open rect intersection', () => {
    const a = { gx: 0, gy: 0, w: 2, h: 1 };
    const b = { gx: 2, gy: 0, w: 2, h: 1 };
    expect(overlaps(a, b)).toBe(false); // touching edges are fine
    expect(overlaps(a, { gx: 1, gy: 0, w: 2, h: 1 })).toBe(true);
    expect(overlaps(a, { gx: 0, gy: 1, w: 2, h: 2 })).toBe(false); // below
  });
});

describe('validatePlacement', () => {
  test('rejects out of bounds', () => {
    const check = validatePlacement({ gx: 5, gy: 0, item: item('bed', 2, 1), flipped: false, others: [], catalog: CATALOG, grid: GRID });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.code).toBe('OUT_OF_BOUNDS');
  });

  test('rejects overlap', () => {
    const check = validatePlacement({
      gx: 0, gy: 0, item: item('furn_bowl', 1, 1, 'eat'), flipped: false,
      others: [place('p1', 'furn_bed', 0, 0)], catalog: CATALOG, grid: GRID
    });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.code).toBe('OVERLAP');
  });

  test('accepts a legal spot', () => {
    const check = validatePlacement({
      gx: 5, gy: 5, item: item('furn_bowl', 1, 1, 'eat'), flipped: false,
      others: [place('p1', 'furn_bed', 0, 0)], catalog: CATALOG, grid: GRID
    });
    expect(check.ok).toBe(true);
  });

  test('flipped wide item fits against the right wall', () => {
    const check = validatePlacement({
      gx: 5, gy: 2, item: item('furn_bed', 2, 1), flipped: true,
      others: [], catalog: CATALOG, grid: GRID
    });
    expect(check.ok).toBe(true); // 1×2 vertical fits at x=5
  });
});

describe('firstFreeSpot', () => {
  test('skips occupied cells and wraps rows', () => {
    const spot = firstFreeSpot(item('furn_bowl', 1, 1), false, [place('p1', 'furn_bed', 0, 0), place('p2', 'furn_bowl', 1, 0)], CATALOG, GRID);
    expect(spot).not.toBeNull();
    expect(spot!.gx).toBe(2);
    expect(spot!.gy).toBe(0);
  });

  test('null when the grid is full', () => {
    const full: WorldPlacement[] = [];
    for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) full.push(place(`p${x}-${y}`, 'furn_bowl', x, y));
    expect(firstFreeSpot(item('furn_bowl', 1, 1), false, full, CATALOG, DEFAULT_GRID)).toBeNull();
  });

  test('finds the tall gap for a flipped bed', () => {
    // rows 0-2: beds at 0,2 + a 1×1 bowl at 4 → only column 5 free. An unflipped
    // 2×1 bed has no adjacent pair there; a flipped 1×2 fits at (5,0).
    const others = [
      place('a', 'furn_bed', 0, 0), place('b', 'furn_bed', 2, 0), place('c', 'furn_bowl', 4, 0),
      place('d', 'furn_bed', 0, 1), place('e', 'furn_bed', 2, 1), place('f', 'furn_bowl', 4, 1),
      place('g', 'furn_bed', 0, 2), place('h', 'furn_bed', 2, 2), place('i', 'furn_bowl', 4, 2)
    ];
    const spot = firstFreeSpot(item('furn_bed', 2, 1), true, others, CATALOG, GRID);
    expect(spot).toEqual({ gx: 5, gy: 0 });
  });
});

describe('roomCellPx / gridInnerPx (responsive room scaling)', () => {
  test('390px phone pane: cells ~55-60px, whole 6×6 grid fits inside', () => {
    // 366 usable = 390 − 2×12 gutter; grid = 6×56 + 5×2 gaps + 2×8 padding = 362
    const cell = roomCellPx(366, 6);
    expect(cell).toBe(56);
    const gridW = 6 * cell + 5 * 2 + 2 * 8;
    expect(gridW).toBeLessThanOrEqual(366);
    expect(gridW).toBeGreaterThan(320); // ~93% of the pane — a real room, not a stamp
  });

  test('clamps: never below MIN_CELL_PX, never above MAX_CELL_PX', () => {
    expect(roomCellPx(0, 6)).toBe(MIN_CELL_PX);
    expect(roomCellPx(10, 6)).toBe(MIN_CELL_PX);
    expect(roomCellPx(4000, 6)).toBe(MAX_CELL_PX);
    expect(roomCellPx(99999, 2)).toBe(MAX_CELL_PX);
  });

  test('integer cells across viewports (grid and items share one number)', () => {
    expect(roomCellPx(720, 6)).toBe(115); // ⌊(720−16−10)/6⌋
    for (const w of [320, 390, 430, 768, 1024, 1440]) {
      const c = roomCellPx(w, 6);
      expect(Number.isInteger(c)).toBe(true);
      expect(c).toBeGreaterThanOrEqual(MIN_CELL_PX);
      expect(c).toBeLessThanOrEqual(MAX_CELL_PX);
    }
  });

  test('gridInnerPx subtracts padding and gaps, floors at 0', () => {
    expect(gridInnerPx(366, 6)).toBe(340); // 366 − 16 − 10
    expect(gridInnerPx(0, 6)).toBe(0);
    expect(gridInnerPx(20, 6)).toBe(0);
  });
});

describe('placementProblemCopy', () => {
  test('kid-facing copy for both problems', () => {
    expect(placementProblemCopy('OUT_OF_BOUNDS')).toContain('not fit');
    expect(placementProblemCopy('OVERLAP')).toContain('already');
  });
});

describe('themeFor', () => {
  test('known theme + neutral fallback for unknown slugs', () => {
    expect(themeFor({ themeSlug: 'house_treehouse' }).accent).toBe(ROOM_THEMES.house_treehouse.accent);
    expect(themeFor({ themeSlug: 'house_mystery' }).floor).toBe('#F3EDE4'); // FALLBACK_THEME
  });
});

/* ----------------------------------------------------------- render smoke */

const KEYS = ['window', 'document', 'HTMLElement', 'Element', 'Node', 'Event', 'SVGElement', 'matchMedia', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'];
const saved: Record<string, PropertyDescriptor | undefined> = {};
const g = globalThis as any;
let win = new Window({ url: 'http://localhost/' });

function installGlobals() {
  win = new Window({ url: 'http://localhost/' });
  if (!win.document.body) win.document.write('<html><body></body></html>');
  for (const k of KEYS) {
    if (!(k in saved)) saved[k] = Object.getOwnPropertyDescriptor(g, k);
    const v = k === 'window' ? win : k === 'document' ? win.document : k === 'matchMedia' ? () => ({ matches: false }) : (win as any)[k] ?? g[k];
    try {
      Object.defineProperty(g, k, { value: v, configurable: true, writable: true });
    } catch {
      /* readonly global */
    }
  }
}

let render: any;
let h: any;

beforeEach(() => {
  installGlobals();
});

afterAll(() => {
  for (const k of KEYS) {
    if (saved[k]) Object.defineProperty(g, k, saved[k]!);
    else delete g[k];
  }
});

describe('WorldRoomBox render', () => {
  test('renders room name, placements and the store-back affordance', async () => {
    ({ render, h } = await import('preact'));
    const root = win.document.createElement('div');
    win.document.body.appendChild(root);
    const r = room('house_treehouse');
    const placements = [place('p1', 'furn_bed', 0, 0), place('p2', 'furn_bowl', 3, 3)];
    render(h(WorldRoomBox, { room: r, placements, catalog: CATALOG, grid: GRID, onStoreBack: () => {} }), root);

    const box = root.querySelector('[data-testid="world-room-box"]');
    expect(box).not.toBeNull();
    expect(box!.getAttribute('data-theme-slug')).toBe('house_treehouse');
    expect(root.textContent).toContain('My Room');
    const placed = root.querySelectorAll('[data-testid^="placement-"]');
    expect(placed.length).toBe(2);
    const bed = root.querySelector('[data-testid="placement-furn_bed"]') as any;
    expect(bed.getAttribute('style')).toContain('grid-column: 1 / span 2');
    expect(root.querySelector('[data-testid="store-back-furn_bed"]')).not.toBeNull();
    root.remove();
  });

  test('placed furniture renders its tray emoji, not a house SVG fallback', async () => {
    ({ render, h } = await import('preact'));
    const root = win.document.createElement('div');
    win.document.body.appendChild(root);
    render(h(WorldRoomBox, { room: room(), placements: [place('p1', 'furn_ball', 0, 0)], catalog: CATALOG, grid: GRID }), root);
    expect(root.querySelector('svg')).toBeNull(); // no furn_* art → never the house_default fallback
    const btn = root.querySelector('[data-testid="placement-furn_ball"] .kc-wr__item-btn') as any;
    expect(btn?.textContent).toContain('⚽');
    expect(btn?.querySelector('.kc-wr__item-emoji')).not.toBeNull();
    root.remove();
  });

  test('no onStoreBack prop → no ✕ buttons', async () => {
    ({ render, h } = await import('preact'));
    const root = win.document.createElement('div');
    win.document.body.appendChild(root);
    render(h(WorldRoomBox, { room: room(), placements: [place('p1', 'furn_bed', 0, 0)], catalog: CATALOG, grid: GRID }), root);
    expect(root.querySelector('[data-testid^="store-back-"]')).toBeNull();
    root.remove();
  });
});
