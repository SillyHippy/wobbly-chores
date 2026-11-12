/**
 * Login rebuild acceptance tests (reports/login-simplification.md §10, T1-T29).
 * Own throwaway SQLite file in its own temp dir; never touches data/chores.db.
 *
 *   bun test server/src/login.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIR = mkdtempSync(join(tmpdir(), 'wch-login-'))
const DB_PATH = join(DIR, 'login.db')
const BOOT_FILE = join(DIR, 'HOUSEHOLD-BOOTSTRAP.txt')
// Must be set before seed.ts is first imported (it reads the flag at module load).
const prevFixedAtLoad = process.env.SEED_FIXED_PINS
process.env.SEED_FIXED_PINS = '1'

let handleRequest: (req: Request) => Promise<Response>
let ALL_ROUTES: any[]
let db: any
let household: any
let prevDbPath: string | undefined
let prevFixed: string | undefined
let closeDb: () => void

const T: Record<string, string> = {}
let ownerPin = '864209'
let recoveryCodes: string[] = []
let ipSeq = 0
const freshIp = () => `10.9.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`

async function api(
  path: string,
  opts: { method?: string; body?: unknown; token?: string; key?: string; headers?: Record<string, string>; ip?: string } = {},
) {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(opts.headers || {}) }
  if (opts.token) headers.authorization = `Bearer ${opts.token}`
  if (opts.key) headers['idempotency-key'] = opts.key
  headers['cf-connecting-ip'] = opts.ip ?? freshIp()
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
  return { status: res.status, json, text }
}

async function stepUp(token: string, pin: string, action: string, entityId?: string | null) {
  const res = await api('/api/v1/admin/step-up', { method: 'POST', token, body: { pin, action, ...(entityId ? { entityId } : {}) } })
  expect(res.status).toBe(200)
  return res.json.data.stepUpToken as string
}

function count(sql: string, ...args: unknown[]): number {
  return (db.query(sql).get(...args) as { c: number }).c
}

beforeAll(async () => {
  prevDbPath = process.env.DB_PATH
  prevFixed = prevFixedAtLoad
  const dbModule = await import('./db')
  dbModule.closeDb() // another test file may have left its connection cached
  process.env.DB_PATH = DB_PATH
  process.env.SEED_FIXED_PINS = '1'
  const app = await import('./app')
  handleRequest = app.handleRequest
  ALL_ROUTES = app.ALL_ROUTES
  closeDb = dbModule.closeDb
  household = await import('./household')
  db = dbModule.getDb()
  household.resetRateLimits()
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

/* ------------------------------------------------------------------ data */
const before: { tristanPet?: string; tristanSc?: number; isabellaSc?: number; ledgerRows?: number } = {}

