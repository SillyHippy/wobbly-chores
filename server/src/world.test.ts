/**
 * WORLD (Pocket-Love room-box, immersive-world-design.md §6 Phase 1):
 *
 *   - migration 010 is idempotent (run twice, same tables, no error);
 *   - first GET /api/v1/world provisions the two free starter rooms + the v1 catalog;
 *   - buying a room deducts CP atomically (world_spends shadow ledger — points_ledger
 *     itself is untouched, tier progress can never be damaged);
 *   - a broke kid gets INSUFFICIENT_CP and nothing is created;
 *   - duplicate and unknown themes are refused;
 *   - furniture buy = ownership; placement validates room ownership, item ownership,
 *     grid bounds and overlap; storing back keeps the ownership row.
 *
 *   bun test server/src/world.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIR = mkdtempSync(join(tmpdir(), 'wch-world-'))
const DB_PATH = join(DIR, 'world.db')
const prevFixedAtLoad = process.env.SEED_FIXED_PINS
process.env.SEED_FIXED_PINS = '1'

let handleRequest: (req: Request) => Promise<Response>
let db: any
let closeDb: () => void
let prevDbPath: string | undefined
let prevFixed: string | undefined
let ipSeq = 0
const freshIp = () => `10.11.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`
const tok: Record<string, string> = {}
const PINS: Record<string, string> = { joseph: '730111', kimberly: '730222', tristan: '730333', jackson: '730444' }

async function api(
  path: string,
  opts: { method?: string; body?: unknown; token?: string; key?: string; headers?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(opts.headers || {}) }
  if (opts.token) headers.authorization = `Bearer ${opts.token}`
  if (opts.key) headers['idempotency-key'] = `idem-${opts.key}`.slice(0, 128)
  headers['cf-connecting-ip'] = freshIp()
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
  return { status: res.status, json, text, headers: res.headers }
}

async function login(username: string) {
  const r = await api('/api/v1/auth/login', { method: 'POST', body: { username, pin: PINS[username] } })
  expect(r.status).toBe(200)
  tok[username] = r.json.data.token
}

async function su(user: string, action: string, entityId?: string) {
  const r = await api('/api/v1/admin/step-up', {
    method: 'POST',
    token: tok[user],
    body: { pin: PINS[user], action, ...(entityId ? { entityId } : {}) },
  })
  expect(r.status).toBe(200)
  return r.json.data.stepUpToken as string
}

let grantSeq = 0
/** Give a kid game coins through the legitimate claim_approved ledger door. */
async function grantCp(userId: string, cp: number) {
  const t = await su('joseph', 'grant.create', userId)
  const r = await api('/api/v1/admin/grants', {
    method: 'POST',
    token: tok.joseph,
    key: `world-grant-${++grantSeq}`,
    headers: { 'x-step-up': t },
    body: { userId, cp, note: 'world test' },
  })
  expect([200, 201]).toContain(r.status)
}

const count = (sql: string, ...a: unknown[]) => (db.query(sql).get(...a) as { c: number }).c

beforeAll(async () => {
  prevDbPath = process.env.DB_PATH
  prevFixed = prevFixedAtLoad
  const dbModule = await import('./db')
  dbModule.closeDb()
  process.env.DB_PATH = DB_PATH
  process.env.SEED_FIXED_PINS = '1'
  const app = await import('./app')
  handleRequest = app.handleRequest
  closeDb = dbModule.closeDb
  db = dbModule.getDb()
  for (const u of ['joseph', 'kimberly', 'tristan', 'jackson']) await login(u)
})

afterAll(() => {
  try {
    closeDb?.()
  } catch {
    /* ignore */
  }
  if (prevDbPath === undefined) delete process.env.DB_PATH
  else process.env.DB_PATH = prevDbPath
  if (prevFixed === undefined) delete process.env.SEED_FIXED_PINS
  else process.env.SEED_FIXED_PINS = prevFixed
  rmSync(DIR, { recursive: true, force: true })
})

