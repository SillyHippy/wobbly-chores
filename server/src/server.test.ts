/**
 * End-to-end API tests — bounded, in-process, one throwaway SQLite file.
 *
 *   bun test server/src/server.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const DB_PATH = join('/tmp', `wch-test-${process.pid}-${Date.now()}.db`)
process.env.DB_PATH = DB_PATH
// Seeded family PINs are random in production; tests need the documented values.
process.env.SEED_FIXED_PINS = '1'

let handleRequest: (req: Request) => Promise<Response>
let db: any
let closeDb: () => void
let tz = 'America/Chicago'
let localDay = ''
let monthKey = ''

const tokens: Record<string, string> = {}
let tristanPetId = ''
let claimId = ''
let secondClaimId = ''

async function api(
  path: string,
  opts: { method?: string; body?: unknown; token?: string; key?: string; headers?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(opts.headers || {}) }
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
  return { status: res.status, json, headers: res.headers }
}

async function login(username: string, pin: string) {
  const res = await api('/api/v1/auth/login', { method: 'POST', body: { username, pin } })
  expect(res.status).toBe(200)
  tokens[username] = res.json.data.token
  return res.json.data
}

/**
 * Mint a single-use step-up token for the signed-in admin. Every admin mutation
 * now requires one (the old role shortcut is gone), so tests must mint per call.
 */