describe('existing-install migration is non-destructive (T18-T21)', () => {
  test('pre-migration family data is created on the fixture household', async () => {
    for (const [u, pin] of [['tristan', '730333'], ['isabella', '730555'], ['joseph', '730111']]) {
      const r = await api('/api/v1/auth/login', { method: 'POST', body: { username: u, pin } })
      expect(r.status).toBe(200)
      T[`old_${u}`] = r.json.data.token
    }
    const adopt = await api('/api/v1/pets/adopt', { method: 'POST', token: T.old_tristan, key: 'mig-adopt-tristan', body: { speciesId: 'sp_capybara', name: 'Chonky' } })
    expect(adopt.status).toBe(201)
    before.tristanPet = adopt.json.data.pet?.id ?? adopt.json.data.id
    await api('/api/v1/pets/adopt', { method: 'POST', token: T.old_isabella, key: 'mig-adopt-isabella', body: { speciesId: 'sp_capybara', name: 'Bun' } })
    for (const u of ['tristan', 'isabella']) {
      const c = await api('/api/v1/checkins', { method: 'POST', token: T[`old_${u}`], key: `mig-checkin-${u}`, body: {} })
      expect(c.status).toBe(200)
    }
    before.ledgerRows = count('SELECT COUNT(*) AS c FROM points_ledger')
    expect(count('SELECT COUNT(*) AS c FROM points_ledger WHERE user_id = ?', 'u_tristan')).toBeGreaterThan(0)
    expect(count('SELECT COUNT(*) AS c FROM points_ledger WHERE user_id = ?', 'u_isabella')).toBeGreaterThan(0)
    before.tristanSc = count('SELECT COALESCE(SUM(sc_delta),0) AS c FROM points_ledger WHERE user_id = ?', 'u_tristan')
    before.isabellaSc = count('SELECT COALESCE(SUM(sc_delta),0) AS c FROM points_ledger WHERE user_id = ?', 'u_isabella')
  })

  test('migration keeps ids, pets and ledger; seeded PINs and old sessions stop working; setup file is 0600', async () => {
    db.query('DELETE FROM household').run() // make this a pre-migration install
    expect(household.migrateLoginModel(db).migrated).toBe(true)

    const ids = (db.query('SELECT id FROM users ORDER BY id').all() as Array<{ id: string }>).map((r) => r.id)
    expect(ids).toEqual(['u_isabella', 'u_jackson', 'u_joseph', 'u_kimberly', 'u_tristan'])
    const pet = db.query('SELECT owner_id FROM pets WHERE id = ?').get(before.tristanPet) as { owner_id: string }
    expect(pet.owner_id).toBe('u_tristan')
    expect(count('SELECT COUNT(*) AS c FROM points_ledger')).toBe(before.ledgerRows!)
    expect(count('SELECT COALESCE(SUM(sc_delta),0) AS c FROM points_ledger WHERE user_id = ?', 'u_tristan')).toBe(before.tristanSc!)
    expect(count('SELECT COALESCE(SUM(sc_delta),0) AS c FROM points_ledger WHERE user_id = ?', 'u_isabella')).toBe(before.isabellaSc!)
    expect(count("SELECT COUNT(*) AS c FROM users WHERE login_state <> 'pending'")).toBe(0)

    // T19: old sessions revoked, seeded credentials no longer sign anyone in.
    for (const u of ['tristan', 'isabella', 'joseph']) {
      expect((await api('/api/v1/me', { token: T[`old_${u}`] })).status).toBe(401)
    }
    const seeded = await api('/api/v1/auth/login', { method: 'POST', body: { username: 'joseph', pin: '730111' } })
    expect(seeded.status).toBe(401)
    expect(seeded.json.error.code).toBe('INVALID_CREDENTIALS')
    expect(statSync(BOOT_FILE).mode & 0o777).toBe(0o600)
  })

  test('T21: running the migration again is a no-op (no second setup code, no data change)', () => {
    const hashBefore = (db.query('SELECT bootstrap_hash FROM household').get() as any).bootstrap_hash
    expect(household.migrateLoginModel(db).migrated).toBe(false)
    expect((db.query('SELECT bootstrap_hash FROM household').get() as any).bootstrap_hash).toBe(hashBefore)
    expect(count('SELECT COUNT(*) AS c FROM points_ledger')).toBe(before.ledgerRows!)
  })
})

function readSetupCode(): string {
  return readFileSync(BOOT_FILE, 'utf8').split('\n').find((l) => /^[A-Z0-9]{5}(-[A-Z0-9]{5}){4}$/.test(l.trim()))!.trim()
}

