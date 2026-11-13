/**
 * Economy integrity (P4, red-team H1-H5): send-back count survives cancel, day-scoped penalty block + waive,
 * deep clean is opt-in, one payer per physical chore unless shared, 'always' chores pay once a day.
 * Own throwaway SQLite file in its own temp dir; never touches data/chores.db.
 *
 *   bun test server/src/economyintegrity.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIR = mkdtempSync(join(tmpdir(), 'wch-econ-'))
const DB_PATH = join(DIR, 'econ.db')
const prevFixedAtLoad = process.env.SEED_FIXED_PINS
process.env.SEED_FIXED_PINS = '1'

let handleRequest: (req: Request) => Promise<Response>
let db: any
let closeDb: () => void
let prevDbPath: string | undefined
let ipSeq = 0
const freshIp = () => `10.14.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`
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
  for (const u of ['u_isabella', 'u_jackson', 'u_tristan']) expect((await grant(u, { cp: 150, sc: 2000 })).status).toBe(201)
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



async function mkChore(body: Record<string, unknown>) {
  const t = await su('joseph', 'chore.create')
  const r = await api('/api/v1/chores', { method: 'POST', token: tok.joseph, key: `ch-${++seq}`, headers: { 'x-step-up': t }, body: { roomTag: 'qa_room', pointsBase: 20, checklist: ['Put everything away'], ...body } })
  return r
}
async function patchChore(id: string, body: Record<string, unknown>) {
  const t = await su('joseph', 'chore.update', id)
  return api(`/api/v1/chores/${id}`, { method: 'PATCH', token: tok.joseph, key: `cp-${++seq}`, headers: { 'x-step-up': t }, body })
}
async function submit(user: string, choreId: string, extra: Record<string, unknown> = {}) {
  const checklist = (db.query('SELECT id FROM chore_checklist_items WHERE chore_id = ?').all(choreId) as any[]).map((c) => ({ itemId: c.id, acknowledged: true }))
  return api('/api/v1/claims', { method: 'POST', token: tok[user], key: `cl-${++seq}`, body: { choreId, checklist, ...extra } })
}
async function sendback(id: string) {
  const t = await su('joseph', 'claim.sendback', id)
  return api(`/api/v1/claims/${id}/sendback`, { method: 'POST', token: tok.joseph, key: `sb-${++seq}`, headers: { 'x-step-up': t }, body: { note: 'one more look' } })
}
async function approve(id: string, body: Record<string, unknown> = {}) {
  const t = await su('joseph', 'claim.approve', id)
  return api(`/api/v1/claims/${id}/approve`, { method: 'POST', token: tok.joseph, key: `ap-${++seq}`, headers: { 'x-step-up': t }, body })
}
async function parentCancel(id: string) {
  const t = await su('joseph', 'claim.cancel', id)
  return api(`/api/v1/claims/${id}/cancel`, { method: 'POST', token: tok.joseph, key: `pc-${++seq}`, headers: { 'x-step-up': t }, body: { reason: 'redo' } })
}
const dayOf = (claimId: string) => (db.query('SELECT local_day FROM claims WHERE id = ?').get(claimId) as any).local_day as string
const ledgerCount = () => count('SELECT COUNT(*) AS c FROM points_ledger')

describe('H1: the send-back count survives cancel-and-reclaim', () => {
  test('2 free send-backs, cancel, re-claim: the next send-back is the 3rd and is charged', async () => {
    const ch = await mkChore({ title: 'QA H1 chore' })
    expect(ch.status).toBe(201)
    const a = await submit('tristan', ch.json.data.id)
    expect(a.status).toBe(201)
    const aid = a.json.data.claim.id
    expect((await sendback(aid)).json.data.penalty.accrued.cp).toBe(0)
    expect((await sendback(aid)).json.data.penalty.accrued.cp).toBe(0)
    expect((await parentCancel(aid)).status).toBe(200)
    const b = await submit('tristan', ch.json.data.id)
    expect(b.status).toBe(201)
    const s3 = await sendback(b.json.data.claim.id)
    expect(s3.status).toBe(200)
    expect(s3.json.data.penalty.sendbackCount).toBe(3)
    expect(s3.json.data.penalty.accrued.cp).toBe(2) // 10% of 20
  })

  test('a kid withdrawing a sent-back claim cannot re-claim it the same day; a fresh withdraw stays free', async () => {
    const ch = await mkChore({ title: 'QA H1 self cancel' })
    const a = await submit('jackson', ch.json.data.id)
    await sendback(a.json.data.claim.id)
    const own = await api(`/api/v1/claims/${a.json.data.claim.id}/cancel`, { method: 'POST', token: tok.jackson, key: `oc-${++seq}`, body: {} })
    expect(own.status).toBe(200)
    const again = await submit('jackson', ch.json.data.id)
    expect(again.status).toBe(409)
    // the send-back row persists even though it was free
    expect(count('SELECT COUNT(*) AS c FROM recheck_penalties WHERE user_id = ? AND chore_id = ? AND sendback_count = 1', 'u_jackson', ch.json.data.id)).toBe(1)

    const ch2 = await mkChore({ title: 'QA H1 fresh withdraw' })
    const f = await submit('jackson', ch2.json.data.id)
    expect((await api(`/api/v1/claims/${f.json.data.claim.id}/cancel`, { method: 'POST', token: tok.jackson, key: `oc-${++seq}`, body: {} })).status).toBe(200)
    expect((await submit('jackson', ch2.json.data.id)).status).toBe(201)
  })
})

describe('H2: a penalty blocks today only, and can be waived', () => {
  test('an unsettled penalty from another day never blocks; today\'s blocks until waived (settled_via waived, no ledger write)', async () => {
    const ch = await mkChore({ title: 'QA H2 chore' })
    const id = ch.json.data.id
    db.query("INSERT INTO recheck_penalties (id, user_id, chore_id, local_day, sendback_count, accrued_cp, accrued_ep, accrued_sc) VALUES ('rp_qa_old', 'u_isabella', ?, '2000-01-01', 3, 5, 5, 5)").run(id)
    const first = await submit('isabella', id)
    expect(first.status).toBe(201)
    const today = dayOf(first.json.data.claim.id)
    expect((await parentCancel(first.json.data.claim.id)).status).toBe(200)
    db.query("INSERT INTO recheck_penalties (id, user_id, chore_id, local_day, sendback_count, accrued_cp, accrued_ep, accrued_sc) VALUES ('rp_qa_today', 'u_isabella', ?, ?, 3, 4, 4, 4) ON CONFLICT(user_id, chore_id, local_day) DO UPDATE SET accrued_cp = 4, accrued_ep = 4, accrued_sc = 4, realized_cp = 0, realized_ep = 0, realized_sc = 0, settled_at = NULL").run(id, today)
    const pid = (db.query('SELECT id FROM recheck_penalties WHERE user_id = ? AND chore_id = ? AND local_day = ?').get('u_isabella', id, today) as any).id
    const blocked = await submit('isabella', id)
    expect(blocked.status).toBe(409)
    expect(blocked.json.error.code).toBe('CLAIM_PENALTY_UNSETTLED')
    expect(blocked.json.error.details.penaltyId).toBe(pid)

    const list = await api('/api/v1/admin/penalties', { token: tok.kimberly })
    expect(list.status).toBe(200)
    expect(list.json.data.some((p: any) => p.id === pid && p.blocksReclaimToday === true)).toBe(true)
    expect((await api('/api/v1/admin/penalties', { token: tok.isabella })).status).toBe(403)
    expect((await api(`/api/v1/admin/penalties/${pid}/waive`, { method: 'POST', token: tok.isabella, key: `wv-${++seq}`, body: {} })).status).toBe(403)
    const bare = await api(`/api/v1/admin/penalties/${pid}/waive`, { method: 'POST', token: tok.kimberly, key: `wv-${++seq}`, body: {} })
    expect(bare.json.error.code).toBe('STEP_UP_REQUIRED')

    const before = ledgerCount()
    const t = await su('kimberly', 'penalty.waive', pid)
    const w = await api(`/api/v1/admin/penalties/${pid}/waive`, { method: 'POST', token: tok.kimberly, key: `wv-${++seq}`, headers: { 'x-step-up': t }, body: { reason: 'bad day' } })
    expect(w.status).toBe(200)
    expect(ledgerCount()).toBe(before)
    expect((db.query('SELECT settled_via, settled_by FROM recheck_penalties WHERE id = ?').get(pid) as any)).toMatchObject({ settled_via: 'waived', settled_by: 'u_kimberly' })
    expect(count("SELECT COUNT(*) AS c FROM audit_log WHERE action = 'penalty.waive' AND entity_id = ?", pid)).toBe(1)
    const after = await submit('isabella', id)
    expect(after.status).toBe(201)
  })
})

describe('H2 migration 004 replaces the forever-blocking trigger on existing databases', () => {
  test('an old-style trigger is swapped for the day-scoped one, idempotently', async () => {
    const { ensurePenaltyDayScope } = await import('./rewardMode')
    db.exec('DROP TRIGGER IF EXISTS trg_claim_blocked_by_penalty')
    db.exec(`CREATE TRIGGER trg_claim_blocked_by_penalty BEFORE INSERT ON claims BEGIN
      SELECT RAISE(ABORT, 'unsettled_recheck_penalty') WHERE EXISTS (SELECT 1 FROM recheck_penalties p
      WHERE p.user_id = NEW.user_id AND p.chore_id = NEW.chore_id AND p.settled_at IS NULL AND p.accrued_cp > 0); END;`)
    expect(ensurePenaltyDayScope(db).applied).toBe(true)
    const sql = (db.query("SELECT sql FROM sqlite_master WHERE name = 'trg_claim_blocked_by_penalty'").get() as any).sql
    expect(sql).toContain('p.local_day = NEW.local_day')
    expect(ensurePenaltyDayScope(db).applied).toBe(false)
    expect(count("SELECT COUNT(*) AS c FROM schema_migrations WHERE version = '004-penalty-day-scope'")).toBe(1)
  })
})

describe('H3: deep clean is opt-in', () => {
  test('approve without deepCleanVerified pays base only and rewrites the snapshot; true pays the bonus', async () => {
    const mk = (title: string) => mkChore({ title, pointsBase: 10, deepCleanEnabled: true, deepCleanBonus: 15, deepCleanTasks: ['scrub the corners'] })
    const c1 = await mk('QA H3 one')
    const c2 = await mk('QA H3 two')
    const a = await submit('tristan', c1.json.data.id, { deepClean: true })
    expect(a.status).toBe(201)
    expect(a.json.data.claim.pointsTotal).toBe(25)
    const q = (await api('/api/v1/claims/queue', { token: tok.kimberly })).json.data.claims.find((c: any) => c.claimId === a.json.data.claim.id)
    expect(q).toMatchObject({ pointsTotal: 25, pointsBase: 10, pointsDeepClean: 15, deepCleanClaimed: true })
    const ok = await approve(a.json.data.claim.id)
    expect(ok.status).toBe(200)
    expect(ok.json.data.effects.cp).toBe(10)
    expect(ok.json.data.effects.deepCleanPaid).toBe(false)
    expect((db.query('SELECT points_total, points_deep_clean FROM claims WHERE id = ?').get(a.json.data.claim.id) as any)).toEqual({ points_total: 10, points_deep_clean: 0 })
    const b = await submit('tristan', c2.json.data.id, { deepClean: true })
    const ok2 = await approve(b.json.data.claim.id, { deepCleanVerified: true })
    expect(ok2.json.data.effects.cp).toBe(25)
    expect(ok2.json.data.effects.deepCleanPaid).toBe(true)
  })
})

describe('regression: approving the only chore in a brand-new room (zero-bonus bundle)', () => {
  test('approval succeeds and posts no empty bundle row', async () => {
    const ch = await mkChore({ title: 'QA lone room chore', roomTag: 'qa_lone_room' })
    const c = await submit('isabella', ch.json.data.id)
    expect(c.status).toBe(201)
    const ok = await approve(c.json.data.claim.id)
    expect(ok.status).toBe(200)
    expect(ok.json.data.effects.bundleBonus).toBeNull()
  })
})

describe('H4: one payer per physical chore unless shared', () => {
  test('a sibling cannot claim a taken chore; the board says who has it; shared chores pay both; approve refuses a duplicate payout', async () => {
    const ch = await mkChore({ title: 'QA H4 chore' })
    const id = ch.json.data.id
    const t1 = await submit('tristan', id)
    expect(t1.status).toBe(201)
    const j1 = await submit('jackson', id)
    expect(j1.status).toBe(409)
    expect(j1.json.error.code).toBe('CHORE_TAKEN')
    expect(j1.json.error.details.takenBy.userId).toBe('u_tristan')
    const board = await api('/api/v1/chores', { token: tok.jackson })
    expect(board.json.data.find((c: any) => c.id === id).takenBy).toMatchObject({ userId: 'u_tristan', status: 'pending' })

    expect((await patchChore(id, { shared: true })).status).toBe(200)
    const j2 = await submit('jackson', id)
    expect(j2.status).toBe(201)
    expect((await api('/api/v1/chores', { token: tok.jackson })).json.data.find((c: any) => c.id === id).takenBy ?? null).toBeNull()

    expect((await patchChore(id, { shared: false })).status).toBe(200)
    const queue = await api('/api/v1/claims/queue', { token: tok.kimberly })
    const qj = queue.json.data.claims.find((c: any) => c.claimId === j2.json.data.claim.id)
    expect(qj.duplicateOf).toBe(t1.json.data.claim.id)
    expect(queue.json.data.claims.find((c: any) => c.claimId === t1.json.data.claim.id).duplicateOf).toBeNull()
    expect((await approve(t1.json.data.claim.id)).status).toBe(200)
    const dup = await approve(j2.json.data.claim.id)
    expect(dup.status).toBe(409)
    expect(dup.json.error.code).toBe('CHORE_ALREADY_PAID')
    expect(count("SELECT COUNT(*) AS c FROM claims WHERE chore_id = ? AND status = 'approved'", id)).toBe(1)
  })
})

describe("H5: 'always' chores pay at most once a day", () => {
  test('create/patch refuse always + maxClaimsPerDay > 1; a legacy row still pays only once a day', async () => {
    const bad = await mkChore({ title: 'QA H5 bad', repeatPolicy: 'always', maxClaimsPerDay: 5 })
    expect(bad.status).toBe(422)
    const ok = await mkChore({ title: 'QA H5 ok', repeatPolicy: 'always' })
    expect(ok.status).toBe(201)
    const id = ok.json.data.id
    expect((await patchChore(id, { maxClaimsPerDay: 3 })).status).toBe(422)
    const daily = await mkChore({ title: 'QA H5 daily', maxClaimsPerDay: 3 })
    expect(daily.status).toBe(201)
    expect((await patchChore(daily.json.data.id, { repeatPolicy: 'always' })).status).toBe(422)
    expect((await patchChore(daily.json.data.id, { repeatPolicy: 'sometimes' })).status).toBe(422)

    db.query('UPDATE chores SET max_claims_per_day = 20 WHERE id = ?').run(id) // legacy row from before the fix
    const first = await submit('tristan', id)
    expect(first.status).toBe(201)
    expect((await approve(first.json.data.claim.id)).status).toBe(200)
    const second = await submit('tristan', id)
    expect(second.status).toBe(409)
  })
})
