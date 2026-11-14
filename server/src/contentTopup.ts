/**
 * 009-content-topup: idempotent seed rows for EXISTING installs.
 *
 * design/SCHEMA.sql only runs on first boot (fresh DB). The live household DB
 * skips it, so the 2026-11-14 audit additions (8 wave-2 species, 4 yard chores,
 * 4 secret codes) would never land there. Same INSERT OR IGNORE pattern as
 * ensureMarketplaceFull: a second pass changes nothing, and no user data is
 * ever touched. Outfit/prize additions ride ensureMarketplaceFull (NEW_OUTFITS).
 */
import type { Database } from 'bun:sqlite'

const WAVE2_SPECIES: Array<[string, string, string, string, string, number, number, string | null, string, string, string, string, number, number, number, number]> = [
  ['sp_duck', 'duck', 'Duck', 'draw_pool', 'white', 0, 1, null, 'body_round_wide', 'sunny_yellow', 'waddle', 'Quack-boosts one chore per day', 80, 240, 600, 61],
  ['sp_goat', 'goat', 'Goat', 'draw_pool', 'white', 0, 1, null, 'body_round_tall', 'cream_wool', 'headbutt', 'Cleats clutter into order: +10% on big chores', 80, 240, 600, 62],
  ['sp_puffin', 'puffin', 'Puffin', 'draw_pool', 'blue', 0, 1, null, 'body_round_small', 'arctic_splash', 'ice_breaker', 'One extra deep-clean window per month', 250, 750, 2000, 63],
  ['sp_toucan', 'toucan', 'Toucan', 'draw_pool', 'blue', 0, 1, null, 'body_round_long', 'tropic_pop', 'big_bill', 'Carries a very big to-do list', 250, 750, 2000, 64],
  ['sp_fennec', 'fennec', 'Fennec Fox', 'draw_pool', 'blue', 0, 1, null, 'body_round_small', 'desert_sand', 'satellite_ears', 'Hears the snack drawer: +1 free snack on 5-day streaks', 250, 750, 2000, 65],
  ['sp_scorpion', 'scorpion', 'Scorpion', 'draw_pool', 'blue', 0, 1, null, 'body_round_large', 'amber_glow', 'pinch_proof', 'Blocks one send-back per week', 250, 750, 2000, 66],
  ['sp_narwhal', 'narwhal', 'Narwhal', 'draw_pool', 'gold', 0, 1, null, 'body_blob', 'deep_sea', 'tusk_sweep', 'Spears dust bunnies: +25% deep-clean bonus', 500, 1500, 4000, 67],
  ['sp_unicorn', 'unicorn', 'Unicorn Foal', 'draw_pool', 'gold', 0, 1, null, 'body_round_large', 'candy_mane', 'sparkle_trail', 'One boosted draw per week', 500, 1500, 4000, 68],
]

