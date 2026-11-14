/**
 * DIRECT PET PURCHASE — Joe, 2026-11-14: "make it so you could buy every single type
 * of pet in the store. That way I can easily just buy them and test them."
 *
 * Until now a pet could only arrive two ways: starter adoption, or an egg draw. Both
 * are gated (a first pet must be a starter; a *second* pet waits for the first to reach
 * Adult and unlock `users.multi_pet_unlocked`). That gate is right for kids and wrong
 * for a household that is still being tested, where the whole roster has to be reachable
 * in a few taps.
 *
 * This module owns three things and nothing else:
 *
 *   1. `RARITY_PET_PRICE` — the one price list. Shelf and purchase both read it, so the
 *      number on the card can never disagree with the number debited. Exported for tests.
 *   2. `petShelfItems()` — every active, drawable species as a shelf row shaped like the
 *      rest of the store's prizes (`kind: 'pet'`), so the kid client files it under
 *      "Pets & Eggs" with no special-casing on the wire.
 *   3. `ensurePetSourceStore()` — a one-time, verified rebuild of the `pets` table so its
 *      `source` CHECK accepts 'store'. New installs get it straight from SCHEMA.sql; this
 *      only exists for databases created before today.
 *
 * RULE FOR WHO MAY BUY (the honest version, documented because it is a deliberate hole):
 *
 *   - 0 pets   -> only an `is_starter` species. A kid's first pet is a starter; buying a
 *                 mythic straight out of the gate would skip the whole adoption ceremony.
 *   - >=1 pet  -> any active, drawable species, WITHOUT waiting for `multi_pet_unlocked`.
 *                 The Adult-unlock rule still governs adoption and duplicate egg draws; it
 *                 deliberately does not govern a purchase the kid pays for. This is the
 *                 single gate we bent, and it is bent only for accounts that already have
 *                 a pet, so it can never be a first-pet shortcut.
 */
import type { Database } from 'bun:sqlite'

export type PetRarity = 'white' | 'blue' | 'gold' | 'purple'

/**
 * List price in Store Coins, by species rarity. Fixed, not config-driven: a test purchase
 * must cost the same on every boot, and these four numbers are quoted in the shop copy.
 */
export const RARITY_PET_PRICE: Record<PetRarity, number> = {
  white: 100,
  blue: 250,
  gold: 500,
  purple: 1000,
}

/** Price for a species rarity. An unknown rarity is a data bug, not a free pet. */
export function petListPrice(rarity: string): number {
  const price = RARITY_PET_PRICE[rarity as PetRarity]
  if (!Number.isFinite(price)) throw new Error(`unknown pet rarity: ${rarity}`)
  return price
}

export interface PetSpeciesRow {
  id: string
  slug: string
  display_name: string
  family: string
  rarity: PetRarity
  is_starter: number
  is_drawable: number
  is_active: number
  svg_body_key: string
  palette_key: string
  power_key: string | null
  power_description: string | null
  sort_order: number
}

/** One purchasable pet on the shelf — same shape as a prize plus the art keys. */
export interface PetShelfItem {
  id: string
  slug: string
  name: string
  description: string
  section: 'digital'
  kind: 'pet'
  emoji: string
  priceSc: number
  effectivePriceSc: number
  minTier: null
  stock: null
  perUserLimit: null
  requiresFulfillment: false
  outfitId: null
  cashValueCents: null
  seasonTag: null
  locked: false
  lockedReason: null
  affordable: boolean
  owned: false
  category: 'pet'
  /** Everything the client needs to draw the creature with the real rig art. */
  speciesId: string
  speciesSlug: string
  rarity: PetRarity
  family: string
  svgBodyKey: string
  paletteKey: string
  powerKey: string | null
  powerDescription: string | null
  /** How many of this species the kid already has — shown, never used to refuse a sale. */
  ownedCount: number
}

const RARITY_BLURB: Record<PetRarity, string> = {
  white: 'Common',
  blue: 'Rare',
  gold: 'Epic',
  purple: 'Mythic',
}

/** Active + drawable species, cheapest rarity first, then the seed's own order. */
export function purchasableSpecies(db: Database): PetSpeciesRow[] {
  return db
    .query(
      `SELECT id, slug, display_name, family, rarity, is_starter, is_drawable, is_active,
              svg_body_key, palette_key, power_key, power_description, sort_order
       FROM species
       WHERE is_active = 1 AND is_drawable = 1
       ORDER BY CASE rarity WHEN 'white' THEN 0 WHEN 'blue' THEN 1 WHEN 'gold' THEN 2 ELSE 3 END,
                sort_order ASC, display_name ASC`,
    )
    .all() as PetSpeciesRow[]
}

/**
 * The pet shelf. `discountPct` is the kid's tier discount, applied exactly like the outfit
 * shelf does so the price on the card is the price charged.
 */
