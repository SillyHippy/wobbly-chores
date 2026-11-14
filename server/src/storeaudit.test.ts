/**
 * Store audit, closet routes, limit validation, claim step-up and daily reminders.
 * Own throwaway SQLite file in its own temp dir; never touches data/chores.db.
 *
 *   bun test server/src/storeaudit.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIR = mkdtempSync(join(tmpdir(), 'wch-storeaudit-'))
const DB_PATH = join(DIR, 'storeaudit.db')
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



const audits = (action: string, entityId?: string) =>
  db
    .query(`SELECT * FROM audit_log WHERE action = ?${entityId ? ' AND entity_id = ?' : ''} ORDER BY created_at ASC`)
    .all(...(entityId ? [action, entityId] : [action])) as any[]

describe('closet catalog routes (client contract)', () => {
  test('GET /outfits lists the full seeded catalogue, with a price only on store-visible items', async () => {
    const r = await api('/api/v1/outfits', { token: tok.tristan })
    expect(r.status).toBe(200)
    const rows = r.json.data as any[]
    const dbRows = db.query('SELECT * FROM outfits WHERE is_active = 1').all() as any[]
    expect(rows.length).toBe(dbRows.length)
    const visible = rows.filter((o) => o.storeVisible)
    expect(visible.length).toBe(45) // 17 launch + 18 marketplace + 10 audit additions (2 skins held back)
    for (const o of visible) expect(o.priceSc).toBeGreaterThan(0)
    for (const o of rows.filter((o) => !o.storeVisible)) expect(o.priceSc).toBeNull()
    const cats = new Set(visible.map((o) => o.category))
    for (const c of ['hat', 'face', 'outfit', 'back', 'aura', 'house', 'consumable']) expect(cats.has(c)).toBe(true)
    const names = visible.map((o) => o.name)
    for (const n of ['Cowboy Hat', 'Wizard Hat', 'Gold Crown', 'Glitter Wings', 'Treehouse', 'Spaceship House', 'Gamer Setup House', 'Gourmet Treat']) {
      expect(names).toContain(n)
    }
  })

  test('GET /inventory returns only my own items', async () => {
    const r = await api('/api/v1/inventory', { token: tok.tristan })
    expect(r.status).toBe(200)
    expect(Array.isArray(r.json.data)).toBe(true)
    const other = await api('/api/v1/inventory', { token: tok.jackson })
    expect(other.status).toBe(200)
    const mine = new Set((r.json.data as any[]).map((i) => i.id))
    for (const i of other.json.data as any[]) expect(mine.has(i.id)).toBe(false)
  })
})

describe('every purchase, draw, redemption and grant is audited', () => {
  test('grant -> buy outfit -> redeem prize -> free draw each leave an audit row', async () => {
    const t = await su('joseph', 'grant.create', 'u_tristan')
    const g = await api('/api/v1/admin/grants', { method: 'POST', token: tok.joseph, key: 'sa-grant', headers: { 'x-step-up': t }, body: { userId: 'u_tristan', sc: 600, note: 'audit test' } })
    expect(g.status).toBe(201)
    expect(audits('grant.create', 'u_tristan').length).toBe(1)

    const scBefore = sc('u_tristan')
    const hat = (await api('/api/v1/outfits', { token: tok.tristan })).json.data.find((o: any) => o.name === 'Cowboy Hat')
    const buy = await api('/api/v1/store/buy-outfit', { method: 'POST', token: tok.tristan, key: 'sa-buy', body: { outfitId: hat.id } })
    expect(buy.status).toBe(201)
    const a1 = audits('store.buy_outfit', hat.id)
    expect(a1.length).toBe(1)
    expect(a1[0].actor_id).toBe('u_tristan')
    expect(JSON.parse(a1[0].after_json).pricePaid).toBe(scBefore - sc('u_tristan'))
    // the item shows up in /inventory
    const inv = await api('/api/v1/inventory', { token: tok.tristan })
    expect((inv.json.data as any[]).some((i) => i.outfitId === hat.id)).toBe(true)

    const redeem = await api('/api/v1/store/redeem', { method: 'POST', token: tok.tristan, key: 'sa-redeem', body: { prizeId: 'extra-gaming-30' } })
    expect(redeem.status).toBe(201)
    const a2 = audits('store.redeem', redeem.json.data.redemption.id)
    expect(a2.length).toBe(1)
    expect(JSON.parse(a2[0].after_json).scSpent).toBe(60)

    const draw = await api('/api/v1/draws', { method: 'POST', token: tok.tristan, key: 'sa-draw', body: { use: 'daily' } })
    expect(draw.status).toBe(200)
    const a3 = audits('draw.create', draw.json.data.draw.id)
    expect(a3.length).toBe(1)
    expect(JSON.parse(a3[0].after_json).source).toBe('daily')

    // A refused purchase writes no audit row and moves no coins.
    const before = audits('store.buy_outfit').length
    const dup = await api('/api/v1/store/buy-outfit', { method: 'POST', token: tok.tristan, key: 'sa-buy-2', body: { outfitId: hat.id } })
    expect(dup.status).toBe(409)
    expect(audits('store.buy_outfit').length).toBe(before)
  })

  test('the parent sees purchases in GET /admin/audit', async () => {
    const r = await api('/api/v1/admin/audit?limit=100', { token: tok.joseph })
    expect(r.status).toBe(200)
    const text = JSON.stringify(r.json.data)
    expect(text).toContain('store.buy_outfit')
    expect(text).toContain('store.redeem')
  })

  test('equip/unequip aliases work for an owned item', async () => {
    const pet = db.query('SELECT id FROM pets WHERE owner_id = ? LIMIT 1').get('u_tristan') as { id: string } | null
    if (!pet) return
    const inv = (await api('/api/v1/inventory', { token: tok.tristan })).json.data[0]
    const eq = await api(`/api/v1/inventory/${inv.id}/equip`, { method: 'POST', token: tok.tristan, body: { targetKind: 'pet', targetId: pet.id } })
    expect(eq.status).toBe(200)
    expect(eq.json.data.equipped).toBe(true)
    const un = await api(`/api/v1/inventory/${inv.id}/unequip`, { method: 'POST', token: tok.tristan, body: {} })
    expect(un.status).toBe(200)
    expect(un.json.data.equipped).toBe(false)
  })
})

describe('F10: a non-numeric limit is a 422, never a 500', () => {
  for (const path of ['/api/v1/admin/audit', '/api/v1/notifications', '/api/v1/ledger']) {
    test(`${path}?limit=abc -> 422`, async () => {
      const who = path.includes('admin') || path.includes('ledger') ? 'joseph' : 'tristan'
      const bad = await api(`${path}?limit=abc`, { token: tok[who] })
      expect(bad.status).toBe(422)
      expect(bad.json.error.code).toBe('VALIDATION_FAILED')
      const bad2 = await api(`${path}?limit=1;DROP`, { token: tok[who] })
      expect(bad2.status).toBe(422)
      for (const ok of ['5', '0', '-5', '99999', '10.7']) {
        const r = await api(`${path}?limit=${ok}`, { token: tok[who] })
        expect(r.status, `${path}?limit=${ok}`).toBe(200)
      }
    })
  }
})

describe('F5: claim approve / sendback / cancel need the step-up the client mints', () => {
  async function newClaim(choreId: string, key: string) {
    const board = await api('/api/v1/chores', { token: tok.tristan })
    const chore = board.json.data.find((c: any) => c.id === choreId)
    const checklist = chore.checklist.map((c: any) => ({ itemId: c.id, acknowledged: true }))
    const r = await api('/api/v1/claims', { method: 'POST', token: tok.tristan, key, body: { choreId, checklist } })
    expect(r.status).toBe(201)
    return r.json.data.claim.id as string
  }

  test('a bare parent session is refused on all three; a wrong-action token is refused; the right token works once', async () => {
    const id = await newClaim('wipe_baseboards', 'f5-claim-a')
    for (const verb of ['approve', 'sendback', 'cancel']) {
      const r = await api(`/api/v1/claims/${id}/${verb}`, { method: 'POST', token: tok.joseph, key: `f5-${verb}`, body: { note: 'x' } })
      expect(r.status, verb).toBe(403)
      expect(r.json.error.code, verb).toBe('STEP_UP_REQUIRED')
    }
    const wrong = await su('joseph', 'points.adjust')
    const w = await api(`/api/v1/claims/${id}/approve`, { method: 'POST', token: tok.joseph, key: 'f5-wrong', headers: { 'x-step-up': wrong }, body: {} })
    expect(w.status).toBe(403)
    expect(w.json.error.code).toBe('STEP_UP_DENIED')
    expect((db.query('SELECT status FROM claims WHERE id = ?').get(id) as any).status).toBe('pending')

    const good = await su('joseph', 'claim.approve', id)
    const ok = await api(`/api/v1/claims/${id}/approve`, { method: 'POST', token: tok.joseph, key: 'f5-ok', headers: { 'x-step-up': good }, body: { deepCleanVerified: true } })
    expect(ok.status).toBe(200)
    const replay = await api(`/api/v1/claims/${id}/approve`, { method: 'POST', token: tok.joseph, key: 'f5-ok2', headers: { 'x-step-up': good }, body: {} })
    expect([409, 410]).toContain(replay.status)
  })

  test('sendback and parent-cancel succeed with the right step-up; a child can still withdraw their own claim bare', async () => {
    const id = await newClaim('make_bed', 'f5-claim-b')
    const sb = await api(`/api/v1/claims/${id}/sendback`, { method: 'POST', token: tok.joseph, key: 'f5-sb-ok', headers: { 'x-step-up': await su('joseph', 'claim.sendback', id) }, body: { note: 'redo' } })
    expect(sb.status).toBe(200)
    const c = await api(`/api/v1/claims/${id}/cancel`, { method: 'POST', token: tok.joseph, key: 'f5-c-ok', headers: { 'x-step-up': await su('joseph', 'claim.cancel', id) }, body: { reason: 'test' } })
    expect(c.status).toBe(200)

    const id2 = await newClaim('make_bed', 'f5-claim-c')
    const own = await api(`/api/v1/claims/${id2}/cancel`, { method: 'POST', token: tok.tristan, key: 'f5-own-cancel', body: {} })
    expect(own.status).toBe(200)
  })
})

describe('reminders', () => {
  const ADMIN_PATHS: Array<[string, string, unknown]> = [
    ['GET', '/api/v1/admin/reminders', undefined],
    ['POST', '/api/v1/admin/reminders', { userId: 'u_tristan', title: 'x', timeOfDay: '07:30' }],
    ['PATCH', '/api/v1/admin/reminders/x', { title: 'y' }],
    ['DELETE', '/api/v1/admin/reminders/x', undefined],
  ]
  let selfId = ''
  let forKidId = ''

  test('the admin reminder routes are flagged parent-only', () => {
    for (const [m, p] of ADMIN_PATHS) {
      const tpl = p.replace(/\/x$/, '/:id')
      const r = ALL_ROUTES.find((r) => r.method === m && r.path === tpl)
      expect(r?.parent, `${m} ${tpl}`).toBe(true)
    }
  })

  test('a CHILD is refused on every admin reminder route (403), with no data and no write', async () => {
    const before = count('SELECT COUNT(*) AS c FROM reminders')
    for (const [m, p, body] of ADMIN_PATHS) {
      const r = await api(p, { method: m, token: tok.tristan, body })
      expect(r.status, `${m} ${p}`).toBe(403)
      expect(r.json.error.code).toBe('INSUFFICIENT_ROLE')
    }
    const r = await api('/api/v1/admin/reminders', { method: 'POST', token: tok.jackson, body: { userId: 'u_jackson', title: 'sneaky', timeOfDay: '08:00' } })
    expect(r.status).toBe(403)
    expect(count('SELECT COUNT(*) AS c FROM reminders')).toBe(before)
  })

  test('a member creates their own daily reminder; it is audited and only they see it', async () => {
    const r = await api('/api/v1/reminders', { method: 'POST', token: tok.tristan, key: 'rm-self', body: { title: 'Feed the fish', timeOfDay: '07:30', choreId: 'make_bed' } })
    expect(r.status).toBe(201)
    selfId = r.json.data.reminder.id
    expect(r.json.data.reminder.createdByParent).toBe(false)
    expect(r.json.data.reminder.choreTitle).toBeTruthy()
    expect(audits('reminder.create', selfId).length).toBe(1)
    const mine = await api('/api/v1/reminders', { token: tok.tristan })
    expect((mine.json.data.reminders as any[]).map((x) => x.id)).toContain(selfId)
    const theirs = await api('/api/v1/reminders', { token: tok.jackson })
    expect((theirs.json.data.reminders as any[]).map((x) => x.id)).not.toContain(selfId)
  })

  test('validation: bad time, empty title, unknown chore, and making one for someone else', async () => {
    for (const body of [
      { title: 'a', timeOfDay: '25:00' },
      { title: 'a', timeOfDay: '7:30' },
      { title: '   ', timeOfDay: '07:30' },
      { title: 'a' },
      { title: 'a', timeOfDay: '07:30', choreId: 'nope_nope' },
    ]) {
      const r = await api('/api/v1/reminders', { method: 'POST', token: tok.tristan, body })
      expect(r.status, JSON.stringify(body)).toBe(422)
    }
    const other = await api('/api/v1/reminders', { method: 'POST', token: tok.tristan, body: { userId: 'u_jackson', title: 'a', timeOfDay: '07:30' } })
    expect(other.status).toBe(403)
  })

  test('a parent creates a reminder FOR a child; the child sees it on /reminders; it is audited', async () => {
    const r = await api('/api/v1/admin/reminders', { method: 'POST', token: tok.joseph, key: 'rm-admin', body: { userId: 'u_jackson', title: 'Brush teeth', timeOfDay: '20:15', choreId: 'make_bed' } })
    expect(r.status).toBe(201)
    forKidId = r.json.data.reminder.id
    expect(r.json.data.reminder.createdByParent).toBe(true)
    expect(r.json.data.reminder.userId).toBe('u_jackson')
    const a = audits('reminder.create', forKidId)
    expect(a.length).toBe(1)
    expect(a[0].actor_id).toBe('u_joseph')
    expect(JSON.parse(a[0].after_json).forOther).toBe(true)
    const kid = await api('/api/v1/reminders', { token: tok.jackson })
    expect((kid.json.data.reminders as any[]).map((x) => x.title)).toContain('Brush teeth')
    const other = await api('/api/v1/reminders', { token: tok.tristan })
    expect((other.json.data.reminders as any[]).map((x) => x.id)).not.toContain(forKidId)
    const bad = await api('/api/v1/admin/reminders', { method: 'POST', token: tok.joseph, body: { userId: 'u_nobody', title: 'x', timeOfDay: '07:00' } })
    expect(bad.status).toBe(422)
  })

  test('the child cannot edit or delete a parent-made reminder, nor anyone else\'s', async () => {
    const e = await api(`/api/v1/reminders/${forKidId}`, { method: 'PATCH', token: tok.jackson, body: { title: 'nope' } })
    expect(e.status).toBe(403)
    const d = await api(`/api/v1/reminders/${forKidId}`, { method: 'DELETE', token: tok.jackson })
    expect(d.status).toBe(403)
    const x = await api(`/api/v1/reminders/${selfId}`, { method: 'DELETE', token: tok.jackson })
    expect(x.status).toBe(404)
    expect(count('SELECT COUNT(*) AS c FROM reminders WHERE id IN (?, ?)', selfId, forKidId)).toBe(2)
  })

  test('the parent lists, edits and deletes any reminder, each audited; a member edits and deletes their own', async () => {
    const all = await api('/api/v1/admin/reminders', { token: tok.joseph })
    const ids = (all.json.data.reminders as any[]).map((x) => x.id)
    expect(ids).toContain(selfId)
    expect(ids).toContain(forKidId)
    const one = await api('/api/v1/admin/reminders?userId=u_jackson', { token: tok.kimberly })
    expect((one.json.data.reminders as any[]).every((x) => x.userId === 'u_jackson')).toBe(true)

    const p = await api(`/api/v1/admin/reminders/${forKidId}`, { method: 'PATCH', token: tok.kimberly, body: { title: 'Brush + floss', timeOfDay: '20:30', choreId: null } })
    expect(p.status).toBe(200)
    expect(p.json.data.reminder.title).toBe('Brush + floss')
    expect(p.json.data.reminder.timeOfDay).toBe('20:30')
    expect(p.json.data.reminder.choreId).toBeNull()
    expect(audits('reminder.update', forKidId).length).toBe(1)

    const own = await api(`/api/v1/reminders/${selfId}`, { method: 'PATCH', token: tok.tristan, body: { timeOfDay: '06:45' } })
    expect(own.status).toBe(200)
    expect(own.json.data.reminder.timeOfDay).toBe('06:45')
    expect(audits('reminder.update', selfId).length).toBe(1)

    const del = await api(`/api/v1/admin/reminders/${forKidId}`, { method: 'DELETE', token: tok.joseph })
    expect(del.status).toBe(200)
    expect(audits('reminder.delete', forKidId).length).toBe(1)
    const delOwn = await api(`/api/v1/reminders/${selfId}`, { method: 'DELETE', token: tok.tristan })
    expect(delOwn.status).toBe(200)
    expect(audits('reminder.delete', selfId).length).toBe(1)
    // soft delete: rows stay for the audit trail, but are hidden everywhere
    expect(count('SELECT COUNT(*) AS c FROM reminders WHERE id IN (?, ?) AND deleted_at IS NULL', selfId, forKidId)).toBe(0)
    expect(count('SELECT COUNT(*) AS c FROM reminders WHERE id IN (?, ?) AND deleted_at IS NOT NULL', selfId, forKidId)).toBe(2)
    const gone = await api(`/api/v1/admin/reminders/${forKidId}`, { method: 'DELETE', token: tok.joseph })
    expect(gone.status).toBe(404)
  })
})