describe('household claim (T1-T5)', () => {
  test('T1/T2: without the setup code nobody becomes owner, even racing; answers are generic', async () => {
    household.resetRateLimits()
    const attempts = await Promise.all(
      ['', 'AAAAA-BBBBB-CCCCC-DDDDD-EEEEE'].map((setupCode) =>
        api('/api/v1/auth/claim', { method: 'POST', body: { setupCode, displayName: 'Mallory', pin: '531864' } }),
      ),
    )
    for (const a of attempts) {
      expect(a.status).toBe(401)
      expect(a.json.error.code).toBe('INVALID_CREDENTIALS')
      expect(a.json.data).toBeNull()
      expect(a.text).not.toMatch(/unclaimed|claimed|owner/i)
    }
    const hh = db.query('SELECT claimed_at FROM household').get() as any
    expect(hh.claimed_at).toBeNull()
    expect(count("SELECT COUNT(*) AS c FROM users WHERE display_name = 'Mallory'")).toBe(0)
  })

  test('T1: repeated claim guesses from one address are rate-limited', async () => {
    household.resetRateLimits()
    const statuses: number[] = []
    for (let i = 0; i < 7; i++) {
      const r = await api('/api/v1/auth/claim', { method: 'POST', ip: '203.0.113.7', body: { setupCode: `ZZZZZ-ZZZZZ-ZZZZZ-ZZZZZ-ZZZ${i}Z`, displayName: 'x', pin: '531864' } })
      statuses.push(r.status)
    }
    expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true)
    expect(statuses[6]).toBe(429)
    household.resetRateLimits()
  })

  test('T3/T4: the real code lets the owner set their OWN name and PIN; it is single-use and never echoed', async () => {
    const code = readSetupCode()
    const res = await api('/api/v1/auth/claim', {
      method: 'POST',
      body: { setupCode: code.toLowerCase().replace(/-/g, ' '), displayName: 'Joe', pin: ownerPin, avatarKey: 'av_crown', deviceLabel: 'Joe phone' },
    })
    expect(res.status).toBe(200)
    expect(res.json.data.user.id).toBe('u_joseph')
    expect(res.json.data.user.role).toBe('admin')
    expect(res.json.data.user.displayName).toBe('Joe')
    expect(res.json.data.idleLockSeconds).toBe(0)
    expect(res.json.data.recoveryCodes).toHaveLength(8)
    recoveryCodes = res.json.data.recoveryCodes
    T.owner = res.json.data.token
    expect(res.text).not.toContain(code)
    expect(existsSync(BOOT_FILE)).toBe(false)
    const hh = db.query('SELECT claimed_at, bootstrap_hash, bootstrap_used_at FROM household').get() as any
    expect(hh.claimed_at).toBeTruthy()
    expect(hh.bootstrap_hash).toBeNull()
    expect(hh.bootstrap_used_at).toBeTruthy()
    const auditText = JSON.stringify(db.query('SELECT * FROM audit_log').all())
    expect(auditText).not.toContain(code)
    expect(auditText).not.toContain(code.replace(/-/g, ''))
    for (const rc of recoveryCodes) expect(auditText).not.toContain(rc)

    const again = await api('/api/v1/auth/claim', { method: 'POST', body: { setupCode: code, displayName: 'Mallory', pin: '531864' } })
    expect(again.status).toBe(401)
    expect(again.json.error.message).toBe("That setup code didn't work.")
    const me = await api('/api/v1/me', { token: T.owner })
    expect(me.status).toBe(200)
    // Own credentials work for a new device; the seeded one never does.
    expect((await api('/api/v1/auth/login', { method: 'POST', body: { username: 'joseph', pin: ownerPin } })).status).toBe(200)
    expect((await api('/api/v1/auth/login', { method: 'POST', body: { username: 'joseph', pin: '730111' } })).status).toBe(401)
  })

  test('T5: the signed-out world gets no names', async () => {
    const anon = await api('/api/v1/users/roster')
    expect(anon.status).toBe(401)
    expect(anon.text).not.toMatch(/tristan|isabella|kimberly/i)
    const shell = await handleRequest(new Request('http://localhost/'))
    expect(await shell.text()).not.toMatch(/Tristan|Isabella|Kimberly/)
  })
})

let tristanInvite = ''
let newKidId = ''