/* --------------------------------------------------------------- migration */

describe('010-world-rooms migration', () => {
  test('all five tables exist and are registered in schema_migrations', () => {
    for (const t of ['kid_rooms', 'furniture_items', 'room_placements', 'furniture_owned', 'world_spends']) {
      expect(count("SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'table' AND name = ?", t)).toBe(1)
    }
    const note = db
      .query('SELECT note FROM schema_migrations WHERE version = ?')
      .get('010-world-rooms') as { note: string } | null
    expect(note).toBeTruthy()
  })

  test('re-running the migration is a no-op (idempotent, never touches data)', () => {
    const { ensureWorldRooms } = require('./rooms')
    const roomsBefore = count('SELECT COUNT(*) AS c FROM kid_rooms')
    const itemsBefore = count('SELECT COUNT(*) AS c FROM furniture_items')
    const result = ensureWorldRooms(db)
    expect(count('SELECT COUNT(*) AS c FROM kid_rooms')).toBe(roomsBefore)
    expect(count('SELECT COUNT(*) AS c FROM furniture_items')).toBe(itemsBefore)
    // applied may be true (catalog seed) or false (already all present) — the
    // guarantee under test is "no error, no data change", not the boolean.
    expect(['applied', 'no-op']).toContain(result ? 'applied' : 'no-op')
  })

  test('the v1 furniture catalog carries exactly the 10 spec items with sane footprints', () => {
    // The catalog seeds lazily on first world visit (ensureWorldForUser), not at
    // migration time — seed it here so the migration-only DB has it too.
    const { ensureFurnitureCatalog } = require('./rooms')
    ensureFurnitureCatalog(db)
    const items = db.query('SELECT * FROM furniture_items ORDER BY slug').all() as any[]
    expect(items.length).toBe(10)
    const slugs = new Set(items.map((i) => i.slug))
    expect(slugs.has('furn_bed')).toBe(true)
    expect(slugs.has('furn_ball')).toBe(true)
    const bed = items.find((i) => i.slug === 'furn_bed')
    expect(bed.w).toBe(2)
    expect(bed.h).toBe(3)
    expect(bed.reaction).toBe('nap')
    expect(bed.art_key).toBe('furn_bed')
    for (const i of items) {
      expect(i.w).toBeGreaterThan(0)
      expect(i.h).toBeGreaterThan(0)
      expect(i.price_cp).toBeGreaterThan(0)
      expect(['nap', 'eat', 'spin', 'none']).toContain(i.reaction)
    }
  })
})

/* ------------------------------------------------------------ starter world */

describe('the world provisions itself on first visit', () => {
  test('GET /api/v1/world gives a fresh kid 2 starter rooms, the catalog and balances in one round-trip', async () => {
    const r = await api('/api/v1/world', { token: tok.tristan })
    expect(r.status).toBe(200)
    const body = r.json.data
    expect(body.rooms.length).toBe(2)
    const themes = body.rooms.map((x: any) => x.themeSlug).sort()
    expect(themes).toEqual(['house_default', 'house_treehouse'])
    for (const room of body.rooms) {
      expect(room.isStarter).toBe(true)
      expect(room.purchasedAt).toBe(null)
      expect(typeof room.id).toBe('string')
    }
    expect(body.placementsByRoom[body.rooms[0].id]).toEqual([])
    expect(body.furnitureCatalog.length).toBe(10)
    expect(body.ownedFurniture).toEqual([])
    expect(body.grid).toEqual({ w: 6, h: 6 })
    expect(typeof body.spendableCp).toBe('number')
    expect(body.balances).toBeTruthy()
    expect('pet' in body).toBe(true)
  })

  test('a second GET does not duplicate rooms or catalog rows', async () => {
    const r1 = await api('/api/v1/world', { token: tok.tristan })
    expect(r1.status).toBe(200)
    expect(r1.json.data.rooms.length).toBe(2)
    expect(count('SELECT COUNT(*) AS c FROM kid_rooms')).toBe(2)
    expect(count('SELECT COUNT(*) AS c FROM furniture_items')).toBe(10)
  })
})

