/**
 * Item 12 — HOUSES ARE USABLE.
 *
 * Joe's correction: a bought house must actually put the pet in the house. Three things were broken
 * and each has a test here:
 *
 *   1. the data path — `outfits.layer_slot`/`inventory.slot` were `'house'`, a slot the closet does
 *      not have, so a house could never be worn (migration 007 rewrites them to `'room'`);
 *   2. the purchase — nothing equipped the house, so the room never changed (both store paths now
 *      call `autoEquipHouse` inside their transaction);
 *   3. the art key — `pets.house_outfit_id -> outfits.slug` is a *store* slug (`spaceship`,
 *      `dome-house`) while the art is keyed `house_spaceship`/`house_dome`; the client alias map is
 *      tested in `client/src/house-slug.test.ts`.
 *
 * Own throwaway SQLite file; never touches data/chores.db.
 *
 *   bun test server/src/houses.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIR = mkdtempSync(join(tmpdir(), 'wch-houses-'))
const DB_PATH = join(DIR, 'houses.db')
process.env.DB_PATH = DB_PATH
process.env.SEED_FIXED_PINS = '1'

let handleRequest: (req: Request) => Promise<Response>
let db: any
let closeDb: () => void
const tok: Record<string, string> = {}
const PINS: Record<string, string> = { joseph: '730111', tristan: '730333' }
let petId = ''

async function api(
  path: string,
  opts: { method?: string; body?: unknown; token?: string; key?: string; headers?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(opts.headers || {}) }
  if (opts.token) headers.authorization = `Bearer ${opts.token}`
  if (opts.key) headers['idempotency-key'] = opts.key
  const res = await handleRequest(
    new Request(`http://localhost${path}`, {
      method: opts.method || 'GET',
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
  )
  const text = await res.text()
  let json: any = null
  try {
    json = JSON.parse(text)
  } catch {
    json = text
  }
  return { status: res.status, json, text }
}

async function login(username: string) {
  const r = await api('/api/v1/auth/login', { method: 'POST', body: { username, pin: PINS[username] } })
  expect(r.status).toBe(200)
  tok[username] = r.json.data.token
}

async function grant(sc: number, key: string) {
  const su = await api('/api/v1/admin/step-up', {
    method: 'POST',
    token: tok.joseph,
    body: { pin: PINS.joseph, action: 'grant.create' },
  })
  expect(su.status).toBe(200)
  const g = await api('/api/v1/admin/grants', {
    method: 'POST',
    token: tok.joseph,
    key,
    headers: { 'x-step-up': su.json.data.stepUpToken },
    body: { userId: 'u_tristan', sc, note: 'houses test' },
  })
  expect(g.status).toBe(201)
}

/**
 * Houses cost 150–165 SC, and `marketplace.ts` price-bands every sellable outfit: >140 and <=170 is
 * `gold`. A brand-new child is bronze, so the store correctly answers 403 TIER_REQUIRED. That gate is
 * product behaviour, not something to weaken in the route — the harness has to put the kid on the
 * tier a real kid would be on before they can afford a 150 SC house. A tier snapshot is exactly what
 * the monthly reset writes, so this is the same row the live service reads.
 */
async function setTier(userId: string, tier: string) {
  const { getFamilyTimezone, getLocalDay } = await import('./tz')
  const monthKey = getLocalDay(getFamilyTimezone(db), new Date()).slice(0, 7)
  db.query(
    `INSERT OR REPLACE INTO tier_snapshots (user_id, month_key, cp_month, earned_tier, effective_tier, reset_mode)
     VALUES (?, ?, 0, ?, ?, 'soft')`,
  ).run(userId, monthKey, tier, tier)
}

const houseSlugNow = async () => {
  const me = await api('/api/v1/me', { token: tok.tristan })
  expect(me.status).toBe(200)
  return me.json.data.activePet.houseSlug as string | null
}

beforeAll(async () => {
  const app = await import('./app')
  const dbModule = await import('./db')
  handleRequest = app.handleRequest
  closeDb = dbModule.closeDb
  db = dbModule.getDb()

  await login('joseph')
  await login('tristan')
  const adopt = await api('/api/v1/pets/adopt', {
    method: 'POST',
    token: tok.tristan,
    key: 'houses-adopt',
    body: { speciesId: 'sp_capybara', name: 'Homie' },
  })
  expect(adopt.status).toBe(201)
  petId = adopt.json.data.id
  await grant(2000, 'houses-grant-1')
  await setTier('u_tristan', 'gold')
})

afterAll(() => {
  try {
    closeDb?.()
  } catch {
    /* ignore */
  }
  rmSync(DIR, { recursive: true, force: true })
})