export function petShelfItems(
  db: Database,
  opts: { discountPct?: number; scBalance?: number; userId?: string | null } = {},
): PetShelfItem[] {
  const discount = Math.max(0, Math.min(90, Math.floor(opts.discountPct ?? 0)))
  const owned = new Map<string, number>()
  if (opts.userId) {
    const rows = db
      .query('SELECT species_id, COUNT(*) AS c FROM pets WHERE owner_id = ? GROUP BY species_id')
      .all(opts.userId) as Array<{ species_id: string; c: number }>
    for (const r of rows) owned.set(r.species_id, r.c)
  }
  return purchasableSpecies(db).map((s) => {
    const list = petListPrice(s.rarity)
    const effective = discount ? Math.max(0, Math.floor((list * (100 - discount)) / 100)) : list
    return {
      id: `pz_pet_${s.id}`,
      slug: s.slug,
      name: s.display_name,
      description: `${RARITY_BLURB[s.rarity]} · ${s.family.replace(/_/g, ' ')} · ${
        s.is_starter === 1 ? 'starter pet' : 'from the draw pool'
      }`,
      section: 'digital' as const,
      kind: 'pet' as const,
      emoji: '🐾',
      priceSc: list,
      effectivePriceSc: effective,
      minTier: null,
      stock: null,
      perUserLimit: null,
      requiresFulfillment: false as const,
      outfitId: null,
      cashValueCents: null,
      seasonTag: null,
      locked: false,
      lockedReason: null,
      affordable: (opts.scBalance ?? 0) >= effective,
      owned: false as const,
      category: 'pet' as const,
      speciesId: s.id,
      speciesSlug: s.slug,
      rarity: s.rarity,
      family: s.family,
      svgBodyKey: s.svg_body_key,
      paletteKey: s.palette_key,
      powerKey: s.power_key,
      powerDescription: s.power_description,
      ownedCount: owned.get(s.id) ?? 0,
    }
  })
}

/** Discounted price for one species, the single formula the purchase route charges. */
export function petEffectivePrice(rarity: string, discountPct: number): number {
  const list = petListPrice(rarity)
  const discount = Math.max(0, Math.min(90, Math.floor(discountPct)))
  return discount ? Math.max(0, Math.floor((list * (100 - discount)) / 100)) : list
}

export const PET_SOURCE_MIGRATION = '008-pet-source-store'

const OLD_SOURCE_CHECK = "CHECK (source IN ('starter','draw','duplicate','code','admin','bundle'))"
const NEW_SOURCE_CHECK =
  "CHECK (source IN ('starter','draw','duplicate','code','admin','bundle','store'))"

function tableSql(db: Database, name: string): string | null {
  const row = db.query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) as
    | { sql: string }
    | null
  return row?.sql ?? null
}

/**
 * Add 'store' to `pets.source`. SQLite cannot alter a CHECK, so the table is rebuilt from
 * its OWN stored DDL with just that one clause patched — never retyped by hand — then every
 * row is copied back and the count verified before the old table is dropped. Indexes and
 * triggers that belong to `pets` are captured and recreated, so the one-active-pet index and
 * the monotonic-stage trigger survive the swap. Idempotent: a second boot sees 'store'
 * already in the CHECK and does nothing.
 */
export function ensurePetSourceStore(db: Database): { applied: boolean } {
  const sql = tableSql(db, 'pets')
  if (!sql) return { applied: false }
  if (sql.includes(NEW_SOURCE_CHECK) || sql.includes("'store'")) {
    db.query(
      "INSERT OR IGNORE INTO schema_migrations (version, applied_at, checksum, note) VALUES (?, ?, NULL, 'pets.source accepts store')",
    ).run(PET_SOURCE_MIGRATION, new Date().toISOString())
    return { applied: false }
  }
  if (!sql.includes(OLD_SOURCE_CHECK)) return { applied: false } // a shape we do not own

  const patched = sql
    .replace(OLD_SOURCE_CHECK, NEW_SOURCE_CHECK)
    .replace(/^CREATE TABLE\s+pets\b/i, 'CREATE TABLE pets__store')
  if (patched === sql) return { applied: false }

  const before = (db.query('SELECT COUNT(*) AS c FROM pets').get() as { c: number }).c
  const dependents = db
    .query("SELECT sql FROM sqlite_master WHERE tbl_name = 'pets' AND type IN ('index','trigger') AND sql IS NOT NULL")
    .all() as { sql: string }[]

  db.exec('PRAGMA foreign_keys = OFF')
  // RENAME re-parses every trigger body; legacy mode stops a trigger on another table that
  // mentions `pets` from failing the swap mid-transaction.
  db.exec('PRAGMA legacy_alter_table = ON')
  try {
    db.transaction(() => {
      db.exec('DROP TABLE IF EXISTS pets__store')
      db.exec(patched)
      db.exec('INSERT INTO pets__store SELECT * FROM pets')
      const after = (db.query('SELECT COUNT(*) AS c FROM pets__store').get() as { c: number }).c
      if (after !== before) throw new Error(`pets rebuild copied ${after} of ${before} rows`)
      db.exec('DROP TABLE pets')
      db.exec('ALTER TABLE pets__store RENAME TO pets')
      for (const d of dependents) db.exec(d.sql)
      db.query(
        "INSERT OR IGNORE INTO schema_migrations (version, applied_at, checksum, note) VALUES (?, ?, NULL, 'pets.source accepts store')",
      ).run(PET_SOURCE_MIGRATION, new Date().toISOString())
    })()
  } finally {
    db.exec('PRAGMA legacy_alter_table = OFF')
    db.exec('PRAGMA foreign_keys = ON')
  }
  return { applied: true }
}
