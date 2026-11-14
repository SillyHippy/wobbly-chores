/**
 * BUY-ANY-PET (Joe, 2026-11-14): "make it so you could buy every single type of pet in
 * the store. That way I can easily just buy them and test them."
 *
 * What this covers, against real HTTP routes and a throwaway SQLite file:
 *   - the shelf exposes every active species as a `kind: 'pet'` row, priced by rarity,
 *     on the digital shelf only;
 *   - a purchase debits SC, inserts the pet (source='store'), writes a points_ledger row
 *     (kind='store_purchase') and an audit row (pet.buy) — all or nothing;
 *   - a broke kid gets INSUFFICIENT_SC and nothing is created;
 *   - unknown / inactive / non-drawable species are refused;
 *   - a first pet must be a starter, and a kid who already owns a pet CAN buy without
 *     `multi_pet_unlocked` (the one deliberate gate-bend — see server/src/petStore.ts).
 *
 *   bun test server/src/petstore.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RARITY_PET_PRICE, petEffectivePrice } from './petStore'

const DIR = mkdtempSync(join(tmpdir(), 'wch-petstore-'))
const DB_PATH = join(DIR, 'petstore.db')
const prevFixedAtLoad = process.env.SEED_FIXED_PINS
process.env.SEED_FIXED_PINS = '1'

let handleRequest: (req: Request) => Promise<Response>
let db: any
let closeDb: () => void
let prevDbPath: string | undefined
let prevFixed: string | undefined
let ipSeq = 0
const freshIp = () => `10.9.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`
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
    key: `pet-grant-${++grantSeq}`,
    headers: { 'x-step-up': t },
    body: { userId, sc, note: 'pet store test' },
  })
  expect(r.status).toBe(201)
}

const count = (sql: string, ...a: unknown[]) => (db.query(sql).get(...a) as { c: number }).c
const sc = (uid: string) => count('SELECT COALESCE(SUM(sc_delta),0) AS c FROM points_ledger WHERE user_id = ?', uid)
const petsOf = (uid: string) => db.query('SELECT * FROM pets WHERE owner_id = ? ORDER BY created_at ASC').all(uid) as any[]
const audits = (action: string) => db.query('SELECT * FROM audit_log WHERE action = ? ORDER BY created_at ASC').all(action) as any[]
const buypetAudits = () =>
  db.query("SELECT * FROM audit_log WHERE action = 'pet.buy' ORDER BY created_at ASC").all() as any[]

let seq = 0
async function adoptStarter(user: 'tristan' | 'jackson', speciesId = 'sp_capybara') {
  const r = await api('/api/v1/pets/adopt', {
    method: 'POST',
    token: tok[user],
    key: `pet-adopt-${user}-${++seq}`,
    body: { speciesId, name: 'Buddy' },
  })
  expect(r.status).toBe(201)
  return r.json.data
}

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

/* --------------------------------------------------------------- price map */

describe('rarity price map', () => {
  test('the four bands Joe quoted, exported for the shelf and the tests', () => {
    expect(RARITY_PET_PRICE).toEqual({ white: 100, blue: 250, gold: 500, purple: 1000 })
  })

  test('the tier discount is the only thing that moves a price, and it never rounds up', () => {
    expect(petEffectivePrice('white', 0)).toBe(100)
    expect(petEffectivePrice('purple', 0)).toBe(1000)
    expect(petEffectivePrice('gold', 5)).toBe(475)
    expect(petEffectivePrice('purple', 15)).toBe(850)
    expect(petEffectivePrice('blue', 200)).toBe(25) // discount clamps at 90% off
  })

  test('an unknown rarity is a bug, not a free pet', () => {
    expect(() => petEffectivePrice('rainbow', 0)).toThrow()
  })
})

/* ------------------------------------------------------------------ shelf */