describe('migration 007 — houses are rooms', () => {
  test('every house outfit is on the room slot, in both tables', () => {
    const rows = db.query("SELECT slug, layer_slot FROM outfits WHERE category = 'house'").all() as {
      slug: string
      layer_slot: string
    }[]
    expect(rows.length).toBe(6)
    for (const r of rows) expect(r.layer_slot).toBe('room')

    const outfitsDdl = (db.query("SELECT sql FROM sqlite_master WHERE name = 'outfits'").get() as { sql: string }).sql
    const invDdl = (db.query("SELECT sql FROM sqlite_master WHERE name = 'inventory'").get() as { sql: string }).sql
    expect(outfitsDdl).toContain("'room'")
    expect(invDdl).toContain("'room'")
    expect(db.query("SELECT COUNT(*) AS c FROM inventory WHERE slot = 'house'").get().c).toBe(0)
  })

  test('the rebuild kept the inventory indexes (the unique equipped guard still bites)', () => {
    const names = (db
      .query("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'inventory'")
      .all() as { name: string }[]).map((r) => r.name)
    expect(names).toContain('ux_inventory_equipped')
    expect(names).toContain('ix_inventory_user')
    expect(names).toContain('ix_inventory_outfit')

    const now = new Date().toISOString()
    // Two rows claiming the same slot on the same pet must be rejected by the unique index.
    db.query(
      "INSERT INTO inventory (id, user_id, outfit_id, slot, target_kind, target_id, equipped, acquired_via, acquired_at, updated_at) VALUES ('inv_dup_a','u_tristan','of_house_castle','room','pet',?,1,'store',?,?)",
    ).run(petId, now, now)
    expect(() =>
      db
        .query(
          "INSERT INTO inventory (id, user_id, outfit_id, slot, target_kind, target_id, equipped, acquired_via, acquired_at, updated_at) VALUES ('inv_dup_b','u_tristan','of_house_spaceship','room','pet',?,1,'store',?,?)",
        )
        .run(petId, now, now),
    ).toThrow()
    db.query("DELETE FROM inventory WHERE id IN ('inv_dup_a','inv_dup_b')").run()
  })

  test('a second run is a no-op (idempotent)', async () => {
    const { ensureHousesUsable } = await import('./houses')
    expect(ensureHousesUsable(db).applied).toBe(false)
  })
})

describe('buying a house wears it immediately', () => {
  test('buy-outfit auto-equips on the active pet and /me reports the new room', async () => {
    const buy = await api('/api/v1/store/buy-outfit', {
      method: 'POST',
      token: tok.tristan,
      key: 'houses-buy-castle',
      body: { outfitId: 'of_house_castle' },
    })
    expect(buy.status).toBe(201)
    expect(buy.json.data.equippedPetId).toBe(petId)
    expect(await houseSlugNow()).toBe('castle')

    const inv = db.query("SELECT slot, equipped, target_kind, target_id FROM inventory WHERE user_id = 'u_tristan' AND outfit_id = 'of_house_castle'").get()
    expect(inv.slot).toBe('room')
    expect(inv.equipped).toBe(1)
    expect(inv.target_kind).toBe('pet')
    expect(inv.target_id).toBe(petId)
  })

  test('a second house replaces the first — one room at a time, and the pet wears it', async () => {
    const buy = await api('/api/v1/store/buy-outfit', {
      method: 'POST',
      token: tok.tristan,
      key: 'houses-buy-ship',
      body: { outfitId: 'of_house_spaceship' },
    })
    expect(buy.status).toBe(201)
    expect(await houseSlugNow()).toBe('spaceship')
    const old = db.query("SELECT equipped FROM inventory WHERE user_id = 'u_tristan' AND outfit_id = 'of_house_castle'").get()
    expect(old.equipped).toBe(0)
    const equippedRooms = db
      .query("SELECT COUNT(*) AS c FROM inventory WHERE user_id = 'u_tristan' AND slot = 'room' AND equipped = 1")
      .get() as { c: number }
    expect(equippedRooms.c).toBe(1)
  })

  test('a different slot namespace survives: a hat stays on when the room changes', async () => {
    // `of_hat_cap` is a free starter cosmetic with store_visible = 0, so the store rightly refuses it
    // (422). Buy a hat that is genuinely for sale: Cowboy Hat, 40 SC, bronze band.
    const hat = await api('/api/v1/store/buy-outfit', {
      method: 'POST',
      token: tok.tristan,
      key: 'houses-buy-hat',
      body: { outfitId: 'of_hat_cowboy' },
    })
    expect(hat.status).toBe(201)

    const equip = await api('/api/v1/inventory/' + hat.json.data.inventory.id + '/equip', {
      method: 'POST',
      token: tok.tristan,
      body: { targetKind: 'pet', targetId: petId },
    })
    expect([200, 201]).toContain(equip.status)

    const dome = await api('/api/v1/store/buy-outfit', {
      method: 'POST',
      token: tok.tristan,
      key: 'houses-buy-dome',
      body: { outfitId: 'of_house_dome' },
    })
    expect(dome.status).toBe(201)
    expect(await houseSlugNow()).toBe('dome-house')
    const hatStillOn = db.query("SELECT equipped FROM inventory WHERE user_id = 'u_tristan' AND outfit_id = 'of_hat_cowboy'").get() as any
    expect(hatStillOn.equipped).toBe(1)
  })
})

describe('redeeming a house prize wears it too', () => {
  test('/store/redeem grants the house and equips it in the same transaction', async () => {
    const prize = db.query("SELECT id, price_sc FROM store_prizes WHERE outfit_id = 'of_house_treehouse'").get() as any
    expect(prize).toBeTruthy()
    const redeem = await api('/api/v1/store/redeem', {
      method: 'POST',
      token: tok.tristan,
      key: 'houses-redeem-tree',
      body: { prizeId: prize.id },
    })
    expect(redeem.status).toBe(201)
    expect(redeem.json.data.equippedPetId).toBe(petId)
    expect(await houseSlugNow()).toBe('treehouse')
  })
})
