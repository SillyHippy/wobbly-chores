/**
 * WorldRoomBox — the Pocket-Love room box: a 6×6 themed room grid with the
 * kid's furniture standing in it.
 *
 * Rendering contract (immersive-world-design.md §2/§6, server world.routes.ts):
 *  - grid comes from the server payload (v1: 6×6);
 *  - each placement draws at its top-left cell spanning footprint(item, flipped);
 *  - tapping a piece fires its reaction (nap / eat / spin / none) — a short
 *    kid-friendly animation, then the box returns to rest;
 *  - a small ✕ on a piece stores it back to the tray (DELETE placement) —
 *    ownership never reverts, only the placement goes away.
 *
 * Stateless + offline-safe: the parent (Closet room pane) owns the world state
 * and the API calls; this component reports intent via callbacks.
 */
import { useRef, useState, useEffect } from 'preact/hooks';
import type {
  FurnitureItem,
  FurnitureReaction,
  WorldGrid,
  WorldPlacement,
  WorldRoom
} from '../lib/worldTypes';
import { footprint, roomCellPx } from './placement';
import { themeFor } from './themes';
import { ShopItemArt } from '../screens/kid/ShopItemArt';

export interface WorldRoomBoxProps {
  room: WorldRoom;
  placements: WorldPlacement[];
  /** Full catalog — footprints + reactions come from here, keyed by slug. */
  catalog: FurnitureItem[];
  grid?: WorldGrid;
  /** Store this piece back to the tray (fires DELETE). Omit to hide the ✕. */
  onStoreBack?: (placement: WorldPlacement) => void;
  /** Set while a store-back round-trip is in flight (✕ spins, taps ignored). */
  storingId?: string | null;
}

/** Emoji per artKey — the fallback when the outfit catalogue has no drawing. */
const EMOJI: Record<string, string> = {
  furn_bed: '🛏️',
  furn_bowl: '🥣',
  furn_rug: '🟣',
  furn_lamp: '💡',
  furn_plant: '🪴',
  furn_toy_chest: '🧸',
  furn_poster: '🖼️',
  furn_window: '🪟',
  furn_bookshelf: '📚',
  furn_ball: '⚽'
};

/** What a tap says, per FurnitureItem.reaction (worldTypes.ts). */
const REACTION: Record<FurnitureReaction, { emoji: string; label: string; anim: string }> = {
  nap: { emoji: '💤', label: 'naps', anim: 'kc-wr-nap' },
  eat: { emoji: '😋', label: 'snacks', anim: 'kc-wr-eat' },
  spin: { emoji: '✨', label: 'spins', anim: 'kc-wr-spin' },
  none: { emoji: '💗', label: 'likes it', anim: 'kc-wr-none' }
};

