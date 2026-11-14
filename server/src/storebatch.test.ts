/**
/**
 * Store batch: marketplace fullness migration, redeem refuses owned items, cash rate recompute + config step-up,
 * reminders (done ticks, guards, soft delete, quiet hours). Throwaway DB; never touches data/chores.db.
 *   bun test server/src/storebatch.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIR = mkdtempSync(join(tmpdir(), 'wch-storebatch-'))
const DB_PATH = join(DIR, 'storebatch.db')
const prevFixedAtLoad = process.env.SEED_FIXED_PINS
process.env.SEED_FIXED_PINS = '1'

let handleRequest: (req: Request) => Promise<Response>
let ALL_ROUTES: any[]
let db: any
let closeDb: () => void
let prevDbPath: string | undefined
let prevFixed: string | undefined
let ipSeq = 0
const freshIp = () => `10.7.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`
const tok: Record<string, string> = {}
const PINS: Record<string, string> = { joseph: '730111', kimberly: '730222', tristan: '730333', jackson: '730444' }
const RAW_KEY = 'sk-test-SUPERSECRETKEY-9f8e7d6c'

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

const count = (sql: string, ...a: unknown[]) => (db.query(sql).get(...a) as { c: number }).c
const sc = (uid: string) => count('SELECT COALESCE(SUM(sc_delta),0) AS c FROM points_ledger WHERE user_id = ?', uid)
const cp = (uid: string) => count('SELECT COALESCE(SUM(cp_delta),0) AS c FROM points_ledger WHERE user_id = ?', uid)
const tickets = (uid: string) => count('SELECT COUNT(*) AS c FROM draw_tickets WHERE user_id = ? AND consumed_at IS NULL', uid)

beforeAll(async () => {
  prevDbPath = process.env.DB_PATH
  prevFixed = prevFixedAtLoad
  const dbModule = await import('./db')
  dbModule.closeDb()
  process.env.DB_PATH = DB_PATH
  process.env.SEED_FIXED_PINS = '1'
  const app = await import('./app')
  handleRequest = app.handleRequest
  ALL_ROUTES = app.ALL_ROUTES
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




import { ensureMarketplaceFull, NEW_OUTFITS, NEW_PRIZES } from './marketplace'
import { postLedger } from './economy'

const audits = (action: string, entityId?: string) =>
  db
    .query(`SELECT * FROM audit_log WHERE action = ?${entityId ? ' AND entity_id = ?' : ''} ORDER BY created_at ASC`)
    .all(...(entityId ? [action, entityId] : [action])) as any[]
const fund = (uid: string, n: number) =>
  postLedger(db, { userId: uid, kind: 'admin_adjust', sc: n, localDay: '2026-11-12', note: 'test funding', createdBy: 'u_joseph' } as any)

describe('marketplace fullness migration', () => {
  test('30 new outfits, 7 new prizes, one shelf SKU per sellable outfit (45 sellable cosmetics, 61 rows, 50 digital; 2 skins held back)', () => {
    // 2026-11-14 audit gaps 3+9: +6 Fun Stuff toys, +4 foods
    expect(NEW_OUTFITS.length).toBe(30)
    expect(NEW_PRIZES.length).toBe(7)
    expect(count('SELECT COUNT(*) AS c FROM outfits')).toBe(58)
    expect(count('SELECT COUNT(*) AS c FROM outfits WHERE store_visible = 1 AND price_sc > 0')).toBe(45)
    expect(count("SELECT COUNT(*) AS c FROM outfits WHERE id IN ('of_skin_neon','of_skin_galaxy') AND store_visible = 0")).toBe(2)
    expect(count("SELECT COUNT(*) AS c FROM store_prizes WHERE kind = 'cosmetic' AND id LIKE 'pz\\_%' ESCAPE '\\'")).toBe(45)
    expect(count('SELECT COUNT(*) AS c FROM store_prizes')).toBe(61)
    expect(count("SELECT COUNT(*) AS c FROM store_prizes WHERE section = 'digital'")).toBe(50)
    // the shelf price always equals the outfit price (single source of truth)
    expect(count("SELECT COUNT(*) AS c FROM store_prizes p JOIN outfits o ON o.id = p.outfit_id WHERE p.id LIKE 'pz\\_%' ESCAPE '\\' AND (p.price_sc <> o.price_sc OR p.min_tier <> o.min_tier)")).toBe(0)
    expect(count("SELECT price_sc AS c FROM outfits WHERE id = 'of_house_castle'")).toBe(150)
    expect(count("SELECT COUNT(*) AS c FROM outfits WHERE id = 'of_outfit_sword' AND category = 'back'")).toBe(1)
  })

  test('re-running the migration is a no-op (idempotent)', () => {
    const before = [count('SELECT COUNT(*) AS c FROM outfits'), count('SELECT COUNT(*) AS c FROM store_prizes')]
    ensureMarketplaceFull(db)
    ensureMarketplaceFull(db)
    expect([count('SELECT COUNT(*) AS c FROM outfits'), count('SELECT COUNT(*) AS c FROM store_prizes')]).toEqual(before)
  })

  test('the shelf (GET /store/prizes) lists every cosmetic exactly once, with the cash rate in meta', async () => {
    const r = await api('/api/v1/store/prizes?section=digital', { token: tok.tristan })
    expect(r.status).toBe(200)
    // 2026-11-14: the digital shelf also carries one buyable row per active species (kind 'pet'),
    // so the prize count is stated without them and the pet count is checked on its own.
    const nonPet = (r.json.data as any[]).filter((p) => p.kind !== 'pet')
    expect(nonPet.length).toBe(50)
    expect((r.json.data as any[]).filter((p) => p.kind === 'pet').length).toBe(44)
    const slugs = r.json.data.map((p: any) => p.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
    expect(r.json.meta.pointsPerDollar).toBe(100)
  })

  test('a bronze kid is refused a platinum item (tier gate)', async () => {
    fund('u_tristan', 5000)
    const r = await api('/api/v1/store/redeem', { method: 'POST', token: tok.tristan, key: 'sb-tier', body: { prizeId: 'frost-aura' } })
    expect(r.status).toBe(403)
    expect(r.json.error.code).toBe('TIER_REQUIRED')
  })

  test('every closet catalogue item is purchasable, audited, and refused the second time without a second charge', async () => {
    db.query("UPDATE store_prizes SET min_tier = 'bronze' WHERE kind = 'cosmetic' AND id LIKE 'pz\\_%' ESCAPE '\\'").run()
    fund('u_jackson', 20000)
    const skus = db.query("SELECT * FROM store_prizes WHERE kind = 'cosmetic' AND id LIKE 'pz\\_%' ESCAPE '\\' ORDER BY sort_order").all() as any[]
    expect(skus.length).toBe(45)
    let n = 0
    for (const p of skus) {
      const before = sc('u_jackson')
      const r = await api('/api/v1/store/redeem', { method: 'POST', token: tok.jackson, key: `sb-buy-${n++}`, body: { prizeId: p.id } })
      expect(r.status).toBe(201)
      expect(before - sc('u_jackson')).toBe(p.price_sc)
      const a = audits('store.redeem', r.json.data.redemption.id)
      expect(a.length).toBe(1)
      expect(a[0].actor_id).toBe('u_jackson')
      // second purchase
      const again = await api('/api/v1/store/redeem', { method: 'POST', token: tok.jackson, key: `sb-again-${n++}`, body: { prizeId: p.id } })
      const consumable = count('SELECT is_consumable AS c FROM outfits WHERE id = ?', p.outfit_id) === 1
      if (consumable) {
        expect(again.status).toBe(201) // food can be re-bought and stacks
      } else {
        expect(again.status).toBe(409)
        expect(again.json.error.details.code).toBe('ALREADY_OWNED')
        expect(before - sc('u_jackson')).toBe(p.price_sc) // not charged twice
      }
    }
    expect(count("SELECT COUNT(*) AS c FROM inventory WHERE user_id = 'u_jackson'")).toBeGreaterThanOrEqual(35)
  })

  test('redeem refuses an item already bought through /store/buy-outfit (no double charge)', async () => {
    const hat = (await api('/api/v1/outfits', { token: tok.tristan })).json.data.find((o: any) => o.slug === 'cowboy-hat')
    const buy = await api('/api/v1/store/buy-outfit', { method: 'POST', token: tok.tristan, key: 'sb-b1', body: { outfitId: hat.id } })
    expect(buy.status).toBe(201)
    const bal = sc('u_tristan')
    const r = await api('/api/v1/store/redeem', { method: 'POST', token: tok.tristan, key: 'sb-b2', body: { prizeId: 'cowboy-hat' } })
    expect(r.status).toBe(409)
    expect(sc('u_tristan')).toBe(bal)
  })
})

describe('cash rate: step-up action, recompute decision, kid-facing rate', () => {
  const put = (token: string, headers: Record<string, string>, ppd: number, key: string) =>
    api('/api/v1/admin/config', { method: 'PUT', token, key, headers, body: { values: { 'economy.points_per_dollar': ppd } } })

  test('the UI action string config.update is accepted; the old config.change is still refused', async () => {
    const bad = await su('joseph', 'config.change')
    const denied = await put(tok.joseph, { 'x-step-up': bad }, 50, 'sb-cfg-bad')
    expect(denied.status).toBe(403)
    const good = await su('joseph', 'config.update', 'economy.points_per_dollar')
    const ok = await put(tok.joseph, { 'x-step-up': good }, 50, 'sb-cfg-ok')
    expect(ok.status).toBe(200)
  })

  test('cash prizes recompute (dollar value is fixed, point price follows the rate); rate shows in meta; audited', async () => {
    const r = await api('/api/v1/store/prizes?section=cash', { token: tok.tristan })
    expect(r.json.meta.pointsPerDollar).toBe(50)
    const five = r.json.data.find((p: any) => p.slug === 'cash-5')
    expect(five.priceSc).toBe(250)
    expect(five.cashValueCents).toBe(500)
    expect(r.json.data.find((p: any) => p.slug === 'cash-1').priceSc).toBe(50)
    expect(audits('prize.reprice').length).toBeGreaterThanOrEqual(4)
    // an existing redemption keeps what it was charged: nothing in store_redemptions is rewritten
    const good = await su('joseph', 'config.update', 'economy.points_per_dollar')
    expect((await put(tok.joseph, { 'x-step-up': good }, 100, 'sb-cfg-back')).status).toBe(200)
    expect((await api('/api/v1/store/prizes?section=cash', { token: tok.tristan })).json.data.find((p: any) => p.slug === 'cash-5').priceSc).toBe(500)
  })

  test('a nonsense rate is a 422', async () => {
    const t = await su('joseph', 'config.update', 'economy.points_per_dollar')
    const r = await put(tok.joseph, { 'x-step-up': t }, 0, 'sb-cfg-zero')
    expect(r.status).toBe(422)
  })
})

describe('reminders: done ticks, guards, soft delete, quiet hours', () => {
  let rid = ''
  test('create returns server-computed dueState + quiet flag; done tick is per day and idempotent; undo works', async () => {
    const c = await api('/api/v1/reminders', { method: 'POST', token: tok.tristan, key: 'sb-r1', body: { title: 'Pack gym bag', timeOfDay: '21:30' } })
    expect(c.status).toBe(201)
    rid = c.json.data.reminder.id
    expect(c.json.data.reminder.quiet).toBe(true) // 21:30 is inside default quiet hours 20:00-08:00
    expect(['upcoming', 'now', 'overdue']).toContain(c.json.data.reminder.dueState)
    expect(c.json.data.reminder.doneToday).toBe(false)
    const d1 = await api(`/api/v1/reminders/${rid}/done`, { method: 'POST', token: tok.tristan, key: 'sb-d1' })
    expect(d1.status).toBe(200)
    expect(d1.json.data.reminder.doneToday).toBe(true)
    expect(d1.json.data.reminder.dueState).toBe('done')
    await api(`/api/v1/reminders/${rid}/done`, { method: 'POST', token: tok.tristan, key: 'sb-d2' })
    expect(count('SELECT COUNT(*) AS c FROM reminder_done WHERE reminder_id = ?', rid)).toBe(1)
    const list = await api('/api/v1/reminders', { token: tok.tristan })
    expect(list.json.data.reminders.find((r: any) => r.id === rid).doneToday).toBe(true)
    expect(list.json.meta.localDay).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    const u = await api(`/api/v1/reminders/${rid}/done`, { method: 'DELETE', token: tok.tristan, key: 'sb-d3' })
    expect(u.json.data.reminder.doneToday).toBe(false)
    expect(count('SELECT COUNT(*) AS c FROM reminder_done WHERE reminder_id = ?', rid)).toBe(0)
  })

  test('nobody can tick someone else\'s reminder (404, no row)', async () => {
    const r = await api(`/api/v1/reminders/${rid}/done`, { method: 'POST', token: tok.jackson, key: 'sb-d4' })
    expect(r.status).toBe(404)
    expect(count('SELECT COUNT(*) AS c FROM reminder_done WHERE reminder_id = ?', rid)).toBe(0)
  })

  test('duplicate title+time is a 409; a different time is fine', async () => {
    const dup = await api('/api/v1/reminders', { method: 'POST', token: tok.tristan, key: 'sb-r2', body: { title: 'pack GYM bag', timeOfDay: '21:30' } })
    expect(dup.status).toBe(409)
    expect(dup.json.error.code).toBe('DUPLICATE_REMINDER')
    const ok = await api('/api/v1/reminders', { method: 'POST', token: tok.tristan, key: 'sb-r3', body: { title: 'Pack gym bag', timeOfDay: '07:00' } })
    expect(ok.status).toBe(201)
    expect(ok.json.data.reminder.quiet).toBe(true) // 07:00 is before the 08:00 end of quiet hours
  })

  test('the per-member limit is enforced', async () => {
    let last = 0
    for (let i = 0; i < 25; i++) {
      const r = await api('/api/v1/reminders', { method: 'POST', token: tok.jackson, key: `sb-lim-${i}`, body: { title: `Thing ${i}`, timeOfDay: `1${i % 10}:${String(i).padStart(2, '0')}` } })
      last = r.status
      if (r.status !== 201) {
        expect(r.json.error.code).toBe('REMINDER_LIMIT')
        break
      }
    }
    expect(last).toBe(409)
    expect(count('SELECT COUNT(*) AS c FROM reminders WHERE user_id = ? AND deleted_at IS NULL', 'u_jackson')).toBe(20)
  })

  test('soft delete hides the row from every list but keeps it, and frees the slot', async () => {
    const del = await api(`/api/v1/reminders/${rid}`, { method: 'DELETE', token: tok.tristan, key: 'sb-del' })
    expect(del.status).toBe(200)
    expect(count('SELECT COUNT(*) AS c FROM reminders WHERE id = ? AND deleted_at IS NOT NULL AND deleted_by = ?', rid, 'u_tristan')).toBe(1)
    const list = await api('/api/v1/reminders', { token: tok.tristan })
    expect(list.json.data.reminders.some((r: any) => r.id === rid)).toBe(false)
    const adminList = await api('/api/v1/admin/reminders', { token: tok.joseph })
    expect(adminList.json.data.reminders.some((r: any) => r.id === rid)).toBe(false)
    const tick = await api(`/api/v1/reminders/${rid}/done`, { method: 'POST', token: tok.tristan, key: 'sb-d5' })
    expect(tick.status).toBe(404)
  })

  test('foreign keys are enforced on reminders', () => {
    expect(() => db.query("INSERT INTO reminders (id, user_id, created_by, title, time_of_day, created_at, updated_at) VALUES ('rm_x','nobody','nobody','x','10:00','t','t')").run()).toThrow()
    expect(() => db.query("INSERT INTO reminders (id, user_id, created_by, title, time_of_day, created_at, updated_at) VALUES ('rm_y','u_tristan','u_tristan','x','24:30','t','t')").run()).toThrow()
  })
})

describe('legacy reminders table is migrated once, keeping valid rows', () => {
  test('old FK-less table -> FK table with soft delete; orphan rows dropped; second pass is a no-op', async () => {
    const { Database } = await import('bun:sqlite')
    const { ensureReminderTables } = await import('./db')
    const m = new Database(':memory:')
    m.exec('PRAGMA foreign_keys = ON')
    m.exec("CREATE TABLE users (id TEXT PRIMARY KEY); CREATE TABLE chores (id TEXT PRIMARY KEY); INSERT INTO users VALUES ('a'),('b'); INSERT INTO chores VALUES ('c1');")
    m.exec(`CREATE TABLE reminders (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_by TEXT NOT NULL, title TEXT NOT NULL, time_of_day TEXT NOT NULL, chore_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT;
      INSERT INTO reminders VALUES ('r1','a','a','keep me','07:30','c1','t','t'), ('r2','b','a','dead chore','08:00','gone','t','t'), ('r3','ghost','a','orphan','09:00',NULL,'t','t');`)
    ensureReminderTables(m)
    ensureReminderTables(m)
    const rows = m.query('SELECT id, chore_id, updated_by, deleted_at FROM reminders ORDER BY id').all() as any[]
    expect(rows.map((r) => r.id)).toEqual(['r1', 'r2'])
    expect(rows[0].chore_id).toBe('c1')
    expect(rows[1].chore_id).toBeNull()
    expect(rows[0].updated_by).toBe('a')
    expect(m.query("SELECT name FROM sqlite_master WHERE name = 'reminder_done'").get()).toBeTruthy()
    m.close()
  })
})
