/**
 * World Room pane — the Closet's 🏠 target.
 *
 * Owns the world state lifecycle (fetch on open / target change, refresh after
 * every successful write), the room switcher, the WorldRoomBox and the
 * furniture tray. Kept as a separate component so ClosetAndPetsScreen stays a
 * wiring shell: this file is the only place that talks to lib/world.ts.
 *
 * Server contract (server/src/world.routes.ts + rooms.ts):
 *  - GET /world → rooms, placementsByRoom, catalog, ownedFurniture, spendableCp, grid;
 *  - POST /world/rooms {themeSlug} — one room per theme, starters are free;
 *  - POST /world/furniture/buy {itemSlug} — buy into ownership (CP);
 *  - POST /world/rooms/:id/placements {itemSlug,gx,gy,flipped} — upsert;
 *  - DELETE /world/placements/:id — store back (ownership stays).
 */
import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  errorMessage,
  isOffline
} from '../lib/api';
import { kidCopy, formatNumber } from '../lib/format';
import { playSound, primeAudio } from '../lib/sound';
import {
  buyFurniture,
  buyRoom,
  fetchWorld,
  placeFurniture,
  storePlacement
} from '../lib/world';
import type {
  FurnitureItem,
  WorldPlacement,
  WorldResponse,
  WorldRoom
} from '../lib/worldTypes';
import { firstFreeSpot, placementProblemCopy, validatePlacement } from './placement';
import { themeFor } from './themes';
import { WorldRoomBox } from './WorldRoomBox';

const OFFLINE_COPY = 'Your room needs the internet. Try again in a bit.';

/** The catalog rows not yet owned, server order preserved. */
function unowned(catalog: FurnitureItem[], owned: Set<string>): FurnitureItem[] {
  return catalog.filter((c) => !owned.has(c.slug));
}

export interface WorldRoomPaneProps {
  /** Live CP balance from /me — the tray disables buys above it. */
  spendableCp: number;
  onOpenStore?: () => void;
}

