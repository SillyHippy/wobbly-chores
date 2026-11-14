/**
 * 002-marketplace-fullness: additive, idempotent catalogue top-up.
 *
 * Runs on every boot (fresh installs AND the live household DB). Every statement is guarded by
 * INSERT OR IGNORE / a WHERE that only matches the legacy value, so a second pass changes nothing,
 * and no ledger, inventory, redemption or pet row is ever touched.
 *
 * Result: 20 new outfits, 7 new prizes, and every sellable outfit is also a redeemable shelf SKU
 * (`pz_<outfit id>`), so `POST /store/redeem` can sell the whole closet catalogue.
 */
import type { Database } from 'bun:sqlite'

export interface NewOutfit {
  id: string
  slug: string
  name: string
  category: 'hat' | 'face' | 'back' | 'outfit' | 'aura' | 'house' | 'consumable' | 'skin'
  slot: string
  applies: 'pet' | 'avatar' | 'both' | 'house'
  rarity: 'white' | 'blue' | 'gold' | 'purple'
  price: number
  svg: string
  color: string
  sort: number
  blurb: string
  consumable?: boolean
  /** Row exists but is NOT sold: the client has no avatar-skin renderer yet, and we never sell what cannot be seen. */
  hidden?: boolean
}

export const NEW_OUTFITS: NewOutfit[] = [
  { id: 'of_hat_disco_night', slug: 'disco-hat-night', name: 'Disco Hat — Midnight', category: 'hat', slot: 'head', applies: 'both', rarity: 'blue', price: 70, svg: 'acc_disco_hat', color: '#2B2D42', sort: 100, blurb: 'Spins purple when the lights go down.' },
  { id: 'of_hat_jelly_blue', slug: 'jelly-hat-blue', name: 'Jelly Hat — Blue Raspberry', category: 'hat', slot: 'head', applies: 'both', rarity: 'blue', price: 65, svg: 'acc_jelly_hat', color: '#49A6FF', sort: 101, blurb: 'Wobbles like real jelly. Does not taste like it.' },
  { id: 'of_hat_chef_berry', slug: 'chef-hat-berry', name: 'Chef Hat — Strawberry', category: 'hat', slot: 'head', applies: 'both', rarity: 'white', price: 45, svg: 'acc_chef_hat', color: '#FF7BB0', sort: 102, blurb: 'For the kid who runs the kitchen.' },
  { id: 'of_hat_miner_copper', slug: 'miner-hat-copper', name: 'Miner Hat — Copper', category: 'hat', slot: 'head', applies: 'both', rarity: 'white', price: 40, svg: 'acc_miner_hat', color: '#C97B3C', sort: 103, blurb: 'A little lamp, a lot of digging.' },
  { id: 'of_hat_cheese_pepper', slug: 'cheese-hat-pepper', name: 'Cheese Hat — Pepper Jack', category: 'hat', slot: 'head', applies: 'both', rarity: 'gold', price: 115, svg: 'acc_cheese_hat', color: '#F2C14E', sort: 104, blurb: 'Spicy cheese. Still a hat.' },
  { id: 'of_face_heart_shades', slug: 'heart-shades', name: 'Heart Shades', category: 'face', slot: 'face', applies: 'both', rarity: 'white', price: 35, svg: 'acc_sunglasses', color: '#FF7BB0', sort: 120, blurb: 'Everything looks like a valentine.' },
  { id: 'of_face_pixel_glasses', slug: 'pixel-glasses', name: 'Pixel Glasses', category: 'face', slot: 'face', applies: 'both', rarity: 'blue', price: 60, svg: 'acc_nerd_glasses', color: '#2FD3B4', sort: 121, blurb: 'You can see the pixels now.' },
  { id: 'of_back_gold_cape', slug: 'gold-cape', name: 'Gold Cape', category: 'back', slot: 'back', applies: 'both', rarity: 'gold', price: 130, svg: 'acc_cape', color: '#E0B84C', sort: 140, blurb: 'Heavy. Shiny. Worth it.' },
  { id: 'of_back_night_wings', slug: 'night-wings', name: 'Night Wings', category: 'back', slot: 'back', applies: 'both', rarity: 'gold', price: 145, svg: 'acc_wings', color: '#6C5CE7', sort: 141, blurb: 'Glitter that only shows up at night.' },
  { id: 'of_outfit_hoodie_sunset', slug: 'sunset-hoodie', name: 'Sunset Hoodie', category: 'outfit', slot: 'body', applies: 'both', rarity: 'white', price: 50, svg: 'acc_hoodie', color: '#FF6B3D', sort: 160, blurb: 'Warm colours for cold mornings.' },
  { id: 'of_outfit_hoodie_forest', slug: 'forest-hoodie', name: 'Forest Hoodie', category: 'outfit', slot: 'body', applies: 'both', rarity: 'blue', price: 65, svg: 'acc_hoodie', color: '#7BC47F', sort: 161, blurb: 'Smells like outside. Looks like it too.' },
  { id: 'of_outfit_ninja', slug: 'ninja-suit', name: 'Ninja Suit', category: 'outfit', slot: 'body', applies: 'both', rarity: 'blue', price: 85, svg: 'acc_ninja', color: '#242038', sort: 162, blurb: 'You were never here.' },
  { id: 'of_outfit_labcoat', slug: 'lab-coat', name: 'Lab Coat', category: 'outfit', slot: 'body', applies: 'both', rarity: 'white', price: 45, svg: 'acc_labcoat', color: '#F8F9FA', sort: 163, blurb: 'For experiments. Mostly slime.' },
  { id: 'of_aura_frost', slug: 'frost-aura', name: 'Frost Aura', category: 'aura', slot: 'aura', applies: 'both', rarity: 'purple', price: 200, svg: 'fx_frost_aura', color: '#A5D8FF', sort: 180, blurb: 'Snow that follows you around.' },
  { id: 'of_aura_sparkle_storm', slug: 'sparkle-storm', name: 'Sparkle Storm', category: 'aura', slot: 'aura', applies: 'both', rarity: 'gold', price: 150, svg: 'fx_sparkle', color: '#FFD43B', sort: 181, blurb: 'All the glitter, all at once.' },
  { id: 'of_house_castle_night', slug: 'castle-night', name: 'Castle House — Night', category: 'house', slot: 'room', applies: 'house', rarity: 'purple', price: 210, svg: 'house_castle', color: '#2B2D42', sort: 200, blurb: 'Same castle. Lights off.' },
  { id: 'of_house_dome', slug: 'dome-house', name: 'Underwater Dome', category: 'house', slot: 'room', applies: 'house', rarity: 'gold', price: 165, svg: 'house_dome', color: '#7FD1DE', sort: 201, blurb: 'A glass dome on the sea floor. Fish included.' },
  { id: 'of_food_cake', slug: 'birthday-cake', name: 'Birthday Cake Slice', category: 'consumable', slot: 'none', applies: 'pet', rarity: 'white', price: 12, svg: 'item_cake', color: '#FF9AA2', sort: 220, blurb: 'A tiny cake, just for your pet.', consumable: true },
  // Gap 9 — food variety (all reuse the gourmet bowl art with distinct tints)
  { id: 'of_food_breakfast', slug: 'breakfast-bowl', name: 'Breakfast Bowl', category: 'consumable', slot: 'none', applies: 'pet', rarity: 'white', price: 6, svg: 'item_gourmet', color: '#FFD59E', sort: 221, blurb: 'Sunny-side up and warm.', consumable: true },
  { id: 'of_food_popcorn', slug: 'popcorn-box', name: 'Popcorn Box', category: 'consumable', slot: 'none', applies: 'pet', rarity: 'white', price: 5, svg: 'item_gourmet', color: '#FFF8DC', sort: 222, blurb: 'Extra butter. Extra loud.', consumable: true },
  { id: 'of_food_icecream', slug: 'ice-cream-cone', name: 'Ice Cream Cone', category: 'consumable', slot: 'none', applies: 'pet', rarity: 'white', price: 8, svg: 'item_gourmet', color: '#FFF3E0', sort: 223, blurb: 'Melts fast. Eat it faster.', consumable: true },
  { id: 'of_food_sushi', slug: 'sushi-platter', name: 'Sushi Platter', category: 'consumable', slot: 'none', applies: 'pet', rarity: 'blue', price: 20, svg: 'item_gourmet', color: '#FF9E8A', sort: 224, blurb: 'Fancy rolls for a fancy pet.', consumable: true },
  // Gap 3 — Fun Stuff toys (category 'outfit' + slot 'none' fit the DB CHECK; sectionOf routes toy slugs to Fun Stuff)
  { id: 'of_toy_ball', slug: 'toy-ball', name: 'Bouncy Ball', category: 'outfit', slot: 'none', applies: 'pet', rarity: 'white', price: 30, svg: 'acc_toy_ball', color: '#FF6B3D', sort: 240, blurb: 'Boing. Boing. Boing.' },
  { id: 'of_toy_kite', slug: 'toy-kite', name: 'Backyard Kite', category: 'outfit', slot: 'none', applies: 'pet', rarity: 'white', price: 45, svg: 'acc_toy_kite', color: '#49A6FF', sort: 241, blurb: 'Chases the wind all afternoon.' },
  { id: 'of_toy_yoyo', slug: 'toy-yo-yo', name: 'Glow Yo-Yo', category: 'outfit', slot: 'none', applies: 'pet', rarity: 'blue', price: 70, svg: 'acc_toy_yoyo', color: '#2FD3B4', sort: 242, blurb: 'Sleeps at the bottom of the string.' },
  { id: 'of_toy_skate', slug: 'toy-skateboard', name: 'Tiny Skateboard', category: 'outfit', slot: 'none', applies: 'pet', rarity: 'blue', price: 85, svg: 'acc_toy_skate', color: '#8B5CF6', sort: 243, blurb: 'Kickflip practice on the patio.' },
  { id: 'of_toy_drum', slug: 'toy-drum', name: 'Kitchen Drum Kit', category: 'outfit', slot: 'none', applies: 'pet', rarity: 'gold', price: 130, svg: 'acc_toy_drum', color: '#F2C14E', sort: 244, blurb: 'Pots, pans, and a whole lot of noise.' },
  { id: 'of_toy_bubble', slug: 'toy-bubble-wand', name: 'Bubble Wand', category: 'outfit', slot: 'none', applies: 'pet', rarity: 'white', price: 25, svg: 'acc_toy_bubble', color: '#7DD3FC', sort: 245, blurb: 'One wand, a hundred bubbles.' },
  { id: 'of_skin_neon', slug: 'neon-skin', name: 'Neon Skin', category: 'skin', slot: 'skin', applies: 'avatar', rarity: 'gold', price: 125, svg: 'av_neon', color: '#39FF14', sort: 230, blurb: 'Glows in the dark. Sort of.', hidden: true },
  { id: 'of_skin_galaxy', slug: 'galaxy-skin', name: 'Galaxy Skin', category: 'skin', slot: 'skin', applies: 'avatar', rarity: 'purple', price: 195, svg: 'av_galaxy', color: '#8B5CF6', sort: 231, blurb: 'You are made of stars now.', hidden: true },
]

