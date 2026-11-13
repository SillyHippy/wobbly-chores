/**
 * Wave 2 draw-pool species (duck, goat, puffin, toucan, fennec, scorpion, narwhal, unicorn).
 * Species are DB rows; the art lives in client/src/pet/roster-wave2.ts. Idempotent (INSERT OR IGNORE),
 * additive only: no existing row is touched, band odds (60/27/10/3) are unchanged because the draw rolls
 * the rarity band first and then picks a species inside that band.
 */
import type { Database } from 'bun:sqlite'

export const SPECIES_WAVE2_MIGRATION = '005-species-wave2'

export interface Wave2Row { id: string; slug: string; name: string; rarity: 'white' | 'blue' | 'gold'; body: string; palette: string; power: string | null; powerText: string | null; teen: number; adult: number; elite: number; sort: number }

export const WAVE2: Wave2Row[] = [
  { id: 'sp_duck', slug: 'duck', name: 'Duck', rarity: 'white', body: 'body_round_small', palette: 'sunny_yellow', power: null, powerText: null, teen: 80, adult: 240, elite: 600, sort: 60 },
  { id: 'sp_goat', slug: 'goat', name: 'Goat', rarity: 'white', body: 'body_round_tall', palette: 'cream_tan', power: null, powerText: null, teen: 80, adult: 240, elite: 600, sort: 61 },
  { id: 'sp_puffin', slug: 'puffin', name: 'Puffin', rarity: 'blue', body: 'body_round_small', palette: 'ink_white_orange', power: null, powerText: null, teen: 120, adult: 320, elite: 720, sort: 62 },
  { id: 'sp_toucan', slug: 'toucan', name: 'Toucan', rarity: 'blue', body: 'body_round_small', palette: 'ink_gold_blue', power: null, powerText: null, teen: 120, adult: 320, elite: 720, sort: 63 },
  { id: 'sp_fennec', slug: 'fennec', name: 'Fennec Fox', rarity: 'blue', body: 'body_round_tall', palette: 'sand_peach', power: null, powerText: null, teen: 120, adult: 320, elite: 720, sort: 64 },
  { id: 'sp_scorpion', slug: 'scorpion', name: 'Scorpion', rarity: 'blue', body: 'body_round_wide', palette: 'rust_orange', power: null, powerText: null, teen: 120, adult: 320, elite: 720, sort: 65 },
  { id: 'sp_narwhal', slug: 'narwhal', name: 'Narwhal', rarity: 'gold', body: 'body_round_large', palette: 'sea_blue', power: null, powerText: null, teen: 150, adult: 380, elite: 820, sort: 66 },
  { id: 'sp_unicorn', slug: 'unicorn', name: 'Unicorn', rarity: 'gold', body: 'body_round_tall', palette: 'rainbow_pearl', power: null, powerText: null, teen: 150, adult: 380, elite: 820, sort: 67 },
]

export function ensureSpeciesWave2(db: Database): { inserted: number } {
  const has = db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'species'").get()
  if (!has) return { inserted: 0 }
  let inserted = 0
  db.transaction(() => {
    const ins = db.query(
      `INSERT OR IGNORE INTO species (id, slug, display_name, family, rarity, is_starter, is_drawable, variant_of, svg_body_key, palette_key, power_key, power_description, stage_teen_ep, stage_adult_ep, stage_elite_ep, sort_order)
       VALUES (?, ?, ?, 'draw_pool', ?, 0, 1, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    for (const s of WAVE2) {
      const r = ins.run(s.id, s.slug, s.name, s.rarity, s.body, s.palette, s.power, s.powerText, s.teen, s.adult, s.elite, s.sort)
      inserted += Number(r.changes)
    }
    const hasMig = db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'").get()
    if (hasMig) {
      db.query("INSERT OR IGNORE INTO schema_migrations (version, applied_at, checksum, note) VALUES (?, ?, NULL, 'wave 2 draw-pool species (8)')").run(SPECIES_WAVE2_MIGRATION, new Date().toISOString())
    }
  })()
  return { inserted }
}
