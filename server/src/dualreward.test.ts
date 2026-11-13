/**
 * Dual reward system (P1, red-team B1/H6, blue-team §2.10 acceptance list).
 * Own throwaway SQLite file in its own temp dir; never touches data/chores.db.
 *
 *   bun test server/src/dualreward.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIR = mkdtempSync(join(tmpdir(), 'wch-dual-'))
const DB_PATH = join(DIR, 'dual.db')
const prevFixedAtLoad = process.env.SEED_FIXED_PINS
process.env.SEED_FIXED_PINS = '1'

let handleRequest: (req: Request) => Promise<Response>
let db: any
let closeDb: () => void
let prevDbPath: string | undefined
let ipSeq = 0
const freshIp = () => `10.11.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`
const tok: Record<string, string> = {}
const PINS: Record<string, string> = { joseph: '730111', kimberly: '730222', tristan: '730333', jackson: '730444', isabella: '730555' }

async function api(path: string, opts: { method?: string; body?: unknown; token?: string; key?: string; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(opts.headers || {}) }
  if (opts.token) headers.authorization = `Bearer ${opts.token}`
  if (opts.key) headers['idempotency-key'] = `idem-${opts.key}`.slice(0, 128)
  headers['cf-connecting-ip'] = freshIp()
  const res = await handleRequest(new Request(`http://localhost${path}`, { method: opts.method || 'GET', headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }))
  const text = await res.text()
  let json: any = null
  try {
    json = JSON.parse(text)
  } catch {
    json = text
  }
  return { status: res.status, json, text }
}
async function login(u: string) {
  const r = await api('/api/v1/auth/login', { method: 'POST', body: { username: u, pin: PINS[u] } })
  expect(r.status).toBe(200)
  tok[u] = r.json.data.token
}
async function su(user: string, action: string, entityId?: string) {
  const r = await api('/api/v1/admin/step-up', { method: 'POST', token: tok[user], body: { pin: PINS[user], action, ...(entityId ? { entityId } : {}) } })
  expect(r.status).toBe(200)
  return r.json.data.stepUpToken as string
}
const count = (sql: string, ...a: unknown[]) => (db.query(sql).get(...a) as { c: number }).c
let seq = 0
async function grant(userId: string, body: Record<string, unknown>) {
  const t = await su('joseph', 'grant.create', userId)
  return api('/api/v1/admin/grants', { method: 'POST', token: tok.joseph, key: `g-${++seq}`, headers: { 'x-step-up': t }, body: { userId, ...body } })
}
async function setMode(userId: string, rewardMode: string, as = 'joseph') {
  const t = await su(as, 'people.rewards', userId)
  return api(`/api/v1/admin/users/${userId}/rewards`, { method: 'PATCH', token: tok[as], key: `m-${++seq}`, headers: { 'x-step-up': t }, body: { rewardMode } })
}
async function redeem(user: string, prizeId: string) {
  return api('/api/v1/store/redeem', { method: 'POST', token: tok[user], key: `r-${++seq}`, body: { prizeId } })
}
const isExternal = (p: any) => p.section !== 'digital' || p.kind === 'cash' || p.cashValueCents != null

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
  for (const u of ['joseph', 'kimberly', 'tristan', 'jackson', 'isabella']) await login(u)
  // Isabella: Diamond (1000 CP this month) + plenty of coins. Jackson: Silver. Tristan: Bronze.
  expect((await grant('u_isabella', { cp: 1000, sc: 9000 })).status).toBe(201)
  expect((await grant('u_jackson', { cp: 150, sc: 9000 })).status).toBe(201)
  expect((await grant('u_tristan', { sc: 9000 })).status).toBe(201)
})

afterAll(() => {
  try {
    closeDb?.()
  } catch {
    /* ignore */
  }
  if (prevDbPath === undefined) delete process.env.DB_PATH
  else process.env.DB_PATH = prevDbPath
  if (prevFixedAtLoad === undefined) delete process.env.SEED_FIXED_PINS
  else process.env.SEED_FIXED_PINS = prevFixedAtLoad
  rmSync(DIR, { recursive: true, force: true })
})