interface NewPrize {
  id: string
  slug: string
  name: string
  description: string
  section: 'digital' | 'real_life' | 'cash'
  kind: 'privilege' | 'physical' | 'cash'
  price: number
  minTier: string
  cashCents?: number
  perUserLimit?: number
  emoji: string
  sort: number
}

export const NEW_PRIZES: NewPrize[] = [
  { id: 'pr_movie_night', slug: 'movie-night-pick', name: 'Pick Movie Night', description: 'You pick what the family watches on movie night.', section: 'digital', kind: 'privilege', price: 70, minTier: 'bronze', emoji: '🎬', sort: 13 },
  { id: 'pr_late_bedtime', slug: 'late-bedtime-30', name: '+30 Min Later Bedtime', description: 'Thirty extra minutes before lights out, one night.', section: 'digital', kind: 'privilege', price: 90, minTier: 'bronze', perUserLimit: 1, emoji: '🌙', sort: 14 },
  { id: 'pr_game_night', slug: 'family-game-night', name: 'Pick Family Game Night', description: 'You choose the board game. Everyone plays it.', section: 'real_life', kind: 'privilege', price: 300, minTier: 'silver', emoji: '🎲', sort: 22 },
  { id: 'pr_ice_cream', slug: 'ice-cream-run', name: '$10 Ice Cream Run', description: 'A family ice cream trip, up to $10.', section: 'real_life', kind: 'physical', price: 1000, minTier: 'silver', cashCents: 1000, perUserLimit: 1, emoji: '🍦', sort: 23 },
  { id: 'pr_skip_chore', slug: 'skip-one-chore', name: 'Skip One Chore', description: 'One chore off your board, once. A parent picks which.', section: 'real_life', kind: 'privilege', price: 200, minTier: 'silver', perUserLimit: 2, emoji: '😴', sort: 24 },
  { id: 'pr_cash_1', slug: 'cash-1', name: '$1 Cash Payout', description: 'One real dollar, handed over by a parent.', section: 'cash', kind: 'cash', price: 100, minTier: 'silver', cashCents: 100, emoji: '💵', sort: 32 },
  { id: 'pr_cash_20', slug: 'cash-20', name: '$20 Cash Payout', description: 'Twenty real dollars. The big one.', section: 'cash', kind: 'cash', price: 2000, minTier: 'gold', cashCents: 2000, perUserLimit: 1, emoji: '💵', sort: 33 },
]

