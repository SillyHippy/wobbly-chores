/**
 * Item 9 — FEED to FULL.
 *
 * Joe's bug: pressing Feed on a kid with fewer than 5 coins returned 409 INSUFFICIENT_SC
 * ("the pet is broken"), and even a successful meal only moved hunger by +25 so the pet
 * could never actually reach FULL.
 *
 * Locked behaviour:
 *   - one meal reaches FULL (hunger 100) from any starting point
 *   - a broke kid eats free: 200, no ledger row, scSpent 0, balance unchanged
 *   - a kid with coins pays the configured price exactly once
 *   - `full` is DERIVED from hunger >= 100 in hydratePet (never stored), survives a reload,
 *     and 89 is not full
 *   - pet_care_events.hunger_delta records what actually landed and obeys the DB CHECK
 *
 *   bun test server/src/feedfull.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const DB_PATH = join('/tmp', `wch-feedfull-${process.pid}-${Date.now()}.db`)
process.env.DB_PATH = DB_PATH
process.env.SEED_FIXED_PINS = '1'

let handleRequest: (req: Request) => Promise<Response>
let db: any
let closeDb: () => void
let localDay = ''
let token = ''
let petId = ''

async function api(path: string, opts: { method?: string; body?: unknown; token?: string; key?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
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
  return { status: res.status, json }
}

const setHunger = (value: number) => {
  const now = new Date().toISOString()
  db.query('UPDATE pets SET hunger = ?, last_fed_at = ?, last_care_at = ?, mood = ? WHERE id = ?').run(
    value,
    now,
    now,
    value <= 25 ? 'hungry' : 'happy',
    petId,
  )
}

beforeAll(async () => {
  const app = await import('./app')
  const dbModule = await import('./db')
  handleRequest = app.handleRequest
  closeDb = dbModule.closeDb
  db = dbModule.getDb()

  const health = await api('/api/v1/health')
  expect(health.status).toBe(200)
  localDay = health.json.data.localDay

  const login = await api('/api/v1/auth/login', { method: 'POST', body: { username: 'tristan', pin: '730333' } })
  expect(login.status).toBe(200)
  token = login.json.data.token

  const adopt = await api('/api/v1/pets/adopt', {
    method: 'POST',
    token,
    key: 'feedfull-adopt-01',
    body: { speciesId: 'sp_capybara', name: 'Hungry' },
  })
  expect(adopt.status).toBe(201)
  petId = adopt.json.data.id

  // No kibble in inventory: every feed below exercises the coin / free-meal path.
  db.query("DELETE FROM inventory WHERE user_id = 'u_tristan' AND outfit_id IN ('of_food_kibble','of_food_gourmet')")
})

afterAll(() => {
  try {
    closeDb?.()
  } catch {
    /* ignore */
  }
  for (const suffix of ['', '-wal', '-shm']) {
    const p = DB_PATH + suffix
    if (existsSync(p)) rmSync(p, { force: true })
  }
})