describe('parent invites and child enrollment (T6-T11, T17)', () => {
  test('T6: an invite needs fresh parent auth; the code is shown once and never listed again', async () => {
    const bare = await api('/api/v1/admin/invites', { method: 'POST', token: T.owner, body: { role: 'member', userId: 'u_tristan' } })
    expect(bare.status).toBe(403)
    expect(bare.json.error.code).toBe('STEP_UP_REQUIRED')
    const sup = await stepUp(T.owner, ownerPin, 'people.invite', 'u_tristan')
    const res = await api('/api/v1/admin/invites', { method: 'POST', token: T.owner, headers: { 'x-step-up': sup }, body: { role: 'member', userId: 'u_tristan' } })
    expect(res.status).toBe(201)
    tristanInvite = res.json.data.code
    expect(tristanInvite).toMatch(/^[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}$/)
    expect(res.json.data.joinPath).toContain('#/join?code=')
    const people = await api('/api/v1/admin/people', { token: T.owner })
    expect(people.status).toBe(200)
    expect(people.text).not.toContain(tristanInvite)
    expect(people.json.data.invites.some((i: any) => i.userId === 'u_tristan')).toBe(true)
    expect(people.text).not.toMatch(/pin_hash|token_hash|code_hash/)
    // T11: no email anywhere.
    expect(people.text).not.toMatch(/email/i)
  })

  test('T7/T20: the child picks a NEW name, avatar and own PIN on their device and keeps their pet and points', async () => {
    const check = await api('/api/v1/auth/invite/check', { method: 'POST', body: { code: tristanInvite } })
    expect(check.status).toBe(200)
    expect(check.json.data.role).toBe('member')
    expect(check.json.data.suggestedName).toBe('Tristan')
    const res = await api('/api/v1/auth/invite/accept', {
      method: 'POST',
      body: { code: tristanInvite, displayName: 'Trizzy', avatarKey: 'av_rocket', pin: '415926', deviceLabel: 'Tristan phone' },
    })
    expect(res.status).toBe(200)
    expect(res.json.data.user.id).toBe('u_tristan')
    expect(res.json.data.user.displayName).toBe('Trizzy')
    expect(res.json.data.user.avatarKey).toBe('av_rocket')
    expect(res.json.data.user.role).toBe('member')
    expect(res.json.data.idleLockSeconds).toBe(0)
    T.tristan = res.json.data.token
    expect(count("SELECT COUNT(*) AS c FROM users WHERE display_name IN ('Tristan','Trizzy')")).toBe(1)
    const pet = db.query('SELECT owner_id FROM pets WHERE id = ?').get(before.tristanPet) as any
    expect(pet.owner_id).toBe('u_tristan')
    expect(count('SELECT COALESCE(SUM(sc_delta),0) AS c FROM points_ledger WHERE user_id = ?', 'u_tristan')).toBe(before.tristanSc!)
    const me = await api('/api/v1/me', { token: T.tristan })
    expect(me.status).toBe(200)
    const again = await api('/api/v1/auth/invite/accept', { method: 'POST', body: { code: tristanInvite, displayName: 'Evil', pin: '415927' } })
    expect(again.status).toBe(404)
    expect(again.json.error.code).toBe('INVITE_INVALID')
  })

  test('T9: a child invite never yields admin/coadmin, whatever the client posts; weak PINs are refused', async () => {
    const sup = await stepUp(T.owner, ownerPin, 'people.invite')
    const inv = await api('/api/v1/admin/invites', { method: 'POST', token: T.owner, headers: { 'x-step-up': sup }, body: { role: 'member', suggestedName: 'the youngest' } })
    expect(inv.status).toBe(201)
    const weak = await api('/api/v1/auth/invite/accept', { method: 'POST', body: { code: inv.json.data.code, displayName: 'Pip', pin: '111111' } })
    expect(weak.status).toBe(422)
    const res = await api('/api/v1/auth/invite/accept', {
      method: 'POST',
      body: { code: inv.json.data.code, displayName: 'Pip', avatarKey: 'av_cat', pin: '270318', role: 'admin', userId: 'u_joseph' },
    })
    expect(res.status).toBe(200)
    expect(res.json.data.user.role).toBe('member')
    expect(res.json.data.user.id).not.toBe('u_joseph')
    expect(res.json.data.username).toBe('pip')
    newKidId = res.json.data.user.id
    T.pip = res.json.data.token
    expect((db.query('SELECT role FROM users WHERE id = ?').get('u_joseph') as any).role).toBe('admin')
  })

  test('T8: expired and canceled invites enroll nobody', async () => {
    const sup1 = await stepUp(T.owner, ownerPin, 'people.invite')
    const a = await api('/api/v1/admin/invites', { method: 'POST', token: T.owner, headers: { 'x-step-up': sup1 }, body: { role: 'member' } })
    db.query('UPDATE invites SET expires_at = ? WHERE id = ?').run('2000-01-01T00:00:00.000Z', a.json.data.invite.id)
    expect((await api('/api/v1/auth/invite/accept', { method: 'POST', body: { code: a.json.data.code, displayName: 'Late', pin: '270319' } })).status).toBe(404)

    const sup2 = await stepUp(T.owner, ownerPin, 'people.invite')
    const b = await api('/api/v1/admin/invites', { method: 'POST', token: T.owner, headers: { 'x-step-up': sup2 }, body: { role: 'member' } })
    const cancelBare = await api(`/api/v1/admin/invites/${b.json.data.invite.id}/cancel`, { method: 'POST', token: T.owner, body: {} })
    expect(cancelBare.status).toBe(403)
    const sup3 = await stepUp(T.owner, ownerPin, 'people.invite_cancel', b.json.data.invite.id)
    const cancel = await api(`/api/v1/admin/invites/${b.json.data.invite.id}/cancel`, { method: 'POST', token: T.owner, headers: { 'x-step-up': sup3 }, body: {} })
    expect(cancel.status).toBe(200)
    expect((await api('/api/v1/auth/invite/accept', { method: 'POST', body: { code: b.json.data.code, displayName: 'Nope', pin: '270319' } })).status).toBe(404)
    expect(count("SELECT COUNT(*) AS c FROM users WHERE display_name IN ('Late','Nope')")).toBe(0)
  })

  test('T17: a co-admin joins by co-admin invite, lands as a parent, but cannot do owner-only things', async () => {
    const sup = await stepUp(T.owner, ownerPin, 'people.invite', 'u_kimberly')
    const inv = await api('/api/v1/admin/invites', { method: 'POST', token: T.owner, headers: { 'x-step-up': sup }, body: { role: 'coadmin', userId: 'u_kimberly' } })
    expect(inv.status).toBe(201)
    const res = await api('/api/v1/auth/invite/accept', { method: 'POST', body: { code: inv.json.data.code, displayName: 'Kim', pin: '592653' } })
    expect(res.status).toBe(200)
    expect(res.json.data.user.id).toBe('u_kimberly')
    expect(res.json.data.user.role).toBe('coadmin')
    T.kim = res.json.data.token
    expect((await api('/api/v1/admin/people', { token: T.kim })).status).toBe(200)
    expect((await api('/api/v1/claims/queue', { token: T.kim })).status).toBe(200)

    const rot = await stepUp(T.kim, '592653', 'people.recovery_codes')
    const rotate = await api('/api/v1/admin/recovery-codes', { method: 'POST', token: T.kim, headers: { 'x-step-up': rot }, body: {} })
    expect(rotate.status).toBe(403)
    expect(rotate.json.error.code).toBe('OWNER_ONLY')
    const coInv = await api('/api/v1/admin/invites', { method: 'POST', token: T.kim, body: { role: 'coadmin' } })
    expect(coInv.status).toBe(403)
    const lost = await stepUp(T.kim, '592653', 'people.lost_device', 'u_joseph')
    const lostOwner = await api('/api/v1/admin/users/u_joseph/lost-device', { method: 'POST', token: T.kim, headers: { 'x-step-up': lost }, body: {} })
    expect(lostOwner.status).toBe(403)
    expect(lostOwner.json.error.code).toBe('OWNER_PROTECTED')
    // The owner's own claim/bootstrap is not reachable with a co-admin credential.
    const claim = await api('/api/v1/auth/claim', { method: 'POST', body: { setupCode: inv.json.data.code, displayName: 'Kim', pin: '592653' } })
    expect(claim.status).toBe(401)
  })
})