describe('the shelf sells every species', () => {
  test('GET /store/prizes?section=digital returns one kind:pet row per active, drawable species', async () => {
    const r = await api('/api/v1/store/prizes?section=digital', { token: tok.tristan })
    expect(r.status).toBe(200)
    const pets = (r.json.data as any[]).filter((p) => p.kind === 'pet')
    const activeSpecies = count('SELECT COUNT(*) AS c FROM species WHERE is_active = 1 AND is_drawable = 1')
    expect(activeSpecies).toBe(44)
    expect(pets.length).toBe(activeSpecies)

    const byId = new Map(pets.map((p) => [p.speciesId, p]))
    expect(byId.size).toBe(pets.length) // one row per species, no duplicates

    for (const p of pets) {
      const row = db.query('SELECT * FROM species WHERE id = ?').get(p.speciesId) as any
      expect(row).toBeTruthy()
      expect(p.name).toBe(row.display_name)
      expect(p.section).toBe('digital')
      expect(p.priceSc).toBe(RARITY_PET_PRICE[row.rarity as keyof typeof RARITY_PET_PRICE])
      expect(p.effectivePriceSc).toBe(p.priceSc) // bronze kid: no discount
      expect(p.speciesSlug).toBe(row.slug)
      expect(p.rarity).toBe(row.rarity)
      expect(p.family).toBe(row.family)
      expect(p.svgBodyKey).toBe(row.svg_body_key)
      expect(p.paletteKey).toBe(row.palette_key)
      expect(p.locked).toBe(false)
      expect(p.minTier).toBe(null)
    }
    // all four rarity bands are actually on sale
    expect(new Set(pets.map((p) => p.rarity))).toEqual(new Set(['white', 'blue', 'gold', 'purple']))
  })

  test('pets stay on the digital shelf — real-life and cash never list a creature', async () => {
    for (const section of ['real_life', 'cash']) {
      const r = await api(`/api/v1/store/prizes?section=${section}`, { token: tok.tristan })
      expect(r.status).toBe(200)
      expect((r.json.data as any[]).filter((p) => p.kind === 'pet').length).toBe(0)
    }
  })

  test('GET /store carries the same pet list, so an API consumer needs no second call', async () => {
    const r = await api('/api/v1/store', { token: tok.tristan })
    expect(r.status).toBe(200)
    expect((r.json.data.pets as any[]).length).toBe(44)
    expect(r.json.data.pets[0].kind).toBe('pet')
  })

  test('ownedCount tells the truth about pets the kid already has', async () => {
    await adoptStarter('tristan', 'sp_capybara')
    const shelf = (await api('/api/v1/store/prizes?section=digital', { token: tok.tristan })).json.data as any[]
    const capy = shelf.find((p) => p.speciesId === 'sp_capybara')!
    expect(capy.ownedCount).toBe(1)
    const cat = shelf.find((p) => p.speciesId === 'sp_cat')!
    expect(cat.ownedCount).toBe(0)
  })
})

/* --------------------------------------------------------------- purchase */

