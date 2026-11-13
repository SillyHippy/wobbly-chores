/**
 * Migration rehearsal — run against a COPY of data/chores.db (never the live file).
 *   DB_PATH=/root/.hermes/cache/scratch/housemig/copy.db bun run scripts/rehearse-houses.ts
 *
 * Opens the copy through the real boot path (getDb runs every migration in order), then asserts
 * the things the live swap depends on: integrity, FK sanity, per-table row counts unchanged,
 * 'room' present in both CHECKs, zero 'house' slot values left, and a second boot being a no-op.
 */
import { Database } from 'bun:sqlite'
import { getDb } from '../src/db'

const path = process.env.DB_PATH
if (!path || !path.includes('copy')) {
  console.error('refusing to run: DB_PATH must point at the rehearsal copy')
  process.exit(1)
}

const TABLES = [
  'outfits',
  'inventory',
  'pets',
  'card_draws',
  'store_prizes',
  'store_redemptions',
  'draw_results',
  'ledger',
  'users',
]

function counts(db: Database): Record<string, number> {
  const out: Record<string, number> = {}
  for (const t of TABLES) {
    try {
      out[t] = (db.query(`SELECT COUNT(*) AS c FROM ${t}`).get() as { c: number }).c
    } catch {
      out[t] = -1 // table not in this DB
    }
  }
  return out
}

const before = new Database(path, { readonly: true })
const beforeCounts = counts(before)
const beforeSlots = before
  .query("SELECT id, slug, layer_slot FROM outfits WHERE category = 'house' ORDER BY id")
  .all() as { id: string; slug: string; layer_slot: string }[]
before.close()

// Real boot path: every migration, in order, exactly as the service will do it.
const db = getDb()

const after = new Database(path, { readonly: true })
const integrity = (after.query('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check
const fkProblems = after.query('PRAGMA foreign_key_check').all()
const afterCounts = counts(after)
const outfitsSql = (after.query("SELECT sql FROM sqlite_master WHERE name = 'outfits'").get() as { sql: string }).sql
const inventorySql = (after.query("SELECT sql FROM sqlite_master WHERE name = 'inventory'").get() as { sql: string }).sql
const leftover = after.query("SELECT COUNT(*) AS c FROM outfits WHERE layer_slot = 'house'").get() as { c: number }
const leftoverInv = after.query("SELECT COUNT(*) AS c FROM inventory WHERE slot = 'house'").get() as { c: number }
const indexes = after
  .query("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name IN ('outfits','inventory') AND sql IS NOT NULL ORDER BY name")
  .all() as { name: string }[]
const houseRows = after
  .query("SELECT id, slug, layer_slot FROM outfits WHERE category = 'house' ORDER BY id")
  .all() as { id: string; slug: string; layer_slot: string }[]
const migrationRows = after
  .query("SELECT version FROM schema_migrations WHERE version = '007-houses-usable'")
  .all() as { version: string }[]
after.close()

const problems: string[] = []
if (integrity !== 'ok') problems.push(`integrity_check = ${integrity}`)
if (fkProblems.length) problems.push(`foreign_key_check: ${JSON.stringify(fkProblems)}`)
for (const t of TABLES) {
  if (beforeCounts[t] !== afterCounts[t]) problems.push(`${t}: ${beforeCounts[t]} -> ${afterCounts[t]}`)
}
if (!/'room'/.test(outfitsSql) || !/IN\s*\([^)]*'room'/.test(outfitsSql.replace(/\s+/g, ' '))) problems.push('outfits CHECK has no room')
if (!/IN\s*\([^)]*'room'/.test(inventorySql.replace(/\s+/g, ' '))) problems.push('inventory CHECK has no room')
const wantedIndexes = ['ix_inventory_outfit', 'ix_inventory_user', 'ux_inventory_equipped']
const gotIndexes = indexes.map((i) => i.name)
for (const ix of wantedIndexes) if (!gotIndexes.includes(ix)) problems.push(`index ${ix} lost in the rebuild`)
if (leftover.c) problems.push(`${leftover.c} outfits still on layer_slot 'house'`)
if (leftoverInv.c) problems.push(`${leftoverInv.c} inventory rows still on slot 'house'`)
if (migrationRows.length !== 1) problems.push('schema_migrations row for 007 missing')
for (const r of houseRows) if (r.layer_slot !== 'room') problems.push(`${r.id} layer_slot = ${r.layer_slot}`)

// Idempotency: the second boot must not rebuild again (rowids + counts stable, CHECK identical).
const snapshot = JSON.stringify({ houseRows, counts: afterCounts })
db.close()
const again = getDb()
const db2 = new Database(path, { readonly: true })
const sql2 = (db2.query("SELECT sql FROM sqlite_master WHERE name = 'outfits'").get() as { sql: string }).sql
const rows2 = db2.query("SELECT id, slug, layer_slot FROM outfits WHERE category = 'house' ORDER BY id").all()
const counts2 = counts(db2)
db2.close()
again.close()
if (sql2 !== outfitsSql) problems.push('second boot rewrote the outfits DDL')
if (JSON.stringify({ houseRows: rows2, counts: counts2 }) !== snapshot) problems.push('second boot changed data')

console.log('before house slots:', beforeSlots.map((r) => `${r.slug}=${r.layer_slot}`).join(', '))
console.log('after  house slots:', houseRows.map((r) => `${r.slug}=${r.layer_slot}`).join(', '))
console.log('row counts:', JSON.stringify(afterCounts))
console.log('integrity:', integrity, '| fk problems:', fkProblems.length, '| 007 rows:', migrationRows.length)
console.log(problems.length ? `FAIL\n- ${problems.join('\n- ')}` : 'PASS — copy migrated clean, second boot is a no-op')
process.exit(problems.length ? 1 : 0)