describe('migration 003-dual-reward', () => {
  test('columns + table exist, default both, idempotent, recorded once', async () => {
    const cols = (db.query("PRAGMA table_info('users')").all() as any[]).map((c) => c.name)
    expect(cols).toContain('reward_mode')
    expect(cols).toContain('cash_monthly_cap_cents')
    const pcols = (db.query("PRAGMA table_info('store_prizes')").all() as any[]).map((c) => c.name)
    expect(pcols).toContain('audience')
    expect(pcols).toContain('limit_period')
    expect(db.query("SELECT name FROM sqlite_master WHERE name = 'prize_audience'").get()).toBeTruthy()
    expect(count("SELECT COUNT(*) AS c FROM users WHERE reward_mode <> 'both'")).toBe(0)
    const { ensureDualReward } = await import('./rewardMode')
    const before = count('SELECT COUNT(*) AS c FROM store_prizes')
    expect(ensureDualReward(db).applied).toBe(false)
    expect(count('SELECT COUNT(*) AS c FROM store_prizes')).toBe(before)
    expect(count("SELECT COUNT(*) AS c FROM schema_migrations WHERE version = '003-dual-reward'")).toBe(1)
    expect(() => db.query("UPDATE users SET reward_mode = 'cash' WHERE id = 'u_tristan'").run()).toThrow()
  })

  test('seed arbitrage fixed: every dollar-valued prize is priced at the 100:1 household rate', () => {
    expect((db.query("SELECT price_sc FROM store_prizes WHERE id = 'pr_ice_cream'").get() as any).price_sc).toBe(1000)
    expect((db.query("SELECT price_sc FROM store_prizes WHERE id = 'pr_bookstore_15'").get() as any).price_sc).toBe(1500)
    const off = db.query('SELECT id FROM store_prizes WHERE cash_value_cents IS NOT NULL AND price_sc <> cash_value_cents').all()
    expect(off).toEqual([])
  })
})