export function WorldRoomPane(props: WorldRoomPaneProps) {
  const [world, setWorld] = useState<WorldResponse | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [storingId, setStoringId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setNote(null);
    (async () => {
      try {
        const w = await fetchWorld();
        if (cancelled) return;
        setWorld(w);
        setRoomId((prev) => (prev && w.rooms.some((r) => r.id === prev) ? prev : w.rooms[0]?.id ?? null));
      } catch (err) {
        if (cancelled) return;
        setNote(isOffline(err) ? OFFLINE_COPY : kidCopy(errorMessage(err), 'Your room is resting — try again soon.'));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const room: WorldRoom | null = useMemo(
    () => world?.rooms.find((r) => r.id === roomId) ?? world?.rooms[0] ?? null,
    [world, roomId]
  );

  const placements: WorldPlacement[] = useMemo(
    () => (world && room ? world.placementsByRoom[room.id] ?? [] : []),
    [world, room]
  );

  const ownedSet = useMemo(() => new Set(world?.ownedFurniture ?? []), [world]);
  const bySlug = useMemo(() => new Map((world?.furnitureCatalog ?? []).map((c) => [c.slug, c])), [world]);

  /** Owned pieces not standing in the current room (the tray's "place" half). */
  const trayOwned = useMemo(() => {
    if (!world) return [];
    const placedHere = new Set(placements.map((p) => p.itemSlug));
    return world.furnitureCatalog.filter((c) => ownedSet.has(c.slug) && !placedHere.has(c.slug));
  }, [world, placements, ownedSet]);

  const trayShop = useMemo(() => (world ? unowned(world.furnitureCatalog, ownedSet) : []), [world, ownedSet]);

  const balance = world ? world.spendableCp : props.spendableCp;

  const refresh = async () => {
    try {
      setWorld(await fetchWorld());
    } catch {
      /* keep the last good state; the next action retries */
    }
  };

  const handleBuyRoom = async (themeSlug: string) => {
    setBusy(`room:${themeSlug}`);
    primeAudio();
    try {
      await buyRoom(themeSlug);
      playSound('coin');
      await refresh();
    } catch (err) {
      playSound('error');
      setNote(isOffline(err) ? OFFLINE_COPY : kidCopy(errorMessage(err), "Couldn't get that room."));
    } finally {
      setBusy(null);
    }
  };

  const handleBuyFurniture = async (itemSlug: string) => {
    setBusy(`buy:${itemSlug}`);
    primeAudio();
    try {
      await buyFurniture(itemSlug);
      playSound('coin');
      await refresh();
    } catch (err) {
      playSound('error');
      setNote(isOffline(err) ? OFFLINE_COPY : kidCopy(errorMessage(err), "Couldn't buy that."));
    } finally {
      setBusy(null);
    }
  };

  /** Tray tap: place the first free spot; when every cell is full, buy more room. */
  const handlePlace = async (item: FurnitureItem) => {
    if (!world || !room) return;
    setBusy(`place:${item.slug}`);
    primeAudio();
    try {
      const spot = firstFreeSpot(item, false, placements, world.furnitureCatalog, world.grid);
      if (!spot) {
        setNote('No space left in this room — store something back first.');
        playSound('error');
        return;
      }
      const check = validatePlacement({
        gx: spot.gx,
        gy: spot.gy,
        item,
        flipped: false,
        others: placements,
        catalog: world.furnitureCatalog,
        grid: world.grid
      });
      if (!check.ok) {
        setNote(placementProblemCopy(check.code));
        playSound('error');
        return;
      }
      await placeFurniture(room.id, { itemSlug: item.slug, gx: spot.gx, gy: spot.gy, flipped: false });
      playSound('coin');
      await refresh();
    } catch (err) {
      playSound('error');
      setNote(isOffline(err) ? OFFLINE_COPY : kidCopy(errorMessage(err), "Couldn't place that."));
    } finally {
      setBusy(null);
    }
  };

  const handleStoreBack = async (placement: WorldPlacement) => {
    setStoringId(placement.id);
    primeAudio();
    try {
      await storePlacement(placement.id);
      playSound('step');
      await refresh();
    } catch (err) {
      playSound('error');
      setNote(isOffline(err) ? OFFLINE_COPY : kidCopy(errorMessage(err), "Couldn't store that back."));
    } finally {
      setStoringId(null);
    }
  };

  if (!world) {
    return (
      <div class="kc-wr-pane" data-testid="world-pane">
        <p style={{ margin: 0, textAlign: 'center', fontSize: 'var(--kc-text-caption)', color: 'var(--kc-text-subtle)' }}>
          {note ?? 'Opening your room…'}
        </p>
      </div>
    );
  }

  return (
    <div class="kc-wr-pane" data-testid="world-pane">
      {/* Room switcher — one chip per owned room, theme accent when active. */}
      {world.rooms.length > 0 && (
        <div class="kc-room-chips" role="tablist" aria-label="Your rooms" data-testid="room-switcher">
          {world.rooms.map((r) => {
            const t = themeFor(r);
            const active = r.id === room?.id;
            return (
              <button
                key={r.id}
                type="button"
                role="tab"
                aria-selected={active}
                class={active ? 'kc-chip is-active' : 'kc-chip'}
                data-testid={`room-chip-${r.themeSlug}`}
                style={active ? { borderColor: t.accent, color: t.accent } : undefined}
                onClick={() => {
                  primeAudio();
                  playSound('tap');
                  setRoomId(r.id);
                  setNote(null);
                }}
              >
                {r.name}
              </button>
            );
          })}
          {BUYABLE_THEMES.filter((t) => !world.rooms.some((r) => r.themeSlug === t.slug)).map((t) => (
              <button
                key={t.slug}
                type="button"
                class="kc-chip"
                disabled={busy === `room:${t.slug}` || balance < t.price}
                title={balance < t.price ? `${t.price} coins — earn more on the Job Board` : undefined}
                onClick={() => void handleBuyRoom(t.slug)}
              >
                + {t.name} · {formatNumber(t.price)} 🪙
              </button>
            ))}
        </div>
      )}

      {room ? (
        <WorldRoomBox
          room={room}
          placements={placements}
          catalog={world.furnitureCatalog}
          grid={world.grid}
          onStoreBack={(p) => void handleStoreBack(p)}
          storingId={storingId}
        />
      ) : (
        <p style={{ textAlign: 'center', color: 'var(--kc-text-subtle)' }}>Your first room is on its way…</p>
      )}

      {note && (
        <p
          style={{ margin: '8px 0 0', textAlign: 'center', fontSize: 'var(--kc-text-caption)', color: 'var(--kc-text-muted)' }}
          data-testid="world-note"
        >
          {note}
        </p>
      )}

      {/* Furniture tray — owned pieces first (tap to place), then the shop shelf. */}
      <div class="kc-wr-tray" data-testid="furniture-tray">
        <p class="kc-wr-tray__label">
          Your furniture — tap to place · You have {formatNumber(balance)} 🪙
        </p>
        <div class="kc-wr-tray__row">
          {trayOwned.map((item) => (
            <button
              key={item.slug}
              type="button"
              class="kc-wr-tray__item"
              disabled={busy === `place:${item.slug}`}
              data-testid={`tray-place-${item.slug}`}
              onClick={() => void handlePlace(item)}
            >
              <span class="kc-wr-tray__emoji" aria-hidden="true">{TRAY_EMOJI[item.slug] ?? '📦'}</span>
              <span class="kc-wr-tray__name">{item.name}</span>
              <span class="kc-wr-tray__price">Tap to place</span>
            </button>
          ))}
          {trayShop.map((item) => {
            const affordable = balance >= item.priceCp;
            return (
              <button
                key={item.slug}
                type="button"
                class="kc-wr-tray__item"
                disabled={!affordable || busy === `buy:${item.slug}`}
                data-testid={`tray-buy-${item.slug}`}
                onClick={() => void handleBuyFurniture(item.slug)}
              >
                <span class="kc-wr-tray__emoji" aria-hidden="true">{TRAY_EMOJI[item.slug] ?? '📦'}</span>
                <span class="kc-wr-tray__name">{item.name}</span>
                <span class={`kc-wr-tray__price${affordable ? '' : ' is-locked'}`}>
                  {formatNumber(item.priceCp)} 🪙
                </span>
              </button>
            );
          })}
          {!trayOwned.length && !trayShop.length && (
            <span style={{ fontSize: 'var(--kc-text-caption)', color: 'var(--kc-text-subtle)' }}>
              All set — everything you own is standing in a room.
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/** Priced themes from server/src/rooms.ts ROOM_THEMES (starters are free/owned). */
const BUYABLE_THEMES: { slug: string; name: string; price: number }[] = [
  { slug: 'house_dome', name: 'Bubble Dome', price: 250 },
  { slug: 'house_castle', name: 'Castle Keep', price: 800 },
  { slug: 'house_spaceship', name: 'Spaceship Bay', price: 600 },
  { slug: 'house_gamer', name: 'Game Den', price: 500 }
];

const TRAY_EMOJI: Record<string, string> = {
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
