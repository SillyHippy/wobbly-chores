/**
 * HOUSES USABLE (Joe's correction 12, 2026-11-13).
 *
 * The house art was always finished — `composePet({ houseSlug })` draws the room behind the pet.
 * What was broken was the data path:
 *
 *   1. `outfits.layer_slot` was `'house'`, but the Closet only knows the `'room'` slot, so a
 *      bought house could never be listed, let alone worn. Same for the `inventory.slot` copy.
 *   2. Nothing equipped a house at purchase time, so a kid who bought one kept seeing the old room.
 *
 * This migration does (1). It rebuilds `outfits` and `inventory` with `'room'` added to their
 * slot CHECKs and rewrites every `'house'` slot value to `'room'`.
 *
 * The DDL is not hand-copied: it is read back from `sqlite_master` and only the slot list is
 * patched, so the rebuilt table is byte-identical to the original except for that one list. That
 * removes the usual "did I retype the CHECK right" risk. Row counts are verified before the old
 * table is dropped; a short copy throws and leaves the live table untouched. Idempotent: a second
 * boot finds `'room'` already in the CHECK and does nothing.
 */
import type { Database } from 'bun:sqlite'

export const HOUSES_USABLE_MIGRATION = '007-houses-usable'

/** The old slot list (identical in `outfits` and `inventory`) and its replacement. */
const OLD_SLOTS = "('head','face','body','back','skin','aura','sticker','house','none')"
const NEW_SLOTS = "('head','face','body','back','skin','aura','sticker','house','room','none')"

function tableSql(db: Database, name: string): string | null {
  const row = db.query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) as
    | { sql: string }
    | null
  return row?.sql ?? null
}

/**
 * Recreate `name` from its own stored DDL with the slot list patched, then copy every row across.
 * Foreign keys are suspended for the swap (the copy is verified first, so nothing can be lost).
 */
function rebuildWithRoomSlot(db: Database, name: string): boolean {
  const sql = tableSql(db, name)
  if (!sql) return false
  if (!sql.includes(OLD_SLOTS)) return false // already migrated (or a shape we do not own)

  const patched = sql.replace(OLD_SLOTS, NEW_SLOTS).replace(new RegExp(`^CREATE TABLE\\s+${name}\\b`, 'i'), `CREATE TABLE ${name}__room`)
  if (patched === sql) return false

  const before = (db.query(`SELECT COUNT(*) AS c FROM ${name}`).get() as { c: number }).c
  // DROP TABLE takes the table's indexes and triggers with it. Capture them so the rebuilt table is
  // identical: losing `ux_inventory_equipped` would silently allow two items in one slot.
  const dependents = db
    .query("SELECT sql FROM sqlite_master WHERE tbl_name = ? AND type IN ('index','trigger') AND sql IS NOT NULL")
    .all(name) as { sql: string }[]

  db.exec('PRAGMA foreign_keys = OFF')
  // Same trap as 005: ALTER TABLE ... RENAME re-parses every trigger body, so a trigger on another
  // table that mentions `outfits`/`inventory` would blow up mid-swap. Legacy mode skips that.
  db.exec('PRAGMA legacy_alter_table = ON')
  try {
    db.transaction(() => {
      db.exec(`DROP TABLE IF EXISTS ${name}__room`)
      db.exec(patched)
      db.exec(`INSERT INTO ${name}__room SELECT * FROM ${name}`)
      const after = (db.query(`SELECT COUNT(*) AS c FROM ${name}__room`).get() as { c: number }).c
      if (after !== before) throw new Error(`${name} rebuild copied ${after} of ${before} rows`)
      db.exec(`DROP TABLE ${name}`)
      db.exec(`ALTER TABLE ${name}__room RENAME TO ${name}`)
      for (const d of dependents) db.exec(d.sql)
    })()
  } finally {
    db.exec('PRAGMA legacy_alter_table = OFF')
    db.exec('PRAGMA foreign_keys = ON')
  }
  return true
}

export function ensureHousesUsable(db: Database): { applied: boolean } {
  const outfitsSql = tableSql(db, 'outfits')
  if (!outfitsSql) return { applied: false }

  const needsRebuild = outfitsSql.includes(OLD_SLOTS)
  if (!needsRebuild) {
    // Already on 'room': still make sure the seed data agrees (cheap, idempotent).
    db.exec("UPDATE outfits SET layer_slot = 'room' WHERE category = 'house' AND layer_slot = 'house'")
    db.exec("UPDATE inventory SET slot = 'room' WHERE slot = 'house'")
    return { applied: false }
  }

  rebuildWithRoomSlot(db, 'inventory') // references outfits; rebuild before the parent moves
  rebuildWithRoomSlot(db, 'outfits')

  db.transaction(() => {
    db.exec("UPDATE outfits SET layer_slot = 'room' WHERE category = 'house' AND layer_slot = 'house'")
    db.exec("UPDATE inventory SET slot = 'room' WHERE slot = 'house'")
    db.query(
      "INSERT OR IGNORE INTO schema_migrations (version, applied_at, checksum, note) VALUES (?, ?, NULL, 'houses: layer_slot house -> room so the closet can wear one')",
    ).run(HOUSES_USABLE_MIGRATION, new Date().toISOString())
  })()

  // No inventory row may be equipped without a slot + target (the table CHECK enforces it too).
  db.exec("UPDATE inventory SET equipped = 0 WHERE equipped = 1 AND (slot IS NULL OR target_kind IS NULL)")

  return { applied: true }
}

/**
 * Put a freshly bought house on the kid's active pet. Called inside the purchase transaction by
 * both store paths (`/store/buy-outfit` and `/store/redeem`) — one implementation, one behaviour.
 *
 * Returns the pet it landed on, or null when the kid has no pet (a house with nowhere to stand is
 * still owned; it equips the moment they adopt).
 */
export function autoEquipHouse(db: Database, userId: string, outfitId: string, now: string): { petId: string } | null {
  const outfit = db.query('SELECT id, category, layer_slot FROM outfits WHERE id = ?').get(outfitId) as
    | { id: string; category: string; layer_slot: string }
    | null
  if (!outfit || outfit.category !== 'house') return null

  const pet = db
    .query("SELECT id FROM pets WHERE owner_id = ? AND is_active = 1 AND is_skeleton = 0 ORDER BY created_at ASC LIMIT 1")
    .get(userId) as { id: string } | null
  if (!pet) return null

  const inv = db.query('SELECT id FROM inventory WHERE user_id = ? AND outfit_id = ?').get(userId, outfitId) as
    | { id: string }
    | null
  if (!inv) return null

  // One house at a time: clear the room slot on this pet, then wear the new one.
  db.query(
    "UPDATE inventory SET equipped = 0, updated_at = ? WHERE user_id = ? AND target_kind = 'pet' AND target_id = ? AND slot IN ('room','house')",
  ).run(now, userId, pet.id)
  db.query("UPDATE inventory SET equipped = 1, slot = 'room', target_kind = 'pet', target_id = ?, updated_at = ? WHERE id = ?").run(
    pet.id,
    now,
    inv.id,
  )
  db.query('UPDATE pets SET house_outfit_id = ?, updated_at = ? WHERE id = ?').run(outfitId, now, pet.id)

  return { petId: pet.id }
}
