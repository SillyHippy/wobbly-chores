/**
 * Pet life-sim domain: lazy hunger decay, goofy skeleton mode, speech bubbles,
 * equipment hydration, and evolution.
 */
import type { Database } from 'bun:sqlite'
import type { EquippedItem, PetMood, PetStage, PetSummary, Rarity } from '../../client/src/lib/types'
import { getConfigInt, getConfig, notify } from './economy'
import { isoNow, newId, safeJson } from './http'

export interface PetRow {
  id: string
  owner_id: string
  species_id: string
  name: string
  stage: PetStage
  growth_ep: number
  hunger: number
  mood: PetMood
  is_skeleton: number
  skeleton_since: string | null
  last_care_at: string | null
  last_chore_at: string | null
  last_fed_at: string | null
  source: string
  house_outfit_id: string | null
  is_active: number
  hatched_at: string
  adult_at: string | null
}

export interface SpeciesRow {
  id: string
  slug: string
  display_name: string
  family: string
  rarity: Rarity
  is_starter: number
  is_drawable: number
  power_key: string | null
  power_description: string | null
  stage_teen_ep: number
  stage_adult_ep: number
  stage_elite_ep: number
  svg_body_key: string
  palette_key: string
}

const STAGE_ORDER: PetStage[] = ['baby', 'teen', 'adult', 'elite']

export function stageIndex(stage: PetStage): number {
  return STAGE_ORDER.indexOf(stage)
}

export function getPet(db: Database, petId: string): PetRow | null {
  return (db.query('SELECT * FROM pets WHERE id = ?').get(petId) as PetRow | null) ?? null
}

export function getSpecies(db: Database, speciesId: string): SpeciesRow | null {
  return (db.query('SELECT * FROM species WHERE id = ?').get(speciesId) as SpeciesRow | null) ?? null
}

export function activePet(db: Database, userId: string): PetRow | null {
  return (db.query('SELECT * FROM pets WHERE owner_id = ? AND is_active = 1').get(userId) as PetRow | null) ?? null
}

function hoursSince(iso: string | null, now: Date): number {
  if (!iso) return 0
  const t = new Date(iso).getTime()
  if (!Number.isFinite(t)) return 0
  return Math.max(0, (now.getTime() - t) / 3_600_000)
}

export function effectiveHunger(db: Database, pet: PetRow, now = new Date()): number {
  const decay = getConfigInt(db, 'pet.hunger_decay_per_hour', 1)
  const anchor = [pet.last_fed_at, pet.last_care_at, pet.hatched_at]
    .filter((x): x is string => !!x)
    .sort()
    .pop() ?? pet.hatched_at
  const hunger = Math.round(pet.hunger - hoursSince(anchor, now) * decay)
  return Math.max(0, Math.min(100, hunger))
}

export function skeletonDue(db: Database, pet: PetRow, now = new Date()): boolean {
  const afterHours = getConfigInt(db, 'pet.skeleton_after_hours', 72)
  const lastActivity = [pet.last_care_at, pet.last_chore_at, pet.hatched_at]
    .filter((x): x is string => !!x)
    .sort()
    .pop()
  if (!lastActivity) return false
  return hoursSince(lastActivity, now) >= afterHours
}

/**
 * Lazily materialize skeleton mode (goofy + reversible, never a death state).
 * Called by every pet read so a pet that sat untouched flips over on next open.
 */
export function syncSkeleton(db: Database, pet: PetRow, now = new Date()): PetRow {
  if (!pet.is_skeleton && skeletonDue(db, pet, now)) {
    const anchor = [pet.last_care_at, pet.last_chore_at, pet.hatched_at]
      .filter((x): x is string => !!x)
      .sort()
      .pop() as string
    db.query("UPDATE pets SET is_skeleton = 1, skeleton_since = ?, mood = 'skeleton', updated_at = ? WHERE id = ?").run(
      anchor,
      isoNow(),
      pet.id,
    )
    return { ...pet, is_skeleton: 1, skeleton_since: anchor, mood: 'skeleton' }
  }
  return pet
}

const SKELETON_LINES = [
  'Hey! You forgot about me! I need snacks! 💀🦴',
  "I'm all bones now… but I still believe in you! Do one tiny chore? 🦴",
  'My skeleton is rattling. Pet me or clean something and I bounce back! 💀✨',
  'Bones. So many bones. Also I miss you. 🦴💛',
]

const HUNGRY_LINES = [
  'My tummy is rumbling… got a snack? 🍪',
  'Snack? Snack? Snack? I can smell the kibble. 🐾',
  'A little food would make me do a happy wiggle. 🥺',
]

const CELEBRATING_LINES = [
  'WOOHOO! You did it! 🎉',
  'That was amazing! I am doing a little dance! 💃',
  'Points! Points! You are the chore champion! 🏆',
]

