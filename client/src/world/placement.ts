/**
 * Placement math for the 6×6 room grid — pure functions, no DOM, no API.
 *
 * Mirrors server/src/rooms.ts (footprint / overlaps / placeFurniture guards) so
 * the client can pre-validate a tap before spending a round-trip, using the
 * SAME error vocabulary the server answers with (OUT_OF_BOUNDS, OVERLAP).
 * The server stays authoritative — this only gates obvious misses and powers
 * the unit tests.
 */
import type { FurnitureItem, WorldPlacement, WorldGrid } from '../lib/worldTypes';

export const DEFAULT_GRID: WorldGrid = { w: 6, h: 6 };

/** Why a placement cannot land where it was dropped. */
export type PlacementProblem = 'OUT_OF_BOUNDS' | 'OVERLAP';

export type PlacementCheck =
  | { ok: true }
  | { ok: false; code: PlacementProblem };

/** Server `footprint()`: flip swaps w/h for non-square items. */
export function footprint(item: Pick<FurnitureItem, 'w' | 'h'>, flipped: boolean): { w: number; h: number } {
  return flipped ? { w: item.h, h: item.w } : { w: item.w, h: item.h };
}

/** Server `overlaps()`: half-open rect intersection on grid cells. */
export function overlaps(
  a: { gx: number; gy: number; w: number; h: number },
  b: { gx: number; gy: number; w: number; h: number }
): boolean {
  return a.gx < b.gx + b.w && b.gx < a.gx + a.w && a.gy < b.gy + b.h && b.gy < a.gy + a.h;
}

/** Server bounds guard: top-left ≥ 0 and the whole footprint inside the grid. */
export function fitsGrid(
  gx: number,
  gy: number,
  size: { w: number; h: number },
  grid: WorldGrid = DEFAULT_GRID
): boolean {
  return gx >= 0 && gy >= 0 && gx + size.w <= grid.w && gy + size.h <= grid.h;
}

export interface ValidateArgs {
  gx: number;
  gy: number;
  item: Pick<FurnitureItem, 'w' | 'h'>;
  flipped: boolean;
  /** Placements already standing in the room (same itemSlug excluded — upsert semantics). */
  others: Pick<WorldPlacement, 'itemSlug' | 'gx' | 'gy' | 'flipped'>[];
  /** Catalog lookup for the other items' footprints. */
  catalog: Pick<FurnitureItem, 'slug' | 'w' | 'h'>[];
  grid?: WorldGrid;
}

/**
 * Full client-side mirror of the server's placement guards. One placement per
 * item per room is upsert (a re-place MOVES it), so `others` must already
 * exclude the placed item's own placement — exactly what the server does.
 */
export function validatePlacement(args: ValidateArgs): PlacementCheck {
  const grid = args.grid ?? DEFAULT_GRID;
  const size = footprint(args.item, args.flipped);
  if (!fitsGrid(args.gx, args.gy, size, grid)) return { ok: false, code: 'OUT_OF_BOUNDS' };
  const bySlug = new Map(args.catalog.map((c) => [c.slug, c]));
  for (const other of args.others) {
    const otherItem = bySlug.get(other.itemSlug);
    if (!otherItem) continue; // unknown art/size — let the server decide
    const otherSize = footprint(otherItem, other.flipped);
    if (overlaps({ gx: args.gx, gy: args.gy, ...size }, { gx: other.gx, gy: other.gy, ...otherSize })) {
      return { ok: false, code: 'OVERLAP' };
    }
  }
  return { ok: true };
}

/** First free top-left spot for an item (tray "tap to place" convenience). */
export function firstFreeSpot(
  item: Pick<FurnitureItem, 'w' | 'h'>,
  flipped: boolean,
  others: Pick<WorldPlacement, 'itemSlug' | 'gx' | 'gy' | 'flipped'>[],
  catalog: Pick<FurnitureItem, 'slug' | 'w' | 'h'>[],
  grid: WorldGrid = DEFAULT_GRID
): { gx: number; gy: number } | null {
  for (let gy = 0; gy < grid.h; gy++) {
    for (let gx = 0; gx < grid.w; gx++) {
      if (validatePlacement({ gx, gy, item, flipped, others, catalog, grid }).ok) {
        return { gx, gy };
      }
    }
  }
  return null;
}

/** Kid-facing line for a failed placement (matches the server's error copy). */
export function placementProblemCopy(code: PlacementProblem): string {
  switch (code) {
    case 'OUT_OF_BOUNDS':
      return 'That does not fit in the room.';
    case 'OVERLAP':
      return 'Something is already standing there.';
  }
}

/* ------------------------------------------------------------------------ *
 * Responsive cell metrics — ONE math shared by the grid tracks and every
 * item span, so a 6×6 room fits a 390px phone pane with no negative offsets
 * (fleet bug 2026-11-14: 1fr tracks inherited a 1052px pane min-content and
 * the room rendered 1048px wide at x=-329, furniture entirely off-screen).
 * ------------------------------------------------------------------------ */

/** Floor for a cell in px — keeps cells tappable on tiny panes / landscape. */
export const MIN_CELL_PX = 28;
/** Ceiling for a cell in px — the room never balloons on wide screens. */
export const MAX_CELL_PX = 170;

/** Interior width available to the n-column grid: (container − padding) − gaps. */
export function gridInnerPx(containerPx: number, cols: number, gapPx = 2, paddingPx = 8): number {
  return Math.max(0, containerPx - 2 * paddingPx - (cols - 1) * gapPx);
}

/**
 * Cell size for a container of `containerPx` px wide with `cols` columns:
 * (container − padding − gaps) / cols, clamped to [MIN_CELL_PX, MAX_CELL_PX].
 * Pure + integer so tests and the ResizeObserver agree exactly.
 */
export function roomCellPx(containerPx: number, cols: number, gapPx = 2, paddingPx = 8): number {
  const inner = gridInnerPx(containerPx, cols, gapPx, paddingPx);
  return Math.min(MAX_CELL_PX, Math.max(MIN_CELL_PX, Math.floor(inner / cols)));
}
