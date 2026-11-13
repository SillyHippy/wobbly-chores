/**
 * Admin power split (P3, red-team B3): owner = super admin (economy config, grants incl. self, people, prize CRUD);
 * co-admin = standard (review queue, chores, codes, reminders, fulfilment). Fulfilment needs step-up for both.
 * Own throwaway SQLite file in its own temp dir; never touches data/chores.db.
 *
 *   bun test server/src/powersplit.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIR = mkdtempSync(join(tmpdir(), 'wch-power-'))
const DB_PATH = join(DIR, 'power.db')
const prevFixedAtLoad = process.env.SEED_FIXED_PINS
process.env.SEED_FIXED_PINS = '1'

let handleRequest: (req: Request) => Promise<Response>
let db: any
let closeDb: () => void
let prevDbPath: string | undefined
let ipSeq = 0
const freshIp = () => `10.13.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`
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
  for (const u of ['u_jackson', 'u_tristan']) expect((await grant(u, { cp: 150, sc: 20000 })).status).toBe(201)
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



const audits = (action: string) => db.query('SELECT * FROM audit_log WHERE action = ? ORDER BY created_at').all(action) as any[]

describe('owner-only (super admin) powers', () => {
  test('economy config: co-admin 403 OWNER_ONLY even with a valid step-up; owner 200', async () => {
    const tk = await su('kimberly', 'config.update')
    const co = await api('/api/v1/admin/config', { method: 'PUT', token: tok.kimberly, key: 'cfg-k', headers: { 'x-step-up': tk }, body: { values: { 'economy.points_per_dollar': 999 } } })
    expect(co.status).toBe(403)
    expect(co.json.error.code).toBe('OWNER_ONLY')
    const before = (db.query("SELECT value FROM config WHERE key = 'economy.points_per_dollar'").get() as any).value
    expect(before).not.toBe('999')
    const tj = await su('joseph', 'config.update')
    const ok = await api('/api/v1/admin/config', { method: 'PUT', token: tok.joseph, key: 'cfg-j', headers: { 'x-step-up': tj }, body: { values: { 'economy.points_per_dollar': before } } })
    expect(ok.status).toBe(200)
    // co-admin can still READ the config (needed for the dashboards)
    expect((await api('/api/v1/admin/config', { token: tok.kimberly })).status).toBe(200)
  })

  test('points adjust: co-admin 403, owner 200', async () => {
    const tk = await su('kimberly', 'points.adjust')
    const co = await api('/api/v1/admin/points-adjust', { method: 'POST', token: tok.kimberly, key: 'pa-k', headers: { 'x-step-up': tk }, body: { userId: 'u_tristan', sc: 50, reason: 'x' } })
    expect(co.status).toBe(403)
    expect(co.json.error.code).toBe('OWNER_ONLY')
    const tj = await su('joseph', 'points.adjust')
    const ok = await api('/api/v1/admin/points-adjust', { method: 'POST', token: tok.joseph, key: 'pa-j', headers: { 'x-step-up': tj }, body: { userId: 'u_tristan', sc: 5, reason: 'QA adjust' } })
    expect([200, 201]).toContain(ok.status)
  })

  test('grants: owner may grant to themself and it is audited as self; co-admin cannot grant at all', async () => {
    const r = await grant('u_joseph', { sc: 3, note: 'QA owner self' })
    expect(r.status).toBe(201)
    const a = audits('grant.create').filter((x) => x.entity_id === 'u_joseph').pop()
    expect(a.actor_id).toBe('u_joseph')
    expect(JSON.parse(a.after_json).self).toBe(true)
    const tk = await su('kimberly', 'grant.create', 'u_jackson')
    const co = await api('/api/v1/admin/grants', { method: 'POST', token: tok.kimberly, key: 'gr-k', headers: { 'x-step-up': tk }, body: { userId: 'u_jackson', sc: 5 } })
    expect(co.status).toBe(403)
  })

  test('prize CRUD: co-admin cannot create, edit or delete; owner can create and delete', async () => {
    const body = { name: 'QA power prize', emoji: '\u{1F3AF}', description: 'x', section: 'digital', kind: 'privilege', priceSc: 100, minTier: 'bronze', stock: null, perUserLimit: null, fulfillment: 'parent', active: true }
    const tk = await su('kimberly', 'prize.create')
    const coCreate = await api('/api/v1/admin/prizes', { method: 'POST', token: tok.kimberly, key: 'pz-k', headers: { 'x-step-up': tk }, body })
    expect(coCreate.status).toBe(403)
    const tj = await su('joseph', 'prize.create')
    const made = await api('/api/v1/admin/prizes', { method: 'POST', token: tok.joseph, key: 'pz-j', headers: { 'x-step-up': tj }, body })
    expect(made.status).toBe(201)
    const id = made.json.data.id
    const tku = await su('kimberly', 'prize.update', id)
    expect((await api(`/api/v1/admin/prizes/${id}`, { method: 'PATCH', token: tok.kimberly, key: 'pz-ku', headers: { 'x-step-up': tku }, body: { priceSc: 1 } })).status).toBe(403)
    const tkd = await su('kimberly', 'prize.delete', id)
    expect((await api(`/api/v1/admin/prizes/${id}`, { method: 'DELETE', token: tok.kimberly, key: 'pz-kd', headers: { 'x-step-up': tkd } })).status).toBe(403)
    expect(count('SELECT COUNT(*) AS c FROM store_prizes WHERE id = ? AND price_sc = 100', id)).toBe(1)
    const tjd = await su('joseph', 'prize.delete', id)
    const del = await api(`/api/v1/admin/prizes/${id}`, { method: 'DELETE', token: tok.joseph, key: 'pz-jd', headers: { 'x-step-up': tjd } })
    expect(del.status).toBe(200)
  })

  test('people: co-admin cannot invite a kid or reset a kid lost device; owner can invite', async () => {
    const tk = await su('kimberly', 'people.invite')
    const co = await api('/api/v1/admin/invites', { method: 'POST', token: tok.kimberly, key: 'inv-k', headers: { 'x-step-up': tk }, body: { role: 'member', suggestedName: 'QA kid' } })
    expect(co.status).toBe(403)
    expect(co.json.error.code).toBe('OWNER_ONLY')
    const tl = await su('kimberly', 'people.lost_device', 'u_jackson')
    const lost = await api('/api/v1/admin/users/u_jackson/lost-device', { method: 'POST', token: tok.kimberly, key: 'lost-k', headers: { 'x-step-up': tl }, body: {} })
    expect(lost.status).toBe(403)
    expect(lost.json.error.code).toBe('OWNER_ONLY')
    expect(count("SELECT COUNT(*) AS c FROM users WHERE id = 'u_jackson' AND login_state = 'invite_only'")).toBe(0)
    const tj = await su('joseph', 'people.invite')
    const ok = await api('/api/v1/admin/invites', { method: 'POST', token: tok.joseph, key: 'inv-j', headers: { 'x-step-up': tj }, body: { role: 'member', suggestedName: 'QA kid' } })
    expect([200, 201]).toContain(ok.status)
  })

  test('AI/household config write is owner-only', async () => {
    const tk = await su('kimberly', 'ai.config', 'ai')
    const co = await api('/api/v1/admin/ai/config', { method: 'PUT', token: tok.kimberly, key: 'ai-k', headers: { 'x-step-up': tk }, body: { enabled: false } })
    expect(co.status).toBe(403)
  })
})

describe('co-admin keeps the standard day-to-day powers', () => {
  test('review queue, codes, reminders and audit stay open to the co-admin', async () => {
    expect((await api('/api/v1/claims/queue', { token: tok.kimberly })).status).toBe(200)
    expect((await api('/api/v1/admin/codes', { token: tok.kimberly })).status).toBe(200)
    expect((await api('/api/v1/admin/reminders', { token: tok.kimberly })).status).toBe(200)
    const tc = await su('kimberly', 'code.create')
    const code = await api('/api/v1/admin/codes', { method: 'POST', token: tok.kimberly, key: 'code-k', headers: { 'x-step-up': tc }, body: { code: 'QAPWRSPLT', label: 'QA code', sc: 5 } })
    expect([200, 201]).toContain(code.status)
  })
})

describe('fulfilment needs step-up (both roles)', () => {
  test('no step-up -> 403 STEP_UP_REQUIRED and nothing changes; co-admin with step-up fulfils; wrong-item token refused', async () => {
    const a = await redeem('tristan', 'pr_cash_1')
    expect(a.status).toBe(201)
    const rid = a.json.data.redemption.id
    for (const who of ['joseph', 'kimberly']) {
      const r = await api(`/api/v1/admin/redemptions/${rid}/fulfill`, { method: 'POST', token: tok[who], key: `nf-${who}`, body: {} })
      expect(r.status).toBe(403)
      expect(r.json.error.code).toBe('STEP_UP_REQUIRED')
    }
    const other = await redeem('jackson', 'pr_cash_1')
    const wrong = await su('kimberly', 'prize.fulfil', other.json.data.redemption.id)
    const w = await api(`/api/v1/admin/redemptions/${rid}/fulfill`, { method: 'POST', token: tok.kimberly, key: 'wrong-item-fulfil', headers: { 'x-step-up': wrong }, body: {} })
    expect(w.status).toBe(403)
    expect(w.json.error.code).toBe('STEP_UP_DENIED')
    expect(count("SELECT COUNT(*) AS c FROM store_redemptions WHERE id = ? AND status = 'fulfilled'", rid)).toBe(0)
    const t = await su('kimberly', 'prize.fulfil', rid)
    const ok = await api(`/api/v1/admin/redemptions/${rid}/fulfill`, { method: 'POST', token: tok.kimberly, key: 'coadmin-fulfil-ok', headers: { 'x-step-up': t }, body: {} })
    expect(ok.status).toBe(200)
    expect(audits('redemption.fulfill').some((x) => x.entity_id === rid && x.actor_id === 'u_kimberly')).toBe(true)
  })
})