const HAPPY_LINES = [
  "You're the best chore buddy! 💛",
  'I love hanging out with you. What should we clean next? 🧹',
  'This room looks great and so do you! ✨',
]

const IDLE_LINES = [
  'Wanna do one tiny chore together? Just one step. 🧹',
  'I am chilling. Tap me if you want a heart. 💗',
  'Psst… there might be a secret code hiding somewhere. 🎁',
]

function pick<T>(lines: T[], seed: string): T {
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0
  return lines[Math.abs(h) % lines.length]
}

export function speechLine(pet: PetRow, mood: PetMood, hunger: number): string {
  const seed = `${pet.id}:${new Date().getUTCHours()}:${mood}`
  if (pet.is_skeleton || mood === 'skeleton') return pick(SKELETON_LINES, seed)
  if (mood === 'hungry' || hunger <= 25) return pick(HUNGRY_LINES, seed)
  if (mood === 'celebrating') return pick(CELEBRATING_LINES, seed)
  if (hunger >= 60) return pick(HAPPY_LINES, seed)
  return pick(IDLE_LINES, seed)
}

export function equippedItems(
  db: Database,
  userId: string,
  targetKind: 'pet' | 'avatar',
  targetId: string | null,
): EquippedItem[] {
  const rows = db
    .query(
      `SELECT i.id AS inventory_id, i.outfit_id, i.slot, o.slug, o.name, o.svg_key, o.color_hex, o.rarity
       FROM inventory i JOIN outfits o ON o.id = i.outfit_id
       WHERE i.user_id = ? AND i.target_kind = ? AND IFNULL(i.target_id, '') = IFNULL(?, '')
         AND i.equipped = 1
       ORDER BY o.sort_order ASC`,
    )
    .all(userId, targetKind, targetId) as Array<{
    inventory_id: string
    outfit_id: string
    slot: string
    slug: string
    name: string
    svg_key: string
    color_hex: string | null
    rarity: Rarity
  }>

  return rows.map((r) => ({
    inventoryId: r.inventory_id,
    outfitId: r.outfit_id,
    slug: r.slug,
    name: r.name,
    slot: r.slot,
    svgKey: r.svg_key,
    colorHex: r.color_hex,
    rarity: r.rarity,
  }))
}

export function freeSnackLeft(db: Database, userId: string, petId: string, localDay: string): boolean {
  const allowance = getConfigInt(db, 'pet.free_snack_per_day', 1)
  const row = db
    .query("SELECT COUNT(*) AS c FROM pet_care_events WHERE pet_id = ? AND user_id = ? AND kind = 'snack' AND local_day = ?")
    .get(petId, userId, localDay) as { c: number }
  return row.c < allowance
}

export function hydratePet(db: Database, pet: PetRow, localDay: string): PetSummary {
  const species = getSpecies(db, pet.species_id)!
  const synced = syncSkeleton(db, pet)
  const hunger = effectiveHunger(db, synced)
  let mood: PetMood = (synced.mood as PetMood) ?? 'idle'
  if (synced.is_skeleton) mood = 'skeleton'
  else if (hunger <= 25) mood = 'hungry'
  else if (mood === 'skeleton') mood = 'happy'
  else if (mood === 'idle' && hunger >= 60) mood = 'happy'

  const thresholds = {
    teen: species.stage_teen_ep,
    adult: species.stage_adult_ep,
    elite: species.stage_elite_ep,
  }
  const growth = synced.growth_ep
  let epToNext: number | null = null
  if (growth < thresholds.teen) epToNext = thresholds.teen - growth
  else if (growth < thresholds.adult) epToNext = thresholds.adult - growth
  else if (growth < thresholds.elite) epToNext = thresholds.elite - growth

  const house = synced.house_outfit_id
    ? (db.query('SELECT slug FROM outfits WHERE id = ?').get(synced.house_outfit_id) as { slug: string } | null)
    : null

  return {
    id: synced.id,
    ownerId: synced.owner_id,
    speciesId: species.id,
    speciesSlug: species.slug,
    speciesName: species.display_name,
    family: species.family,
    rarity: species.rarity,
    name: synced.name,
    stage: synced.stage,
    growthEp: growth,
    epToNextStage: epToNext,
    stageTeenEp: thresholds.teen,
    stageAdultEp: thresholds.adult,
    stageEliteEp: thresholds.elite,
    hunger,
    /** Derived, never stored: FULL is a property of hunger, so an admin hunger edit can't strand it. */
    full: hunger >= 100,
    mood,
    isSkeleton: synced.is_skeleton === 1,
    isActive: synced.is_active === 1,
    powerKey: species.power_key,
    powerDescription: species.power_description,
    speechLine: speechLine(synced, mood, hunger),
    freeSnackLeftToday: freeSnackLeft(db, synced.owner_id, synced.id, localDay),
    equipped: equippedItems(db, synced.owner_id, 'pet', synced.id),
    houseSlug: house?.slug ?? null,
  }
}