describe('internal-only child sees ZERO external prizes at any tier', () => {
  test('internal + Diamond: /store/prizes and /store have no external rows and no $ rate; allowsRealStore false', async () => {
    expect((await setMode('u_isabella', 'internal')).status).toBe(200)
    const me = await api('/api/v1/me', { token: tok.isabella })
    expect(me.json.data.balances.tier).toBe('diamond')
    expect(me.json.data.balances.rewardMode).toBe('internal')
    expect(me.json.data.balances.allowsRealStore).toBe(false)
    expect(me.json.data.balances.allowsDailyCashout).toBe(false)
    const shelf = await api('/api/v1/store/prizes', { token: tok.isabella })
    expect(shelf.status).toBe(200)
    expect(shelf.json.data.length).toBeGreaterThan(10)
    expect(shelf.json.data.filter(isExternal)).toEqual([])
    expect(shelf.json.meta.pointsPerDollar).toBeUndefined()
    expect(shelf.text).not.toContain('pointsPerDollar')
    for (const section of ['real_life', 'cash']) {
      const s = await api(`/api/v1/store/prizes?section=${section}`, { token: tok.isabella })
      expect(s.status).toBe(200)
      expect(s.json.data).toEqual([])
    }
    const store = await api('/api/v1/store', { token: tok.isabella })
    expect(store.json.data.prizes.filter(isExternal)).toEqual([])
    expect(store.json.data.balances.allowsRealStore).toBe(false)
    // The digital privilege survives internal mode (it is in-app).
    expect(shelf.json.data.some((p: any) => p.id === 'pr_gaming_30')).toBe(true)
  })

  test('internal + Diamond: redeem of cash, real-life privilege and dollar-valued physical -> 403 MODE_INTERNAL, no ledger, no redemption', async () => {
    const ledgerBefore = count("SELECT COUNT(*) AS c FROM points_ledger WHERE user_id = 'u_isabella'")
    for (const id of ['pr_cash_5', 'pr_skip_chore', 'pr_ice_cream', 'pr_youtube_month']) {
      const r = await redeem('isabella', id)
      expect(r.status).toBe(403)
      expect(r.json.error.code).toBe('MODE_INTERNAL')
      // Neutral copy: the child is never told a mode exists.
      expect(r.json.error.message).not.toMatch(/mode|parent|internal|cash/i)
    }
    expect(count("SELECT COUNT(*) AS c FROM points_ledger WHERE user_id = 'u_isabella'")).toBe(ledgerBefore)
    expect(count("SELECT COUNT(*) AS c FROM store_redemptions WHERE user_id = 'u_isabella'")).toBe(0)
    // The in-app shelf still works for her.
    expect((await redeem('isabella', 'pr_gaming_30')).status).toBe(201)
  })

  test('both + Bronze: cash -> 403 TIER_REQUIRED (not MODE); real-life still shown locked', async () => {
    const r = await redeem('tristan', 'pr_cash_5')
    expect(r.status).toBe(403)
    expect(r.json.error.code).toBe('TIER_REQUIRED')
    const shelf = await api('/api/v1/store/prizes?section=real_life', { token: tok.tristan })
    expect(shelf.json.data.length).toBeGreaterThan(0)
    expect(shelf.json.data.every((p: any) => p.locked === true)).toBe(true)
    expect(shelf.json.meta.pointsPerDollar).toBe(100)
  })

  test('H6: a bronze-gated real_life physical prize with a dollar value is external (Bronze both -> TIER_REQUIRED, Silver both -> redeemable)', async () => {
    db.query("UPDATE store_prizes SET min_tier = 'bronze' WHERE id = 'pr_ice_cream'").run()
    const bronze = await redeem('tristan', 'pr_ice_cream')
    expect(bronze.status).toBe(403)
    expect(bronze.json.error.code).toBe('TIER_REQUIRED')
    const silver = await redeem('jackson', 'pr_ice_cream')
    expect(silver.status).toBe(201)
    db.query("UPDATE store_prizes SET min_tier = 'silver' WHERE id = 'pr_ice_cream'").run()
  })

  test('AND gate: switching the Diamond child back to both shows the external shelf again (mode AND tier)', async () => {
    expect((await setMode('u_isabella', 'both')).status).toBe(200)
    const shelf = await api('/api/v1/store/prizes', { token: tok.isabella })
    expect(shelf.json.data.filter(isExternal).length).toBeGreaterThan(5)
    expect(shelf.json.meta.pointsPerDollar).toBe(100)
    expect((await setMode('u_isabella', 'external')).status).toBe(200)
    const ext = await api('/api/v1/store/prizes', { token: tok.isabella })
    // external = real-life focus, never "hide the shop": digital stays.
    expect(ext.json.data.some((p: any) => p.section === 'digital')).toBe(true)
    expect(ext.json.data.filter(isExternal).length).toBeGreaterThan(5)
  })
})

describe('prize audience (hidden / only)', () => {
  test('hidden row for Jackson: absent for him, present for Isabella; only row for Jackson: absent for Isabella even at Diamond', async () => {
    const t1 = await su('joseph', 'prize.audience', 'pr_bookstore_15')
    const h = await api('/api/v1/admin/prizes/pr_bookstore_15/audience', { method: 'PUT', token: tok.joseph, key: 'aud-1', headers: { 'x-step-up': t1 }, body: { userId: 'u_jackson', state: 'hidden' } })
    expect(h.status).toBe(200)
    const t2 = await su('joseph', 'prize.audience', 'pr_youtube_month')
    const o = await api('/api/v1/admin/prizes/pr_youtube_month/audience', { method: 'PUT', token: tok.joseph, key: 'aud-2', headers: { 'x-step-up': t2 }, body: { userId: 'u_jackson', state: 'only' } })
    expect(o.status).toBe(200)
    const jack = (await api('/api/v1/store/prizes', { token: tok.jackson })).json.data.map((p: any) => p.id)
    const isa = (await api('/api/v1/store/prizes', { token: tok.isabella })).json.data.map((p: any) => p.id)
    expect(jack).not.toContain('pr_bookstore_15')
    expect(isa).toContain('pr_bookstore_15')
    expect(jack).toContain('pr_youtube_month')
    expect(isa).not.toContain('pr_youtube_month')
    const r = await redeem('isabella', 'pr_youtube_month')
    expect(r.status).toBe(403)
    expect(r.json.error.code).toBe('NOT_AVAILABLE')
    const r2 = await redeem('jackson', 'pr_bookstore_15')
    expect(r2.json.error.code).toBe('NOT_AVAILABLE')
    expect(count("SELECT COUNT(*) AS c FROM audit_log WHERE action = 'prize.audience'")).toBe(2)
  })
})

