/**
 * 010-world-rooms — the Pocket-Love room-box (immersive-world-design.md §2, §6 Phase 1).
 *
 * One home, many themed rooms: a strip of `kid_rooms` rows per kid, furnished from
 * `furniture_items` (the v1 10-item catalog) via `room_placements`. Furniture is bought
 * once into `furniture_owned`; "storing" a placed item back to the tray deletes only the
 * placement row — ownership never reverts (Pocket Love's Store, never a delete).
 *
 * CURRENCY RULE (spec §1.4 + SCHEMA.sql §19): `points_ledger` has no kind that may carry
 * a negative cp_delta, and chore points are tier progress that must never be spent.
 * World purchases therefore deduct from a shadow ledger, `world_spends`: spendable CP =
 * cp_earned − SUM(world_spends.cp). EP/SC are untouched by every function here, and tier
 * progress (v_user_month_points) never moves.
 *
 * Migration style follows 007/009: idempotent CREATE TABLE IF NOT EXISTS, safe on every
 * boot, never touches user data.
 */
import type { Database } from 'bun:sqlite'
import { ApiError } from './http'

export const WORLD_ROOMS_MIGRATION = '010-world-rooms'

/** The 6×6 room-box grid (immersive-world-design.md §2.2). */
export const GRID_W = 6
export const GRID_H = 6

/**
 * Room themes. Prices in CP per the lane brief (v2): Cozy Room is the free starter,
 * Treehouse Loft is the free second room, the rest are bought. Slugs are the existing
 * house art keys in client/src/pet/outfits.ts so the room-box can reuse them as decals.
 */
export const ROOM_THEMES: ReadonlyArray<{ slug: string; name: string; price: number; starter: boolean }> = [
  { slug: 'house_default', name: 'Cozy Room', price: 0, starter: true },
  { slug: 'house_treehouse', name: 'Treehouse Loft', price: 0, starter: true },
  { slug: 'house_dome', name: 'Bubble Dome', price: 250, starter: false },
  { slug: 'house_castle', name: 'Castle Keep', price: 800, starter: false },
  { slug: 'house_spaceship', name: 'Spaceship Bay', price: 600, starter: false },
  { slug: 'house_gamer', name: 'Game Den', price: 500, starter: false },
]

/** The v1 furniture catalog (spec §2.4) — one row each, art_key = slug. */
export const FURNITURE_CATALOG: ReadonlyArray<{
  slug: string
  name: string
  priceCp: number
  w: number
  h: number
  reaction: 'nap' | 'eat' | 'spin' | 'none'
}> = [
  { slug: 'furn_bed', name: 'Bed', priceCp: 300, w: 2, h: 3, reaction: 'nap' },
  { slug: 'furn_bowl', name: 'Food Bowl', priceCp: 120, w: 1, h: 1, reaction: 'eat' },
  { slug: 'furn_rug', name: 'Rug', priceCp: 80, w: 2, h: 2, reaction: 'spin' },
  { slug: 'furn_lamp', name: 'Lamp', priceCp: 60, w: 1, h: 1, reaction: 'none' },
  { slug: 'furn_plant', name: 'Plant', priceCp: 90, w: 1, h: 1, reaction: 'none' },
  { slug: 'furn_toy_chest', name: 'Toy Chest', priceCp: 200, w: 2, h: 1, reaction: 'spin' },
  { slug: 'furn_poster', name: 'Poster', priceCp: 50, w: 1, h: 1, reaction: 'none' },
  { slug: 'furn_window', name: 'Window Decal', priceCp: 100, w: 1, h: 1, reaction: 'none' },
  { slug: 'furn_bookshelf', name: 'Bookshelf', priceCp: 180, w: 1, h: 2, reaction: 'none' },
  { slug: 'furn_ball', name: 'Ball Pit Ball', priceCp: 40, w: 1, h: 1, reaction: 'spin' },
]

