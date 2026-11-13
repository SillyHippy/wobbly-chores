/**
 * Wave 2 species migration + odds. Throwaway SQLite only.
 *   bun test server/src/specieswave2.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIR = mkdtempSync(join(tmpdir(), 'wch-wave2-'))
const DB_PATH = join(DIR, 'w2.db')
process.env.SEED_FIXED_PINS = '1'

let handleRequest: (req: Request) => Promise<Response>
let db: any
let closeDb: () => void
let prevDbPath: string | undefined
let token = ''

const NEW = ['duck', 'goat', 'puffin', 'toucan', 'fennec', 'scorpion', 'narwhal', 'unicorn']

beforeAll(async () => {
  prevDbPath = process.env.DB_PATH
  const dbModule = await import('./db')
  dbModule.closeDb()
  process.env.DB_PATH = DB_PATH
  const app = await import('./app')
  handleRequest = app.handleRequest
  closeDb = dbModule.closeDb
  db = dbModule.getDb()
  const res = await handleRequest(
    new Request('http://localhost/api/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.77.0.1' },
      body: JSON.stringify({ username: 'tristan', pin: '730333' }),
    }),
  )
  expect(res.status).toBe(200)
  token = ((await res.json()) as any).data.token
})

afterAll(() => {
  closeDb?.()
  if (prevDbPath === undefined) delete process.env.DB_PATH
  else process.env.DB_PATH = prevDbPath
  rmSync(DIR, { recursive: true, force: true })
})

const bySlug = (slug: string) => db.query('SELECT * FROM species WHERE slug = ?').get(slug) as any

describe('species wave 2', () => {
  test('all 8 are in the DB as drawable draw-pool species with the right bands', () => {
    const band: Record<string, string> = { duck: 'white', goat: 'white', puffin: 'blue', toucan: 'blue', fennec: 'blue', scorpion: 'blue', narwhal: 'gold', unicorn: 'gold' }
    for (const s of NEW) {
      const row = bySlug(s)
      expect(row).toBeTruthy()
      expect(row.is_drawable).toBe(1)
      expect(row.is_starter).toBe(0)
      expect(row.is_active).toBe(1)
      expect(row.family).toBe('draw_pool')
      expect(row.rarity).toBe(band[s])
      expect(row.stage_teen_ep).toBeLessThan(row.stage_adult_ep)
      expect(row.stage_adult_ep).toBeLessThan(row.stage_elite_ep)
    }
  })

  test('migration is idempotent and recorded once; existing species untouched', async () => {
    const { ensureSpeciesWave2 } = await import('./speciesWave2')
    const before = db.query('SELECT COUNT(*) AS c FROM species').get().c
    const cap = bySlug('capybara')
    expect(ensureSpeciesWave2(db).inserted).toBe(0)
    expect(ensureSpeciesWave2(db).inserted).toBe(0)
    expect(db.query('SELECT COUNT(*) AS c FROM species').get().c).toBe(before)
    expect(bySlug('capybara')).toEqual(cap)
    expect(db.query("SELECT COUNT(*) AS c FROM schema_migrations WHERE version = '005-species-wave2'").get().c).toBe(1)
  })

  test('re-inserts only what is missing (a deleted row comes back, nothing else changes)', async () => {
    const { ensureSpeciesWave2 } = await import('./speciesWave2')
    db.query("DELETE FROM species WHERE slug = 'toucan'").run()
    expect(ensureSpeciesWave2(db).inserted).toBe(1)
    expect(bySlug('toucan')).toBeTruthy()
  })

  test('odds route keeps 60/27/10/3 and reports pool sizes per band', async () => {
    const res = await handleRequest(
      new Request('http://localhost/api/v1/draws/odds', { headers: { authorization: `Bearer ${token}`, 'cf-connecting-ip': '10.77.0.2' } }),
    )
    expect(res.status).toBe(200)
    const r = ((await res.json()) as any).data.rarities as { key: string; oddsPct: number; poolSize: number }[]
    expect(r.map((x) => x.oddsPct)).toEqual([60, 27, 10, 3])
    expect(r.reduce((a, x) => a + x.oddsPct, 0)).toBe(100)
    const real = (rar: string) => db.query('SELECT COUNT(*) AS c FROM species WHERE is_drawable = 1 AND is_active = 1 AND rarity = ?').get(rar).c
    for (const x of r) expect(x.poolSize).toBe(real(x.key))
    expect(r.find((x) => x.key === 'white')!.poolSize).toBeGreaterThanOrEqual(2 + 12)
  })

  test('the band is rolled first: adding species does not change band weights (source contract)', async () => {
    const src = await Bun.file(join(import.meta.dir, 'rewards.routes.ts')).text()
    expect(src).toContain("roll < 60 ? 'white' : roll < 87 ? 'blue' : roll < 97 ? 'gold' : 'purple'")
  })
})
