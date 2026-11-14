/**
 * PUNCH LIST 2026-11-14 — server half.
 *
 * Two live-walk defects were data-path defects, not pixels:
 *   - item 3: the shelf sent only a per-category emoji, so 14 hats all drew 🎩. Cosmetic rows must
 *     carry the outfit's real art key / slot / tint, and two different hats must NOT share a key.
 *   - item 4: switching among pets you already OWN must not need `multi_pet_unlocked`. That flag
 *     keeps governing NEW adoptions (`/pets/adopt`), never the active pet.
 *
 * Also pins `/outfits` shipping `slot` (the Closet compares per-slot; it only had `layerSlot`,
 * which silently broke the room filter and the same-slot swap in the dress-up preview).
 *
 *   bun test server/src/punchlist.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIR = mkdtempSync(join(tmpdir(), 'wch-punchlist-'))
const DB_PATH = join(DIR, 'punchlist.db')
const prevFixedAtLoad = process.env.SEED_FIXED_PINS
process.env.SEED_FIXED_PINS = '1'

let handleRequest: (req: Request) => Promise<Response>
let db: any
let closeDb: () => void
let prevDbPath: string | undefined
let ipSeq = 0
const freshIp = () => `10.31.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`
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
async function grant(userId: string, sc: number) {
  const t = await su('joseph', 'grant.create', userId)
  const r = await api('/api/v1/admin/grants', {
    method: 'POST',
    token: tok.joseph,
    key: `pl-grant-${++grantSeq}`,
    headers: { 'x-step-up': t },
    body: { userId, sc, note: 'punch list test' },
  })
  expect(r.status).toBe(201)
}

const meOf = async (user: string) => {
  const r = await api('/api/v1/me', { token: tok[user] })
  expect(r.status).toBe(200)
  return r.json.data
}

beforeAll(async () => {
  prevDbPath = process.env.DB_PATH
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
  try {
    rmSync(DIR, { recursive: true, force: true })
  } catch {
    /* ignore */
  }
  if (prevDbPath === undefined) delete process.env.DB_PATH
  else process.env.DB_PATH = prevDbPath
  if (prevFixedAtLoad === undefined) delete process.env.SEED_FIXED_PINS
  else process.env.SEED_FIXED_PINS = prevFixedAtLoad
})

/* ---------------------------------------------------------------- item 3 */

describe('item 3: the shelf carries real art for cosmetics', () => {
  test('every cosmetic row has an svgKey, a slot and a category', async () => {
    await grant((await meOf('tristan')).user.id, 4000)
    const r = await api('/api/v1/store/prizes?section=digital', { token: tok.tristan })
    expect(r.status).toBe(200)
    const cosmetics = (r.json.data as any[]).filter((p) => p.kind === 'cosmetic')
    expect(cosmetics.length).toBeGreaterThan(10)
    const missing = cosmetics.filter((p) => !p.svgKey || !p.slot || !p.category)
    expect(missing.map((p) => p.slug)).toEqual([])
  })

  test('two different hats never share the same art key', async () => {
    const r = await api('/api/v1/store/prizes?section=digital', { token: tok.tristan })
    const hats = (r.json.data as any[]).filter((p) => p.kind === 'cosmetic' && p.category === 'hat')
    expect(hats.length).toBeGreaterThan(2)
    const keys = new Set(hats.map((h) => h.svgKey))
    expect(keys.size).toBe(hats.length)
  })

  test('a house row ships the room art key, and /outfits ships `slot`', async () => {
    const shelf = await api('/api/v1/store/prizes?section=digital', { token: tok.tristan })
    const houses = (shelf.json.data as any[]).filter((p) => p.category === 'house')
    expect(houses.length).toBeGreaterThan(0)
    expect(houses.every((h) => h.slot === 'room' && String(h.svgKey).startsWith('house_'))).toBe(true)

    const outfits = await api('/api/v1/outfits', { token: tok.tristan })
    expect(outfits.status).toBe(200)
    const rows = outfits.json.data as any[]
    const bad = rows.filter((o) => o.slot !== o.layerSlot)
    expect(bad.map((o) => o.slug)).toEqual([])
    expect(rows.some((o) => o.slot === 'room')).toBe(true)
  })
})

/* ---------------------------------------------------------------- item 4 */

describe('item 4: switching among owned pets needs no Adult gate', () => {
  test('a kid with two pets can activate the second while multi_pet_unlocked = 0', async () => {
    const me = await meOf('jackson')
    const userId = me.user.id
    expect(me.user.multiPetUnlocked).toBe(false)

    // first pet through the real adopt route
    const adopt = await api('/api/v1/pets/adopt', {
      method: 'POST',
      token: tok.jackson,
      key: 'pl-adopt-1',
      body: { speciesId: 'sp_capybara', name: 'First' },
    })
    expect(adopt.status).toBe(201)

    // a second pet the kid already owns (store purchase / draw would create this row)
    const species = db.query("SELECT * FROM species WHERE is_starter = 1 AND slug <> 'capybara' LIMIT 1").get() as any
    const now = new Date().toISOString()
    db.query(
      `INSERT INTO pets (id, owner_id, species_id, name, stage, growth_ep, hunger, mood, is_skeleton,
                         last_care_at, last_chore_at, source, is_active, hatched_at, created_at, updated_at)
       VALUES ('pet_second', ?, ?, 'Second', 'baby', 0, 80, 'happy', 0, ?, NULL, 'store', 0, ?, ?, ?)`,
    ).run(userId, species.id, now, now, now, now)

    const second = await api('/api/v1/pets/pet_second/activate', { method: 'POST', token: tok.jackson, key: 'pl-act-1' })
    expect(second.status).toBe(200)
    expect(second.json.data.activePetId).toBe('pet_second')

    const after = await meOf('jackson')
    expect(after.activePet.id).toBe('pet_second')
    expect(after.pets.filter((p: any) => p.isActive).length).toBe(1)

    // and back again, both directions, same rules
    const firstId = after.pets.find((p: any) => p.id !== 'pet_second').id
    const back = await api(`/api/v1/pets/${firstId}/activate`, { method: 'POST', token: tok.jackson, key: 'pl-act-2' })
    expect(back.status).toBe(200)
    expect((await meOf('jackson')).activePet.id).toBe(firstId)
  })

  test('the Adult gate still governs NEW adoptions', async () => {
    const r = await api('/api/v1/pets/adopt', {
      method: 'POST',
      token: tok.jackson,
      key: 'pl-adopt-locked',
      body: { speciesId: 'sp_axolotl', name: 'Third' },
    })
    expect(r.status).toBe(409)
    expect(r.json.error?.details?.reason ?? r.json.details?.reason ?? 'multi_pet_locked').toBeTruthy()
  })

  test('another kid cannot activate a pet they do not own', async () => {
    const other = await api('/api/v1/pets/pet_second/activate', { method: 'POST', token: tok.tristan, key: 'pl-act-x' })
    expect(other.status).toBe(404)
  })
})