describe('children never get admin (T10, T29)', () => {
  test('every parent-only route is flagged: all /admin/ paths and every handler that checks parent roles', () => {
    const missing: string[] = []
    for (const r of ALL_ROUTES) {
      const src = String(r.handler)
      const checksParent = /requireRole\(ctx,\s*\[\s*['"]admin['"],\s*['"]coadmin['"]\s*\]\s*\)/.test(src)
      if ((r.path.includes('/admin/') || checksParent) && !r.parent) missing.push(`${r.method} ${r.path}`)
    }
    expect(missing).toEqual([])
    expect(ALL_ROUTES.filter((r) => r.parent).length).toBeGreaterThanOrEqual(25)
  })

  test('a child session is refused on EVERY parent-only route (enumerated), with no data and no side effects', async () => {
    const parentRoutes = ALL_ROUTES.filter((r) => r.parent)
    const auditBefore = count('SELECT COUNT(*) AS c FROM audit_log')
    const invitesBefore = count('SELECT COUNT(*) AS c FROM invites')
    const results: string[] = []
    for (const r of parentRoutes) {
      const path = r.path.replace(/\/:([a-zA-Z]+)/g, (_: string, k: string) => (k === 'id' ? '/u_isabella' : '/x'))
      const res = await api(path, {
        method: r.method,
        token: T.tristan,
        key: r.method === 'POST' ? `child-probe-${r.method}-${r.path}`.slice(0, 120) : undefined,
        body: r.method === 'GET' ? undefined : { role: 'coadmin', pin: '415926', action: 'people.invite', userId: 'u_tristan', sc: 999, reason: 'x' },
      })
      if (res.status !== 403 || res.json?.error?.code !== 'INSUFFICIENT_ROLE' || res.json?.data !== null) {
        results.push(`${r.method} ${r.path} -> ${res.status} ${res.json?.error?.code}`)
      }
    }
    expect(results).toEqual([])
    expect(count('SELECT COUNT(*) AS c FROM audit_log')).toBe(auditBefore)
    expect(count('SELECT COUNT(*) AS c FROM invites')).toBe(invitesBefore)
    expect(parentRoutes.length).toBeGreaterThanOrEqual(25)
  })
})

describe('persistent session, manual lock, step-up only for sensitive actions (T12-T16)', () => {
  test('T12/T13: a session idle far past 90 seconds still opens the dashboard; expiry slides', async () => {
    const sess = db.query("SELECT id, issued_at FROM sessions WHERE user_id = 'u_tristan' AND revoked_at IS NULL ORDER BY issued_at DESC LIMIT 1").get() as any
    const tenMinAgo = new Date(Date.now() - 10 * 60_000).toISOString()
    const soon = new Date(Date.now() + 86_400_000).toISOString()
    db.query('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?').run(tenMinAgo, soon, sess.id)
    const me = await api('/api/v1/me', { token: T.tristan })
    expect(me.status).toBe(200)
    const after = db.query('SELECT expires_at, idle_lock_at FROM sessions WHERE id = ?').get(sess.id) as any
    expect(after.idle_lock_at).toBeNull()
    expect(new Date(after.expires_at).getTime()).toBeGreaterThan(Date.now() + 25 * 86_400_000)
    // Absolute cap: never more than 90 days from issue.
    const old = new Date(Date.now() - 89 * 86_400_000).toISOString()
    db.query('UPDATE sessions SET issued_at = ?, last_seen_at = ?, expires_at = ? WHERE id = ?').run(old, tenMinAgo, soon, sess.id)
    await api('/api/v1/me', { token: T.tristan })
    const capped = db.query('SELECT expires_at FROM sessions WHERE id = ?').get(sess.id) as any
    expect(new Date(capped.expires_at).getTime()).toBeLessThanOrEqual(new Date(old).getTime() + 90 * 86_400_000 + 1000)
    db.query('UPDATE sessions SET issued_at = ?, expires_at = ? WHERE id = ?').run(sess.issued_at, new Date(Date.now() + 30 * 86_400_000).toISOString(), sess.id)
  })

  test('the explicit manual lock still works and unlocks with the PIN', async () => {
    const login = await api('/api/v1/auth/login', { method: 'POST', body: { username: 'pip', pin: '270318' } })
    expect(login.status).toBe(200)
    expect(login.json.data.idleLockSeconds).toBe(0)
    const tok = login.json.data.token
    expect((await api('/api/v1/auth/lock', { method: 'POST', token: tok, body: {} })).status).toBe(200)
    expect((await api('/api/v1/me', { token: tok })).status).toBe(423)
    const un = await api('/api/v1/auth/unlock', { method: 'POST', token: tok, body: { pin: '270318' } })
    expect(un.status).toBe(200)
    expect((await api('/api/v1/me', { token: un.json.data.token })).status).toBe(200)
  })

  test('T16: a lingering parent session can browse, but sensitive acts need fresh auth', async () => {
    expect((await api('/api/v1/admin/people', { token: T.owner })).status).toBe(200)
    expect((await api('/api/v1/claims/queue', { token: T.owner })).status).toBe(200)
    expect((await api('/api/v1/admin/users', { token: T.owner })).status).toBe(200)
    const sess = db.query("SELECT id FROM sessions WHERE user_id = ? AND revoked_at IS NULL LIMIT 1").get(newKidId) as any
    for (const [path, body] of [
      ['/api/v1/admin/invites', { role: 'member' }],
      [`/api/v1/admin/sessions/${sess.id}/revoke`, {}],
      [`/api/v1/admin/users/${newKidId}/lost-device`, {}],
      ['/api/v1/admin/points-adjust', { userId: newKidId, sc: 5, reason: 'x' }],
      ['/api/v1/admin/recovery-codes', {}],
    ] as Array<[string, unknown]>) {
      const r = await api(path, { method: 'POST', token: T.owner, body })
      expect(r.status).toBe(403)
      expect(r.json.error.code).toBe('STEP_UP_REQUIRED')
    }
  })

  test('T15: changing your PIN on device A signs out device B', async () => {
    const b = await api('/api/v1/auth/login', { method: 'POST', body: { username: 'pip', pin: '270318' } })
    const change = await api('/api/v1/auth/pin', { method: 'POST', token: T.pip, body: { currentPin: '270318', newPin: '381649' } })
    expect(change.status).toBe(200)
    expect((await api('/api/v1/me', { token: b.json.data.token })).status).toBe(401)
    expect((await api('/api/v1/me', { token: T.pip })).status).toBe(200)
  })
})

describe('lost device and parent recovery (T14, T22-T25)', () => {
  test('parent revokes one device session; that token dies, the other device keeps working', async () => {
    const second = await api('/api/v1/auth/login', { method: 'POST', body: { username: 'pip', pin: '381649' } })
    const sessId = (db.query('SELECT id FROM sessions WHERE user_id = ? AND revoked_at IS NULL ORDER BY issued_at DESC LIMIT 1').get(newKidId) as any).id
    const sup = await stepUp(T.owner, ownerPin, 'people.revoke', sessId)
    const res = await api(`/api/v1/admin/sessions/${sessId}/revoke`, { method: 'POST', token: T.owner, headers: { 'x-step-up': sup }, body: {} })
    expect(res.status).toBe(200)
    expect((await api('/api/v1/me', { token: second.json.data.token })).status).toBe(401)
    expect((await api('/api/v1/me', { token: T.pip })).status).toBe(200)
  })

  test('T14/T22/T23: lost device -> every session dies, outbox replay is refused, PIN alone is not enough; replacement invite restores the same account', async () => {
    const sup = await stepUp(T.owner, ownerPin, 'people.lost_device', 'u_tristan')
    const res = await api('/api/v1/admin/users/u_tristan/lost-device', { method: 'POST', token: T.owner, headers: { 'x-step-up': sup }, body: {} })
    expect(res.status).toBe(200)
    expect(res.json.data.sessionsRevoked).toBeGreaterThanOrEqual(1)
    const replaceCode = res.json.data.code
    expect(replaceCode).toBeTruthy()
    expect(res.json.data.invite.purpose).toBe('replace')

    const ledgerBefore = count('SELECT COUNT(*) AS c FROM points_ledger WHERE user_id = ?', 'u_tristan')
    const replay = await api('/api/v1/checkins', { method: 'POST', token: T.tristan, key: 'lost-replay-0001', headers: { 'x-replay-owner': 'u_tristan' }, body: {} })
    expect(replay.status).toBe(401)
    expect(count('SELECT COUNT(*) AS c FROM points_ledger WHERE user_id = ?', 'u_tristan')).toBe(ledgerBefore)
    const pinOnly = await api('/api/v1/auth/login', { method: 'POST', body: { username: 'tristan', pin: '415926' } })
    expect(pinOnly.status).toBe(401)
    // T23: the burned original invite cannot revive anything.
    expect((await api('/api/v1/auth/invite/accept', { method: 'POST', body: { code: tristanInvite, displayName: 'Trizzy', pin: '415926' } })).status).toBe(404)

    const acc = await api('/api/v1/auth/invite/accept', { method: 'POST', body: { code: replaceCode, displayName: 'Trizzy', pin: '628401' } })
    expect(acc.status).toBe(200)
    expect(acc.json.data.user.id).toBe('u_tristan')
    expect((db.query('SELECT owner_id FROM pets WHERE id = ?').get(before.tristanPet) as any).owner_id).toBe('u_tristan')
    expect(count('SELECT COALESCE(SUM(sc_delta),0) AS c FROM points_ledger WHERE user_id = ?', 'u_tristan')).toBe(before.tristanSc!)
    expect((await api('/api/v1/me', { token: acc.json.data.token })).status).toBe(200)
    expect((await api('/api/v1/me', { token: T.tristan })).status).toBe(401)
    T.tristan = acc.json.data.token
  })

  test('T24: an owner recovery code signs the owner in on a new device, revokes old owner sessions, and is single-use', async () => {
    household.resetRateLimits()
    const res = await api('/api/v1/auth/recover', { method: 'POST', body: { recoveryCode: recoveryCodes[0], pin: '739204' } })
    expect(res.status).toBe(200)
    expect(res.json.data.user.id).toBe('u_joseph')
    expect(res.json.data.recoveryCodesLeft).toBe(7)
    expect((await api('/api/v1/me', { token: T.owner })).status).toBe(401)
    T.owner = res.json.data.token
    ownerPin = '739204'
    const reuse = await api('/api/v1/auth/recover', { method: 'POST', body: { recoveryCode: recoveryCodes[0], pin: '739205' } })
    expect(reuse.status).toBe(401)
    const kidCode = await api('/api/v1/auth/recover', { method: 'POST', body: { recoveryCode: 'NOPEN-NOPEN-NOPEN', pin: '739205' } })
    expect(kidCode.status).toBe(401)
  })

  test('T25: with no usable recovery code, only a fresh VPS-issued setup code (0600 file) can reset the owner, once', async () => {
    household.resetRateLimits()
    db.query('UPDATE recovery_codes SET used_at = ? WHERE used_at IS NULL').run(new Date().toISOString())
    expect((await api('/api/v1/auth/recover', { method: 'POST', body: { recoveryCode: recoveryCodes[1], pin: '739205' } })).status).toBe(401)
    household.issueBootstrap(db) // what scripts/household-setup-code.ts does on the VPS
    expect(statSync(BOOT_FILE).mode & 0o777).toBe(0o600)
    const claimedAt = (db.query('SELECT claimed_at FROM household').get() as any).claimed_at
    const code = readSetupCode()
    const res = await api('/api/v1/auth/claim', { method: 'POST', body: { setupCode: code, displayName: 'Joe', pin: '518273' } })
    expect(res.status).toBe(200)
    expect(res.json.data.user.id).toBe('u_joseph')
    expect((await api('/api/v1/me', { token: T.owner })).status).toBe(401)
    expect((db.query('SELECT claimed_at FROM household').get() as any).claimed_at).toBe(claimedAt)
    expect((await api('/api/v1/auth/claim', { method: 'POST', body: { setupCode: code, displayName: 'Joe', pin: '518274' } })).status).toBe(401)
    expect(count('SELECT COALESCE(SUM(sc_delta),0) AS c FROM points_ledger WHERE user_id = ?', 'u_tristan')).toBe(before.tristanSc!)
  })
})
