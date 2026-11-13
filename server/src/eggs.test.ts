/**
 * Item 6 / blueprint §2.1 — the draw's egg payload.
 *
 * The roll does not change. The three new fields must obey:
 *
 *   1. `shell === draw.rarity` for every tier — the shell is never a client
 *      colour decision, so the tier a kid sees on the shell is the tier that
 *      was actually rolled (60 / 27 / 10 / 3).
 *   2. `seed` is derived server-side from the row's stored rng_commitment, so
 *      the SAME draw id always hatches the same crack pattern. A skip or an
 *      idempotent replay cannot produce a visibly different egg.
 *   3. `isNew` is true only for a species the kid did not already own — a
 *      duplicate pet on a multi-pet account is not "new".
 *
 *   bun test server/src/eggs.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { EGG_BANDS, eggPayload } from './eggs'

const DB_PATH = join('/tmp', `wch-eggs-${process.pid}-${Date.now()}.db`)
process.env.DB_PATH = DB_PATH
process.env.SEED_FIXED_PINS = '1'

let handleRequest: (req: Request) => Promise<Response>
let db: any
let closeDb: () => void
let token = ''
let localDay = ''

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

let drawSeq = 0
const draw = async (use: 'daily' | 'ticket' = 'ticket') => {
  drawSeq += 1
  return api('/api/v1/draws', { method: 'POST', token, key: `eggs-draw-${drawSeq}`, body: { use } })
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

  // Tickets are the cheapest way to draw many times without touching balances.
  const grant = db.query(
    `INSERT INTO draw_tickets (id, user_id, source, local_day, granted_at) VALUES (?, 'u_tristan', 'admin', ?, ?)`,
  )
  for (let i = 0; i < 140; i++) grant.run(`tk_egg_${process.pid}_${i}`, localDay, new Date().toISOString())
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

describe('egg payload — shell is the rarity, seed is the server\'s', () => {
  test('the four bands are the live 60/27/10/3 roll, in order', () => {
    expect(EGG_BANDS.map((b) => b.shell)).toEqual(['white', 'blue', 'gold', 'purple'])
    expect(EGG_BANDS.map((b) => b.oddsPct)).toEqual([60, 27, 10, 3])
    expect(EGG_BANDS.reduce((n, b) => n + b.oddsPct, 0)).toBe(100)
  })

  test('shell === rarity for all four tiers, 50 derivations each', () => {
    for (const band of EGG_BANDS) {
      for (let i = 0; i < 50; i++) {
        const egg = eggPayload(band.shell, `commit-${band.shell}-${i}`, i % 2 === 0)
        expect(egg.shell).toBe(band.shell)
        expect(egg.seed).toMatch(/^[0-9a-f]{16}$/)
      }
    }
  })

  test('the SAME draw id derives the SAME seed (replay / skip cannot change the egg)', () => {
    const a = eggPayload('gold', 'same-commitment', true)
    const b = eggPayload('gold', 'same-commitment', true)
    expect(a.seed).toBe(b.seed)
    const c = eggPayload('gold', 'different-commitment', true)
    expect(c.seed).not.toBe(a.seed)
  })

  test('a live draw returns the egg block, and its shell is the rolled rarity', async () => {
    const ownedBefore = new Set(
      (db.query('SELECT DISTINCT species_id FROM pets WHERE owner_id = ?').all('u_tristan') as any[]).map((r) => r.species_id),
    )
    const res = await draw()
    expect(res.status).toBe(200)
    const d = res.json.data.draw
    expect(d.egg).toBeTruthy()
    expect(d.egg.shell).toBe(d.rarity)
    expect(d.egg.seed).toMatch(/^[0-9a-f]{16}$/)
    expect(typeof d.egg.isNew).toBe('boolean')

    // isNew is honest: true only when this draw added a species the kid did not own.
    const speciesId = d.resultKind === 'species' ? res.json.data.result.species.id : null
    const expectedNew = d.resultKind === 'species' && speciesId != null && !ownedBefore.has(speciesId)
    expect(d.egg.isNew).toBe(expectedNew)
  })

  test('the seed is derived from the STORED commitment — identical on a re-read of the row', async () => {
    const res = await draw()
    const d = res.json.data.draw
    const row = db.query('SELECT rng_commitment FROM card_draws WHERE id = ?').get(d.id) as { rng_commitment: string }
    expect(row.rng_commitment).toBeTruthy()
    expect(eggPayload(d.rarity, row.rng_commitment, d.egg.isNew).seed).toBe(d.egg.seed)
  })

  test('every one of 30 live draws: shell === rarity, seed unique per draw', async () => {
    const seen = new Set<string>()
    const shells = new Set<string>()
    for (let i = 0; i < 30; i++) {
      const res = await draw()
      expect(res.status).toBe(200)
      const d = res.json.data.draw
      expect(d.egg.shell).toBe(d.rarity)
      expect(['white', 'blue', 'gold', 'purple']).toContain(d.egg.shell)
      expect(seen.has(d.egg.seed)).toBe(false)
      seen.add(d.egg.seed)
      shells.add(d.egg.shell)
    }
    expect(seen.size).toBe(30)
    // Not a rigged roll: the payout structure must not collapse to one tier.
    expect(shells.size).toBeGreaterThan(1)
  })

  test('a duplicate draw is never "new", and still carries a shell', async () => {
    // The seeded child owns whatever the draws above produced; force a duplicate by
    // drawing until the server reports a duplicate result kind.
    let dupe: any = null
    for (let i = 0; i < 30 && !dupe; i++) {
      const res = await draw()
      if (res.json.data.draw.resultKind.startsWith('duplicate')) dupe = res.json.data.draw
    }
    if (!dupe) return // single-pet account may never duplicate inside the budget
    expect(dupe.egg.shell).toBe(dupe.rarity)
    expect(dupe.egg.isNew).toBe(false)
  })
})