export const MARKETPLACE_MIGRATION = '002-marketplace-fullness'

export function ensureMarketplaceFull(db: Database): { applied: boolean } {
  const has = db
    .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('outfits','store_prizes','schema_migrations')")
    .all() as Array<{ name: string }>
  if (has.length < 3) return { applied: false }
  const marker = db.query('SELECT version FROM schema_migrations WHERE version = ?').get(MARKETPLACE_MIGRATION)
  const ts = new Date().toISOString()
  const tx = db.transaction(() => {
    // 1. catalogue corrections (only match the legacy value)
    db.query("UPDATE outfits SET category = 'back' WHERE id = 'of_outfit_sword' AND category = 'outfit'").run()
    db.query("UPDATE outfits SET price_sc = 150 WHERE id = 'of_house_castle' AND price_sc = 120").run()

    // 2. new outfits
    const ins = db.query(
      `INSERT OR IGNORE INTO outfits (id, slug, name, category, layer_slot, applies_to, rarity, price_sc, min_tier,
                                      is_consumable, effect_json, svg_key, color_hex, store_visible, drawable,
                                      is_active, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, '{}', ?, ?, ?, 0, 1, ?, ?)`,
    )
    for (const o of NEW_OUTFITS) {
      ins.run(o.id, o.slug, o.name, o.category, o.slot, o.applies, o.rarity, o.price, o.consumable ? 1 : 0, o.svg, o.color, o.hidden ? 0 : 1, o.sort, ts)
    }

    // 3. price-band tier gating for everything that is actually for sale (only rows that have no gate yet)
    db.query(
      `UPDATE outfits SET min_tier = CASE
         WHEN category = 'consumable' THEN 'bronze'
         WHEN price_sc <= 75  THEN 'bronze'
         WHEN price_sc <= 140 THEN 'silver'
         WHEN price_sc <= 170 THEN 'gold'
         ELSE 'platinum' END
       WHERE price_sc > 0 AND min_tier IS NULL`,
    ).run()

    // 4. new non-cosmetic prizes
    const insPrize = db.query(
      `INSERT OR IGNORE INTO store_prizes (id, slug, name, description, section, kind, outfit_id, price_sc, min_tier,
                                           cash_value_cents, stock, per_user_limit, requires_fulfillment, emoji,
                                           sort_order, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, NULL, ?, ?, ?, ?, 1, ?, ?)`,
    )
    for (const p of NEW_PRIZES) {
      // Digital privileges are handed over by a parent; every real-life/cash row needs fulfilment.
      insPrize.run(p.id, p.slug, p.name, p.description, p.section, p.kind, p.price, p.minTier, p.cashCents ?? null, p.perUserLimit ?? null, 1, p.emoji, p.sort, ts, ts)
    }

    // 5. every sellable outfit is also a redeemable shelf SKU (idempotent: only fills gaps)
    const blurbs = new Map(NEW_OUTFITS.map((o) => [o.id, o.blurb]))
    const missing = db
      .query(
        `SELECT o.* FROM outfits o
         WHERE o.is_active = 1 AND o.store_visible = 1 AND o.price_sc > 0
           AND o.slug NOT IN (SELECT slug FROM store_prizes)
           AND NOT EXISTS (SELECT 1 FROM store_prizes p WHERE p.outfit_id = o.id)`,
      )
      .all() as any[]
    const emojiFor: Record<string, string> = { hat: '🎩', face: '🕶️', back: '🦸', outfit: '👕', aura: '✨', house: '🏠', consumable: '🍪', skin: '🎨' }
    const insSku = db.query(
      `INSERT OR IGNORE INTO store_prizes (id, slug, name, description, section, kind, outfit_id, price_sc, min_tier,
                                           cash_value_cents, stock, per_user_limit, requires_fulfillment, emoji,
                                           sort_order, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'digital', 'cosmetic', ?, ?, ?, NULL, NULL, NULL, 0, ?, ?, 1, ?, ?)`,
    )
    for (const o of missing) {
      const desc = blurbs.get(o.id) ?? (o.category === 'house' ? 'A new home for your pet.' : 'Wear it on your pet or your avatar.')
      insSku.run(`pz_${o.id}`, o.slug, o.name, desc, o.id, o.price_sc, o.min_tier ?? 'bronze', emojiFor[o.category] ?? '🎁', 1000 + o.sort_order, ts, ts)
    }

    // 6. a cosmetic prize never disagrees with its outfit's gate
    db.query(
      `UPDATE store_prizes SET min_tier = (SELECT o.min_tier FROM outfits o WHERE o.id = store_prizes.outfit_id)
       WHERE kind = 'cosmetic' AND outfit_id IS NOT NULL AND id LIKE 'pz\\_%' ESCAPE '\\'
         AND (SELECT o.min_tier FROM outfits o WHERE o.id = store_prizes.outfit_id) IS NOT NULL`,
    ).run()

    db.query("INSERT OR IGNORE INTO schema_migrations (version, applied_at, checksum, note) VALUES (?, ?, NULL, 'marketplace full at launch')").run(MARKETPLACE_MIGRATION, ts)
  })
  tx()
  return { applied: !marker }
}