const DDL = `
    CREATE TABLE IF NOT EXISTS kid_rooms (
      id           TEXT PRIMARY KEY,
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      theme_slug   TEXT NOT NULL,
      sort_order   INTEGER NOT NULL DEFAULT 0,
      purchased_at TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ix_kid_rooms_user ON kid_rooms(user_id, sort_order);

    CREATE TABLE IF NOT EXISTS furniture_items (
      slug     TEXT PRIMARY KEY,
      name     TEXT NOT NULL,
      price_cp INTEGER NOT NULL,
      w        INTEGER NOT NULL,
      h        INTEGER NOT NULL,
      art_key  TEXT NOT NULL,
      reaction TEXT NOT NULL CHECK (reaction IN ('nap','eat','spin','none'))
    ) STRICT;

    CREATE TABLE IF NOT EXISTS room_placements (
      id         TEXT PRIMARY KEY,
      room_id    TEXT NOT NULL REFERENCES kid_rooms(id) ON DELETE CASCADE,
      item_slug  TEXT NOT NULL REFERENCES furniture_items(slug),
      gx         INTEGER NOT NULL,
      gy         INTEGER NOT NULL,
      flipped    INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ix_room_placements_room ON room_placements(room_id);

    CREATE TABLE IF NOT EXISTS furniture_owned (
      user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_slug TEXT NOT NULL REFERENCES furniture_items(slug),
      PRIMARY KEY (user_id, item_slug)
    ) STRICT;

    -- Shadow spend ledger for game coins (see the currency rule in the header):
    -- points_ledger.kind has no spendable-CP branch by design, so World purchases
    -- record their deduction here and spendable CP = cp_earned − this sum.
    CREATE TABLE IF NOT EXISTS world_spends (
      id         TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind       TEXT NOT NULL CHECK (kind IN ('room','furniture')),
      ref_id     TEXT,
      amount_cp  INTEGER NOT NULL CHECK (amount_cp > 0),
      note       TEXT,
      created_at TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ix_world_spends_user ON world_spends(user_id);
`

export function ensureWorldRooms(db: Database): { applied: boolean } {
  const hasUsers = db
    .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get()
  if (!hasUsers) return { applied: false }

  const before = db
    .query(
      "SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'table' AND name IN ('kid_rooms','furniture_items','room_placements','furniture_owned','world_spends')",
    )
    .get() as { c: number }

  // No ';' inside any comment string here — the migration slicer cuts at the first ';'.
  db.exec(DDL)

  db.query('INSERT OR IGNORE INTO schema_migrations (version, checksum, note) VALUES (?, NULL, ?)').run(
    WORLD_ROOMS_MIGRATION,
    'world — kid_rooms — furniture catalog — placements — furniture ownership — world_spends shadow CP ledger',
  )

  const after = db
    .query(
      "SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'table' AND name IN ('kid_rooms','furniture_items','room_placements','furniture_owned','world_spends')",
    )
    .get() as { c: number }

  return { applied: after.c > before.c }
}

// ---------------------------------------------------------------------------
// Catalog seed (INSERT OR IGNORE — same idempotent style as contentTopup.ts)
// ---------------------------------------------------------------------------

