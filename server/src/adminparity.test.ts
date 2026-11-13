/**
 * Admin parity tests: AI config, approvals, redemption decide, prize CRUD, grants.
 * Own throwaway SQLite file in its own temp dir; never touches data/chores.db.
 *
 *   bun test server/src/adminparity.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIR = mkdtempSync(join(tmpdir(), 'wch-parity-'))
const DB_PATH = join(DIR, 'parity.db')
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

const NEW_ROUTES: Array<[string, string, unknown]> = [
  ['GET', '/api/v1/admin/ai/config', undefined],
  ['GET', '/api/v1/admin/ai/models?baseUrl=https://x.example.com/v1', undefined],
  ['PUT', '/api/v1/admin/ai/config', { enabled: true }],
  ['GET', '/api/v1/admin/approvals', undefined],
  ['GET', '/api/v1/admin/approvals/x', undefined],
  ['POST', '/api/v1/admin/approvals/x/decide', { decision: 'approve' }],
  ['GET', '/api/v1/admin/redemptions', undefined],
  ['POST', '/api/v1/admin/redemptions/x/decide', { decision: 'approve' }],
  ['GET', '/api/v1/admin/prizes', undefined],
  ['POST', '/api/v1/admin/prizes', { name: 'Hack', priceSc: 1 }],
  ['PATCH', '/api/v1/admin/prizes/x', { active: false }],
  ['DELETE', '/api/v1/admin/prizes/x', undefined],
  ['POST', '/api/v1/admin/grants', { userId: 'u_tristan', sc: 999 }],
]

describe('every new route is parent-only', () => {
  test('all new routes are flagged parent', () => {
    for (const [m, p] of NEW_ROUTES) {
      const tpl = p.split('?')[0].replace(/\/x(\/|$)/, '/:id$1')
      const r = ALL_ROUTES.find((r) => r.method === m && r.path === tpl)
      expect(r?.parent, `${m} ${tpl}`).toBe(true)
    }
  })

  test('a child is refused on every new route, and an anonymous caller gets 401, with no side effects', async () => {
    const ledgerBefore = count('SELECT COUNT(*) AS c FROM points_ledger')
    const auditBefore = count('SELECT COUNT(*) AS c FROM audit_log')
    for (const [m, p, body] of NEW_ROUTES) {
      const child = await api(p, { method: m, token: tok.tristan, key: m === 'GET' ? undefined : `kid-${m}-${p}`, body })
      expect(child.status, `${m} ${p}`).toBe(403)
      expect(child.json.error.code).toBe('INSUFFICIENT_ROLE')
      const anon = await api(p, { method: m, body })
      expect(anon.status, `${m} ${p}`).toBe(401)
    }
    expect(count('SELECT COUNT(*) AS c FROM points_ledger')).toBe(ledgerBefore)
    expect(count('SELECT COUNT(*) AS c FROM audit_log')).toBe(auditBefore)
  })

  test('every mutating new route needs a step-up token even for the owner', async () => {
    for (const [m, p, body] of NEW_ROUTES.filter(([m]) => m !== 'GET')) {
      if (p.includes('/approvals/')) continue // approvals decide has no step-up (the client does not use one)
      const r = await api(p, { method: m, token: tok.joseph, key: `nostep-${m}-${p}`, body })
      expect([403, 404, 422], `${m} ${p} -> ${r.status}`).toContain(r.status)
      if (r.status === 403) expect(r.json.error.code).toBe('STEP_UP_REQUIRED')
    }
    expect(count("SELECT COUNT(*) AS c FROM audit_log WHERE action LIKE 'grant.%' OR action LIKE 'prize.%'")).toBe(0)
  })
})

describe('AI config (GET/PUT /admin/ai/config)', () => {
  test('defaults load with no error and no key', async () => {
    const r = await api('/api/v1/admin/ai/config', { token: tok.joseph })
    expect(r.status).toBe(200)
    expect(r.json.data).toMatchObject({ enabled: false, baseUrl: '', model: '', apiKey: '', keyRef: '', hasKey: false })
    expect(r.json.data.perChildOptIn.u_tristan).toBe(false)
  })

  test('save persists base URL, key, model, opt-ins; the raw key is never echoed or audited', async () => {
    const t = await su('joseph', 'ai.config', 'ai')
    const r = await api('/api/v1/admin/ai/config', {
      method: 'PUT',
      token: tok.joseph,
      key: 'ai-save-1',
      headers: { 'x-step-up': t },
      body: { enabled: true, baseUrl: 'https://llm.example.com/v1/', apiKey: RAW_KEY, model: 'qa-model', maxReplyChars: 240, logRetentionDays: 14, perChildOptIn: { u_tristan: true } },
    })
    expect(r.status).toBe(200)
    expect(r.text).not.toContain(RAW_KEY)
    expect(r.json.data).toMatchObject({ enabled: true, baseUrl: 'https://llm.example.com/v1', model: 'qa-model', maxReplyChars: 240, logRetentionDays: 14, hasKey: true })
    expect(r.json.data.apiKey.endsWith('9f8e7d6c'.slice(-4))).toBe(true)
    expect(r.json.data.perChildOptIn.u_tristan).toBe(true)
    expect(count('SELECT chat_opt_in AS c FROM users WHERE id = ?', 'u_tristan')).toBe(1)

    const g = await api('/api/v1/admin/ai/config', { token: tok.joseph })
    expect(g.text).not.toContain(RAW_KEY)
    expect(g.json.data.keyRef).toMatch(/^stored:••••/)
    const audits = db.query("SELECT before_json, after_json FROM audit_log WHERE action = 'ai.config.update'").all()
    expect(audits.length).toBe(1)
    expect(JSON.stringify(audits)).not.toContain(RAW_KEY)
    // the generic config list masks it too
    const cfg = await api('/api/v1/admin/config', { token: tok.joseph })
    expect(cfg.text).not.toContain(RAW_KEY)
  })

  test('saving the masked read-back (or an empty key) keeps the stored key; clearKey removes it', async () => {
    const g = await api('/api/v1/admin/ai/config', { token: tok.joseph })
    const t = await su('joseph', 'ai.config', 'ai')
    const r = await api('/api/v1/admin/ai/config', { method: 'PUT', token: tok.joseph, key: 'ai-save-2', headers: { 'x-step-up': t }, body: { ...g.json.data, model: 'qa-model-2' } })
    expect(r.status).toBe(200)
    expect(db.query("SELECT value FROM config WHERE key = 'ai.api_key'").get().value).toBe(RAW_KEY)
    expect(r.json.data.model).toBe('qa-model-2')
    const t2 = await su('joseph', 'ai.config', 'ai')
    const c = await api('/api/v1/admin/ai/config', { method: 'PUT', token: tok.joseph, key: 'ai-save-3', headers: { 'x-step-up': t2 }, body: { clearKey: true, enabled: false } })
    expect(c.json.data.hasKey).toBe(false)
  })

  test('env: references are stored as references; validation and opt-in scoping', async () => {
    const t = await su('joseph', 'ai.config', 'ai')
    const r = await api('/api/v1/admin/ai/config', { method: 'PUT', token: tok.joseph, key: 'ai-env', headers: { 'x-step-up': t }, body: { apiKey: 'env:QA_PROVIDER_KEY' } })
    expect(r.json.data).toMatchObject({ keyRef: 'env:QA_PROVIDER_KEY', hasKey: true })
    const bad = [
      { baseUrl: 'ftp://x.example.com' },
      { baseUrl: 'https://user:pw@x.example.com' },
      { apiKey: 'env:lower' },
      { apiKey: 'short' },
      { enabled: true, baseUrl: '', model: '' },
      { maxReplyChars: 5 },
      { perChildOptIn: { u_joseph: true } },
      { perChildOptIn: { u_nobody: true } },
    ]
    for (const body of bad) {
      const tt = await su('joseph', 'ai.config', 'ai')
      const x = await api('/api/v1/admin/ai/config', { method: 'PUT', token: tok.joseph, key: `ai-bad-${JSON.stringify(body)}`, headers: { 'x-step-up': tt }, body })
      expect(x.status, JSON.stringify(body)).toBe(422)
    }
  })
})

describe('approvals (GET /admin/approvals, POST .../decide)', () => {
  const mk = (id: string, initiator: string, minutes = 15) =>
    db
      .query(
        `INSERT INTO admin_approvals (id, initiator_id, action, entity_type, payload_json, status, requested_at, expires_at)
         VALUES (?, ?, 'config.update', 'config', ?, 'pending', ?, ?)`,
      )
      .run(id, initiator, JSON.stringify({ summary: 'Change a setting' }), new Date().toISOString(), new Date(Date.now() + minutes * 60_000).toISOString())

  test('lists pending approvals in the shape the strip expects; expired ones drop out', async () => {
    mk('ap_1', 'u_kimberly')
    mk('ap_2', 'u_kimberly')
    mk('ap_old', 'u_kimberly', -5)
    const r = await api('/api/v1/admin/approvals?status=pending', { token: tok.joseph })
    expect(r.status).toBe(200)
    const ids = r.json.data.map((a: any) => a.id).sort()
    expect(ids).toEqual(['ap_1', 'ap_2'])
    expect(r.json.data[0]).toMatchObject({ initiatorName: 'Kimberly', action: 'config.update', summary: 'Change a setting' })
    expect(r.json.data[0].requestedAt && r.json.data[0].expiresAt).toBeTruthy()
    const bad = await api('/api/v1/admin/approvals?status=bogus', { token: tok.joseph })
    expect(bad.status).toBe(422)
  })

  test('only the primary admin approves, never your own request; approve is idempotent; settled cannot flip', async () => {
    const own = await api('/api/v1/admin/approvals/ap_1/decide', { method: 'POST', token: tok.kimberly, key: 'ap-own', body: { decision: 'approve' } })
    expect(own.status).toBe(403)
    const ok = await api('/api/v1/admin/approvals/ap_1/decide', { method: 'POST', token: tok.joseph, key: 'ap-ok', body: { decision: 'approve' } })
    expect(ok.status).toBe(200)
    expect(ok.json.data.status).toBe('approved')
    const again = await api('/api/v1/admin/approvals/ap_1/decide', { method: 'POST', token: tok.joseph, key: 'ap-ok2', body: { decision: 'approve' } })
    expect(again.status).toBe(200)
    expect(again.json.data.replay).toBe(true)
    const flip = await api('/api/v1/admin/approvals/ap_1/decide', { method: 'POST', token: tok.joseph, key: 'ap-flip', body: { decision: 'deny' } })
    expect(flip.status).toBe(409)
    const deny = await api('/api/v1/admin/approvals/ap_2/decide', { method: 'POST', token: tok.joseph, key: 'ap-deny', body: { decision: 'deny', note: 'not now' } })
    expect(deny.status).toBe(200)
    expect(db.query("SELECT status, decided_by FROM admin_approvals WHERE id = 'ap_2'").get()).toMatchObject({ status: 'denied', decided_by: 'u_joseph' })
    const expired = await api('/api/v1/admin/approvals/ap_old/decide', { method: 'POST', token: tok.joseph, key: 'ap-exp', body: { decision: 'approve' } })
    expect([409, 410]).toContain(expired.status)
    expect((await api('/api/v1/admin/approvals/ap_1/decide', { method: 'POST', token: tok.joseph, key: 'ap-bad', body: { decision: 'maybe' } })).status).toBe(422)
    expect(count("SELECT COUNT(*) AS c FROM audit_log WHERE action IN ('approval.approve','approval.deny')")).toBe(2)
    const none = await api('/api/v1/admin/approvals/ap_nope/decide', { method: 'POST', token: tok.joseph, key: 'ap-none', body: { decision: 'approve' } })
    expect(none.status).toBe(404)
  })

  test('a co-admin can poll their own approval but not read others', async () => {
    mk('ap_j', 'u_joseph')
    expect((await api('/api/v1/admin/approvals/ap_j', { token: tok.kimberly })).status).toBe(404)
    expect((await api('/api/v1/admin/approvals/ap_1', { token: tok.kimberly })).json.data.status).toBe('approved')
  })
})

describe('grants (POST /admin/grants): any member, including the owner themself', () => {
  test('owner self-grant succeeds and lands in the owner own balance, with an audit row', async () => {
    const cpBefore = cp('u_joseph')
    const scBefore = sc('u_joseph')
    const t = await su('joseph', 'grant.create', 'u_joseph')
    const r = await api('/api/v1/admin/grants', { method: 'POST', token: tok.joseph, key: 'grant-self', headers: { 'x-step-up': t }, body: { userId: 'u_joseph', cp: 40, sc: 25, drawTickets: 2, note: 'QA self grant' } })
    expect(r.status).toBe(201)
    expect(r.json.data.self).toBe(true)
    expect(cp('u_joseph')).toBe(cpBefore + 40)
    expect(sc('u_joseph')).toBe(scBefore + 25)
    expect(tickets('u_joseph')).toBe(2)
    const mine = await api('/api/v1/me/points', { token: tok.joseph })
    expect(mine.json.data.some((l: any) => l.cp === 40 && l.sc === 25 && /QA self grant/.test(l.reason))).toBe(true)
    const a = db.query("SELECT * FROM audit_log WHERE action = 'grant.create' AND entity_id = 'u_joseph'").get()
    expect(a.actor_id).toBe('u_joseph')
    expect(JSON.parse(a.after_json)).toMatchObject({ self: true, granted: { cp: 40, sc: 25, drawTickets: 2 } })
  })

  // Spec change (red-team B3, 2026-11-13): grants mint currency, so they are owner-only. This
  // used to assert a co-admin self-grant succeeded (201); it now asserts the stricter rule.
  test('a co-admin may NOT grant, not to themself and not to a kid (B3 owner-only)', async () => {
    const before = sc('u_kimberly')
    const t = await su('kimberly', 'grant.create', 'u_kimberly')
    const r = await api('/api/v1/admin/grants', { method: 'POST', token: tok.kimberly, key: 'grant-kim', headers: { 'x-step-up': t }, body: { userId: 'u_kimberly', sc: 5 } })
    expect(r.status).toBe(403)
    expect(r.json.error.code).toBe('OWNER_ONLY')
    expect(sc('u_kimberly')).toBe(before)
    const t2 = await su('kimberly', 'grant.create', 'u_tristan')
    const r2 = await api('/api/v1/admin/grants', { method: 'POST', token: tok.kimberly, key: 'grant-kim-kid', headers: { 'x-step-up': t2 }, body: { userId: 'u_tristan', sc: 5 } })
    expect(r2.status).toBe(403)
  })

  test('grant to a child lands in the child balance, the kid dashboard sees it, and the child is notified', async () => {
    const t = await su('joseph', 'grant.create', 'u_tristan')
    const r = await api('/api/v1/admin/grants', { method: 'POST', token: tok.joseph, key: 'grant-kid', headers: { 'x-step-up': t }, body: { userId: 'u_tristan', cp: 100, ep: 10, sc: 300, drawTickets: 1, note: 'QA kid grant' } })
    expect(r.status).toBe(201)
    expect(r.json.data.self).toBe(false)
    expect(r.json.data.balances.scBalance).toBe(300)
    const kid = await api('/api/v1/me/points', { token: tok.tristan })
    expect(kid.json.data.some((l: any) => l.cp === 100 && l.sc === 300)).toBe(true)
    const me = await api('/api/v1/me/tier', { token: tok.tristan })
    expect(me.status).toBe(200)
    expect(tickets('u_tristan')).toBe(1)
    expect(count("SELECT COUNT(*) AS c FROM notifications WHERE user_id = 'u_tristan' AND title LIKE 'A grown-up sent%'")).toBe(1)
  })

  test('replay: same Idempotency-Key and same clientRequestId never double-grant', async () => {
    const before = sc('u_jackson')
    const t = await su('joseph', 'grant.create', 'u_jackson')
    const body = { userId: 'u_jackson', sc: 7, drawTickets: 1, clientRequestId: 'crid-1' }
    const a = await api('/api/v1/admin/grants', { method: 'POST', token: tok.joseph, key: 'grant-idem', headers: { 'x-step-up': t }, body })
    expect(a.status).toBe(201)
    const b = await api('/api/v1/admin/grants', { method: 'POST', token: tok.joseph, key: 'grant-idem', headers: { 'x-step-up': t }, body })
    expect(b.headers.get('idempotent-replay')).toBe('true')
    const t2 = await su('joseph', 'grant.create', 'u_jackson')
    const c = await api('/api/v1/admin/grants', { method: 'POST', token: tok.joseph, key: 'grant-idem-other', headers: { 'x-step-up': t2 }, body })
    expect(c.status).toBe(200)
    expect(c.json.data.replay).toBe(true)
    expect(sc('u_jackson')).toBe(before + 7)
    expect(tickets('u_jackson')).toBe(1)
  })

  test('prize grant: a granted prize becomes an approved redemption the parent can fulfill; no SC is taken', async () => {
    const seeded = db.query("SELECT id FROM store_prizes WHERE requires_fulfillment = 1 AND kind <> 'cash' LIMIT 1").get() as { id: string }
    const scBefore = sc('u_tristan')
    const t = await su('joseph', 'grant.create', 'u_tristan')
    const r = await api('/api/v1/admin/grants', { method: 'POST', token: tok.joseph, key: 'grant-prize', headers: { 'x-step-up': t }, body: { userId: 'u_tristan', prizeId: seeded.id, note: 'QA prize' } })
    expect(r.status).toBe(201)
    expect(r.json.data.granted.prize.status).toBe('approved')
    expect(sc('u_tristan')).toBe(scBefore)
    const rid = r.json.data.granted.prize.redemptionId
    const tf = await su('joseph', 'prize.fulfil', rid)
    const f = await api(`/api/v1/admin/redemptions/${rid}/fulfill`, { method: 'POST', token: tok.joseph, key: 'grant-prize-f', headers: { 'x-step-up': tf }, body: { note: 'QA hand-over' } })
    expect(f.status).toBe(200)
    // a cosmetic prize goes straight into the closet
    const cos = db.query("SELECT id, outfit_id FROM store_prizes WHERE kind = 'cosmetic' AND outfit_id IS NOT NULL LIMIT 1").get() as any
    if (cos) {
      const t2 = await su('joseph', 'grant.create', 'u_tristan')
      const c = await api('/api/v1/admin/grants', { method: 'POST', token: tok.joseph, key: 'grant-cos', headers: { 'x-step-up': t2 }, body: { userId: 'u_tristan', prizeId: cos.id } })
      expect(c.json.data.granted.prize.status).toBe('fulfilled')
      expect(count('SELECT COUNT(*) AS c FROM inventory WHERE user_id = ? AND outfit_id = ?', 'u_tristan', cos.outfit_id)).toBe(1)
    }
  })

  test('validation: nothing to grant, negatives, unknown person/prize, wrong-person step-up token', async () => {
    const cases: Array<[unknown, number]> = [
      [{ userId: 'u_tristan' }, 422],
      [{ userId: 'u_tristan', sc: -5 }, 422],
      [{ userId: 'u_tristan', cp: 1.5 }, 422],
      [{ userId: 'u_tristan', drawTickets: 99 }, 422],
      [{ userId: 'u_nobody', sc: 1 }, 404],
      [{ userId: 'u_tristan', prizeId: 'nope' }, 404],
    ]
    for (const [body, status] of cases) {
      const t = await su('joseph', 'grant.create', (body as any).userId)
      const r = await api('/api/v1/admin/grants', { method: 'POST', token: tok.joseph, key: `gv-${JSON.stringify(body)}`, headers: { 'x-step-up': t }, body })
      expect(r.status, JSON.stringify(body)).toBe(status)
    }
    const t = await su('joseph', 'grant.create', 'u_jackson')
    const wrong = await api('/api/v1/admin/grants', { method: 'POST', token: tok.joseph, key: 'gv-wrong', headers: { 'x-step-up': t }, body: { userId: 'u_tristan', sc: 1 } })
    expect(wrong.status).toBe(403)
    const tk = await su('joseph', 'points.adjust')
    const wrongAction = await api('/api/v1/admin/grants', { method: 'POST', token: tok.joseph, key: 'gv-act', headers: { 'x-step-up': tk }, body: { userId: 'u_tristan', sc: 1 } })
    expect(wrongAction.status).toBe(403)
  })
})

describe('prize shelf CRUD (/admin/prizes)', () => {
  let prizeId = ''
  test('create (step-up), list in client shape, patch, validation', async () => {
    const t = await su('joseph', 'prize.create')
    const r = await api('/api/v1/admin/prizes', { method: 'POST', token: tok.joseph, key: 'pz-create', headers: { 'x-step-up': t }, body: { name: 'QA movie night', emoji: '🎬', description: 'pick the film', section: 'digital', kind: 'privilege', priceSc: 200, minTier: 'bronze', stock: 3, perUserLimit: null, fulfillment: 'parent', active: true } })
    expect(r.status).toBe(201)
    prizeId = r.json.data.id
    expect(r.json.data).toMatchObject({ name: 'QA movie night', priceSc: 200, stock: 3, fulfillment: 'parent', active: true, type: 'privilege' })

    const list = await api('/api/v1/admin/prizes', { token: tok.joseph })
    expect(list.json.data.find((p: any) => p.id === prizeId)).toBeTruthy()

    const t2 = await su('joseph', 'prize.update', prizeId)
    const p = await api(`/api/v1/admin/prizes/${prizeId}`, { method: 'PATCH', token: tok.joseph, key: 'pz-patch', headers: { 'x-step-up': t2 }, body: { priceSc: 150, active: false } })
    expect(p.status).toBe(200)
    expect(p.json.data).toMatchObject({ priceSc: 150, active: false })
    const shelf = await api('/api/v1/store/prizes', { token: tok.tristan })
    expect(shelf.json.data.find((x: any) => x.id === prizeId)).toBeUndefined()
    const t3 = await su('joseph', 'prize.update', prizeId)
    await api(`/api/v1/admin/prizes/${prizeId}`, { method: 'PATCH', token: tok.joseph, key: 'pz-patch2', headers: { 'x-step-up': t3 }, body: { active: true } })

    for (const body of [{ name: 'x', priceSc: 10 }, { name: 'Bad price', priceSc: -1 }, { name: 'Bad tier', priceSc: 5, minTier: 'mythic' }, { name: 'Cosmetic w/o outfit', priceSc: 5, kind: 'cosmetic' }]) {
      const tt = await su('joseph', 'prize.create')
      const x = await api('/api/v1/admin/prizes', { method: 'POST', token: tok.joseph, key: `pzbad-${body.name}`, headers: { 'x-step-up': tt }, body })
      expect(x.status, body.name).toBe(422)
    }
    const nf = await su('joseph', 'prize.update', 'nope')
    expect((await api('/api/v1/admin/prizes/nope', { method: 'PATCH', token: tok.joseph, key: 'pz-nf', headers: { 'x-step-up': nf }, body: { active: true } })).status).toBe(404)
    const wrongEntity = await su('joseph', 'prize.update', 'someone-else')
    expect((await api(`/api/v1/admin/prizes/${prizeId}`, { method: 'PATCH', token: tok.joseph, key: 'pz-we', headers: { 'x-step-up': wrongEntity }, body: { active: false } })).status).toBe(403)
  })

  test('redemption request goes through the queue: decide (approve), fulfill; deny refunds in full and restores stock', async () => {
    const scStart = sc('u_tristan')
    // kid requests twice (stock 3 -> 1)
    const r1 = await api('/api/v1/store/redeem', { method: 'POST', token: tok.tristan, key: 'rd-1', body: { prizeId } })
    const r2 = await api('/api/v1/store/redeem', { method: 'POST', token: tok.tristan, key: 'rd-2', body: { prizeId } })
    expect(r1.status).toBe(201)
    expect(r2.status).toBe(201)
    expect(sc('u_tristan')).toBe(scStart - 300)
    const id1 = r1.json.data.redemption.id
    const id2 = r2.json.data.redemption.id

    const q = await api('/api/v1/admin/redemptions?status=requested&limit=50', { token: tok.joseph })
    expect(q.status).toBe(200)
    const row = q.json.data.find((x: any) => x.id === id1)
    expect(row).toMatchObject({ userId: 'u_tristan', userName: 'Tristan', prizeName: 'QA movie night', scSpent: 150, status: 'requested', prizeType: 'privilege' })

    // step-up is enforced and bound to the action + redemption
    expect((await api(`/api/v1/admin/redemptions/${id1}/decide`, { method: 'POST', token: tok.joseph, key: 'rd-nostep', body: { decision: 'approve' } })).status).toBe(403)
    const wrong = await su('joseph', 'prize.decline', id1)
    expect((await api(`/api/v1/admin/redemptions/${id1}/decide`, { method: 'POST', token: tok.joseph, key: 'rd-wrong', headers: { 'x-step-up': wrong }, body: { decision: 'approve' } })).status).toBe(403)

    // approve, replay, then fulfill (the existing step still works)
    const ta = await su('joseph', 'prize.decide', id1)
    const a = await api(`/api/v1/admin/redemptions/${id1}/decide`, { method: 'POST', token: tok.joseph, key: 'rd-approve', headers: { 'x-step-up': ta }, body: { decision: 'approve' } })
    expect(a.status).toBe(200)
    expect(a.json.data.status).toBe('approved')
    const ta2 = await su('joseph', 'prize.decide', id1)
    const replay = await api(`/api/v1/admin/redemptions/${id1}/decide`, { method: 'POST', token: tok.joseph, key: 'rd-approve-2', headers: { 'x-step-up': ta2 }, body: { decision: 'approve' } })
    expect(replay.json.data.replay).toBe(true)
    const stillListed = await api('/api/v1/admin/redemptions', { token: tok.joseph })
    expect(stillListed.json.data.find((x: any) => x.id === id1).status).toBe('approved')
    const tFul = await su('joseph', 'prize.fulfil', id1)
    const f = await api(`/api/v1/admin/redemptions/${id1}/fulfill`, { method: 'POST', token: tok.joseph, key: 'rd-fulfill', headers: { 'x-step-up': tFul }, body: { note: 'handed over' } })
    expect(f.status).toBe(200)
    expect(db.query('SELECT status FROM store_redemptions WHERE id = ?').get(id1).status).toBe('fulfilled')
    const tf = await su('joseph', 'prize.decide', id1)
    expect((await api(`/api/v1/admin/redemptions/${id1}/decide`, { method: 'POST', token: tok.joseph, key: 'rd-late', headers: { 'x-step-up': tf }, body: { decision: 'approve' } })).status).toBe(409)

    // deny needs a reason, refunds in full once, restores stock, tells the kid
    const stockBefore = db.query('SELECT stock FROM store_prizes WHERE id = ?').get(prizeId).stock
    const td0 = await su('joseph', 'prize.decline', id2)
    expect((await api(`/api/v1/admin/redemptions/${id2}/decide`, { method: 'POST', token: tok.joseph, key: 'rd-noreason', headers: { 'x-step-up': td0 }, body: { decision: 'deny' } })).status).toBe(422)
    const scMid = sc('u_tristan')
    const td = await su('joseph', 'prize.decline', id2)
    const d = await api(`/api/v1/admin/redemptions/${id2}/decide`, { method: 'POST', token: tok.joseph, key: 'rd-deny', headers: { 'x-step-up': td }, body: { decision: 'deny', note: 'not this week' } })
    expect(d.status).toBe(200)
    expect(d.json.data.status).toBe('declined')
    expect(sc('u_tristan')).toBe(scMid + 150)
    expect(db.query('SELECT stock FROM store_prizes WHERE id = ?').get(prizeId).stock).toBe(stockBefore + 1)
    const td2 = await su('joseph', 'prize.decline', id2)
    const dr = await api(`/api/v1/admin/redemptions/${id2}/decide`, { method: 'POST', token: tok.joseph, key: 'rd-deny2', headers: { 'x-step-up': td2 }, body: { decision: 'deny', note: 'not this week' } })
    expect(dr.json.data.replay).toBe(true)
    expect(sc('u_tristan')).toBe(scMid + 150)
    expect(count("SELECT COUNT(*) AS c FROM points_ledger WHERE kind = 'refund' AND ref_id = ?", id2)).toBe(1)
    const declined = await api('/api/v1/admin/redemptions?status=denied', { token: tok.joseph })
    expect(declined.json.data[0]).toMatchObject({ id: id2, status: 'declined', note: 'not this week' })
    expect(count("SELECT COUNT(*) AS c FROM audit_log WHERE action IN ('redemption.approve','redemption.deny')")).toBe(2)
  })

  test('delete: a used prize is retired (history kept), an unused one is removed', async () => {
    const t = await su('joseph', 'prize.delete', prizeId)
    const d = await api(`/api/v1/admin/prizes/${prizeId}`, { method: 'DELETE', token: tok.joseph, key: 'pz-del', headers: { 'x-step-up': t } })
    expect(d.status).toBe(200)
    expect(d.json.data.mode).toBe('retired')
    expect(db.query('SELECT is_active FROM store_prizes WHERE id = ?').get(prizeId).is_active).toBe(0)

    const tc = await su('joseph', 'prize.create')
    const c = await api('/api/v1/admin/prizes', { method: 'POST', token: tok.joseph, key: 'pz-c2', headers: { 'x-step-up': tc }, body: { name: 'QA temp prize', priceSc: 10 } })
    expect(c.status).toBe(201)
    const td = await su('joseph', 'prize.delete', c.json.data.id)
    const d2 = await api(`/api/v1/admin/prizes/${c.json.data.id}`, { method: 'DELETE', token: tok.joseph, key: 'pz-del2', headers: { 'x-step-up': td } })
    expect(d2.json.data.mode).toBe('deleted')
    expect(db.query('SELECT 1 FROM store_prizes WHERE id = ?').get(c.json.data.id)).toBeNull()
    expect(count("SELECT COUNT(*) AS c FROM audit_log WHERE action IN ('prize.create','prize.update','prize.delete')")).toBeGreaterThanOrEqual(6)
  })
})

describe('contract: every admin-client API call has a server route', () => {
  test('no admin client call points at a missing route', async () => {
    const { readdirSync, readFileSync } = await import('node:fs')
    const dir = join(import.meta.dir, '..', '..', 'client', 'src', 'screens', 'admin')
    const ALIAS = new Set(['GET /admin/queue']) // friendly alias handled in app.ts
    const KNOWN_GAPS = new Set(['POST /admin/codes/x/deactivate', 'PATCH /admin/codes/x', 'DELETE /chores/x']) // action-only gaps (not tab loads) outside this task; listed as open items in the parity report
    const call = /\b(?:api|adminApi|this)\.(get|post|put|patch|del)\s*(?:<[^>]*>)?\(\s*([`'"])(\/[^`'"]*)\2/g
    const missing: string[] = []
    let seen = 0
    for (const f of readdirSync(dir).filter((n) => /\.(ts|tsx)$/.test(n) && !n.startsWith('demo'))) {
      const src = readFileSync(join(dir, f), 'utf8')
      for (const m of src.matchAll(call)) {
        const method = m[1] === 'del' ? 'DELETE' : m[1].toUpperCase()
        const path = m[3].replace(/\$\{[^}]*\}/g, 'x').split('?')[0]
        const key = `${method} ${path}`
        seen++
        if (ALIAS.has(key) || KNOWN_GAPS.has(key)) continue
        const hit = ALL_ROUTES.some((r) => r.method === method && r.pattern.test(`/api/v1${path}`))
        if (!hit) missing.push(`${f}: ${key}`)
      }
    }
    expect(seen).toBeGreaterThan(15)
    expect(missing).toEqual([])
  })
})

describe('AI provider model lookup (GET /admin/ai/models)', () => {
  test('refuses private/loopback/non-https targets by default (SSRF guard)', async () => {
    for (const u of ['http://example.com/v1', 'https://localhost/v1', 'https://127.0.0.1/v1', 'https://10.0.0.5/v1', 'https://169.254.169.254/v1', 'https://[::1]/v1', 'ftp://x.example.com']) {
      const r = await api(`/api/v1/admin/ai/models?baseUrl=${encodeURIComponent(u)}`, { token: tok.joseph })
      expect(r.status, u).toBe(422)
    }
  })

  test('proxies /models server-side with the stored key (never returned) when private targets are allowed for testing', async () => {
    let seenAuth = ''
    const srv = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch(req) {
        seenAuth = req.headers.get('authorization') || ''
        return Response.json({ data: [{ id: 'qa-small' }, { id: 'qa-large' }] })
      },
    })
    process.env.AI_MODELS_ALLOW_PRIVATE = '1'
    try {
      const t = await su('joseph', 'ai.config', 'ai')
      await api('/api/v1/admin/ai/config', { method: 'PUT', token: tok.joseph, key: 'ai-models-key', headers: { 'x-step-up': t }, body: { apiKey: RAW_KEY, enabled: false } })
      const r = await api(`/api/v1/admin/ai/models?baseUrl=${encodeURIComponent(`http://127.0.0.1:${srv.port}/v1`)}`, { token: tok.joseph })
      expect(r.status).toBe(200)
      expect(r.json.data.models).toEqual(['qa-small', 'qa-large'])
      expect(seenAuth).toBe(`Bearer ${RAW_KEY}`)
      expect(r.text).not.toContain(RAW_KEY)
    } finally {
      delete process.env.AI_MODELS_ALLOW_PRIVATE
      srv.stop(true)
    }
  })
})