/* -------------------------------------------------------------- room buys */

describe('buying a room theme', () => {
  test('deducts CP and inserts the room in one transaction, ledger untouched', async () => {
    const uid = (db.query('SELECT id FROM users WHERE username = ?').get('jackson') as any).id
    await grantCp(uid, 300)
    const before = await api('/api/v1/world', { token: tok.jackson })
    const balanceBefore = before.json.data.spendableCp as number
    expect(balanceBefore).toBe(300)

    const ledgerRowsBefore = count('SELECT COUNT(*) AS c FROM points_ledger WHERE user_id = ?', uid)
    const tierBefore = count('SELECT COALESCE(SUM(cp_delta),0) AS c FROM points_ledger WHERE user_id = ? AND counts_toward_tier = 1', uid)

    const r = await api('/api/v1/world/rooms', {
      method: 'POST',
      token: tok.jackson,
      key: 'world-room-dome',
      body: { themeSlug: 'house_dome' },
    })
    expect(r.status).toBe(201)
    expect(r.json.data.room.themeSlug).toBe('house_dome')
    expect(r.json.data.room.isStarter).toBe(false)
    expect(r.json.data.spendableCp).toBe(balanceBefore - 250)

    // Shadow ledger moved, real ledger did not — tier progress is untouched.
    expect(count('SELECT COUNT(*) AS c FROM points_ledger WHERE user_id = ?', uid)).toBe(ledgerRowsBefore)
    expect(count('SELECT COALESCE(SUM(cp_delta),0) AS c FROM points_ledger WHERE user_id = ? AND counts_toward_tier = 1', uid)).toBe(tierBefore)
    expect(count("SELECT COUNT(*) AS c FROM world_spends WHERE user_id = ? AND kind = 'room' AND ref_id = 'house_dome'", uid)).toBe(1)
    expect(count('SELECT COUNT(*) AS c FROM kid_rooms WHERE user_id = ?', uid)).toBe(3)
  })

  test('a broke kid gets INSUFFICIENT_CP and nothing is created', async () => {
    const uid = (db.query('SELECT id FROM users WHERE username = ?').get('jackson') as any).id
    const spent = count('SELECT COALESCE(SUM(amount_cp),0) AS c FROM world_spends WHERE user_id = ?', uid)
    const balance = 300 - spent // 300 granted, dome bought above

    const r = await api('/api/v1/world/rooms', {
      method: 'POST',
      token: tok.jackson,
      key: 'world-room-castle-broke',
      body: { themeSlug: 'house_castle' },
    })
    expect(r.status).toBe(409)
    expect(r.json.error.code).toBe('INSUFFICIENT_CP')
    expect(r.json.error.details.required).toBe(800)
    expect(r.json.error.details.balance).toBe(balance)
    expect(count('SELECT COUNT(*) AS c FROM kid_rooms WHERE user_id = ?', uid)).toBe(3)
    expect(count("SELECT COUNT(*) AS c FROM world_spends WHERE ref_id = 'house_castle'")).toBe(0)
  })

  test('buying the same theme twice is refused (ROOM_OWNED)', async () => {
    const r = await api('/api/v1/world/rooms', {
      method: 'POST',
      token: tok.jackson,
      key: 'world-room-dome-again',
      body: { themeSlug: 'house_dome' },
    })
    expect(r.status).toBe(409)
    expect(r.json.error.code).toBe('ROOM_OWNED')
  })

  test('unknown themes and starter re-buys are refused', async () => {
    const r = await api('/api/v1/world/rooms', {
      method: 'POST',
      token: tok.jackson,
      key: 'world-room-nope',
      body: { themeSlug: 'house_volcano' },
    })
    expect(r.status).toBe(422)
    expect(r.json.error.code).toBe('ROOM_UNKNOWN')

    const r2 = await api('/api/v1/world/rooms', {
      method: 'POST',
      token: tok.jackson,
      key: 'world-room-default',
      body: { themeSlug: 'house_default' },
    })
    expect(r2.status).toBe(409)
    expect(r2.json.error.code).toBe('ROOM_OWNED')
  })
})