describe('grants cannot bypass the mode', () => {
  test('cash prize grant to an internal child -> 403 MODE_INTERNAL unless force:true; force writes an audit row naming the actor', async () => {
    expect((await setMode('u_tristan', 'internal')).status).toBe(200)
    const refused = await grant('u_tristan', { prizeId: 'pr_cash_5' })
    expect(refused.status).toBe(403)
    expect(refused.json.error.code).toBe('MODE_INTERNAL')
    expect(count("SELECT COUNT(*) AS c FROM store_redemptions WHERE user_id = 'u_tristan' AND prize_id = 'pr_cash_5'")).toBe(0)
    const forced = await grant('u_tristan', { prizeId: 'pr_cash_5', force: true, note: 'birthday' })
    expect(forced.status).toBe(201)
    const a = db.query("SELECT * FROM audit_log WHERE action = 'grant.create' AND entity_id = 'u_tristan' ORDER BY created_at DESC LIMIT 1").get() as any
    expect(a.actor_id).toBe('u_joseph')
    expect(JSON.parse(a.after_json).forced).toBe(true)
    // A digital grant is fine without force.
    expect((await grant('u_tristan', { prizeId: 'pr_gaming_30' })).status).toBe(201)
  })
})

describe('one currency: mode never changes price, earn rate, tier or past redemptions', () => {
  test('flipping reward_mode mid-month leaves price_sc, tiers and redemption amounts untouched', async () => {
    const prices = JSON.stringify(db.query('SELECT id, price_sc FROM store_prizes ORDER BY id').all())
    const tiers = JSON.stringify(db.query('SELECT * FROM tiers ORDER BY sort_order').all())
    const reds = JSON.stringify(db.query('SELECT id, sc_spent, cash_cents FROM store_redemptions ORDER BY id').all())
    const cpBefore = (await api('/api/v1/me', { token: tok.jackson })).json.data.balances.cpMonth
    for (const m of ['internal', 'external', 'both', 'internal', 'both']) expect((await setMode('u_jackson', m)).status).toBe(200)
    expect(JSON.stringify(db.query('SELECT id, price_sc FROM store_prizes ORDER BY id').all())).toBe(prices)
    expect(JSON.stringify(db.query('SELECT * FROM tiers ORDER BY sort_order').all())).toBe(tiers)
    expect(JSON.stringify(db.query('SELECT id, sc_spent, cash_cents FROM store_redemptions ORDER BY id').all())).toBe(reds)
    expect((await api('/api/v1/me', { token: tok.jackson })).json.data.balances.cpMonth).toBe(cpBefore)
  })
})

describe('framing: turning external ON is announced once, turning it OFF is silent', () => {
  test('both -> internal writes no notification; internal -> both writes exactly one positive one', async () => {
    const n = () => count("SELECT COUNT(*) AS c FROM notifications WHERE user_id = 'u_jackson'")
    expect((await setMode('u_jackson', 'both')).status).toBe(200)
    const start = n()
    expect((await setMode('u_jackson', 'internal')).status).toBe(200)
    expect(n()).toBe(start)
    expect((await setMode('u_jackson', 'both')).status).toBe(200)
    expect(n()).toBe(start + 1)
    const row = db.query("SELECT title, body FROM notifications WHERE user_id = 'u_jackson' ORDER BY created_at DESC LIMIT 1").get() as any
    expect(row.title).toBe('New in your Shop: real-life rewards')
    expect(`${row.title} ${row.body}`).not.toMatch(/disabled|not available|ask your parents|only for|upgrade to/i)
  })

  test('downgrade guard: switching to internal with an external request in progress warns and does not cancel it', async () => {
    const open = count("SELECT COUNT(*) AS c FROM store_redemptions WHERE user_id = 'u_jackson' AND status IN ('requested','approved')")
    expect(open).toBeGreaterThan(0)
    const r = await setMode('u_jackson', 'internal')
    expect(r.json.data.warning).toMatch(/in progress will still be honoured/)
    expect(count("SELECT COUNT(*) AS c FROM store_redemptions WHERE user_id = 'u_jackson' AND status IN ('requested','approved')")).toBe(open)
    expect((await setMode('u_jackson', 'both')).status).toBe(200)
  })
})

