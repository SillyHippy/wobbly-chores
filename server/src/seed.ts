/**
 * First-boot seed: household users, streaks, the starter chore board, the
 * cosmetic catalog, the store shelf, and two treasure-hunt codes.
 *
 * Everything here runs exactly once (when `users` is empty). The base catalog
 * (tiers, config, rooms, species, starter outfits) is inserted by SCHEMA.sql.
 */
import type { Database } from 'bun:sqlite'
import { markFixtureHouseholdClaimed } from './household'

const nowIso = () => new Date().toISOString()
const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`

interface SeedUser {
  id: string
  username: string
  displayName: string
  role: 'admin' | 'coadmin' | 'member'
  /** Only used when SEED_FIXED_PINS=1 (tests/CI). Production seeds get a random PIN. */
  pin: string
  accent: string
  avatar: string
  birthYear: number | null
}

const USERS: SeedUser[] = [
  { id: 'u_joseph', username: 'joseph', displayName: 'Joseph', role: 'admin', pin: '730111', accent: '#FF6B3D', avatar: 'av_crown', birthYear: null },
  { id: 'u_kimberly', username: 'kimberly', displayName: 'Kimberly', role: 'coadmin', pin: '730222', accent: '#FF7BB0', avatar: 'av_sparkle', birthYear: null },
  { id: 'u_tristan', username: 'tristan', displayName: 'Tristan', role: 'member', pin: '730333', accent: '#8B5CF6', avatar: 'av_book', birthYear: 2010 },
  { id: 'u_jackson', username: 'jackson', displayName: 'Jackson', role: 'member', pin: '730444', accent: '#49A6FF', avatar: 'av_rocket', birthYear: 2015 },
  { id: 'u_isabella', username: 'isabella', displayName: 'Isabella', role: 'member', pin: '730555', accent: '#2FD3B4', avatar: 'av_axolotl', birthYear: 2016 },
]

/**
 * Seeded credentials.
 *
 * There are no preassigned PINs any more (login-simplification.md): outside the test
 * runner, every seeded person gets an unusable random hash (the secret is discarded,
 * never written anywhere), `must_change_pin=1`, and the login-model migration marks
 * them `pending`. The owner claims the household with the one-time bootstrap code in
 * `HOUSEHOLD-BOOTSTRAP.txt` (0600, beside the DB) and everyone else joins by invite.
 * Fixed PINs exist only for the deterministic test fixture.
 */
function makePin(): string {
  // Not a PIN anyone can type: 32 random bytes, hashed, then thrown away.
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

// Fixed PINs are honoured ONLY under the test runner (bun sets NODE_ENV=test), so a stray env var can never ship 111111.. in production.
const FIXED_PINS = process.env.SEED_FIXED_PINS === '1' && process.env.NODE_ENV === 'test'
const PINS: Record<string, string> = Object.fromEntries(
  USERS.map((u) => [u.username, FIXED_PINS ? u.pin : makePin()]),
)

interface SeedChore {
  id: string
  title: string
  emoji: string
  room: string
  points: number
  deepBonus?: number
  steps: string[]
  checklist: string[]
  deepTasks?: string[]
  isDaily?: boolean
  big?: boolean
  repeat?: 'daily' | 'weekly' | 'once' | 'always'
  minutes?: number
  focusHint?: string
  iconColor: string
  deepEnabled?: boolean
}

const CHORES: SeedChore[] = [
  // --- Living Room ---------------------------------------------------------
  {
    id: 'vacuum_living',
    title: 'Vacuum the living room',
    emoji: '🧹',
    room: 'living_room',
    points: 20,
    deepBonus: 10,
    steps: ['Move the couch out a little', 'Vacuum the open floor in rows', 'Vacuum under the couch', 'Push the couch back'],
    checklist: ['couch moved out, floor visible under it', 'cat tree base free of hair', 'no crumbs along the baseboards'],
    deepTasks: ['Vacuum under the couch', 'Vacuum under the coffee table', 'Vacuum the cat tree base'],
    isDaily: true,
    minutes: 12,
    focusHint: 'Start with the couch. Just the couch.',
    iconColor: '#8B5CF6',
    deepEnabled: true,
  },
  {
    id: 'clean_couch',
    title: 'Clean the couch',
    emoji: '🛋️',
    room: 'living_room',
    points: 15,
    deepBonus: 8,
    steps: ['Take the cushions off', 'Vacuum crumbs from the seams', 'Wipe the frame with a damp cloth', 'Put cushions back neatly'],
    checklist: ['cushions lifted and coins removed', 'crumbs vacuumed from seams', 'blanket folded on the arm'],
    deepTasks: ['Vacuum under every cushion', 'Wipe the wooden frame'],
    isDaily: true,
    minutes: 10,
    focusHint: 'One cushion at a time.',
    iconColor: '#F97316',
    deepEnabled: true,
  },
  {
    id: 'dust_living',
    title: 'Dust the living room',
    emoji: '✨',
    room: 'living_room',
    points: 12,
    steps: ['Grab a microfiber cloth', 'Dust the shelf top to bottom', 'Dust the lamp and picture frames', 'Put the cloth in the laundry'],
    checklist: ['shelf tops clear of dust', 'picture frames smudge-free', 'lamp base dusted'],
    isDaily: true,
    minutes: 8,
    focusHint: 'Top shelf first, then work down.',
    iconColor: '#FBBF24',
  },
  {
    id: 'wipe_tv',
    title: 'Wipe the TV screen and stand',
    emoji: '📺',
    room: 'living_room',
    points: 10,
    steps: ['Use a dry cloth on the screen', 'Wipe gently in circles', 'Dust the stand and remotes', 'Put remotes back in the basket'],
    checklist: ['no fingerprints on the screen', 'stand dust-free', 'remotes back in the basket'],
    isDaily: true,
    minutes: 5,
    focusHint: 'Dry cloth only — no spray on the screen.',
    iconColor: '#49A6FF',
  },
  {
    id: 'wipe_baseboards',
    title: 'Wipe all the baseboards',
    emoji: '🧽',
    room: 'living_room',
    points: 35,
    deepBonus: 15,
    steps: ['Start at the hallway corner', 'Wipe along the wall in arm-length sections', 'Rinse the cloth when it turns grey', 'Finish the last wall and check corners'],
    checklist: ['all baseboards in the living room wiped', 'hallway baseboards wiped', 'corners have no grey line'],
    deepTasks: ['Baseboards behind the couch', 'Hallway corners', 'Under the window sill'],
    isDaily: false,
    big: true,
    repeat: 'weekly',
    minutes: 25,
    focusHint: 'Pick one wall. Just one wall.',
    iconColor: '#2FD3B4',
    deepEnabled: true,
  },
  {
    id: 'wipe_windows',
    title: 'Wipe the windows',
    emoji: '🪟',
    room: 'living_room',
    points: 25,
    deepBonus: 10,
    steps: ['Spray the glass lightly', 'Wipe top to bottom', 'Buff the streaks with a dry cloth', 'Wipe the sill'],
    checklist: ['glass is streak-free', 'window sill dust-free', 'no smudges at the corners'],
    deepTasks: ['Window tracks', 'Between the glass and the screen'],
    isDaily: false,
    repeat: 'weekly',
    minutes: 20,
    focusHint: 'One window at a time.',
    iconColor: '#7FD1DE',
    deepEnabled: true,
  },

  // --- Kitchen -------------------------------------------------------------
  {
    id: 'unload_dishwasher',
    title: 'Unload the dishwasher',
    emoji: '🍽️',
    room: 'kitchen',
    points: 10,
    steps: ['Open the dishwasher', 'Stack plates in the cupboard', 'Put cups and cutlery away', 'Close the door'],
    checklist: ['all clean dishes put away', 'dishwasher is empty', 'no water sitting in cups'],
    isDaily: true,
    minutes: 8,
    focusHint: 'Plates first, then cups.',
    iconColor: '#49A6FF',
  },
  {
    id: 'wipe_counters',
    title: 'Wipe the kitchen counters',
    emoji: '🧼',
    room: 'kitchen',
    points: 15,
    deepBonus: 8,
    steps: ['Clear the counter', 'Spray and wipe the surface', 'Wipe the sink rim', 'Clear the stovetop'],
    checklist: ['crumbs off the counters', 'sink rim wiped', 'stovetop clear'],
    deepTasks: ['Behind the toaster', 'Under the dish rack'],
    isDaily: true,
    minutes: 10,
    focusHint: 'Clear one section at a time.',
    iconColor: '#FF7BB0',
    deepEnabled: true,
  },
  {
    id: 'sweep_kitchen',
    title: 'Sweep the kitchen floor',
    emoji: '🧹',
    room: 'kitchen',
    points: 15,
    steps: ['Move the chairs out', 'Sweep from the corners inward', 'Sweep under the table', 'Dump crumbs in the bin'],
    checklist: ['floor corners clean', 'under the table swept', 'crumbs in the bin not the sink'],
    isDaily: true,
    minutes: 10,
    focusHint: 'Corners first, then the middle.',
    iconColor: '#FBBF24',
  },

  // --- Bedroom -------------------------------------------------------------
  {
    id: 'make_bed',
    title: 'Make your bed',
    emoji: '🛏️',
    room: 'bedroom',
    points: 10,
    steps: ['Pull the sheet smooth', 'Puff the pillows', 'Pull the blanket up', 'Smooth the wrinkles'],
    checklist: ['pillows straight', 'blanket smooth', 'no clothes on the bed'],
    isDaily: true,
    minutes: 5,
    focusHint: 'Sheet, pillows, blanket. Done.',
    iconColor: '#8B5CF6',
  },
  {
    id: 'tidy_room',
    title: 'Tidy your room',
    emoji: '🧺',
    room: 'bedroom',
    points: 20,
    steps: ['Pick up clothes off the floor', 'Put dirty clothes in the hamper', 'Clear the desk', 'Put everything back in its spot'],
    checklist: ['floor is clear', 'desk is clear', 'dirty clothes in the hamper'],
    isDaily: true,
    minutes: 15,
    focusHint: 'Start with the floor. Only the floor.',
    iconColor: '#2FD3B4',
  },
  {
    id: 'change_sheets',
    title: 'Change your sheets',
    emoji: '🛏️',
    room: 'bedroom',
    points: 20,
    steps: ['Strip the old sheets', 'Put them in the hamper', 'Fit the new sheet corners', 'Put on the pillowcases'],
    checklist: ['old sheets in the hamper', 'new sheet corners tucked', 'pillowcases on'],
    isDaily: false,
    repeat: 'weekly',
    minutes: 12,
    focusHint: 'One corner at a time.',
    iconColor: '#FF7BB0',
  },

  // --- Bathroom ------------------------------------------------------------
  {
    id: 'clean_sink',
    title: 'Clean the bathroom sink',
    emoji: '🚿',
    room: 'bathroom',
    points: 15,
    steps: ['Clear the counter', 'Scrub the basin', 'Wipe the faucet', 'Dry the counter'],
    checklist: ['basin has no toothpaste spots', 'faucet is shiny', 'counter is clear'],
    isDaily: true,
    minutes: 8,
    focusHint: 'Basin first. Then the faucet.',
    iconColor: '#49A6FF',
  },
  {
    id: 'scrub_toilet',
    title: 'Scrub the toilet',
    emoji: '🚽',
    room: 'bathroom',
    points: 20,
    deepBonus: 10,
    steps: ['Put cleaner in the bowl', 'Scrub inside the bowl', 'Wipe the seat and lid', 'Wipe the base'],
    checklist: ['bowl is clean', 'seat and lid wiped', 'base has no splashes'],
    deepTasks: ['Behind the toilet', 'Around the floor bolts'],
    isDaily: false,
    repeat: 'weekly',
    minutes: 12,
    focusHint: 'Gloves on, then one part at a time.',
    iconColor: '#8B5CF6',
    deepEnabled: true,
  },
  {
    id: 'wipe_mirror',
    title: 'Wipe the bathroom mirror',
    emoji: '🪞',
    room: 'bathroom',
    points: 10,
    steps: ['Spray the mirror lightly', 'Wipe top to bottom', 'Buff the edges dry'],
    checklist: ['no streaks on the glass', 'edges are clean'],
    isDaily: true,
    minutes: 4,
    focusHint: 'Top to bottom, then stop.',
    iconColor: '#7FD1DE',
  },

  // --- Laundry -------------------------------------------------------------
  {
    id: 'sort_laundry',
    title: 'Sort the laundry',
    emoji: '🧦',
    room: 'laundry',
    points: 10,
    steps: ['Empty the pockets', 'Make a lights pile', 'Make a darks pile', 'Line the baskets up'],
    checklist: ['lights and darks separated', 'pockets are empty', 'baskets lined up'],
    isDaily: true,
    minutes: 8,
    focusHint: 'Lights first. Then darks.',
    iconColor: '#FBBF24',
  },
  {
    id: 'fold_laundry',
    title: 'Fold the laundry',
    emoji: '👕',
    room: 'laundry',
    points: 20,
    steps: ['Sort by person', 'Fold the shirts', 'Pair the socks', 'Stack the piles'],
    checklist: ['shirts folded flat', 'socks paired', 'piles stacked neatly'],
    isDaily: false,
    repeat: 'weekly',
    minutes: 20,
    focusHint: 'One pile at a time.',
    iconColor: '#FF7BB0',
  },
  {
    id: 'put_away_laundry',
    title: 'Put your laundry away',
    emoji: '🚪',
    room: 'laundry',
    points: 15,
    steps: ['Carry your pile to your room', 'Put shirts in the drawer', 'Put socks in the sock drawer', 'Close the drawers'],
    checklist: ['drawers closed', 'closet floor clear', 'hamper is empty'],
    isDaily: true,
    minutes: 10,
    focusHint: 'Drawer by drawer.',
    iconColor: '#2FD3B4',
  },
  // --- Yard (audit Gap 6, 2026-11-14: the yard bundle paid a +30 bonus with zero yard chores) ---
  {
    id: 'take_bins_out',
    title: 'Take the bins out',
    emoji: '🗑️',
    room: 'yard',
    points: 10,
    steps: ['Check both bins are not too heavy', 'Roll them to the curb', 'Put the lids on tight', 'Come back and close the gate'],
    checklist: ['bins at the curb', 'lids closed', 'nothing left on the grass'],
    isDaily: false,
    repeat: 'weekly',
    minutes: 5,
    focusHint: 'Bins first. Then done.',
    iconColor: '#2FD3B4',
  },
  {
    id: 'water_plants',
    title: 'Water the garden plants',
    emoji: '🪴',
    room: 'yard',
    points: 12,
    steps: ['Fill the watering can', 'Water each pot until the soil is damp', 'Check for dry corners', 'Roll the hose back up'],
    checklist: ['soil is damp in every pot', 'no puddles on the patio', 'hose rolled back up'],
    isDaily: false,
    repeat: 'weekly',
    minutes: 8,
    focusHint: 'One pot at a time.',
    iconColor: '#7BC47F',
  },
  {
    id: 'sweep_patio',
    title: 'Sweep the patio',
    emoji: '🧹',
    room: 'yard',
    points: 15,
    steps: ['Pick up toys and shoes first', 'Sweep from the house outward', 'Sweep around the furniture legs', 'Bin the pile'],
    checklist: ['patio swept', 'furniture legs clear', 'pile binned'],
    isDaily: false,
    repeat: 'weekly',
    minutes: 10,
    focusHint: 'One slab at a time.',
    iconColor: '#FBBF24',
  },
  {
    id: 'mow_yard',
    title: 'Help mow the yard (with a parent)',
    emoji: '🌿',
    room: 'yard',
    points: 35,
    deepBonus: 15,
    steps: ['Pick up toys and sticks first', 'Walk the yard with the parent running the mower', 'Rake the clippings into a pile', 'Put clippings in the green bin'],
    checklist: ['toys picked up before mowing', 'clippings raked into the bin', 'hose coil hung up'],
    deepTasks: ['Edge along the fence line', 'Sweep the clippings off the patio'],
    isDaily: false,
    big: true,
    repeat: 'weekly',
    minutes: 30,
    focusHint: 'Toys first, then mow.',
    iconColor: '#7BC47F',
    deepEnabled: true,
  },
]

interface SeedOutfit {
  id: string
  slug: string
  name: string
  category: string
  slot: string
  applies: 'pet' | 'avatar' | 'both' | 'house'
  rarity: 'white' | 'blue' | 'gold' | 'purple'
  price: number
  svg: string
  color: string | null
  visible?: boolean
  drawable?: boolean
  consumable?: boolean
  sort: number
}

const OUTFITS: SeedOutfit[] = [
  // Giant Wobbly starter pack (unlocked by the 800 SC bundle prize or a lucky draw)
  { id: 'of_wobbly_avatar', slug: 'wobbly-avatar', name: 'Wobbly Avatar', category: 'skin', slot: 'skin', applies: 'avatar', rarity: 'gold', price: 0, svg: 'av_wobbly', color: '#FFD43B', visible: false, drawable: false, sort: 20 },
  { id: 'of_jetpack', slug: 'jetpack', name: 'Jetpack', category: 'back', slot: 'back', applies: 'both', rarity: 'gold', price: 0, svg: 'acc_jetpack', color: '#FF6B3D', visible: false, drawable: true, sort: 21 },
  { id: 'of_moon_boots', slug: 'moon-boots', name: 'Moon Boots', category: 'outfit', slot: 'body', applies: 'both', rarity: 'gold', price: 0, svg: 'acc_moon_boots', color: '#C8A2FF', visible: false, drawable: true, sort: 22 },
  { id: 'of_cheese_hat', slug: 'cheese-hat', name: 'Cheese Hat', category: 'hat', slot: 'head', applies: 'both', rarity: 'gold', price: 0, svg: 'acc_cheese_hat', color: '#FFD43B', visible: false, drawable: true, sort: 23 },
  { id: 'of_disco_hat', slug: 'disco-hat', name: 'Disco Hat', category: 'hat', slot: 'head', applies: 'both', rarity: 'blue', price: 0, svg: 'acc_disco_hat', color: '#FF7BB0', visible: false, drawable: true, sort: 24 },
  { id: 'of_jelly_hat', slug: 'jelly-hat', name: 'Jelly Hat', category: 'hat', slot: 'head', applies: 'both', rarity: 'blue', price: 0, svg: 'acc_jelly_hat', color: '#2FD3B4', visible: false, drawable: true, sort: 25 },
  { id: 'of_chef_hat', slug: 'chef-hat', name: 'Chef Hat', category: 'hat', slot: 'head', applies: 'both', rarity: 'white', price: 0, svg: 'acc_chef_hat', color: '#F8F9FA', visible: false, drawable: true, sort: 26 },
  { id: 'of_miner_hat', slug: 'miner-hat', name: 'Miner Hat', category: 'hat', slot: 'head', applies: 'both', rarity: 'white', price: 0, svg: 'acc_miner_hat', color: '#B08D57', visible: false, drawable: true, sort: 27 },

  // Store hats / faces / outfits
  { id: 'of_hat_cowboy', slug: 'cowboy-hat', name: 'Cowboy Hat', category: 'hat', slot: 'head', applies: 'both', rarity: 'white', price: 40, svg: 'acc_cowboy', color: '#B08968', sort: 30 },
  { id: 'of_hat_crown', slug: 'crown', name: 'Gold Crown', category: 'hat', slot: 'head', applies: 'both', rarity: 'gold', price: 120, svg: 'acc_crown', color: '#E0B84C', sort: 31 },
  { id: 'of_hat_wizard', slug: 'wizard-hat', name: 'Wizard Hat', category: 'hat', slot: 'head', applies: 'both', rarity: 'blue', price: 75, svg: 'acc_wizard', color: '#6C5CE7', sort: 32 },
  { id: 'of_face_sunglasses', slug: 'sunglasses', name: 'Sunglasses', category: 'face', slot: 'face', applies: 'both', rarity: 'white', price: 30, svg: 'acc_sunglasses', color: '#1F2933', sort: 33 },
  { id: 'of_face_nerd_glasses', slug: 'nerd-glasses', name: 'Nerd Glasses', category: 'face', slot: 'face', applies: 'both', rarity: 'white', price: 25, svg: 'acc_nerd_glasses', color: '#4C6EF5', sort: 34 },
  { id: 'of_back_cape', slug: 'superhero-cape', name: 'Superhero Cape', category: 'back', slot: 'back', applies: 'both', rarity: 'blue', price: 90, svg: 'acc_cape', color: '#FF6B3D', sort: 35 },
  { id: 'of_outfit_hoodie', slug: 'hoodie', name: 'Cozy Hoodie', category: 'outfit', slot: 'body', applies: 'both', rarity: 'white', price: 50, svg: 'acc_hoodie', color: '#49A6FF', sort: 36 },
  { id: 'of_back_wings', slug: 'wings', name: 'Glitter Wings', category: 'back', slot: 'back', applies: 'both', rarity: 'gold', price: 140, svg: 'acc_wings', color: '#C8A2FF', sort: 37 },
  { id: 'of_outfit_sword', slug: 'sword', name: 'Foam Sword', category: 'outfit', slot: 'back', applies: 'both', rarity: 'blue', price: 60, svg: 'acc_sword', color: '#A7B0BA', sort: 38 },
  { id: 'of_aura_fire', slug: 'fire-aura', name: 'Fire Aura', category: 'aura', slot: 'aura', applies: 'both', rarity: 'gold', price: 160, svg: 'fx_fire_aura', color: '#FF6B3D', sort: 39 },
  { id: 'of_aura_galaxy', slug: 'galaxy-aura', name: 'Galaxy Aura', category: 'aura', slot: 'aura', applies: 'both', rarity: 'purple', price: 220, svg: 'fx_galaxy_aura', color: '#8B5CF6', sort: 40 },

  // Houses — `layer_slot 'room'`: the closet's Room slot wears these, and the Home hero renders
  // the room behind the pet (composePet). Buying one auto-equips it (routes.ts autoEquipHouse).
  { id: 'of_house_castle', slug: 'castle', name: 'Castle House', category: 'house', slot: 'room', applies: 'house', rarity: 'gold', price: 150, svg: 'house_castle', color: '#D9C7A8', sort: 49 },
  { id: 'of_house_spaceship', slug: 'spaceship', name: 'Spaceship House', category: 'house', slot: 'room', applies: 'house', rarity: 'gold', price: 150, svg: 'house_spaceship', color: '#7FD1DE', sort: 50 },
  { id: 'of_house_treehouse', slug: 'treehouse', name: 'Treehouse', category: 'house', slot: 'room', applies: 'house', rarity: 'blue', price: 140, svg: 'house_treehouse', color: '#7BC47F', sort: 51 },
  { id: 'of_house_gamer', slug: 'gamer-setup', name: 'Gamer Setup House', category: 'house', slot: 'room', applies: 'house', rarity: 'gold', price: 160, svg: 'house_gamer', color: '#6C5CE7', sort: 52 },
  { id: 'of_house_dome', slug: 'dome-house', name: 'Underwater Dome', category: 'house', slot: 'room', applies: 'house', rarity: 'gold', price: 165, svg: 'house_dome', color: '#7FD1DE', sort: 53 },

  // Consumables
  { id: 'of_food_gourmet', slug: 'gourmet-treat', name: 'Gourmet Treat', category: 'consumable', slot: 'none', applies: 'pet', rarity: 'white', price: 15, svg: 'item_gourmet', color: '#FFD43B', consumable: true, sort: 60 },
]

interface SeedPrize {
  id: string
  slug: string
  name: string
  description: string
  section: 'digital' | 'real_life' | 'cash'
  kind: 'cosmetic' | 'privilege' | 'subscription' | 'physical' | 'cash' | 'pet_food' | 'title'
  outfitId?: string
  price: number
  minTier?: string
  cashCents?: number
  perUserLimit?: number
  emoji: string
  sort: number
  active?: boolean
}

const PRIZES: SeedPrize[] = [
  { id: 'pr_pick_dinner', slug: 'pick-family-dinner', name: 'Pick Family Dinner', description: 'You choose what the whole family eats one night.', section: 'digital', kind: 'privilege', price: 80, emoji: '🍕', sort: 10 },
  { id: 'pr_gaming_30', slug: 'extra-gaming-30', name: '+30 Min Gaming Time', description: 'Thirty extra minutes on your next gaming session.', section: 'digital', kind: 'privilege', price: 60, emoji: '🎮', sort: 11 },
  {
    id: 'pr_giant_wobbly_pack',
    slug: 'giant-wobbly-starter-pack',
    name: 'Giant Wobbly Starter Pack',
    description: 'Unlocks the Wobbly avatar plus the Jetpack, Moon Boots, and Cheese Hat. The big flex.',
    section: 'digital', kind: 'cosmetic', outfitId: 'of_wobbly_avatar', price: 800, emoji: '🚀', sort: 12,
  },
  {
    id: 'pr_youtube_month',
    slug: 'youtube-premium-1mo',
    name: '1 Month Ad-Free YouTube Premium',
    description: "Jackson's milestone prize — one month with no ads.",
    section: 'real_life', kind: 'subscription', price: 450, minTier: 'silver', perUserLimit: 1, emoji: '📺', sort: 20,
  },
  {
    id: 'pr_bookstore_15',
    slug: 'bookstore-voucher-15',
    name: '$15 Bookstore / Art Supply Voucher',
    description: "Tristan's pick — books or art supplies, up to $15.",
    section: 'real_life', kind: 'physical', price: 1500, minTier: 'silver', cashCents: 1500, perUserLimit: 2, emoji: '📚', sort: 21,
  },
  {
    id: 'pr_cash_5',
    slug: 'cash-5',
    name: '$5 Cash Payout',
    description: 'Five real dollars, handed over by a parent.',
    section: 'cash', kind: 'cash', price: 500, minTier: 'silver', cashCents: 500, emoji: '💵', sort: 30,
  },
  {
    id: 'pr_cash_10',
    slug: 'cash-10',
    name: '$10 Cash Payout',
    description: 'Ten real dollars, handed over by a parent.',
    section: 'cash', kind: 'cash', price: 1000, minTier: 'silver', cashCents: 1000, emoji: '💵', sort: 31,
  },
  {
    id: 'pr_mystery_platinum',
    slug: 'mystery-platinum',
    name: 'TBD Mystery Grand Reward (Platinum)',
    description: 'Slot reserved for the Platinum tier grand reward.',
    section: 'real_life', kind: 'physical', price: 1500, minTier: 'platinum', emoji: '❓', sort: 40,
  },
  {
    id: 'pr_mystery_diamond',
    slug: 'mystery-diamond',
    name: 'TBD Mystery Grand Reward (Diamond)',
    description: 'Slot reserved for the Diamond tier grand reward.',
    section: 'real_life', kind: 'physical', price: 2500, minTier: 'diamond', emoji: '💎', sort: 41,
  },
]

export function seedDatabase(db: Database): void {
  const tx = db.transaction(() => {
    const insertUser = db.query(
      `INSERT INTO users (id, username, display_name, role, pin_hash, pin_algo, pin_updated_at, must_change_pin,
                          avatar_key, accent_color, birth_year, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'argon2id', ?, ?, ?, ?, ?, ?, ?)`,
    )
    const insertStreak = db.query('INSERT INTO streaks (user_id, current_len, longest_len, updated_at) VALUES (?, 0, 0, ?)')
    const ts = nowIso()

    for (const u of USERS) {
      const hash = Bun.password.hashSync(PINS[u.username], { algorithm: 'argon2id', memoryCost: 19456, timeCost: 2 })
      insertUser.run(u.id, u.username, u.displayName, u.role, hash, ts, FIXED_PINS ? 0 : 1, u.avatar, u.accent, u.birthYear, ts, ts)
      insertStreak.run(u.id, ts)
    }
    if (FIXED_PINS) markFixtureHouseholdClaimed(db, 'u_joseph')

    // Extra admin-editable config (base keys come from SCHEMA.sql).
    const cfg = db.query('INSERT OR IGNORE INTO config (key, value, value_type, is_secret, description, updated_at) VALUES (?, ?, ?, 0, ?, ?)')
    cfg.run('claims.allow_primary_admin_self_approve', '0', 'bool', 'Allow the primary admin to approve their own claim (default off: two admins exist).', ts)
    cfg.run('store.equip_house_on_pet', '1', 'bool', 'House cosmetics attach to the active pet.', ts)

    // Chore board ---------------------------------------------------------
    const roomOf = new Map<string, string>()
    for (const r of db.query('SELECT room_tag, id FROM room_bundles').all() as Array<{ room_tag: string; id: string }>) {
      roomOf.set(r.room_tag, r.id)
    }

    const insertChore = db.query(
      `INSERT INTO chores (id, title, emoji, room_tag, bundle_id, points_base, deep_clean_bonus,
                           detailed_instructions, steps_json, deep_clean_tasks_json, is_daily, big_chore,
                           repeat_policy, max_claims_per_day, deep_clean_enabled, deep_clean_window_start,
                           deep_clean_window_end, estimated_minutes, focus_hint, icon_color, sort_order,
                           is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    )
    const insertItem = db.query(
      'INSERT INTO chore_checklist_items (id, chore_id, position, text, is_required) VALUES (?, ?, ?, ?, 1)',
    )

    // Deep-clean window covering the current month, derived server-side.
    const monthKey = nowIso().slice(0, 7)
    const [yy, mm] = monthKey.split('-').map(Number)
    const lastDay = new Date(Date.UTC(yy, mm, 0)).getUTCDate()
    const windowStart = `${monthKey}-01`
    const windowEnd = `${monthKey}-${String(lastDay).padStart(2, '0')}`

    let sort = 10
    for (const c of CHORES) {
      const bundleId = roomOf.get(c.room) ?? null
      const deepTasks = c.deepTasks ?? []
      insertChore.run(
        c.id,
        c.title,
        c.emoji,
        c.room,
        bundleId,
        c.points,
        c.deepBonus ?? 0,
        `${c.title}. Work through the steps calmly — you can take a break between steps.`,
        JSON.stringify(c.steps),
        JSON.stringify(deepTasks),
        c.isDaily === false ? 0 : 1,
        c.big ? 1 : 0,
        c.repeat ?? 'daily',
        c.deepEnabled ? 1 : 0,
        c.deepEnabled ? windowStart : null,
        c.deepEnabled ? windowEnd : null,
        c.minutes ?? null,
        c.focusHint ?? null,
        c.iconColor,
        sort,
        ts,
        ts,
      )
      c.checklist.forEach((text, i) => {
        insertItem.run(`ci_${c.id}_${i + 1}`, c.id, i + 1, text)
      })
      sort += 10
    }

    // Cosmetic catalog ----------------------------------------------------
    // OR IGNORE: SCHEMA.sql seeds a handful of cosmetics itself (it owns `of_house_castle`), and a
    // plain INSERT doubled that id on a fresh database and aborted the whole seed. Ids are the
    // identity; whichever file wrote the row first keeps it.
    const insertOutfit = db.query(
      `INSERT OR IGNORE INTO outfits (id, slug, name, category, layer_slot, applies_to, rarity, price_sc,
                            min_tier, is_consumable, effect_json, svg_key, color_hex, store_visible,
                            drawable, is_active, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', ?, ?, ?, ?, 1, ?, ?)`,
    )
    for (const o of OUTFITS) {
      insertOutfit.run(
        o.id,
        o.slug,
        o.name,
        o.category,
        o.slot,
        o.applies,
        o.rarity,
        o.price,
        null,
        o.consumable ? 1 : 0,
        o.svg,
        o.color,
        o.visible === false ? 0 : 1,
        o.drawable === false ? 0 : 1,
        o.sort,
        ts,
      )
    }

    // Store shelf ---------------------------------------------------------
    const insertPrize = db.query(
      `INSERT INTO store_prizes (id, slug, name, description, section, kind, outfit_id, price_sc,
                                 min_tier, cash_value_cents, stock, per_user_limit, requires_fulfillment,
                                 emoji, sort_order, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 1, ?, ?, ?, ?, ?)`,
    )
    for (const p of PRIZES) {
      insertPrize.run(
        p.id,
        p.slug,
        p.name,
        p.description,
        p.section,
        p.kind,
        p.outfitId ?? null,
        p.price,
        p.minTier ?? 'bronze',
        p.cashCents ?? null,
        p.perUserLimit ?? null,
        p.emoji,
        p.sort,
        p.active === false ? 0 : 1,
        ts,
        ts,
      )
    }

    // Treasure hunt codes -------------------------------------------------
    const insertCode = db.query(
      `INSERT INTO secret_codes (id, code, label, location_note, hint, room_tag, cp_reward, ep_reward,
                                 sc_reward, draw_tickets_reward, redemption_mode, per_user_limit,
                                 max_redemptions, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    )
    insertCode.run(
      'sc_couch77', 'COUCH77', 'Couch Cushion Cache',
      'Under living room couch cushions', 'Lift the middle cushion.', 'living_room',
      50, 50, 50, 0, 'single_use', 1, 1, ts, ts,
    )
    insertCode.run(
      'sc_baseboard9', 'BASEBOARD9', 'Baseboard Treasure',
      'Behind hallway hamper', 'Look low, behind the wicker.', 'living_room',
      40, 40, 40, 1, 'per_child', 1, null, ts, ts,
    )
    // Audit Gap 8 (2026-11-14): four more codes, spread across rooms and tiers.
    insertCode.run(
      'sc_fridge5', 'FRIDGE5', 'Fridge Magnet Fortune',
      'Behind the fridge magnets', 'Check the big fridge door.', 'kitchen',
      30, 30, 30, 0, 'per_child', 1, null, ts, ts,
    )
    insertCode.run(
      'sc_pantry3', 'PANTRY3', 'Pantry Stash',
      'Top shelf, behind the cereal', 'It is up high.', 'kitchen',
      40, 40, 40, 1, 'single_use', 1, 1, ts, ts,
    )
    insertCode.run(
      'sc_towel2', 'TOWEL2', 'Towel Rack Token',
      'Under the folded towels', 'Second shelf, laundry.', 'laundry',
      35, 35, 35, 0, 'per_child', 1, null, ts, ts,
    )
    insertCode.run(
      'sc_garden7', 'GARDEN7', 'Gnome Garden Cache',
      'Under the garden gnome', 'Check the gnome.', 'yard',
      60, 60, 60, 0, 'per_child', 1, null, ts, ts,
    )

    db.query('INSERT OR IGNORE INTO schema_migrations (version, applied_at, checksum, note) VALUES (?, ?, NULL, ?)')
      .run('001-initial', ts, 'SCHEMA.sql applied on first boot')
  })

  tx()
}

export const SEEDED_PINS = USERS.map((u) => ({ username: u.username, pin: PINS[u.username] }))
export const SEEDED_USER_IDS = USERS.map((u) => u.id)
export const SEED_CHORE_IDS = CHORES.map((c) => c.id)