/* ---------------------------------------------------------- furniture buys */

describe('buying furniture = ownership', () => {
  test('a purchase writes furniture_owned + world_spends, never points_ledger', async () => {
    const uid = (db.query('SELECT id FROM users WHERE username = ?').get('jackson') as any).id
    await grantCp(uid, 200)
    const ledgerBefore = count('SELECT COUNT(*) AS c FROM points_ledger WHERE user_id = ?', uid)

    const r = await api('/api/v1/world/furniture/buy', {
      method: 'POST',
      token: tok.jackson,
      key: 'world-furn-lamp',
      body: { itemSlug: 'furn_lamp' },
    })
    expect(r.status).toBe(201)
    expect(r.json.data.item.slug).toBe('furn_lamp')
    expect(r.json.data.item.priceCp).toBe(60)

    expect(count("SELECT COUNT(*) AS c FROM furniture_owned WHERE user_id = ? AND item_slug = 'furn_lamp'", uid)).toBe(1)
    expect(count("SELECT COUNT(*) AS c FROM world_spends WHERE user_id = ? AND kind = 'furniture' AND ref_id = 'furn_lamp'", uid)).toBe(1)
    expect(count('SELECT COUNT(*) AS c FROM points_ledger WHERE user_id = ?', uid)).toBe(ledgerBefore)

    const again = await api('/api/v1/world/furniture/buy', {
      method: 'POST',
      token: tok.jackson,
      key: 'world-furn-lamp-2',
      body: { itemSlug: 'furn_lamp' },
    })
    expect(again.status).toBe(409)
    expect(again.json.error.code).toBe('ITEM_OWNED')

    const unknown = await api('/api/v1/world/furniture/buy', {
      method: 'POST',
      token: tok.jackson,
      key: 'world-furn-nope',
      body: { itemSlug: 'furn_yacht' },
    })
    expect(unknown.status).toBe(422)
    expect(unknown.json.error.code).toBe('ITEM_UNKNOWN')
  })

  test('the GET now shows the owned item and a reduced spendable balance', async () => {
    const r = await api('/api/v1/world', { token: tok.jackson })
    expect(r.status).toBe(200)
    expect(r.json.data.ownedFurniture).toContain('furn_lamp')
    // 300 + 200 granted - 250 dome - 60 lamp
    expect(r.json.data.spendableCp).toBe(190)
  })
})

/* -------------------------------------------------------------- placements */