describe('feed reaches FULL', () => {
  test('a broke kid is never told INSUFFICIENT_SC — the meal is free and the pet goes FULL', async () => {
    // Fresh seeded child: zero store coins.
    const before = await api('/api/v1/me', { token })
    expect(before.json.data.balances.scBalance).toBe(0)
    expect(before.json.data.activePet.full).toBe(false)

    setHunger(20)

    const res = await api(`/api/v1/pets/${petId}/care`, {
      method: 'POST',
      token,
      key: 'feedfull-free-01',
      body: { kind: 'feed' },
    })
    expect(res.status).toBe(200)
    expect(res.json.data.scSpent).toBe(0)
    expect(res.json.data.pet.hunger).toBe(100)
    expect(res.json.data.pet.full).toBe(true)
    expect(res.json.data.balances.scBalance).toBe(0)

    // No debit row was written for a meal nobody could pay for.
    const debits = db
      .query("SELECT COUNT(*) AS c FROM points_ledger WHERE user_id = 'u_tristan' AND kind = 'pet_feed'")
      .get() as { c: number }
    expect(debits.c).toBe(0)
  })

  test('FULL persists across a reload (derived from stored hunger, not a mood flag)', async () => {
    const me = await api('/api/v1/me', { token })
    expect(me.json.data.activePet.hunger).toBe(100)
    expect(me.json.data.activePet.full).toBe(true)
    expect(me.json.data.activePet.mood).not.toBe('full')
  })

  test('one meal from starving also lands on exactly 100 (clamped, never 105)', async () => {
    setHunger(3)
    const res = await api(`/api/v1/pets/${petId}/care`, {
      method: 'POST',
      token,
      key: 'feedfull-free-02',
      body: { kind: 'feed' },
    })
    expect(res.status).toBe(200)
    expect(res.json.data.pet.hunger).toBe(100)
    expect(res.json.data.pet.full).toBe(true)
  })

  test('the care event records what actually landed and stays inside the DB CHECK (-100..100)', async () => {
    const row = db
      .query("SELECT hunger_delta FROM pet_care_events WHERE pet_id = ? AND kind = 'feed' ORDER BY rowid DESC LIMIT 1")
      .get(petId) as { hunger_delta: number }
    expect(row.hunger_delta).toBe(97) // 3 -> 100
    expect(row.hunger_delta).toBeLessThanOrEqual(100)
    expect(row.hunger_delta).toBeGreaterThanOrEqual(-100)
  })

  test('89 is not full; 100 is', async () => {
    setHunger(89)
    const almost = await api('/api/v1/me', { token })
    expect(almost.json.data.activePet.hunger).toBe(89)
    expect(almost.json.data.activePet.full).toBe(false)

    setHunger(100)
    const full = await api('/api/v1/me', { token })
    expect(full.json.data.activePet.full).toBe(true)
  })

  test('a kid WITH coins pays the price exactly once', async () => {
    db.query(
      `INSERT INTO points_ledger (id, user_id, kind, sc_delta, local_day, ref_type, note, created_at)
       VALUES ('pl_feedfull_grant', 'u_tristan', 'admin_adjust', 50, ?, 'admin', 'test grant', ?)`,
    ).run(localDay, new Date().toISOString())

    setHunger(40)
    const res = await api(`/api/v1/pets/${petId}/care`, {
      method: 'POST',
      token,
      key: 'feedfull-paid-01',
      body: { kind: 'feed' },
    })
    expect(res.status).toBe(200)
    expect(res.json.data.scSpent).toBe(5)
    expect(res.json.data.pet.hunger).toBe(100)
    expect(res.json.data.pet.full).toBe(true)
    expect(res.json.data.balances.scBalance).toBe(45)

    const rows = db
      .query("SELECT COUNT(*) AS c FROM points_ledger WHERE user_id = 'u_tristan' AND kind = 'pet_feed'")
      .get() as { c: number }
    expect(rows.c).toBe(1)
  })
})

describe('cake feed (audit gap 4, 2026-11-14)', () => {
  test('birthday cake is consumed on feed: full bar, celebrating mood, bonus growth', async () => {
    // grant a cake slice directly into inventory (buy path is covered by storebatch)
    db.query(
      "INSERT INTO inventory (id, user_id, outfit_id, quantity, equipped, updated_at) VALUES ('inv_cake_test', 'u_tristan', 'of_food_cake', 1, 0, ?)",
    ).run(new Date().toISOString())
    setHunger(20)

    const res = await api(`/api/v1/pets/${petId}/care`, {
      method: 'POST',
      token,
      key: 'feedfull-cake-01',
      body: { kind: 'feed' },
    })
    expect(res.status).toBe(200)
    expect(res.json.data.pet.hunger).toBe(100)
    expect(res.json.data.pet.full).toBe(true)
    expect(res.json.data.pet.mood).toBe('celebrating')

    // the slice is GONE — a kid never pays 12 SC for nothing
    const inv = db
      .query("SELECT quantity FROM inventory WHERE user_id = 'u_tristan' AND outfit_id = 'of_food_cake'")
      .get() as { quantity: number } | undefined
    expect(inv?.quantity ?? 0).toBe(0)

    // bonus growth landed
    const ev = db
      .query("SELECT growth_ep_gain, hunger_delta FROM pet_care_events WHERE pet_id = ? AND kind = 'feed' ORDER BY rowid DESC LIMIT 1")
      .get(petId) as { growth_ep_gain: number; hunger_delta: number }
    expect(ev.growth_ep_gain).toBeGreaterThanOrEqual(10)
    expect(ev.hunger_delta).toBe(80) // 20 -> 100
  })
})