export interface PetDetail extends PetSummary {
  derivedStage: PetStage
  skeletonSince: string | null
  lastCareAt: string | null
  lastChoreAt: string | null
  lastFedAt: string | null
  hatchedAt: string
  houseOutfitId: string | null
  svgBodyKey: string
}

export function petDetail(db: Database, pet: PetRow, localDay: string): PetDetail {
  const summary = hydratePet(db, pet, localDay)
  const species = getSpecies(db, pet.species_id)!
  const derived: PetStage =
    pet.growth_ep >= species.stage_elite_ep
      ? 'elite'
      : pet.growth_ep >= species.stage_adult_ep
        ? 'adult'
        : pet.growth_ep >= species.stage_teen_ep
          ? 'teen'
          : 'baby'
  return {
    ...summary,
    derivedStage: derived,
    skeletonSince: pet.skeleton_since,
    lastCareAt: pet.last_care_at,
    lastChoreAt: pet.last_chore_at,
    lastFedAt: pet.last_fed_at,
    hatchedAt: pet.hatched_at,
    houseOutfitId: pet.house_outfit_id,
    svgBodyKey: species.svg_body_key,
  }
}

/**
 * Advance through as many stages as `growth_ep` has unlocked, one legal step at
 * a time (the DB trigger forbids skipping). Unlocks multiple pets at Adult.
 */
export function advancePetStage(db: Database, petId: string): { evolved: boolean; from: PetStage | null; to: PetStage | null } {
  const pet = getPet(db, petId)
  if (!pet) return { evolved: false, from: null, to: null }
  const species = getSpecies(db, pet.species_id)
  if (!species) return { evolved: false, from: null, to: null }

  const target: PetStage =
    pet.growth_ep >= species.stage_elite_ep
      ? 'elite'
      : pet.growth_ep >= species.stage_adult_ep
        ? 'adult'
        : pet.growth_ep >= species.stage_teen_ep
          ? 'teen'
          : 'baby'

  if (stageIndex(target) <= stageIndex(pet.stage)) return { evolved: false, from: null, to: null }

  const from = pet.stage
  let current = pet.stage
  const now = isoNow()

  while (stageIndex(current) < stageIndex(target)) {
    const next = STAGE_ORDER[stageIndex(current) + 1]
    db.query('UPDATE pets SET stage = ?, updated_at = ? WHERE id = ?').run(next, now, pet.id)
    db.query(
      `INSERT INTO pet_evolutions (id, pet_id, from_stage, to_stage, growth_ep_at, triggered_by, created_at)
       VALUES (?, ?, ?, ?, ?, 'ep_threshold', ?)`,
    ).run(newId('pe'), pet.id, current, next, pet.growth_ep, now)
    if (next === 'adult') {
      db.query('UPDATE pets SET adult_at = COALESCE(adult_at, ?) WHERE id = ?').run(now, pet.id)
      db.query('UPDATE users SET multi_pet_unlocked = 1, updated_at = ? WHERE id = ?').run(now, pet.owner_id)
      notify(
        db,
        pet.owner_id,
        'system',
        'Your pet reached Adult! 🎉',
        'You can now keep more than one pet. Card-draw duplicates become real pets!',
        { petId: pet.id, stage: 'adult' },
      )
    }
    current = next
  }

  return { evolved: true, from, to: current }
}

/** Every household member's active pet, for the home-screen parade. */
export function parade(db: Database, localDay: string): Array<Record<string, unknown>> {
  const users = db
    .query("SELECT id, display_name, accent_color FROM users WHERE is_active = 1 AND deleted_at IS NULL ORDER BY created_at ASC")
    .all() as Array<{ id: string; display_name: string; accent_color: string }>

  return users.map((u) => {
    const pet = activePet(db, u.id)
    const summary = pet ? hydratePet(db, pet, localDay) : null
    const tierRow = db
      .query('SELECT tier_key FROM v_user_month_tier WHERE user_id = ? AND month_key = ?')
      .get(u.id, localDay.slice(0, 7)) as { tier_key: string } | null
    return {
      userId: u.id,
      ownerName: u.display_name,
      accentColor: u.accent_color,
      tier: tierRow?.tier_key ?? 'bronze',
      petId: summary?.id ?? null,
      petName: summary?.name ?? null,
      speciesSlug: summary?.speciesSlug ?? null,
      stage: summary?.stage ?? null,
      mood: summary?.mood ?? null,
      isSkeleton: summary?.isSkeleton ?? false,
      equipped: summary?.equipped ?? [],
    }
  })
}

/** Parse `steps_json` safely. */
export const stepsOf = (raw: string): string[] => safeJson<string[]>(raw, [])
export const deepTasksOf = (raw: string): string[] => safeJson<string[]>(raw, [])
export const configNumber = getConfigInt
export const configText = getConfig