export function ensureContentTopup(db: Database): { applied: boolean } {
  const has = db
    .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('species','chores','secret_codes','room_bundles')")
    .all() as Array<{ name: string }>
  if (has.length < 4) return { applied: false }
  const ts = new Date().toISOString()

  const tx = db.transaction(() => {
    // 1. wave-2 species (audit gap 1)
    const insSpecies = db.query(
      `INSERT OR IGNORE INTO species (id, slug, display_name, family, rarity, is_starter, is_drawable, variant_of,
                                       svg_body_key, palette_key, power_key, power_description,
                                       stage_teen_ep, stage_adult_ep, stage_elite_ep, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    for (const s of WAVE2_SPECIES) insSpecies.run(...s)

    // 2. yard chores (audit gap 6) — same shape seed.ts writes on fresh installs
    const yardOf = db.query("SELECT id FROM room_bundles WHERE room_tag = 'yard'").get() as { id: string } | null
    const insChore = db.query(
      `INSERT OR IGNORE INTO chores (id, title, emoji, room_tag, bundle_id, points_base, deep_clean_bonus,
                                      detailed_instructions, steps_json, deep_clean_tasks_json, is_daily, big_chore,
                                      repeat_policy, max_claims_per_day, deep_clean_enabled, deep_clean_window_start,
                                      deep_clean_window_end, estimated_minutes, focus_hint, icon_color, sort_order,
                                      is_active, created_at, updated_at)
       VALUES (?, ?, ?, 'yard', ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, NULL, NULL, ?, ?, ?, 40, 1, ?, ?)`,
    )
    const insItem = db.query(
      'INSERT OR IGNORE INTO chore_checklist_items (id, chore_id, position, text, is_required) VALUES (?, ?, ?, ?, 1)',
    )
    const yard: Array<[string, string, string, number, number, string[], string[], boolean, string, number, string, string]> = [
      ['take_bins_out', 'Take the bins out', '🗑️', 10, 0,
        ['Check both bins are not too heavy', 'Roll them to the curb', 'Put the lids on tight', 'Come back and close the gate'],
        ['bins at the curb', 'lids closed', 'nothing left on the grass'], false, 'weekly', 5, 'Bins first. Then done.', '#2FD3B4'],
      ['water_plants', 'Water the garden plants', '🪴', 12, 0,
        ['Fill the watering can', 'Water each pot until the soil is damp', 'Check for dry corners', 'Roll the hose back up'],
        ['soil is damp in every pot', 'no puddles on the patio', 'hose rolled back up'], false, 'weekly', 8, 'One pot at a time.', '#7BC47F'],
      ['sweep_patio', 'Sweep the patio', '🧹', 15, 0,
        ['Pick up toys and shoes first', 'Sweep from the house outward', 'Sweep around the furniture legs', 'Bin the pile'],
        ['patio swept', 'furniture legs clear', 'pile binned'], false, 'weekly', 10, 'One slab at a time.', '#FBBF24'],
      ['mow_yard', 'Help mow the yard (with a parent)', '🌿', 35, 15,
        ['Pick up toys and sticks first', 'Walk the yard with the parent running the mower', 'Rake the clippings into a pile', 'Put clippings in the green bin'],
        ['toys picked up before mowing', 'clippings raked into the bin', 'hose coil hung up'], true, 'weekly', 30, 'Toys first, then mow.', '#7BC47F'],
    ]
    let pos = 0
    for (const [id, title, emoji, points, deepBonus, steps, checklist, big, repeat, minutes, focus, color] of yard) {
      insChore.run(
        id, title, emoji, yardOf?.id ?? null, points, deepBonus,
        `${title}. Work through the steps calmly — you can take a break between steps.`,
        JSON.stringify(steps), JSON.stringify(big ? ['Edge along the fence line', 'Sweep the clippings off the patio'] : []),
        0, big ? 1 : 0, repeat, big ? 1 : 0, minutes, focus, color, ts, ts,
      )
      let i = 0
      for (const line of checklist) {
        insItem.run(`cci_${id}_${i}`, id, i + 1, line)
        i++
      }
      pos++
    }

    // 3. secret codes (audit gap 8)
    const insCode = db.query(
      `INSERT OR IGNORE INTO secret_codes (id, code, label, location_note, hint, room_tag, cp_reward, ep_reward,
                                            sc_reward, draw_tickets_reward, redemption_mode, per_user_limit,
                                            max_redemptions, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    )
    const codes: Array<[string, string, string, string, string, string, number, number, number, number, string, number, number | null]> = [
      ['sc_fridge5', 'FRIDGE5', 'Fridge Magnet Fortune', 'Behind the fridge magnets', 'Check the big fridge door.', 'kitchen', 30, 30, 30, 0, 'per_child', 1, null],
      ['sc_pantry3', 'PANTRY3', 'Pantry Stash', 'Top shelf, behind the cereal', 'It is up high.', 'kitchen', 40, 40, 40, 1, 'single_use', 1, 1],
      ['sc_towel2', 'TOWEL2', 'Towel Rack Token', 'Under the folded towels', 'Second shelf, laundry.', 'laundry', 35, 35, 35, 0, 'per_child', 1, null],
      ['sc_garden7', 'GARDEN7', 'Gnome Garden Cache', 'Under the garden gnome', 'Check the gnome.', 'yard', 60, 60, 60, 0, 'per_child', 1, null],
    ]
    for (const c of codes) insCode.run(...c, ts, ts)
  })

  tx()
  return { applied: true }
}