export function ensureFurnitureCatalog(db: Database): void {
  const ins = db.query(
    `INSERT OR IGNORE INTO furniture_items (slug, name, price_cp, w, h, art_key, reaction)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
  for (const f of FURNITURE_CATALOG) ins.run(f.slug, f.name, f.priceCp, f.w, f.h, f.slug, f.reaction)
}

// ---------------------------------------------------------------------------
// ensureWorldForUser — 2 free starter rooms + catalog, once per user
// ---------------------------------------------------------------------------

/**
 * Make sure this kid has a home: the two free starter rooms (Cozy Room + Treehouse
 * Loft) and the furniture catalog. Safe to call on every GET — the INSERT OR IGNORE
 * guards make the second call a no-op. Returns the user's room rows.
 */
export function ensureWorldForUser(db: Database, userId: string): Array<RoomRow> {
  ensureFurnitureCatalog(db)

  const existing = roomsOf(db, userId)
  if (existing.length > 0) return existing

  const tx = db.transaction(() => {
    ROOM_THEMES.filter((t) => t.starter).forEach((theme, i) => {
      // purchased_at = '' marks a free starter room (roomJson maps '' → null/isStarter).
      db.query(
        `INSERT OR IGNORE INTO kid_rooms (id, user_id, theme_slug, sort_order, purchased_at)
         VALUES (?, ?, ?, ?, '')`,
      ).run(newWorldId('kr'), userId, theme.slug, i)
    })
  })
  tx()
  return roomsOf(db, userId)
}

export interface RoomRow {
  id: string
  user_id: string
  theme_slug: string
  sort_order: number
  purchased_at: string
}

export interface PlacementRow {
  id: string
  room_id: string
  item_slug: string
  gx: number
  gy: number
  flipped: number
  updated_at: string
}

export interface FurnitureItemRow {
  slug: string
  name: string
  price_cp: number
  w: number
  h: number
  art_key: string
  reaction: 'nap' | 'eat' | 'spin' | 'none'
}

export function newWorldId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
}

export function roomsOf(db: Database, userId: string): RoomRow[] {
  return db.query('SELECT * FROM kid_rooms WHERE user_id = ? ORDER BY sort_order ASC, id ASC').all(userId) as RoomRow[]
}

export function placementsByRoom(db: Database, userId: string): Map<string, PlacementRow[]> {
  const rows = db
    .query(
      `SELECT p.* FROM room_placements p JOIN kid_rooms r ON r.id = p.room_id
       WHERE r.user_id = ? ORDER BY p.updated_at ASC, p.id ASC`,
    )
    .all(userId) as PlacementRow[]
  const map = new Map<string, PlacementRow[]>()
  for (const row of rows) {
    const list = map.get(row.room_id) ?? []
    list.push(row)
    map.set(row.room_id, list)
  }
  return map
}

export function furnitureCatalog(db: Database): FurnitureItemRow[] {
  return db
    .query('SELECT slug, name, price_cp, w, h, art_key, reaction FROM furniture_items ORDER BY price_cp ASC, slug ASC')
    .all() as FurnitureItemRow[]
}

export function ownedFurniture(db: Database, userId: string): Set<string> {
  const rows = db.query('SELECT item_slug FROM furniture_owned WHERE user_id = ?').all(userId) as Array<{ item_slug: string }>
  return new Set(rows.map((r) => r.item_slug))
}

/** Spendable game coins: everything ever earned minus what World purchases consumed. */
export function spendableCp(db: Database, userId: string): number {
  const earned = db
    .query('SELECT COALESCE(SUM(cp_delta), 0) AS t FROM points_ledger WHERE user_id = ?')
    .get(userId) as { t: number }
  const spent = db
    .query('SELECT COALESCE(SUM(amount_cp), 0) AS t FROM world_spends WHERE user_id = ?')
    .get(userId) as { t: number }
  return (earned?.t ?? 0) - (spent?.t ?? 0)
}

// ---------------------------------------------------------------------------
// Purchases — one transaction each, CP only, never SC, never EP
// ---------------------------------------------------------------------------

/**
 * Buy a room theme: deduct CP and insert the kid_rooms row in the SAME transaction.
 * Throws ApiError('ROOM_UNKNOWN' | 'ROOM_OWNED' | 'INSUFFICIENT_CP').
 */
export function buyRoomTheme(db: Database, userId: string, themeSlug: string): RoomRow {
  const theme = ROOM_THEMES.find((t) => t.slug === themeSlug)
  if (!theme) throw new ApiError(422, 'ROOM_UNKNOWN', 'That room theme is not one we know.', { themeSlug })
  if (theme.starter) throw new ApiError(409, 'ROOM_OWNED', 'That room is already part of your home.', { themeSlug })
  if (roomsOf(db, userId).some((r) => r.theme_slug === themeSlug)) {
    throw new ApiError(409, 'ROOM_OWNED', 'You already own that room.', { themeSlug })
  }

  const balance = spendableCp(db, userId)
  if (balance < theme.price) {
    throw new ApiError(409, 'INSUFFICIENT_CP', `That room costs ${theme.price} coins and you have ${balance}.`, {
      required: theme.price,
      balance,
    })
  }

  const now = new Date().toISOString()
  const id = newWorldId('kr')
  const tx = db.transaction(() => {
    db.query(
      `INSERT INTO world_spends (id, user_id, kind, ref_id, amount_cp, note, created_at)
       VALUES (?, ?, 'room', ?, ?, ?, ?)`,
    ).run(newWorldId('ws'), userId, themeSlug, theme.price, `Room theme — ${theme.name}`, now)
    const maxRow = db.query('SELECT COALESCE(MAX(sort_order), -1) AS m FROM kid_rooms WHERE user_id = ?').get(userId) as { m: number }
    db.query(
      `INSERT INTO kid_rooms (id, user_id, theme_slug, sort_order, purchased_at) VALUES (?, ?, ?, ?, ?)`,
    ).run(id, userId, themeSlug, maxRow.m + 1, now)
  })
  tx()

  return db.query('SELECT * FROM kid_rooms WHERE id = ?').get(id) as RoomRow
}

/**
 * Buy a furniture item into ownership (placement is a separate, free act). One
 * transaction: world_spends row + furniture_owned row. Throws
 * ApiError('ITEM_UNKNOWN' | 'ITEM_OWNED' | 'INSUFFICIENT_CP').
 */
export function buyFurniture(db: Database, userId: string, itemSlug: string): { slug: string; name: string; priceCp: number } {
  const item = FURNITURE_CATALOG.find((f) => f.slug === itemSlug)
  if (!item) throw new ApiError(422, 'ITEM_UNKNOWN', 'That piece of furniture is not one we know.', { itemSlug })
  if (ownedFurniture(db, userId).has(itemSlug)) {
    throw new ApiError(409, 'ITEM_OWNED', 'You already own that.', { itemSlug })
  }

  const balance = spendableCp(db, userId)
  if (balance < item.priceCp) {
    throw new ApiError(409, 'INSUFFICIENT_CP', `That costs ${item.priceCp} coins and you have ${balance}.`, {
      required: item.priceCp,
      balance,
    })
  }

  const now = new Date().toISOString()
  const tx = db.transaction(() => {
    db.query(
      `INSERT INTO world_spends (id, user_id, kind, ref_id, amount_cp, note, created_at)
       VALUES (?, ?, 'furniture', ?, ?, ?, ?)`,
    ).run(newWorldId('ws'), userId, itemSlug, item.priceCp, `Furniture — ${item.name}`, now)
    db.query('INSERT INTO furniture_owned (user_id, item_slug) VALUES (?, ?)').run(userId, itemSlug)
  })
  tx()

  return { slug: item.slug, name: item.name, priceCp: item.priceCp }
}

/** Axis-aligned overlap test on the room grid, honouring flip (w/h swap). */
export function overlaps(
  a: { gx: number; gy: number; w: number; h: number },
  b: { gx: number; gy: number; w: number; h: number },
): boolean {
  return a.gx < b.gx + b.w && b.gx < a.gx + a.w && a.gy < b.gy + b.h && b.gy < a.gy + a.h
}

export function footprint(item: { w: number; h: number }, gx: number, gy: number, flipped: boolean): { w: number; h: number } {
  return flipped && item.w !== item.h ? { w: item.h, h: item.w } : { w: item.w, h: item.h }
}

/**
 * Place (or move) an owned furniture item in one of the kid's rooms. Upsert: passing
 * the same item again moves it. Validates room ownership, item ownership, bounds and
 * overlap against the OTHER placements already in the room.
 * Throws ApiError('ROOM_NOT_FOUND' | 'ITEM_NOT_OWNED' | 'OUT_OF_BOUNDS' | 'OVERLAP').
 */
export function placeFurniture(
  db: Database,
  userId: string,
  roomId: string,
  itemSlug: string,
  gx: number,
  gy: number,
  flipped: boolean,
): PlacementRow {
  const room = db.query('SELECT * FROM kid_rooms WHERE id = ?').get(roomId) as RoomRow | null
  if (!room || room.user_id !== userId) throw new ApiError(404, 'ROOM_NOT_FOUND', 'That room is not here.', { roomId })
  if (!ownedFurniture(db, userId).has(itemSlug)) {
    throw new ApiError(409, 'ITEM_NOT_OWNED', 'Buy it from the Furniture Tree first.', { itemSlug })
  }
  const item = db.query('SELECT * FROM furniture_items WHERE slug = ?').get(itemSlug) as FurnitureItemRow | null
  if (!item) throw new ApiError(422, 'ITEM_UNKNOWN', 'That piece of furniture is not one we know.', { itemSlug })

  const size = footprint(item, gx, gy, flipped)
  if (gx < 0 || gy < 0 || gx + size.w > GRID_W || gy + size.h > GRID_H) {
    throw new ApiError(422, 'OUT_OF_BOUNDS', 'That does not fit in the room.', {
      gx,
      gy,
      w: size.w,
      h: size.h,
      gridW: GRID_W,
      gridH: GRID_H,
    })
  }

  const others = (placementsByRoom(db, userId).get(roomId) ?? []).filter((p) => p.item_slug !== itemSlug)
  for (const other of others) {
    const otherItem = db.query('SELECT * FROM furniture_items WHERE slug = ?').get(other.item_slug) as FurnitureItemRow
    const otherSize = footprint(otherItem, other.gx, other.gy, other.flipped === 1)
    if (overlaps({ gx, gy, ...size }, { gx: other.gx, gy: other.gy, ...otherSize })) {
      throw new ApiError(409, 'OVERLAP', 'Something is already standing there.', {
        itemSlug,
        collidesWith: other.id,
      })
    }
  }

  const now = new Date().toISOString()
  const existing = db
    .query('SELECT id FROM room_placements WHERE room_id = ? AND item_slug = ?')
    .get(roomId, itemSlug) as { id: string } | null
  const tx = db.transaction(() => {
    if (existing) {
      db.query('UPDATE room_placements SET gx = ?, gy = ?, flipped = ?, updated_at = ? WHERE id = ?').run(
        gx,
        gy,
        flipped ? 1 : 0,
        now,
        existing.id,
      )
    } else {
      db.query(
        `INSERT INTO room_placements (id, room_id, item_slug, gx, gy, flipped, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(newWorldId('rp'), roomId, itemSlug, gx, gy, flipped ? 1 : 0, now)
    }
  })
  tx()

  const id = existing?.id ?? (db.query('SELECT id FROM room_placements WHERE room_id = ? AND item_slug = ?').get(roomId, itemSlug) as { id: string }).id
  return db.query('SELECT * FROM room_placements WHERE id = ?').get(id) as PlacementRow
}

/**
 * Store a placed item back to the tray: the placement row goes, the ownership row
 * stays (Pocket Love's Store — never a delete of the item itself).
 * Throws ApiError('PLACEMENT_NOT_FOUND').
 */
export function storePlacement(db: Database, userId: string, placementId: string): void {
  const row = db
    .query(
      `SELECT p.id FROM room_placements p JOIN kid_rooms r ON r.id = p.room_id
       WHERE p.id = ? AND r.user_id = ?`,
    )
    .get(placementId, userId) as { id: string } | null
  if (!row) throw new ApiError(404, 'PLACEMENT_NOT_FOUND', 'That placement is not here.', { placementId })
  db.query('DELETE FROM room_placements WHERE id = ?').run(placementId)
}