async function stepUp(action: string, entityId?: string, user = 'joseph', pin = '730111') {
  const res = await api('/api/v1/admin/step-up', {
    method: 'POST',
    token: tokens[user],
    body: { pin, action, ...(entityId ? { entityId } : {}) },
  })
  expect(res.status).toBe(200)
  return res.json.data.stepUpToken as string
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
  monthKey = localDay.slice(0, 7)
  tz = 'America/Chicago'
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

describe('boot, roster and auth', () => {
  // Requirement change (login-simplification.md §6.7, T5, Joe-approved): the roster used to be
  // public for the face picker. It is now parent-only; every original shape assertion is kept
  // for the authorised call, and the anonymous and child calls must leak no names.
  test('health is public; the family roster is NOT public (no face picker) but parents still get it', async () => {
    const health = await api('/api/v1/health')
    expect(health.status).toBe(200)
    expect(health.json.data.ok).toBe(true)
    expect(health.json.data.version).toBe('1.0.0')
    expect(health.json.data.localDay).toMatch(/^\d{4}-\d{2}-\d{2}$/)

    const anon = await api('/api/v1/users/roster')
    expect(anon.status).toBe(401)
    expect(anon.json.data).toBeNull()
    expect(JSON.stringify(anon.json)).not.toContain('tristan')
    const kid = await api('/api/v1/auth/login', { method: 'POST', body: { username: 'tristan', pin: '730333' } })
    const kidRoster = await api('/api/v1/users/roster', { token: kid.json.data.token })
    expect(kidRoster.status).toBe(403)
    expect(kidRoster.json.data).toBeNull()
    await login('joseph', '730111')

    const roster = await api('/api/v1/users/roster', { token: tokens.joseph })
    expect(roster.status).toBe(200)
    expect(roster.json.data).toHaveLength(5)
    expect(roster.json.data.map((u: any) => u.username)).toEqual([
      'joseph',
      'kimberly',
      'tristan',
      'jackson',
      'isabella',
    ])
    expect(roster.json.data[0]).not.toHaveProperty('pinHash')
    expect(roster.json.data.find((u: any) => u.username === 'tristan').avatarKey).toBe('av_book')
  })

  test('PIN logins succeed for all seeded users; bad PIN is rejected', async () => {
    const joseph = await login('joseph', '730111')
    expect(joseph.user.role).toBe('admin')
    expect(joseph.token.startsWith('wch_')).toBe(true)
    expect(joseph.requiresPetSetup).toBe(true)

    await login('kimberly', '730222')
    await login('tristan', '730333')
    await login('jackson', '730444')

    const bad = await api('/api/v1/auth/login', { method: 'POST', body: { username: 'tristan', pin: '000000' } })
    expect(bad.status).toBe(401)
    expect(bad.json.error.code).toBe('INVALID_CREDENTIALS')
  })

  test('brute-force lockout kicks in after five failures', async () => {
    for (let i = 0; i < 4; i++) {
      const res = await api('/api/v1/auth/login', { method: 'POST', body: { username: 'isabella', pin: '999999' } })
      expect(res.status).toBe(401)
    }
    const fifth = await api('/api/v1/auth/login', { method: 'POST', body: { username: 'isabella', pin: '999999' } })
    expect(fifth.status).toBe(429)
    expect(fifth.json.error.code).toBe('PIN_LOCKED')

    // Correct PIN still blocked while locked.
    const correct = await api('/api/v1/auth/login', { method: 'POST', body: { username: 'isabella', pin: '730555' } })
    expect(correct.status).toBe(429)
  })

  test('me is a complete MePayload shape', async () => {
    const me = await api('/api/v1/me', { token: tokens.tristan })
    expect(me.status).toBe(200)
    const data = me.json.data
    expect(data.user.username).toBe('tristan')
    expect(data.activePet).toBeNull()
    expect(data.pets).toEqual([])
    expect(data.parade).toHaveLength(5)
    expect(data.localDay).toBe(localDay)
    expect(data.monthKey).toBe(monthKey)
    expect(data.balances.tier).toBe('bronze')
    expect(data.balances.drawTickets).toBe(0)
    expect(data.streak.checkedInToday).toBe(false)
    expect(typeof data.aiEnabled).toBe('boolean')
  })
})

describe('pets', () => {
  test('starter adoption creates one active pet with a speech line', async () => {
    const res = await api('/api/v1/pets/adopt', {
      method: 'POST',
      token: tokens.tristan,
      key: 'adopt-tristan-01',
      body: { speciesId: 'sp_capybara', name: 'Chonky' },
    })
    expect(res.status).toBe(201)
    expect(res.json.data.name).toBe('Chonky')
    expect(res.json.data.isActive).toBe(true)
    expect(res.json.data.stage).toBe('baby')
    expect(res.json.data.speechLine.length).toBeGreaterThan(5)
    expect(res.json.data.freeSnackLeftToday).toBe(true)
    tristanPetId = res.json.data.id

    const second = await api('/api/v1/pets/adopt', {
      method: 'POST',
      token: tokens.tristan,
      key: 'adopt-tristan-02',
      body: { speciesId: 'sp_frog', name: 'Hoppy' },
    })
    expect(second.status).toBe(409)
    expect(second.json.error.details.reason).toBe('multi_pet_locked')
  })

  test('first pet must be a starter species', async () => {
    const res = await api('/api/v1/pets/adopt', {
      method: 'POST',
      token: tokens.jackson,
      key: 'adopt-jackson-01',
      body: { speciesId: 'sp_dragon', name: 'Smokey' },
    })
    expect(res.status).toBe(422)
    expect(res.json.error.code).toBe('VALIDATION_FAILED')
  })

  test('rename + care (pet/play/snack/feed) work and snack is once per day', async () => {
    // Fixture: one kibble so feeding exercises the item path without needing SC.
    db.query(
      `INSERT INTO inventory (id, user_id, outfit_id, quantity, slot, target_kind, target_id, equipped, acquired_via, acquired_at, updated_at)
       VALUES ('inv_test_kibble', 'u_tristan', 'of_food_kibble', 1, 'none', NULL, NULL, 0, 'admin', ?, ?)`,
    ).run(new Date().toISOString(), new Date().toISOString())

    const renamed = await api(`/api/v1/pets/${tristanPetId}`, {
      method: 'PATCH',
      token: tokens.tristan,
      key: 'rename-pet-01',
      body: { name: 'Chonk' },
    })
    expect(renamed.status).toBe(200)
    expect(renamed.json.data.name).toBe('Chonk')

    const pet = await api(`/api/v1/pets/${tristanPetId}/care`, {
      method: 'POST',
      token: tokens.tristan,
      key: 'care-pet-01',
      body: { kind: 'pet' },
    })
    expect(pet.status).toBe(200)
    expect(pet.json.data.pet.mood).toBe('happy')

    const snack = await api(`/api/v1/pets/${tristanPetId}/care`, {
      method: 'POST',
      token: tokens.tristan,
      key: 'care-snack-01',
      body: { kind: 'snack' },
    })
    expect(snack.status).toBe(200)

    const snackAgain = await api(`/api/v1/pets/${tristanPetId}/care`, {
      method: 'POST',
      token: tokens.tristan,
      key: 'care-snack-02',
      body: { kind: 'snack' },
    })
    expect(snackAgain.status).toBe(409)
    expect(snackAgain.json.error.details.reason).toBe('snack_already_used')

    const feed = await api(`/api/v1/pets/${tristanPetId}/care`, {
      method: 'POST',
      token: tokens.tristan,
      key: 'care-feed-01',
      body: { kind: 'feed' },
    })
    expect(feed.status).toBe(200)
    expect(feed.json.data.scSpent).toBe(0) // test fixture: one kibble in inventory
  })

  test('evolve is a no-op below the teen threshold', async () => {
    const res = await api(`/api/v1/pets/${tristanPetId}/evolve`, {
      method: 'POST',
      token: tokens.tristan,
      key: 'evolve-01',
      body: {},
    })
    expect(res.status).toBe(200)
    expect(res.json.data.evolved).toBe(false)
  })

  test('96h of inactivity flips the pet to a chatty skeleton; care revives it', async () => {
    const old = new Date(Date.now() - 120 * 3_600_000).toISOString()
    db.query('UPDATE pets SET last_care_at = ?, last_chore_at = ?, hatched_at = ?, is_skeleton = 0, skeleton_since = NULL WHERE id = ?').run(
      old,
      old,
      old,
      tristanPetId,
    )

    const me = await api('/api/v1/me', { token: tokens.tristan })
    expect(me.json.data.activePet.isSkeleton).toBe(true)
    expect(me.json.data.activePet.mood).toBe('skeleton')
    expect(me.json.data.activePet.speechLine.length).toBeGreaterThan(5)

    const care = await api(`/api/v1/pets/${tristanPetId}/care`, {
      method: 'POST',
      token: tokens.tristan,
      key: 'care-revive-01',
      body: { kind: 'pet' },
    })
    expect(care.status).toBe(200)
    expect(care.json.data.revived).toBe(true)
    expect(care.json.data.pet.isSkeleton).toBe(false)
  })
})

describe('check-ins and streaks', () => {
  test('first check-in feeds the pet and credits the base bonus', async () => {
    const res = await api('/api/v1/checkins', {
      method: 'POST',
      token: tokens.tristan,
      key: 'checkin-tristan-01',
      body: {},
    })
    expect(res.status).toBe(200)
    expect(res.json.data.alreadyCheckedIn).toBe(false)
    expect(res.json.data.streak.after).toBe(1)
    expect(res.json.data.awards.cp).toBe(5)
    expect(res.json.data.pet.id).toBe(tristanPetId)
    expect(res.json.data.balances.cpEarned).toBe(5)
  })

  test('a second check-in the same day is a friendly 200 no-op', async () => {
    const res = await api('/api/v1/checkins', {
      method: 'POST',
      token: tokens.tristan,
      key: 'checkin-tristan-02',
      body: {},
    })
    expect(res.status).toBe(200)
    expect(res.json.data.alreadyCheckedIn).toBe(true)
    expect(res.json.data.awards.cp).toBe(0)
  })

  test('me shows the streak and check-in state', async () => {
    const me = await api('/api/v1/me', { token: tokens.tristan })
    expect(me.json.data.streak.currentLen).toBe(1)
    expect(me.json.data.streak.checkedInToday).toBe(true)
    expect(me.json.data.balances.cpEarned).toBe(5)
  })
})

describe('chores, claims and the recheck penalty', () => {
  test('the seeded board has rich, observable chores', async () => {
    const res = await api('/api/v1/chores', { token: tokens.tristan })
    expect(res.status).toBe(200)
    expect(res.json.data.length).toBeGreaterThanOrEqual(18)
    const vacuum = res.json.data.find((c: any) => c.id === 'vacuum_living')
    expect(vacuum.roomName).toBe('Living Room')
    expect(vacuum.steps.length).toBe(4)
    expect(vacuum.checklist.length).toBe(3)
    expect(vacuum.myClaimStatus).toBe('none')
    expect(vacuum.hasUnsettledPenalty).toBe(false)
    expect(vacuum.focusHint.length).toBeGreaterThan(3)

    const baseboards = res.json.data.find((c: any) => c.id === 'wipe_baseboards')
    expect(baseboards.bigChore).toBe(true)
    expect(baseboards.deepCleanEnabled).toBe(true)
  })

  test('a required checklist line cannot be skipped', async () => {
    const board = await api('/api/v1/chores', { token: tokens.tristan })
    const vacuum = board.json.data.find((c: any) => c.id === 'vacuum_living')
    const partial = vacuum.checklist.map((c: any, i: number) => ({ itemId: c.id, acknowledged: i > 0 }))
    const res = await api('/api/v1/claims', {
      method: 'POST',
      token: tokens.tristan,
      key: 'claim-partial-01',
      body: { choreId: 'vacuum_living', checklist: partial },
    })
    expect(res.status).toBe(422)
    expect(res.json.error.code).toBe('VALIDATION_FAILED')
  })

  test('claim creates a pending hold; Idempotency-Key replays verbatim', async () => {
    const board = await api('/api/v1/chores', { token: tokens.tristan })
    const vacuum = board.json.data.find((c: any) => c.id === 'vacuum_living')
    const checklist = vacuum.checklist.map((c: any) => ({ itemId: c.id, acknowledged: true }))
    const body = { choreId: 'vacuum_living', checklist, stepsSeen: 4 }

    const created = await api('/api/v1/claims', {
      method: 'POST',
      token: tokens.tristan,
      key: 'claim-vacuum-01',
      body,
    })
    expect(created.status).toBe(201)
    expect(created.json.data.claim.status).toBe('pending')
    expect(created.json.data.claim.pointsTotal).toBe(20)
    expect(created.json.data.claim.payPeriodKey).toBe(`day:${localDay}`)
    expect(created.json.data.balances.cpHeld).toBe(20)
    claimId = created.json.data.claim.id

    const replay = await api('/api/v1/claims', {
      method: 'POST',
      token: tokens.tristan,
      key: 'claim-vacuum-01',
      body,
    })
    expect(replay.status).toBe(201)
    expect(replay.json.data.claim.id).toBe(claimId)
    expect(replay.headers.get('idempotent-replay')).toBe('true')

    const reused = await api('/api/v1/claims', {
      method: 'POST',
      token: tokens.tristan,
      key: 'claim-vacuum-01',
      body: { ...body, choreId: 'make_bed' },
    })
    expect(reused.status).toBe(409)
    expect(reused.json.error.code).toBe('IDEMPOTENCY_KEY_REUSED')
  })

  test('one open claim per chore is enforced', async () => {
    const board = await api('/api/v1/chores', { token: tokens.tristan })
    const vacuum = board.json.data.find((c: any) => c.id === 'vacuum_living')
    const res = await api('/api/v1/claims', {
      method: 'POST',
      token: tokens.tristan,
      key: 'claim-vacuum-02',
      body: { choreId: 'vacuum_living', checklist: vacuum.checklist.map((c: any) => ({ itemId: c.id, acknowledged: true })) },
    })
    expect(res.status).toBe(409)
    expect(res.json.error.code).toBe('CLAIM_ALREADY_OPEN')
  })

  test('send-backs 1 and 2 are free; the 3rd accrues 10%; the 4th is blocked', async () => {
    const first = await api(`/api/v1/claims/${claimId}/sendback`, {
      method: 'POST',
      token: tokens.kimberly,
      headers: { 'x-step-up': await stepUp('claim.sendback', claimId, 'kimberly', '730222') },
      key: 'sb-vacuum-01',
      body: { note: 'Crumbs under the couch', reasonChips: ['🧹 floor missed'] },
    })
    expect(first.status).toBe(200)
    expect(first.json.data.claim.sendbackCount).toBe(1)
    expect(first.json.data.penalty.accruedTotal).toBe(0)

    await api(`/api/v1/claims/${claimId}/resubmit`, {
      method: 'POST',
      token: tokens.tristan,
      key: 'rs-vacuum-01',
      body: {},
    })

    const second = await api(`/api/v1/claims/${claimId}/sendback`, {
      method: 'POST',
      token: tokens.kimberly,
      headers: { 'x-step-up': await stepUp('claim.sendback', claimId, 'kimberly', '730222') },
      key: 'sb-vacuum-02',
      body: { note: 'Still crumbs', reasonChips: ['🧹 floor missed'] },
    })
    expect(second.json.data.claim.sendbackCount).toBe(2)
    expect(second.json.data.penalty.accruedTotal).toBe(0)

    await api(`/api/v1/claims/${claimId}/resubmit`, {
      method: 'POST',
      token: tokens.tristan,
      key: 'rs-vacuum-02',
      body: {},
    })

    const third = await api(`/api/v1/claims/${claimId}/sendback`, {
      method: 'POST',
      token: tokens.kimberly,
      headers: { 'x-step-up': await stepUp('claim.sendback', claimId, 'kimberly', '730222') },
      key: 'sb-vacuum-03',
      body: { note: 'Third time', reasonChips: ['🛋️ couch not moved'] },
    })
    expect(third.status).toBe(200)
    expect(third.json.data.claim.sendbackCount).toBe(3)
    expect(third.json.data.penalty.accrued.cp).toBe(2) // 10% of 20
    expect(third.json.data.penalty.accruedTotal).toBe(2)
    expect(third.json.data.adminMayCancel).toBe(true)

    const fourth = await api(`/api/v1/claims/${claimId}/sendback`, {
      method: 'POST',
      token: tokens.kimberly,
      headers: { 'x-step-up': await stepUp('claim.sendback', claimId, 'kimberly', '730222') },
      key: 'sb-vacuum-04',
      body: { note: 'Fourth time' },
    })
    expect(fourth.status).toBe(409)
    expect(fourth.json.error.code).toBe('CLAIM_MAX_SENDBACKS')
  })

  test('resubmit reopens the claim, then approval realizes the penalty', async () => {
    const resubmit = await api(`/api/v1/claims/${claimId}/resubmit`, {
      method: 'POST',
      token: tokens.tristan,
      key: 'rs-vacuum-03',
      body: {},
    })
    expect(resubmit.status).toBe(200)
    expect(resubmit.json.data.claim.status).toBe('pending')

    const approved = await api(`/api/v1/claims/${claimId}/approve`, {
      method: 'POST',
      token: tokens.joseph,
      headers: { 'x-step-up': await stepUp('claim.approve', claimId, 'joseph', '730111') },
      key: 'approve-vacuum-01',
      body: { note: 'Nice work', deepCleanVerified: true },
    })
    expect(approved.status).toBe(200)
    expect(approved.json.data.claim.status).toBe('approved')
    expect(approved.json.data.effects.cp).toBe(20)
    expect(approved.json.data.effects.penalty).toEqual({ cp: 2, ep: 2, sc: 2 })
    expect(approved.json.data.effects.balances.cpEarned).toBe(23) // 5 checkin + 20 - 2
    expect(approved.json.data.effects.balances.scBalance).toBe(18)

    const ledger = await api('/api/v1/ledger', { token: tokens.tristan })
    const kinds = ledger.json.data.map((l: any) => l.kind)
    expect(kinds).toContain('claim_approved')
    expect(kinds).toContain('claim_penalty')
    expect(ledger.json.data.find((l: any) => l.kind === 'claim_penalty').cp).toBe(-2)
  })

  test('self-approval is blocked (two admins exist)', async () => {
    const board = await api('/api/v1/chores', { token: tokens.joseph })
    const chore = board.json.data.find((c: any) => c.id === 'make_bed')
    const checklist = chore.checklist.map((c: any) => ({ itemId: c.id, acknowledged: true }))
    const claim = await api('/api/v1/claims', {
      method: 'POST',
      token: tokens.joseph,
      key: 'claim-joseph-01',
      body: { choreId: 'make_bed', checklist },
    })
    expect(claim.status).toBe(201)

    const selfApprove = await api(`/api/v1/claims/${claim.json.data.claim.id}/approve`, {
      method: 'POST',
      token: tokens.joseph,
      headers: { 'x-step-up': await stepUp('claim.approve', claim.json.data.claim.id, 'joseph', '730111') },
      key: 'approve-joseph-01',
      body: {},
    })
    expect(selfApprove.status).toBe(403)
    expect(selfApprove.json.error.code).toBe('SELF_APPROVAL_BLOCKED')

    // Kimberly can approve it.
    const approved = await api(`/api/v1/claims/${claim.json.data.claim.id}/approve`, {
      method: 'POST',
      token: tokens.kimberly,
      headers: { 'x-step-up': await stepUp('claim.approve', claim.json.data.claim.id, 'kimberly', '730222') },
      key: 'approve-joseph-02',
      body: {},
    })
    expect(approved.status).toBe(200)
  })

  test('big chore grants a bonus draw ticket', async () => {
    const board = await api('/api/v1/chores', { token: tokens.tristan })
    const chore = board.json.data.find((c: any) => c.id === 'wipe_baseboards')
    const checklist = chore.checklist.map((c: any) => ({ itemId: c.id, acknowledged: true }))
    const claim = await api('/api/v1/claims', {
      method: 'POST',
      token: tokens.tristan,
      key: 'claim-baseboard-01',
      body: { choreId: 'wipe_baseboards', checklist, deepClean: true },
    })
    expect(claim.status).toBe(201)
    expect(claim.json.data.claim.pointsTotal).toBe(50) // 35 + 15 deep clean
    secondClaimId = claim.json.data.claim.id

    const approved = await api(`/api/v1/claims/${secondClaimId}/approve`, {
      method: 'POST',
      token: tokens.joseph,
      headers: { 'x-step-up': await stepUp('claim.approve', secondClaimId, 'joseph', '730111') },
      key: 'approve-baseboard-01',
      body: { deepCleanVerified: true },
    })
    expect(approved.status).toBe(200)
    expect(approved.json.data.effects.bonusDrawTicket).not.toBeNull()

    const me = await api('/api/v1/me', { token: tokens.tristan })
    expect(me.json.data.balances.drawTickets).toBe(1)
    expect(me.json.data.balances.cpEarned).toBe(73) // 23 + 50
  })

  test('the shared review queue is available at both addresses', async () => {
    const res = await api('/api/v1/admin/queue', { token: tokens.kimberly })
    expect(res.status).toBe(200)
    expect(res.json.data.counts).toHaveProperty('claims')
    expect(res.json.data.counts).toHaveProperty('storeRequests')
  })
})

describe('secret codes', () => {
  test('a valid code credits instantly and cannot be reused by the same kid', async () => {
    const res = await api('/api/v1/codes/redeem', {
      method: 'POST',
      token: tokens.tristan,
      key: 'code-couch-01',
      body: { code: 'couch 77' },
    })
    expect(res.status).toBe(200)
    expect(res.json.data.redeemed).toBe(true)
    expect(res.json.data.awards).toEqual({ cp: 50, ep: 50, sc: 50, drawTickets: 0 })
    expect(res.json.data.balances.scBalance).toBe(118) // 18 claim + 50 big chore + 50 code

    const again = await api('/api/v1/codes/redeem', {
      method: 'POST',
      token: tokens.tristan,
      key: 'code-couch-02',
      body: { code: 'COUCH77' },
    })
    expect(again.status).toBe(409)
    expect(again.json.error.code).toBe('CODE_ALREADY_REDEEMED')
  })

  test('per_child code also grants a draw ticket', async () => {
    const res = await api('/api/v1/codes/redeem', {
      method: 'POST',
      token: tokens.tristan,
      key: 'code-baseboard-01',
      body: { code: 'BASEBOARD9' },
    })
    expect(res.status).toBe(200)
    expect(res.json.data.awards.drawTickets).toBe(1)
    const me = await api('/api/v1/me', { token: tokens.tristan })
    expect(me.json.data.balances.drawTickets).toBe(2)
  })

  // Joe item 7 (2026-11-13): the 5-try box was locking kids out of the code box mid-slip. There is
  // no user-facing attempt limit any more: five wrong tries are just five wrong tries. The
  // config-driven cap still exists as a guessing backstop, so this test proves both halves.
  test('codes: five wrong tries no longer lock the box, and the config cap still guards', async () => {
    for (let i = 0; i < 5; i++) {
      const res = await api('/api/v1/codes/redeem', {
        method: 'POST',
        token: tokens.jackson,
        key: `code-bad-0${i}`,
        body: { code: `NOPE${i}X` },
      })
      expect(res.status).toBe(404)
    }
    const notLocked = await api('/api/v1/codes/redeem', {
      method: 'POST',
      token: tokens.jackson,
      key: 'code-bad-06',
      body: { code: 'NOPE9Z' },
    })
    expect(notLocked.status).toBe(404)
    expect(notLocked.json.error.code).not.toBe('CODE_RATE_LIMITED')

    // The backstop is still real: with the cap intentionally lowered, guessing stops.
    db.query("INSERT OR REPLACE INTO config (key, value, value_type, is_secret, description, updated_at) VALUES ('codes.max_failed_attempts', '3', 'int', 0, 'test override', ?)").run(new Date().toISOString())
    db.query('DELETE FROM secret_code_attempts WHERE user_id = ?').run('u_jackson')
    for (let i = 0; i < 3; i++) {
      const res = await api('/api/v1/codes/redeem', {
        method: 'POST',
        token: tokens.jackson,
        key: `code-guess-${i}`,
        body: { code: `GUESS${i}` },
      })
      expect(res.status).toBe(404)
    }
    const blocked = await api('/api/v1/codes/redeem', {
      method: 'POST',
      token: tokens.jackson,
      key: 'code-guess-9',
      body: { code: '500' },
    })
    expect(blocked.status).toBe(429)
    expect(blocked.json.error.code).toBe('CODE_RATE_LIMITED')
    db.query("DELETE FROM config WHERE key = 'codes.max_failed_attempts'").run()
    db.query('DELETE FROM secret_code_attempts').run()
  })

  test('a short code like "500" is a valid slip (Joe item 7)', async () => {
    const stepToken = await stepUp('code.create')
    const created = await api('/api/v1/admin/codes', {
      method: 'POST',
      token: tokens.joseph,
      key: 'code-create-500',
      headers: { 'x-step-up': stepToken },
      body: {
        code: '500',
        label: 'Under the Xbox',
        rewards: { sc: 40 },
        redemptionMode: 'multi',
        maxRedemptions: 3,
      },
    })
    expect(created.status).toBe(201)
    expect(created.json.data.code).toBe('500')

    const redeemed = await api('/api/v1/codes/redeem', {
      method: 'POST',
      token: tokens.jackson,
      key: 'code-redeem-500',
      body: { code: '500' },
    })
    expect(redeemed.status).toBe(200)
    expect(redeemed.json.data.awards.sc).toBe(40)

    // One character is enough too.
    const stepToken2 = await stepUp('code.create')
    const one = await api('/api/v1/admin/codes', {
      method: 'POST',
      token: tokens.joseph,
      key: 'code-create-x',
      headers: { 'x-step-up': stepToken2 },
      body: { code: 'X', label: 'Behind the hamper', rewards: { ep: 5 }, redemptionMode: 'multi', maxRedemptions: 2 },
    })
    expect(one.status).toBe(201)
    expect(one.json.data.code).toBe('X')
  })

  test('admin can list codes with redemption counts', async () => {
    const res = await api('/api/v1/admin/codes', { token: tokens.joseph })
    expect(res.status).toBe(200)
    const couch = res.json.data.find((c: any) => c.code === 'COUCH77')
    expect(couch.redemptionCount).toBe(1)
    expect(couch.status).toBe('exhausted') // single_use, max 1
  })
})

describe('card draws + pity', () => {
  test('daily draw works once, then hits the daily cap', async () => {
    const first = await api('/api/v1/draws/roll', {
      method: 'POST',
      token: tokens.tristan,
      key: 'draw-tristan-01',
      body: { use: 'daily' },
    })
    expect(first.status).toBe(200)
    expect(['white', 'blue', 'gold', 'purple']).toContain(first.json.data.draw.rarity)
    expect(first.json.data.reveal.skippable).toBe(true)

    const second = await api('/api/v1/draws/roll', {
      method: 'POST',
      token: tokens.tristan,
      key: 'draw-tristan-02',
      body: { use: 'daily' },
    })
    expect(second.status).toBe(409)
    expect(second.json.error.code).toBe('DRAW_DAILY_CAP')
  })

  test('purchased draw costs 25 SC and is capped at one per day', async () => {
    const first = await api('/api/v1/draws/roll', {
      method: 'POST',
      token: tokens.tristan,
      key: 'draw-buy-01',
      body: { use: 'purchased' },
    })
    expect(first.status).toBe(200)
    expect(first.json.data.draw.costSc).toBe(25)

    const second = await api('/api/v1/draws/roll', {
      method: 'POST',
      token: tokens.tristan,
      key: 'draw-buy-02',
      body: { use: 'purchased' },
    })
    expect(second.status).toBe(409)
    expect(second.json.error.code).toBe('DRAW_DAILY_CAP')
  })

  test('a bonus ticket can be spent', async () => {
    const res = await api('/api/v1/draws/roll', {
      method: 'POST',
      token: tokens.tristan,
      key: 'draw-ticket-01',
      body: { use: 'bonus_ticket' },
    })
    expect(res.status).toBe(200)
    expect(res.json.data.draw.source).toBe('bonus_ticket')
    expect(res.json.data.balances.drawTickets).toBe(1)
  })

  test('10-draw pity forces a Rare or better', async () => {
    const insert = db.query(
      `INSERT INTO card_draws (id, user_id, source, cost_sc, rarity_rolled, result_kind, pity_before, pity_after, local_day, created_at)
       VALUES (?, ?, 'bonus_ticket', 0, 'white', 'currency', 0, 0, ?, ?)`,
    )
    const stamp = new Date(Date.now() - 60_000).toISOString()
    for (let i = 0; i < 9; i++) {
      insert.run(`cd_pity_${i}_${Date.now()}`, 'u_jackson', localDay, stamp)
    }

    const res = await api('/api/v1/draws/roll', {
      method: 'POST',
      token: tokens.jackson,
      key: 'draw-pity-01',
      body: { use: 'daily' },
    })
    expect(res.status).toBe(200)
    expect(res.json.data.draw.pityBefore).toBe(9)
    expect(['blue', 'gold', 'purple']).toContain(res.json.data.draw.rarity)
    expect(res.json.data.draw.pityAfter).toBe(0)
  })
})

describe('store: outfits, equip, prizes and cashout tier gate', () => {
  test('members cannot mint coins; admin can adjust with an audit trail', async () => {
    const forbidden = await api('/api/v1/admin/points-adjust', {
      method: 'POST',
      token: tokens.tristan,
      key: 'adjust-forbidden-01',
      body: { userId: 'u_tristan', sc: 1000 },
    })
    expect(forbidden.status).toBe(403)

    const grant = await api('/api/v1/admin/points-adjust', {
      method: 'POST',
      token: tokens.joseph,
      key: 'adjust-grant-01',
      headers: { 'x-step-up': await stepUp('points.adjust') },
      body: { userId: 'u_tristan', cp: 100, ep: 0, sc: 2000, note: 'test grant' },
    })
    expect(grant.status).toBe(200)
    expect(grant.json.data.balances.tier).toBe('gold') // 265 CP this month (5+20+50-2 excluded+50+40+100)

    const auditRes = await api('/api/v1/admin/audit', { token: tokens.joseph })
    expect(auditRes.json.data.some((a: any) => a.action === 'points.adjust')).toBe(true)
  })

  test('outfit purchase debits SC and equip shows on the pet', async () => {
    const before = await api('/api/v1/store', { token: tokens.tristan })
    expect(before.json.data.outfits.length).toBeGreaterThanOrEqual(20)
    expect(before.json.data.outfits.some((o: any) => o.id === 'of_jetpack')).toBe(true)
    const scBefore = before.json.data.balances.scBalance

    const buy = await api('/api/v1/store/buy-outfit', {
      method: 'POST',
      token: tokens.tristan,
      key: 'buy-cowboy-01',
      body: { outfitId: 'of_hat_cowboy' },
    })
    expect(buy.status).toBe(201)
    expect(buy.json.data.inventory.id.startsWith('inv_')).toBe(true)
    expect(buy.json.data.pricePaid).toBe(38) // 40 - 5% Gold discount
    expect(buy.json.data.balances.scBalance).toBe(scBefore - 38)

    const equip = await api('/api/v1/store/equip', {
      method: 'POST',
      token: tokens.tristan,
      key: 'equip-cowboy-01',
      body: { inventoryId: buy.json.data.inventory.id, targetKind: 'pet', targetId: tristanPetId },
    })
    expect(equip.status).toBe(200)
    expect(equip.json.data.equipped).toBe(true)
    expect(equip.json.data.slot).toBe('head')

    const me = await api('/api/v1/me', { token: tokens.tristan })
    expect(me.json.data.activePet.equipped.some((e: any) => e.outfitId === 'of_hat_cowboy')).toBe(true)
  })

  test('house cosmetics attach to the pet', async () => {
    const buy = await api('/api/v1/store/buy-outfit', {
      method: 'POST',
      token: tokens.tristan,
      key: 'buy-castle-01',
      body: { outfitId: 'of_house_castle' },
    })
    expect(buy.status).toBe(201)

    const equip = await api('/api/v1/store/equip', {
      method: 'POST',
      token: tokens.tristan,
      key: 'equip-castle-01',
      body: { inventoryId: buy.json.data.inventory.id, targetKind: 'pet', targetId: tristanPetId },
    })
    expect(equip.status).toBe(200)
    // Item 12: a house lives in the closet's `room` slot (it was `house`, which the closet cannot wear).
    expect(equip.json.data.slot).toBe('room')

    const pet = await api(`/api/v1/pets/${tristanPetId}`, { token: tokens.tristan })
    expect(pet.json.data.houseSlug).toBe('castle')
  })

  test('Giant Wobbly Starter Pack grants the full bundle + Wobbly avatar', async () => {
    const res = await api('/api/v1/store/redeem', {
      method: 'POST',
      token: tokens.tristan,
      key: 'redeem-wobbly-01',
      body: { prizeId: 'pr_giant_wobbly_pack' },
    })
    expect(res.status).toBe(201)
    expect(res.json.data.granted.items).toHaveLength(4)
    expect(res.json.data.granted.items.map((i: any) => i.outfitId)).toContain('of_wobbly_avatar')
    expect(res.json.data.fulfillment.required).toBe(false)

    const me = await api('/api/v1/me', { token: tokens.tristan })
    expect(me.json.data.hasWobblyAvatar).toBe(true)
  })

  test('real-life cash is gated below Silver', async () => {
    const res = await api('/api/v1/store/redeem', {
      method: 'POST',
      token: tokens.jackson,
      key: 'redeem-cash-jackson-01',
      body: { prizeId: 'pr_cash_5' },
    })
    expect(res.status).toBe(403)
    expect(res.json.error.code).toBe('TIER_REQUIRED')
    expect(res.json.error.details.required).toBe('silver')
  })

  test('Silver cashout uses daily payout and can be fulfilled by a parent', async () => {
    const res = await api('/api/v1/store/redeem', {
      method: 'POST',
      token: tokens.tristan,
      key: 'redeem-cash-tristan-01',
      body: { prizeId: 'pr_cash_5', note: 'for the movies' },
    })
    expect(res.status).toBe(201)
    expect(res.json.data.redemption.cashCents).toBe(500)
    expect(res.json.data.redemption.payoutMode).toBe('daily')
    expect(res.json.data.fulfillment.required).toBe(true)

    const fulfill = await api(`/api/v1/admin/redemptions/${res.json.data.redemption.id}/fulfill`, {
      method: 'POST',
      token: tokens.joseph,
      key: 'fulfill-cash-01',
      headers: { 'x-step-up': await stepUp('prize.fulfil', res.json.data.redemption.id) },
      body: { note: 'handed over at dinner' },
    })
    expect(fulfill.status).toBe(200)
    expect(fulfill.json.data.status).toBe('fulfilled')
  })
})

describe('batch chore add', () => {
  test('admin batch creates rooms + chores + checklists atomically', async () => {
    const res = await api('/api/v1/chores:batch', {
      method: 'POST',
      token: tokens.joseph,
      key: 'batch-01',
      headers: { 'x-step-up': await stepUp('chore.batch') },
      body: {
        rooms: [
          {
            roomTag: 'garage',
            name: 'Garage',
            emoji: '🚗',
            bundle: { bonusCp: 15, bonusEp: 15, bonusSc: 15, rewardLabel: 'Garage Boss sticker' },
          },
        ],
        chores: [
          {
            clientRef: 'garage-sweep',
            title: 'Sweep the garage',
            roomTag: 'garage',
            pointsBase: 15,
            steps: ['Move the bikes', 'Sweep the open floor', 'Put the bikes back'],
            checklist: ['garage floor clear', 'bikes back on the wall'],
          },
        ],
      },
    })
    expect(res.status).toBe(201)
    expect(res.json.data.roomsCreated).toBe(1)
    expect(res.json.data.choresCreated).toBe(1)

    const board = await api('/api/v1/chores', { token: tokens.tristan })
    const garage = board.json.data.find((c: any) => c.title === 'Sweep the garage')
    expect(garage.roomName).toBe('Garage')
    expect(garage.steps).toHaveLength(3)
    expect(garage.checklist).toHaveLength(2)
  })

  test('dryRun validates without committing', async () => {
    const res = await api('/api/v1/chores:batch', {
      method: 'POST',
      token: tokens.joseph,
      key: 'batch-dry-01',
      headers: { 'x-step-up': await stepUp('chore.batch') },
      body: {
        dryRun: true,
        rooms: [],
        chores: [
          {
            title: 'Water the plants',
            roomTag: 'living_room',
            pointsBase: 8,
            steps: ['Fill the can', 'Water each pot'],
            checklist: ['soil is damp', 'no water on the floor'],
          },
        ],
      },
    })
    expect(res.status).toBe(200)
    expect(res.json.data.choresCreated).toBe(1)

    const board = await api('/api/v1/chores', { token: tokens.tristan })
    expect(board.json.data.some((c: any) => c.title === 'Water the plants')).toBe(false)
  })

  test('members cannot batch-add chores', async () => {
    const res = await api('/api/v1/chores:batch', {
      method: 'POST',
      token: tokens.tristan,
      key: 'batch-member-01',
      body: { rooms: [], chores: [] },
    })
    expect(res.status).toBe(403)
    expect(res.json.error.code).toBe('INSUFFICIENT_ROLE')
  })
})

describe('notifications, nudges and chat', () => {
  test('claim notifications land in the review inbox', async () => {
    const res = await api('/api/v1/notifications', { token: tokens.joseph })
    expect(res.status).toBe(200)
    expect(res.json.data.some((n: any) => n.kind === 'claim_pending')).toBe(true)

    const read = await api('/api/v1/notifications/read', {
      method: 'POST',
      token: tokens.joseph,
      key: 'notif-read-01',
      body: { all: true },
    })
    expect(read.status).toBe(200)
    expect(read.json.data.marked).toBeGreaterThan(0)
  })

  test('admin nudge delivers with quiet-hours override', async () => {
    const res = await api('/api/v1/admin/nudges', {
      method: 'POST',
      token: tokens.joseph,
      key: 'nudge-01',
      headers: { 'x-step-up': await stepUp('nudge.send') },
      body: {
        userIds: ['u_tristan'],
        template: 'pet_missed',
        priority: 'high',
        overrideQuietHours: true,
      },
    })
    expect(res.status).toBe(201)
    expect(res.json.data.created).toBe(1)

    const inbox = await api('/api/v1/notifications', { token: tokens.tristan })
    expect(inbox.json.data.some((n: any) => n.kind === 'nudge')).toBe(true)
  })

  test('chat stays playful and explicitly AI when no provider is configured', async () => {
    const res = await api('/api/v1/chat', {
      method: 'POST',
      token: tokens.tristan,
      key: 'chat-0001',
      body: { message: 'what should I clean next?' },
    })
    expect(res.status).toBe(200)
    expect(res.json.data.disclosure).toBe('canned')
    expect(res.json.data.aiAvailable).toBe(false)
    expect(res.json.data.reply).toContain('AI')
  })

  test('crisis language is intercepted, flagged and parent-visible', async () => {
    const res = await api('/api/v1/chat', {
      method: 'POST',
      token: tokens.tristan,
      key: 'chat-0002',
      body: { message: 'sometimes I want to hurt myself' },
    })
    expect(res.status).toBe(200)
    expect(res.json.data.guardrails.crisis).toBe(true)
    expect(res.json.data.reply.toLowerCase()).toContain('grown-up')

    const logs = await api('/api/v1/admin/chat-logs?userId=u_tristan', { token: tokens.joseph })
    expect(logs.status).toBe(200)
    expect(logs.json.data.some((l: any) => l.flagged === true)).toBe(true)
  })
})

describe('monthly reset + plumbing', () => {
  test('monthly reset is idempotent (one snapshot per user per month)', async () => {
    const { runMonthlyResetIfNeeded } = await import('./tz')
    runMonthlyResetIfNeeded(db)
    runMonthlyResetIfNeeded(db)
    runMonthlyResetIfNeeded(db)
    const row = db
      .query('SELECT COUNT(*) AS c FROM tier_snapshots WHERE month_key = ?')
      .get(monthKey) as { c: number }
    expect(row.c).toBe(5)
    const perUser = db
      .query('SELECT user_id, COUNT(*) AS c FROM tier_snapshots WHERE month_key = ? GROUP BY user_id')
      .all(monthKey) as any[]
    expect(perUser.every((r) => r.c === 1)).toBe(true)
  })

  test('unknown API routes return the error envelope', async () => {
    const res = await api('/api/v1/nope', { token: tokens.tristan })
    expect(res.status).toBe(404)
    expect(res.json.data).toBeNull()
    expect(res.json.error.code).toBe('NOT_FOUND')
    expect(typeof res.json.error.requestId).toBe('string')
  })

  test('unauthenticated calls are rejected; logout revokes the token', async () => {
    const anon = await api('/api/v1/me')
    expect(anon.status).toBe(401)
    expect(anon.json.error.code).toBe('AUTH_REQUIRED')

    const jackson2 = await api('/api/v1/auth/login', { method: 'POST', body: { username: 'jackson', pin: '730444' } })
    const tempToken = jackson2.json.data.token
    const out = await api('/api/v1/auth/logout', { method: 'POST', token: tempToken, key: 'logout-01', body: {} })
    expect(out.status).toBe(200)
    const after = await api('/api/v1/me', { token: tempToken })
    expect(after.status).toBe(401)
  })

  test('non-API GET serves the SPA shell', async () => {
    const res = await handleRequest(new Request('http://localhost/'))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    const html = await res.text()
    expect(html.toLowerCase()).toContain('wobbly')
  })
})

/* ==========================================================================
 * Recovery regression tests (Jacob completion round, 2026-11-11).
 * Each one pins a real fleet finding; none relax an earlier assertion.
 * ======================================================================== */

function freshMember(id: string, name: string): { token: string; userId: string } {
  const { hashPin, createSession } = require('./auth')
  const now = new Date().toISOString()
  db.query(
    `INSERT INTO users (id, username, display_name, role, pin_hash, pin_algo, pin_updated_at, created_at, updated_at)
     VALUES (?, ?, ?, 'member', ?, 'argon2id', ?, ?, ?)`,
  ).run(id, name, name, hashPin('482916'), now, now, now)
  db.query('INSERT INTO streaks (user_id, current_len, longest_len, updated_at) VALUES (?, 0, 0, ?)').run(id, now)
  const user = db.query('SELECT * FROM users WHERE id = ?').get(id)
  const { token } = createSession(db, user, {})
  return { token, userId: id }
}

describe('recovery: step-up, PIN lockout, owner isolation, draw atomicity, seed, skeleton', () => {
  test('F1: a bare admin session cannot mutate; the step-up gate applies to the primary admin too', async () => {
    const res = await api('/api/v1/admin/points-adjust', {
      method: 'POST',
      token: tokens.joseph,
      body: { userId: 'u_tristan', sc: 5, reason: 'no step-up' },
    })
    expect(res.status).toBe(403)
    expect(res.json.error.code).toBe('STEP_UP_REQUIRED')
  })

  test('F4: step-up tokens are single-use, action-bound and session-bound', async () => {
    const tokenA = await stepUp('points.adjust')
    const replayOk = await api('/api/v1/admin/points-adjust', {
      method: 'POST',
      token: tokens.joseph,
      headers: { 'x-step-up': tokenA },
      body: { userId: 'u_tristan', sc: 1, reason: 'first use' },
    })
    expect(replayOk.status).toBe(200)
    const replay = await api('/api/v1/admin/points-adjust', {
      method: 'POST',
      token: tokens.joseph,
      headers: { 'x-step-up': tokenA },
      body: { userId: 'u_tristan', sc: 1, reason: 'replay' },
    })
    expect(replay.status).toBe(410)

    // Wrong action.
    const wrongAction = await api('/api/v1/admin/points-adjust', {
      method: 'POST',
      token: tokens.joseph,
      headers: { 'x-step-up': await stepUp('config.update') },
      body: { userId: 'u_tristan', sc: 1, reason: 'wrong action' },
    })
    expect(wrongAction.status).toBe(403)
    expect(wrongAction.json.error.code).toBe('STEP_UP_DENIED')

    // A token minted in one session must not work from another session of the same user.
    const minted = await stepUp('points.adjust')
    const second = await api('/api/v1/auth/login', { method: 'POST', body: { username: 'joseph', pin: '730111' } })
    expect(second.status).toBe(200)
    const cross = await api('/api/v1/admin/points-adjust', {
      method: 'POST',
      token: second.json.data.token,
      headers: { 'x-step-up': minted },
      body: { userId: 'u_tristan', sc: 1, reason: 'cross session' },
    })
    expect(cross.status).toBe(403)
    expect(cross.json.error.code).toBe('STEP_UP_DENIED')
  })

  test('F3: /auth/unlock and /auth/pin count misses and lock out, even for the right PIN', async () => {
    const kid = freshMember('u_lockkid', 'lockkid')
    const lock = await api('/api/v1/auth/lock', { method: 'POST', token: kid.token, body: {} })
    expect(lock.status).toBe(200)
    let last = 0
    for (let i = 0; i < 5; i++) {
      const r = await api('/api/v1/auth/unlock', { method: 'POST', token: kid.token, body: { pin: '000001' } })
      last = r.status
    }
    expect(last).toBe(429)
    const rightPin = await api('/api/v1/auth/unlock', { method: 'POST', token: kid.token, body: { pin: '482916' } })
    expect(rightPin.status).toBe(429)
    expect(rightPin.json.error.code).toBe('PIN_LOCKED')

    const kid2 = freshMember('u_pinkid', 'pinkid')
    let pinLast = 0
    for (let i = 0; i < 5; i++) {
      const r = await api('/api/v1/auth/pin', {
        method: 'POST',
        token: kid2.token,
        body: { currentPin: '000002', newPin: '739105' },
      })
      pinLast = r.status
    }
    expect(pinLast).toBe(429)
    const stillLocked = await api('/api/v1/auth/pin', {
      method: 'POST',
      token: kid2.token,
      body: { currentPin: '482916', newPin: '739105' },
    })
    expect(stillLocked.status).toBe(429)
  })

  test('F8: a purchased draw without coins fails atomically (no pet, no draw row, no ledger row)', async () => {
    const kid = freshMember('u_brokekid', 'brokekid')
    const pets = () => (db.query('SELECT COUNT(*) AS c FROM pets WHERE owner_id = ?').get(kid.userId) as any).c
    const draws = () => (db.query('SELECT COUNT(*) AS c FROM card_draws WHERE user_id = ?').get(kid.userId) as any).c
    const ledger = () => (db.query('SELECT COUNT(*) AS c FROM points_ledger WHERE user_id = ?').get(kid.userId) as any).c
    const before = { pets: pets(), draws: draws(), ledger: ledger() }
    for (let i = 0; i < 4; i++) {
      const res = await api('/api/v1/draws/roll', {
        method: 'POST',
        token: kid.token,
        key: `broke-draw-0${i}-xx`,
        body: { use: 'purchased' },
      })
      expect(res.status).toBeGreaterThanOrEqual(400)
      expect(res.json.error.code).toBe('INSUFFICIENT_SC')
    }
    expect({ pets: pets(), draws: draws(), ledger: ledger() }).toEqual(before)
  })

  test('outbox owner isolation: a replay stamped for another user is refused with no side effects', async () => {
    const kid = freshMember('u_ownerkid', 'ownerkid')
    const checkins = () => (db.query('SELECT COUNT(*) AS c FROM points_ledger WHERE user_id = ?').get(kid.userId) as any).c
    const before = checkins()

    // Queued by someone else, replayed under this child's session.
    const mismatch = await api('/api/v1/checkins', {
      method: 'POST',
      token: kid.token,
      key: 'owner-mismatch-01',
      headers: { 'x-replay-owner': 'u_tristan' },
      body: {},
    })
    expect(mismatch.status).toBe(409)
    expect(mismatch.json.error.code).toBe('OUTBOX_OWNER_MISMATCH')
    expect(checkins()).toBe(before)

    // Same key, same body, matching owner: the server accepts it (the key was never consumed).
    const match = await api('/api/v1/checkins', {
      method: 'POST',
      token: kid.token,
      key: 'owner-mismatch-01',
      headers: { 'x-replay-owner': kid.userId },
      body: {},
    })
    expect(match.status).toBe(200)
  })

  test('skeleton threshold is 72h: 71h is alive, 73h is a skeleton', async () => {
    const cfg = db.query("SELECT value FROM config WHERE key = 'pet.skeleton_after_hours'").get() as { value: string }
    expect(cfg.value).toBe('72')
    const setAge = (h: number) => {
      const t = new Date(Date.now() - h * 3_600_000).toISOString()
      db.query('UPDATE pets SET last_care_at = ?, last_chore_at = ?, hatched_at = ?, is_skeleton = 0, skeleton_since = NULL WHERE id = ?').run(t, t, t, tristanPetId)
    }
    setAge(71)
    const young = await api('/api/v1/me', { token: tokens.tristan })
    expect(young.json.data.activePet.isSkeleton).toBe(false)
    setAge(73)
    const old = await api('/api/v1/me', { token: tokens.tristan })
    expect(old.json.data.activePet.isSkeleton).toBe(true)
  })

  test('malformed percent-encoding in a path is a 400, not a 500', async () => {
    const res = await api('/api/v1/chores/%E0%A4%A', { token: tokens.tristan })
    expect(res.status).toBe(400)
  })

  test('must_change_pin is enforced server-side: only the PIN change (and sign-out) works until it is done', async () => {
    const kid = freshMember('u_forcekid', 'forcekid')
    db.query('UPDATE users SET must_change_pin = 1 WHERE id = ?').run(kid.userId)
    for (const path of ['/api/v1/me', '/api/v1/chores', '/api/v1/ledger']) {
      const res = await api(path, { token: kid.token })
      expect(res.status).toBe(403)
      expect(res.json.error.code).toBe('PIN_CHANGE_REQUIRED')
    }
    const same = await api('/api/v1/auth/pin', { method: 'POST', token: kid.token, body: { currentPin: '482916', newPin: '482916' } })
    expect(same.status).toBe(422)
    const changed = await api('/api/v1/auth/pin', { method: 'POST', token: kid.token, body: { currentPin: '482916', newPin: '620481' } })
    expect(changed.status).toBe(200)
    const me = await api('/api/v1/me', { token: kid.token })
    expect(me.status).toBe(200)
  })

  // Requirement change (login-simplification.md §6.1/§7, Joe-approved): there are no preassigned
  // PINs any more, so the old FIRST-RUN-PINS.txt is gone. Every original guarantee is kept and
  // tightened: documented defaults never verify (even with SEED_FIXED_PINS set), must_change_pin=1,
  // the one-time file is 0600, and no secret reaches stdout/stderr. New: seeded people are
  // `pending` (cannot sign in at all) and the one-time file now holds the owner setup code,
  // which verifies against the stored hash.
  test('production seeding is randomized: documented defaults never work, even with SEED_FIXED_PINS set; secrets are never printed', async () => {
    const { mkdtempSync, readFileSync, statSync, existsSync: exists, rmSync: rm } = require('node:fs')
    const { tmpdir } = require('node:os')
    const dir = mkdtempSync(join(tmpdir(), 'wch-seed-'))
    const dbPath = join(dir, 'seed.db')
    try {
      const proc = Bun.spawnSync(
        ['bun', '-e', "const m = await import('./server/src/db'); const d = m.getDb(); const rows = d.query('SELECT username, pin_hash, must_change_pin, login_state FROM users').all(); const hh = d.query('SELECT bootstrap_hash, claimed_at FROM household').get(); console.log(JSON.stringify({ users: rows.map((r) => ({ u: r.username, h: r.pin_hash, m: r.must_change_pin, s: r.login_state })), hh })); m.closeDb()"],
        {
          cwd: join(import.meta.dir, '..', '..'),
          env: { PATH: process.env.PATH || '', HOME: process.env.HOME || '', DB_PATH: dbPath, SEED_FIXED_PINS: '1', NODE_ENV: 'production' },
        },
      )
      const out = proc.stdout.toString()
      const err = proc.stderr.toString()
      expect(proc.exitCode).toBe(0)
      const jsonLine = out.split('\n').find((l: string) => l.startsWith('{"users"')) as string
      const parsed = JSON.parse(jsonLine) as { users: Array<{ u: string; h: string; m: number; s: string }>; hh: { bootstrap_hash: string; claimed_at: string | null } }
      const users = parsed.users
      expect(users).toHaveLength(5)
      for (const u of users) {
        expect(u.m).toBe(1)
        expect(u.s).toBe('pending')
        for (const weak of ['111111', '222222', '333333', '444444', '555555', '730111', '730222', '730333', '730444', '730555']) {
          expect(Bun.password.verifySync(weak, u.h)).toBe(false)
        }
      }
      expect(exists(join(dir, 'FIRST-RUN-PINS.txt'))).toBe(false)
      // The one-time owner setup file exists, is owner-only, and its code matches the stored hash; it was never printed.
      const file = join(dir, 'HOUSEHOLD-BOOTSTRAP.txt')
      expect(statSync(file).mode & 0o777).toBe(0o600)
      const code = readFileSync(file, 'utf8').split('\n').find((l: string) => /^[A-Z0-9]{5}(-[A-Z0-9]{5}){4}$/.test(l.trim()))!.trim()
      expect(code).toBeTruthy()
      const { hashCode } = require('./household')
      expect(parsed.hh.bootstrap_hash).toBe(hashCode(code))
      expect(parsed.hh.claimed_at).toBeNull()
      expect(out.includes(code) || err.includes(code)).toBe(false)
      expect(out.includes(code.replace(/-/g, '')) || err.includes(code.replace(/-/g, ''))).toBe(false)
    } finally {
      rm(dir, { recursive: true, force: true })
    }
  })
})

describe('admin codes contract', () => {
  test('GET /admin/codes exposes `awards` (what the admin client reads) alongside `rewards`', async () => {
    const res = await api('/api/v1/admin/codes', { token: tokens.joseph })
    expect(res.status).toBe(200)
    expect(res.json.data.length).toBeGreaterThan(0)
    for (const c of res.json.data) {
      expect(c.awards).toEqual(c.rewards)
      expect(typeof c.awards.sc).toBe('number')
    }
  })
})
