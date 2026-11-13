/**
 * Cash safety (P2, red-team B2): per-SKU monthly limits, per-child cap, household budget, cashout_batches ledger, admin totals.
 * Own throwaway SQLite file in its own temp dir; never touches data/chores.db.
 *
 *   bun test server/src/cashsafety.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIR = mkdtempSync(join(tmpdir(), 'wch-cash-'))
const DB_PATH = join(DIR, 'cash.db')
const prevFixedAtLoad = process.env.SEED_FIXED_PINS
process.env.SEED_FIXED_PINS = '1'

let handleRequest: (req: Request) => Promise<Response>
let db: any
let closeDb: () => void
let prevDbPath: string | undefined
let ipSeq = 0
const freshIp = () => `10.12.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`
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
  // Everyone Silver with plenty of coins: the money rules are what is under test, not the tier gate.
  for (const u of ['u_isabella', 'u_jackson', 'u_tristan']) expect((await grant(u, { cp: 150, sc: 20000 })).status).toBe(201)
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


const batchOf = (rid: string) => db.query('SELECT b.* FROM store_redemptions sr JOIN cashout_batches b ON b.id = sr.batch_id WHERE sr.id = ?').get(rid) as any
const sc = (uid: string) => count('SELECT COALESCE(SUM(sc_delta),0) AS c FROM points_ledger WHERE user_id = ?', uid)
async function fulfill(rid: string, as = 'joseph') {
  const t = await su(as, 'redemption.fulfill', rid)
  return api(`/api/v1/admin/redemptions/${rid}/fulfill`, { method: 'POST', token: tok[as], key: `f-${++seq}`, headers: { 'x-step-up': t }, body: {} })
}
async function decide(rid: string, decision: 'approve' | 'deny') {
  const t = await su('joseph', decision === 'approve' ? 'prize.decide' : 'prize.decline', rid)
  return api(`/api/v1/admin/redemptions/${rid}/decide`, { method: 'POST', token: tok.joseph, key: `d-${++seq}`, headers: { 'x-step-up': t }, body: { decision, note: decision === 'deny' ? 'not this week' : undefined } })
}

describe('cashout_batches is the liability ledger', () => {
  test('a cash redemption joins the open batch for its period; a second one in the same period accumulates', async () => {
    expect(count('SELECT COUNT(*) AS c FROM cashout_batches')).toBe(0)
    const a = await redeem('jackson', 'pr_cash_1')
    expect(a.status).toBe(201)
    const b1 = batchOf(a.json.data.redemption.id)
    expect(b1).toBeTruthy()
    expect(b1.status).toBe('open')
    expect(b1.total_cents).toBe(100)
    expect(b1.item_count).toBe(1)
    const b = await redeem('tristan', 'pr_cash_1')
    const b2 = batchOf(b.json.data.redemption.id)
    expect(b2.id).toBe(b1.id)
    expect(b2.total_cents).toBe(200)
    expect(b2.item_count).toBe(2)
    // A digital prize never touches a batch.
    const d = await redeem('jackson', 'pr_gaming_30')
    expect(batchOf(d.json.data.redemption.id)).toBeNull()
  })

  test('a declined cash request leaves the batch (total = money still owed) and refunds the coins', async () => {
    const r = await redeem('isabella', 'pr_cash_5')
    expect(r.status).toBe(201)
    const rid = r.json.data.redemption.id
    const before = batchOf(rid)
    const coins = sc('u_isabella')
    expect((await decide(rid, 'deny')).status).toBe(200)
    expect(db.query('SELECT batch_id FROM store_redemptions WHERE id = ?').get(rid).batch_id).toBeNull()
    const after = db.query('SELECT * FROM cashout_batches WHERE id = ?').get(before.id) as any
    expect(after.total_cents).toBe(before.total_cents - 500)
    expect(after.item_count).toBe(before.item_count - 1)
    expect(sc('u_isabella')).toBe(coins + 500)
  })
})

describe('caps', () => {
  test('per-SKU monthly limit on cash SKUs (limit_period = month) refuses the next one with no debit', async () => {
    const p = db.query("SELECT per_user_limit, limit_period FROM store_prizes WHERE id = 'pr_cash_1'").get() as any
    expect(p.limit_period).toBe('month')
    expect(p.per_user_limit).toBe(10)
    db.query("UPDATE store_prizes SET per_user_limit = 2 WHERE id = 'pr_cash_1'").run()
    expect((await redeem('jackson', 'pr_cash_1')).status).toBe(201)
    const coins = sc('u_jackson')
    const third = await redeem('jackson', 'pr_cash_1')
    expect(third.status).toBe(409)
    expect(third.json.error.code).toBe('PRIZE_LIMIT_REACHED')
    expect(third.json.error.details.period).toBe('month')
    expect(sc('u_jackson')).toBe(coins)
    db.query("UPDATE store_prizes SET per_user_limit = 10 WHERE id = 'pr_cash_1'").run()
  })

  test('per-child monthly cap (owner-set override) refuses the request that would cross it; no ledger row, no redemption row', async () => {
    const t = await su('joseph', 'people.rewards', 'u_tristan')
    const set = await api('/api/v1/admin/users/u_tristan/rewards', { method: 'PATCH', token: tok.joseph, key: 'cap-t', headers: { 'x-step-up': t }, body: { cashMonthlyCapCents: 600 } })
    expect(set.status).toBe(200)
    expect(set.json.data.effectiveCashCapCents).toBe(600)
    // Tristan already has $1 open this month; $5 brings him to exactly $6.
    expect((await redeem('tristan', 'pr_cash_5')).status).toBe(201)
    const ledger = count("SELECT COUNT(*) AS c FROM points_ledger WHERE user_id = 'u_tristan'")
    const reds = count("SELECT COUNT(*) AS c FROM store_redemptions WHERE user_id = 'u_tristan'")
    const over = await redeem('tristan', 'pr_cash_1')
    expect(over.status).toBe(409)
    expect(over.json.error.code).toBe('CASH_CAP_REACHED')
    expect(over.json.error.message).not.toMatch(/sister|brother|budget|parent/i)
    expect(count("SELECT COUNT(*) AS c FROM points_ledger WHERE user_id = 'u_tristan'")).toBe(ledger)
    expect(count("SELECT COUNT(*) AS c FROM store_redemptions WHERE user_id = 'u_tristan'")).toBe(reds)
    // Dollar-valued physical prizes count against the same cap (H6 money is money).
    const ice = await redeem('tristan', 'pr_ice_cream')
    expect(ice.json.error.code).toBe('CASH_CAP_REACHED')
  })

  test('household monthly budget refuses any child once the month is committed', async () => {
    const committed = count("SELECT COALESCE(SUM(cash_cents),0) AS c FROM store_redemptions WHERE cash_cents IS NOT NULL AND status IN ('requested','approved','fulfilled')")
    db.query("UPDATE config SET value = ? WHERE key = 'cash.monthly_budget_cents'").run(String(committed + 100))
    expect((await redeem('isabella', 'pr_cash_1')).status).toBe(201)
    const over = await redeem('isabella', 'pr_cash_1')
    expect(over.status).toBe(409)
    expect(over.json.error.code).toBe('CASH_BUDGET_REACHED')
    db.query("UPDATE config SET value = '5000' WHERE key = 'cash.monthly_budget_cents'").run()
  })

  test('cap/budget config keys exist and a co-admin cannot change a child cap', async () => {
    const keys = (db.query("SELECT key FROM config WHERE key LIKE 'cash.%'").all() as any[]).map((r) => r.key).sort()
    expect(keys).toEqual(['cash.monthly_budget_cents', 'cash.monthly_cap_cents_per_child'])
    const co = await api('/api/v1/admin/users/u_tristan/rewards', { method: 'PATCH', token: tok.kimberly, key: 'cap-k', body: { cashMonthlyCapCents: 999999 } })
    expect(co.status).toBe(403)
  })
})

describe('admin totals: promised and fulfilled this month', () => {
  test('GET /admin/cash sums promised (requested+approved) and fulfilled, per child and household, and lists batches', async () => {
    const first = db.query("SELECT id FROM store_redemptions WHERE user_id = 'u_jackson' AND prize_id = 'pr_cash_1' AND status = 'requested' ORDER BY requested_at LIMIT 1").get() as any
    expect((await fulfill(first.id)).status).toBe(200)
    const r = await api('/api/v1/admin/cash', { token: tok.kimberly })
    expect(r.status).toBe(200)
    const s = r.json.data
    const promised = count("SELECT COALESCE(SUM(cash_cents),0) AS c FROM store_redemptions WHERE cash_cents IS NOT NULL AND status IN ('requested','approved')")
    const fulfilled = count("SELECT COALESCE(SUM(cash_cents),0) AS c FROM store_redemptions WHERE cash_cents IS NOT NULL AND status = 'fulfilled'")
    expect(s.promisedCents).toBe(promised)
    expect(s.fulfilledCents).toBe(fulfilled)
    expect(s.fulfilledCents).toBe(100)
    expect(s.budgetCents).toBe(5000)
    expect(s.remainingBudgetCents).toBe(5000 - promised - fulfilled)
    const jack = s.children.find((c: any) => c.userId === 'u_jackson')
    expect(jack.fulfilledCents).toBe(100)
    expect(s.children.find((c: any) => c.userId === 'u_tristan').capCents).toBe(600)
    expect(s.batches.length).toBeGreaterThan(0)
    expect(s.batches.reduce((a: number, b: any) => a + b.totalCents, 0)).toBe(promised + fulfilled)
    const kid = await api('/api/v1/admin/cash', { token: tok.tristan })
    expect(kid.status).toBe(403)
    expect((await api('/api/v1/admin/cash?month=nope', { token: tok.joseph })).status).toBe(422)
  })

  test('settle: refused while items are open, owner-only, then settled once everything is paid or declined', async () => {
    const b = db.query("SELECT * FROM cashout_batches WHERE status = 'open' ORDER BY total_cents DESC LIMIT 1").get() as any
    const tk = await su('kimberly', 'cash.settle', b.id)
    const co = await api(`/api/v1/admin/cash/batches/${b.id}/settle`, { method: 'POST', token: tok.kimberly, key: 'st-k', headers: { 'x-step-up': tk }, body: {} })
    expect(co.status).toBe(403)
    expect(co.json.error.code).toBe('OWNER_ONLY')
    const t1 = await su('joseph', 'cash.settle', b.id)
    const early = await api(`/api/v1/admin/cash/batches/${b.id}/settle`, { method: 'POST', token: tok.joseph, key: 'st-1', headers: { 'x-step-up': t1 }, body: {} })
    expect(early.status).toBe(409)
    expect(early.json.error.code).toBe('BATCH_HAS_OPEN_ITEMS')
    const open = db.query("SELECT id FROM store_redemptions WHERE batch_id = ? AND status IN ('requested','approved')").all(b.id) as any[]
    for (const o of open) expect((await fulfill(o.id)).status).toBe(200)
    const t2 = await su('joseph', 'cash.settle', b.id)
    const ok = await api(`/api/v1/admin/cash/batches/${b.id}/settle`, { method: 'POST', token: tok.joseph, key: 'st-2', headers: { 'x-step-up': t2 }, body: {} })
    expect(ok.status).toBe(200)
    expect(db.query('SELECT status, settled_by FROM cashout_batches WHERE id = ?').get(b.id)).toMatchObject({ status: 'settled', settled_by: 'u_joseph' })
    expect(count("SELECT COUNT(*) AS c FROM audit_log WHERE action = 'cash.settle'")).toBe(1)
    // A new cash request after settlement opens a fresh batch rather than joining the settled one.
    const next = await redeem('isabella', 'pr_cash_1')
    expect(next.status).toBe(201)
    expect(batchOf(next.json.data.redemption.id).id).not.toBe(b.id)
  })

  test('a granted cash prize is money owed: it joins a batch too', async () => {
    const g = await grant('u_isabella', { prizeId: 'pr_cash_5' })
    expect(g.status).toBe(201)
    const rid = g.json.data.granted.prize.redemptionId
    expect(batchOf(rid)).toBeTruthy()
  })
})