export function WorldRoomBox(props: WorldRoomBoxProps) {
  const { room, placements, catalog } = props;
  const grid = props.grid ?? { w: 6, h: 6 };
  const theme = themeFor(room);

  const bySlug = new Map(catalog.map((c) => [c.slug, c]));
  const storingId = props.storingId ?? null;

  const [reacting, setReacting] = useState<{ id: string; anim: string; emoji: string; key: number } | null>(null);
  const timer = useRef(0);

  const react = (placementId: string, reaction: FurnitureReaction) => {
    const r = REACTION[reaction] ?? REACTION.none;
    window.clearTimeout(timer.current);
    setReacting({ id: placementId, anim: r.anim, emoji: r.emoji, key: Date.now() });
    timer.current = window.setTimeout(() => setReacting(null), 1100);
  };

  /**
   * Responsive cell size — measured, not inherited. The box element fills its
   * pane (width:100%); a ResizeObserver feeds the live content width into
   * roomCellPx(), and BOTH the grid tracks and the item spans below derive
   * from that one number, so furniture can never land off the visible grid.
   * Until the first measurement lands we render the same math against the
   * full viewport width (happy-dom SSR-safe: no matchMedia, no layout thrash).
   */
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [boxW, setBoxW] = useState<number>(() =>
    typeof document !== 'undefined' ? document.documentElement.clientWidth || 390 : 390
  );
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[entries.length - 1]?.contentRect?.width;
      if (w && w > 0) setBoxW(Math.round(w));
    });
    ro.observe(el);
    setBoxW(Math.round(el.getBoundingClientRect().width) || boxW);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The ONE cell number everything shares (grid px tracks + item spans).
  // boxW-4: .kc-wr paints 2px borders that getBoundingClientRect includes but
  // the content box (what the grid lives in) does not.
  const cell = roomCellPx(boxW - 4, grid.w);
  // Grid box = tracks + gaps + padding, all from the same cell number — so
  // declared width, track sizing and item spans can never disagree.
  const gridW = grid.w * cell + (grid.w - 1) * 2 + 16;

  const cells = [];
  for (let y = 0; y < grid.h; y++) {
    for (let x = 0; x < grid.w; x++) {
      cells.push(
        <span
          key={`c-${x}-${y}`}
          class="kc-wr-cell"
          style={{
            gridColumn: `${x + 1} / span 1`,
            gridRow: `${y + 1} / span 1`,
            width: `${cell}px`,
            height: `${cell}px`
          }}
        />
      );
    }
  }

  return (
    <div
      class="kc-wr"
      ref={boxRef}
      style={{ width: '100%' }}
      data-testid="world-room-box"
      data-theme-slug={room.themeSlug}
    >
      <div
        class="kc-wr__wall"
        style={{ background: theme.wall, borderColor: theme.accent }}
        aria-hidden="true"
      >
        <span class="kc-wr__decal">{theme.wallDecal}</span>
        <span class="kc-wr__room-name" style={{ color: theme.accent }}>{room.name}</span>
      </div>
      <div
        class="kc-wr__grid"
        style={{
          background: theme.floor,
          width: `${gridW}px`,
          gridTemplateColumns: `repeat(${grid.w}, ${cell}px)`,
          gridTemplateRows: `repeat(${grid.h}, ${cell}px)`
        }}
        data-testid="world-room-grid"
      >
        {cells}
        {placements.map((p) => {
          const item = bySlug.get(p.itemSlug);
          const size = item ? footprint(item, p.flipped) : { w: 1, h: 1 };
          const isReacting = reacting?.id === p.id;
          const isStoring = storingId === p.id;
          return (
            <div
              key={p.id}
              class={`kc-wr__item${isReacting ? ` ${reacting.anim}` : ''}${isStoring ? ' is-storing' : ''}`}
              style={{
                gridColumn: `${p.gx + 1} / span ${size.w}`,
                gridRow: `${p.gy + 1} / span ${size.h}`,
                zIndex: 10 + p.gy
              }}
              data-testid={`placement-${p.itemSlug}`}
              data-storing={isStoring ? 'true' : 'false'}
            >
              <button
                type="button"
                class="kc-wr__item-btn"
                aria-label={`${item?.name ?? p.itemSlug} — tap for fun`}
                onClick={() => react(p.id, item?.reaction ?? 'none')}
              >
                {item ? (
                  <ShopItemArt slug={item.slug} svgKey={item.artKey} category="house" slot="room" size={56} />
                ) : (
                  <span aria-hidden="true">{EMOJI[p.itemSlug] ?? '📦'}</span>
                )}
              </button>
              {isReacting && (
                <span class="kc-wr__bubble" key={reacting.key} aria-hidden="true">
                  {reacting.emoji}
                </span>
              )}
              {props.onStoreBack && (
                <button
                  type="button"
                  class="kc-wr__store"
                  aria-label={`Store ${item?.name ?? p.itemSlug} back`}
                  data-testid={`store-back-${p.itemSlug}`}
                  disabled={isStoring}
                  onClick={() => props.onStoreBack?.(p)}
                >
                  ✕
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default WorldRoomBox;