describe('parent-only + owner-only guards on the reward settings', () => {
  test('a child is refused centrally; a co-admin can read but not change mode or audience; audit carries before/after', async () => {
    const kid = await api('/api/v1/admin/users/u_tristan/rewards', { token: tok.tristan })
    expect(kid.status).toBe(403)
    expect(kid.json.error.code).toBe('INSUFFICIENT_ROLE')
    const kidPatch = await api('/api/v1/admin/users/u_tristan/rewards', { method: 'PATCH', token: tok.tristan, key: 'kp', body: { rewardMode: 'both' } })
    expect(kidPatch.status).toBe(403)
    const read = await api('/api/v1/admin/users/u_tristan/rewards', { token: tok.kimberly })
    expect(read.status).toBe(200)
    expect(read.json.data.rewardMode).toBe('internal')
    expect(read.json.data.parentNote).toMatch(/in-app only/)
    const co = await api('/api/v1/admin/users/u_tristan/rewards', { method: 'PATCH', token: tok.kimberly, key: 'cp1', body: { rewardMode: 'both' } })
    expect(co.status).toBe(403)
    expect(co.json.error.code).toBe('OWNER_ONLY')
    const coAud = await api('/api/v1/admin/prizes/pr_cash_5/audience', { method: 'PUT', token: tok.kimberly, key: 'cp2', body: { userId: 'u_tristan', state: 'hidden' } })
    expect(coAud.status).toBe(403)
    expect(count("SELECT COUNT(*) AS c FROM users WHERE id = 'u_tristan' AND reward_mode = 'internal'")).toBe(1)
    const noStep = await api('/api/v1/admin/users/u_tristan/rewards', { method: 'PATCH', token: tok.joseph, key: 'ns', body: { rewardMode: 'both' } })
    expect(noStep.status).toBe(403)
    expect(noStep.json.error.code).toBe('STEP_UP_REQUIRED')
    const bad = await setMode('u_tristan', 'cash')
    expect(bad.status).toBe(422)
    const a = db.query("SELECT * FROM audit_log WHERE action = 'people.rewards' AND entity_id = 'u_tristan' ORDER BY created_at DESC LIMIT 1").get() as any
    expect(JSON.parse(a.before_json)).toMatchObject({ rewardMode: 'both' })
    expect(JSON.parse(a.after_json)).toMatchObject({ rewardMode: 'internal' })
  })

  test('people list carries rewardMode for the parent UI; rewards view flags rate mismatches', async () => {
    const people = await api('/api/v1/admin/people', { token: tok.joseph })
    const t = people.json.data.users.find((u: any) => u.id === 'u_tristan')
    expect(t.rewardMode).toBe('internal')
    db.query("UPDATE store_prizes SET price_sc = 250 WHERE id = 'pr_ice_cream'").run()
    const v = await api('/api/v1/admin/users/u_jackson/rewards', { token: tok.joseph })
    const ice = v.json.data.externalPrizes.find((p: any) => p.id === 'pr_ice_cream')
    expect(ice.rateMismatch).toBe(true)
    expect(ice.expectedPriceSc).toBe(1000)
    db.query("UPDATE store_prizes SET price_sc = 1000 WHERE id = 'pr_ice_cream'").run()
  })
})