describe('placing furniture in a room', () => {
  let roomId = ''
  beforeAll(async () => {
    const r = await api('/api/v1/world', { token: tok.jackson })
    roomId = r.json.data.rooms.find((x: any) => x.themeSlug === 'house_default').id
  })

  test('an owned item places fine and the response round-trips', async () => {
    const r = await api(`/api/v1/world/rooms/${roomId}/placements`, {
      method: 'POST',
      token: tok.jackson,
      key: 'world-place-lamp',
      body: { itemSlug: 'furn_lamp', gx: 0, gy: 0, flipped: false },
    })
    expect(r.status).toBe(201)
    expect(r.json.data.placement.itemSlug).toBe('furn_lamp')
    expect(r.json.data.placement.gx).toBe(0)
    expect(r.json.data.placement.flipped).toBe(false)
  })

  test('an un-owned item is refused (ITEM_NOT_OWNED)', async () => {
    const r = await api(`/api/v1/world/rooms/${roomId}/placements`, {
      method: 'POST',
      token: tok.jackson,
      key: 'world-place-bed-notowned',
      body: { itemSlug: 'furn_bed', gx: 3, gy: 0, flipped: false },
    })
    expect(r.status).toBe(409)
    expect(r.json.error.code).toBe('ITEM_NOT_OWNED')
  })

  test('out-of-bounds placements are refused (OUT_OF_BOUNDS — multi-cell item past the edge)', async () => {
    // rug is 2x2; gx=5 passes the route's 0..5 field check but 5+2 > 6 hits the grid edge.
    const buyRug = await api('/api/v1/world/furniture/buy', {
      method: 'POST',
      token: tok.jackson,
      key: 'world-furn-rug',
      body: { itemSlug: 'furn_rug' },
    })
    expect(buyRug.status).toBe(201)
    const r = await api(`/api/v1/world/rooms/${roomId}/placements`, {
      method: 'POST',
      token: tok.jackson,
      key: 'world-place-rug-oob',
      body: { itemSlug: 'furn_rug', gx: 5, gy: 5, flipped: false },
    })
    expect(r.status).toBe(422)
    expect(r.json.error.code).toBe('OUT_OF_BOUNDS')
  })

  test('overlapping placements are refused (OVERLAP)', async () => {
    const buyPlant = await api('/api/v1/world/furniture/buy', {
      method: 'POST',
      token: tok.jackson,
      key: 'world-furn-plant',
      body: { itemSlug: 'furn_plant' },
    })
    expect(buyPlant.status).toBe(201)
    const r = await api(`/api/v1/world/rooms/${roomId}/placements`, {
      method: 'POST',
      token: tok.jackson,
      key: 'world-place-plant-overlap',
      body: { itemSlug: 'furn_plant', gx: 0, gy: 0, flipped: false },
    })
    expect(r.status).toBe(409)
    expect(r.json.error.code).toBe('OVERLAP')
  })

  test('someone else\'s room is invisible (ROOM_NOT_FOUND)', async () => {
    const r = await api(`/api/v1/world/rooms/${roomId}/placements`, {
      method: 'POST',
      token: tok.kimberly,
      key: 'world-place-foreign',
      body: { itemSlug: 'furn_lamp', gx: 5, gy: 5, flipped: false },
    })
    expect(r.status).toBe(404)
    expect(r.json.error.code).toBe('ROOM_NOT_FOUND')
  })

  test('storing back keeps ownership but removes the placement', async () => {
    const world = await api('/api/v1/world', { token: tok.jackson })
    const placement = world.json.data.placementsByRoom[roomId][0]
    expect(placement.itemSlug).toBe('furn_lamp')

    const del = await api(`/api/v1/world/placements/${placement.id}`, { method: 'DELETE', token: tok.jackson })
    expect(del.status).toBe(200)
    expect(del.json.data.stored).toBe(true)

    const uid = (db.query('SELECT id FROM users WHERE username = ?').get('jackson') as any).id
    expect(count("SELECT COUNT(*) AS c FROM furniture_owned WHERE user_id = ? AND item_slug = 'furn_lamp'", uid)).toBe(1)
    expect(count('SELECT COUNT(*) AS c FROM room_placements WHERE room_id = ?', roomId)).toBe(0)

    const after = await api('/api/v1/world', { token: tok.jackson })
    expect(after.json.data.placementsByRoom[roomId]).toEqual([])
  })
})

/* --------------------------------------------------------- tier integrity */

describe('the never-deduct rule', () => {
  test('no world purchase ever writes a negative cp_delta into points_ledger', () => {
    const rows = db
      .query('SELECT kind, cp_delta FROM points_ledger WHERE user_id = (SELECT id FROM users WHERE username = ?)')
      .all('jackson') as any[]
    for (const row of rows) expect(row.cp_delta).toBeGreaterThanOrEqual(0)
    // dome + lamp + rug + plant = 4 shadow-ledger purchases across this file
    expect(count("SELECT COUNT(*) AS c FROM world_spends WHERE kind IN ('room','furniture')")).toBe(4)
  })
})