describe('buying a pet', () => {
  test('success: SC debited, pet row source=store, ledger row, audit row — in one transaction', async () => {
    await grant('u_tristan', 2000)
    const before = sc('u_tristan')
    const petsBefore = petsOf('u_tristan').length
    const ledgerBefore = count("SELECT COUNT(*) AS c FROM points_ledger WHERE kind = 'store_purchase'")
    const auditBefore = buypetAudits().length

    const r = await api('/api/v1/store/buy-pet', {
      method: 'POST',
      token: tok.tristan,
      key: 'buy-dragon',
      body: { speciesId: 'sp_dragon' },
    })
    expect(r.status).toBe(201)

    // price: gold = 500
    expect(r.json.data.pricePaid).toBe(500)
    expect(r.json.data.species.rarity).toBe('gold')

    // the coin moved exactly once, by exactly the price
    expect(sc('u_tristan')).toBe(before - 500)

    const pets = petsOf('u_tristan')
    expect(pets.length).toBe(petsBefore + 1)
    const bought = pets.find((p) => p.id === r.json.data.pet.id) as any
    expect(bought).toBeTruthy()
    expect(bought.source).toBe('store')
    expect(bought.species_id).toBe('sp_dragon')
    expect(bought.name).toBe('Dragon') // defaults to the species name
    expect(bought.stage).toBe('baby')
    // the kid already had an active pet (their starter), so the new one waits its turn
    expect(bought.is_active).toBe(0)
    expect(r.json.data.isActive).toBe(false)

    // ledger row
    const ledger = db
      .query("SELECT * FROM points_ledger WHERE kind = 'store_purchase' ORDER BY created_at DESC LIMIT 1")
      .get() as any
    expect(ledger.user_id).toBe('u_tristan')
    expect(ledger.sc_delta).toBe(-500)
    expect(ledger.ref_type).toBe('pet')
    expect(ledger.ref_id).toBe(bought.id)
    expect(ledger.pet_id).toBe(bought.id)
    expect(ledger.note).toContain('Dragon')
    expect(count("SELECT COUNT(*) AS c FROM points_ledger WHERE kind = 'store_purchase'")).toBe(ledgerBefore + 1)

    // audit row
    const auditRows = buypetAudits()
    expect(auditRows.length).toBe(auditBefore + 1)
    const a = auditRows[auditRows.length - 1]
    expect(a.actor_id).toBe('u_tristan')
    expect(a.entity_id).toBe(bought.id)
    expect(a.entity_type).toBe('pet')
    const after = JSON.parse(a.after_json)
    expect(after.pricePaid).toBe(500)
    expect(after.speciesId).toBe('sp_dragon')
    expect(after.ledgerId).toBe(ledger.id)

    // and the balance the client shows matches the ledger
    expect(r.json.data.balances.scBalance).toBe(before - 500)
  })

  test('the bought pet is a real pet: it shows up in the kid\'s pet list with its art keys', async () => {
    const me = await api('/api/v1/me', { token: tok.tristan })
    expect(me.status).toBe(200)
    const pets = me.json.data.pets as any[]
    const dragon = pets.find((p) => p.speciesSlug === 'dragon')
    expect(dragon).toBeTruthy()
    expect(dragon.rarity).toBe('gold')
    expect(dragon.family).toBe('mythic')
  })

  test('a kid with no pet may only buy a starter (a first pet is a starter, same as adoption)', async () => {
    expect(petsOf('u_jackson').length).toBe(0)
    await grant('u_jackson', 1500)
    const before = sc('u_jackson')

    const no = await api('/api/v1/store/buy-pet', {
      method: 'POST',
      token: tok.jackson,
      key: 'buy-mythic-first',
      body: { speciesId: 'sp_dragon' },
    })
    expect(no.status).toBe(422)
    expect(no.json.error.code).toBe('VALIDATION_FAILED')
    expect(no.json.error.details.reason).toBe('starter_required')
    expect(sc('u_jackson')).toBe(before)
    expect(petsOf('u_jackson').length).toBe(0)

    const yes = await api('/api/v1/store/buy-pet', {
      method: 'POST',
      token: tok.jackson,
      key: 'buy-starter-first',
      body: { speciesId: 'sp_bunny', name: 'Bun' },
    })
    expect(yes.status).toBe(201)
    expect(yes.json.data.pricePaid).toBe(100)
    expect(yes.json.data.isActive).toBe(true) // first pet goes straight to active
    const pet = petsOf('u_jackson')[0]
    expect(pet.is_active).toBe(1)
    expect(pet.source).toBe('store')
    expect(pet.name).toBe('Bun')
  })

  test('a kid who owns a pet can buy WITHOUT multi_pet_unlocked — the one gate this route bends', async () => {
    const unlocked = (db.query('SELECT multi_pet_unlocked FROM users WHERE id = ?').get('u_jackson') as any)
      .multi_pet_unlocked
    expect(unlocked).toBe(0) // proven, not assumed: no Adult pet yet

    const r = await api('/api/v1/store/buy-pet', {
      method: 'POST',
      token: tok.jackson,
      key: 'buy-void',
      body: { speciesId: 'sp_void_axolotl' },
    })
    expect(r.status).toBe(201)
    expect(r.json.data.pricePaid).toBe(1000)
    expect(petsOf('u_jackson').length).toBe(2)
  })

  test('insufficient coins: 409 INSUFFICIENT_SC, no pet, no ledger row, no audit row', async () => {
    const balance = sc('u_jackson')
    const petsBefore = petsOf('u_jackson').length
    const ledgerBefore = count('SELECT COUNT(*) AS c FROM points_ledger')
    const auditBefore = buypetAudits().length

    const r = await api('/api/v1/store/buy-pet', {
      method: 'POST',
      token: tok.jackson,
      key: 'buy-broke',
      body: { speciesId: 'sp_phoenix' }, // purple, 1000
    })
    expect(r.status).toBe(409)
    expect(r.json.error.code).toBe('INSUFFICIENT_SC')
    expect(r.json.error.details.required).toBe(1000)
    expect(r.json.error.details.balance).toBe(balance)
    expect(sc('u_jackson')).toBe(balance)
    expect(petsOf('u_jackson').length).toBe(petsBefore)
    expect(count('SELECT COUNT(*) AS c FROM points_ledger')).toBe(ledgerBefore)
    expect(buypetAudits().length).toBe(auditBefore)
  })

  test('unknown species is 404 and mints nothing', async () => {
    const petsBefore = petsOf('u_tristan').length
    const r = await api('/api/v1/store/buy-pet', {
      method: 'POST',
      token: tok.tristan,
      key: 'buy-nope',
      body: { speciesId: 'sp_not_a_creature' },
    })
    expect(r.status).toBe(404)
    expect(r.json.error.code).toBe('NOT_FOUND')
    expect(petsOf('u_tristan').length).toBe(petsBefore)
  })

  test('an inactive species is not for sale', async () => {
    db.query("UPDATE species SET is_active = 0 WHERE id = 'sp_snail'").run()
    try {
      const r = await api('/api/v1/store/buy-pet', {
        method: 'POST',
        token: tok.tristan,
        key: 'buy-inactive',
        body: { speciesId: 'sp_snail' },
      })
      expect(r.status).toBe(404)
      expect(r.json.error.code).toBe('NOT_FOUND')
    } finally {
      db.query("UPDATE species SET is_active = 1 WHERE id = 'sp_snail'").run()
    }
  })

  test('a species flagged not-drawable is not for sale either', async () => {
    db.query("UPDATE species SET is_drawable = 0 WHERE id = 'sp_starfish'").run()
    try {
      const r = await api('/api/v1/store/buy-pet', {
        method: 'POST',
        token: tok.tristan,
        key: 'buy-notdrawable',
        body: { speciesId: 'sp_starfish' },
      })
      expect(r.status).toBe(404)
      expect(r.json.error.code).toBe('NOT_FOUND')
    } finally {
      db.query("UPDATE species SET is_drawable = 1 WHERE id = 'sp_starfish'").run()
    }
  })

  test('buying the same species twice is allowed (a household can hold two corgis)', async () => {
    await grant('u_tristan', 200)
    const before = petsOf('u_tristan').filter((p) => p.species_id === 'sp_corgi').length
    const r = await api('/api/v1/store/buy-pet', {
      method: 'POST',
      token: tok.tristan,
      key: 'buy-corgi',
      body: { speciesId: 'sp_corgi' },
    })
    expect(r.status).toBe(201)
    const again = await api('/api/v1/store/buy-pet', {
      method: 'POST',
      token: tok.tristan,
      key: 'buy-corgi-2',
      body: { speciesId: 'sp_corgi', name: 'Corgi Two' },
    })
    expect(again.status).toBe(201)
    expect(petsOf('u_tristan').filter((p) => p.species_id === 'sp_corgi').length).toBe(before + 2)
  })

  test('every one of the 44 species can actually be bought (the whole point of the request)', async () => {
    const ids = (db.query('SELECT id FROM species WHERE is_active = 1 AND is_drawable = 1').all() as any[]).map(
      (r) => r.id,
    )
    // Fund the whole shopping trip in one grant: 36 pets at the top price cannot exceed this.
    await grant('u_tristan', ids.length * RARITY_PET_PRICE.purple + 1000)
    const failures: string[] = []
    for (const [i, id] of ids.entries()) {
      const r = await api('/api/v1/store/buy-pet', {
        method: 'POST',
        token: tok.tristan,
        key: `buy-all-${id}-${i}`,
        body: { speciesId: id },
      })
      if (r.status !== 201) failures.push(`${id}: ${r.status} ${r.json?.error?.code ?? ''}`)
    }
    expect(failures).toEqual([])
    const ownedSpecies = new Set(petsOf('u_tristan').map((p) => p.species_id))
    expect(ownedSpecies.size).toBeGreaterThanOrEqual(ids.length)
  })

  test('a rejected purchase leaves the balance and the pet count untouched (transaction, not two writes)', async () => {
    const balance = sc('u_tristan')
    const petsBefore = petsOf('u_tristan').length
    const r = await api('/api/v1/store/buy-pet', {
      method: 'POST',
      token: tok.tristan,
      key: 'buy-bad-name',
      body: { speciesId: 'sp_cat', name: 'x'.repeat(40) },
    })
    expect(r.status).toBe(422)
    expect(sc('u_tristan')).toBe(balance)
    expect(petsOf('u_tristan').length).toBe(petsBefore)
  })
})
