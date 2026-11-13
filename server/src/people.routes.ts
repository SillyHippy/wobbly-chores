/**
 * Household claim, invites, owner recovery, parent People management, lost-device revoke.
 * Direction: reports/login-simplification.md (sections 6-8, tests T1-T29).
 *
 * Secrets (setup code, invite codes, recovery codes) are high-entropy, stored only as
 * SHA-256 hashes, burned atomically on use, never logged, never put in audit rows.
 * Plaintext leaves the server exactly once, in the response that created it.
 */
import type { Database } from 'bun:sqlite'
import { timingSafeEqual } from 'node:crypto'
import {
  createSession,
  hashPin,
  isParentRole,
  requireAuth,
  requireRole,
  requireStepUp,
  revokeOtherSessions,
  type AuthContext,
  type UserRow,
} from './auth'
import { audit, getConfigInt } from './economy'
import {
  clientIp,
  deleteBootstrapFile,
  getHousehold,
  hashCode,
  normalizeCode,
  randomCode,
  rateLimit,
} from './household'
import { ApiError, isoNow, jsonResponse, newId } from './http'
import { activePet } from './pets'
import { route, type Ctx, type Route } from './router'
import { userSummary } from './routes'

const WINDOW_MS = 15 * 60_000
const RECOVERY_CODE_COUNT = 8
const ACCENTS = ['#6C5CE7', '#49A6FF', '#2FD3B4', '#FF7BB0', '#FF6B3D', '#F5A524', '#8B5CF6', '#22C55E']

interface InviteRow {
  id: string
  code_hash: string
  role: 'member' | 'coadmin'
  user_id: string | null
  purpose: 'join' | 'replace'
  suggested_name: string | null
  created_by: string
  created_at: string
  expires_at: string
  used_at: string | null
  used_by: string | null
  canceled_at: string | null
}

/* ------------------------------------------------------------- validation */

function validPin(body: Record<string, any>, field = 'pin'): string {
  const pin = typeof body[field] === 'string' ? body[field].trim() : ''
  if (!/^\d{6,12}$/.test(pin)) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'Your PIN must be 6 to 12 digits.', { fields: { [field]: 'digits 6-12' } })
  }
  if (/^(\d)\1+$/.test(pin) || '0123456789012'.includes(pin) || '9876543210987'.includes(pin)) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'That PIN is too easy to guess. Try a different one.', { fields: { [field]: 'weak' } })
  }
  return pin
}

function validName(body: Record<string, any>, field = 'displayName'): string {
  const raw = typeof body[field] === 'string' ? body[field] : ''
  // eslint-disable-next-line no-control-regex
  const name = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim()
  if (name.length < 1 || name.length > 32) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'Pick a name between 1 and 32 letters.', { fields: { [field]: 'length 1-32' } })
  }
  return name
}

function validAvatar(body: Record<string, any>): string | null {
  const raw = body.avatarKey
  if (raw === undefined || raw === null || raw === '') return null
  if (typeof raw !== 'string' || !/^av_[a-z0-9_]{2,24}$/.test(raw)) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'Pick one of the avatars.', { fields: { avatarKey: 'invalid' } })
  }
  return raw
}

function uniqueUsername(db: Database, displayName: string): string {
  let base = displayName
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 20)
  if (base.length < 2) base = `kid${base}`
  const taken = db.query('SELECT 1 FROM users WHERE username = ? COLLATE NOCASE')
  if (!taken.get(base)) return base
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base}${i}`
    if (!taken.get(candidate)) return candidate
  }
  return `${base}${Date.now().toString(36)}`
}

function sameHash(a: string, b: string): boolean {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  return ab.length === bb.length && timingSafeEqual(ab, bb)
}

function limitPublic(ctx: Ctx, kind: string, perIp: number, global: number): void {
  const ip = clientIp(ctx.req) ?? 'unknown'
  rateLimit(`${kind}:ip:${ip}`, perIp, WINDOW_MS)
  rateLimit(`${kind}:global`, global, WINDOW_MS)
}

/* ---------------------------------------------------------------- helpers */

function loginPayload(ctx: Ctx, user: UserRow, extra: Record<string, unknown> = {}) {
  const { token, session } = createSession(ctx.db, user, {
    deviceId: ctx.body.deviceId ?? ctx.req.headers.get('x-device-id') ?? null,
    deviceLabel: typeof ctx.body.deviceLabel === 'string' ? ctx.body.deviceLabel.slice(0, 64) : null,
    userAgent: ctx.userAgent,
    ip: ctx.ip,
  })
  return {
    token,
    expiresAt: session.expires_at,
    // No routine background lock any more (login-simplification.md §6.4); 0 = never.
    idleLockSeconds: 0,
    user: userSummary(user),
    username: user.username,
    requiresPetSetup: !activePet(ctx.db, user.id),
    requiresPinChange: false,
    ...extra,
  }
}

function issueRecoveryCodes(db: Database, userId: string): string[] {
  const now = isoNow()
  db.query('DELETE FROM recovery_codes WHERE user_id = ?').run(userId)
  const codes: string[] = []
  const insert = db.query('INSERT INTO recovery_codes (id, user_id, code_hash, created_at, used_at) VALUES (?, ?, ?, ?, NULL)')
  for (let i = 0; i < RECOVERY_CODE_COUNT; i++) {
    const code = randomCode(3)
    codes.push(code)
    insert.run(newId('rc'), userId, hashCode(code), now)
  }
  return codes
}

function findUsableInvite(db: Database, code: unknown): InviteRow | null {
  if (normalizeCode(code).length < 10) return null
  const row = db.query('SELECT * FROM invites WHERE code_hash = ?').get(hashCode(code)) as InviteRow | null
  if (!row || row.used_at || row.canceled_at || row.expires_at <= isoNow()) return null
  return row
}

function invalidInvite(): never {
  throw new ApiError(404, 'INVITE_INVALID', "That code didn't work. Ask a parent for a new one.")
}

function isOwner(db: Database, userId: string): boolean {
  return getHousehold(db)?.owner_user_id === userId
}

function getUser(db: Database, id: string): UserRow | null {
  return db.query('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').get(id) as UserRow | null
}

function inviteView(row: InviteRow, db: Database) {
  const bound = row.user_id ? getUser(db, row.user_id) : null
  return {
    id: row.id,
    role: row.role,
    purpose: row.purpose,
    userId: row.user_id,
    boundDisplayName: bound?.display_name ?? null,
    suggestedName: row.suggested_name,
    createdBy: row.created_by,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  }
}

/** Who may manage whom. Nobody manages the owner through People; co-admins manage kids only. */
function assertCanManage(db: Database, actor: AuthContext, target: UserRow): void {
  if (target.role === 'admin' || isOwner(db, target.id)) {
    throw new ApiError(403, 'OWNER_PROTECTED', 'The household owner uses their recovery codes instead.')
  }
  if (actor.user.role === 'coadmin' && target.role !== 'member') {
    throw new ApiError(403, 'INSUFFICIENT_ROLE', 'Only the household owner can manage grown-up accounts.')
  }
}

/** B3: adding/replacing/locking out people is the owner's job; co-admins run the day-to-day. */
function assertOwnerForPeople(actor: AuthContext): void {
  if (actor.user.role !== 'admin') {
    throw new ApiError(403, 'OWNER_ONLY', 'Only the household owner can change who is in the family.')
  }
}

function mintInvite(
  ctx: Ctx,
  actor: AuthContext,
  input: { role: 'member' | 'coadmin'; userId: string | null; purpose: 'join' | 'replace'; suggestedName: string | null },
) {
  const db = ctx.db
  const ttlHours = getConfigInt(db, 'invite.ttl_hours', 72)
  const code = randomCode(3)
  const now = isoNow()
  const expiresAt = new Date(Date.now() + Math.max(1, Math.min(ttlHours, 24 * 14)) * 3_600_000).toISOString()
  const id = newId('inv')
  if (input.userId) {
    // One live invite per person: an older unused one is burned.
    db.query('UPDATE invites SET canceled_at = ? WHERE user_id = ? AND used_at IS NULL AND canceled_at IS NULL').run(now, input.userId)
  }
  db.query(
    `INSERT INTO invites (id, code_hash, role, user_id, purpose, suggested_name, created_by, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, hashCode(code), input.role, input.userId, input.purpose, input.suggestedName, actor.user.id, now, expiresAt)
  audit(db, {
    actorId: actor.user.id,
    actorRole: actor.user.role,
    action: input.purpose === 'replace' ? 'people.replace_invite' : 'people.invite_created',
    entityType: 'invite',
    entityId: id,
    after: { role: input.role, userId: input.userId, expiresAt },
    requestId: ctx.requestId,
    localDay: ctx.localDay,
  })
  const row = db.query('SELECT * FROM invites WHERE id = ?').get(id) as InviteRow
  return { invite: inviteView(row, db), code, joinPath: `/#/join?code=${encodeURIComponent(code)}` }
}

/* ----------------------------------------------------------------- routes */

export const peopleRoutes: Route[] = [
  // --- owner claim (public, gated by the private setup code) ---------------
  route('POST', '/api/v1/auth/claim', (ctx) => {
    limitPublic(ctx, 'claim', 5, 30)
    const fail = (): never => {
      // Same answer whether the household is unclaimed, claimed, or the code is wrong (T1).
      throw new ApiError(401, 'INVALID_CREDENTIALS', "That setup code didn't work.")
    }
    const code = normalizeCode(ctx.body.setupCode)
    const hh = getHousehold(ctx.db)
    if (!code || !hh || !hh.bootstrap_hash || hh.bootstrap_used_at) fail()
    if (!sameHash(hashCode(code), hh!.bootstrap_hash!)) fail()
    const displayName = validName(ctx.body)
    const pin = validPin(ctx.body)
    const avatarKey = validAvatar(ctx.body)

    const db = ctx.db
    let ownerId = ''
    let recoveryCodes: string[] = []
    const tx = db.transaction(() => {
      const now = isoNow()
      // Atomic consume: two racing claims with the same code cannot both win (T3).
      const consumed = db
        .query('UPDATE household SET bootstrap_used_at = ?, bootstrap_hash = NULL WHERE id = 1 AND bootstrap_hash = ? AND bootstrap_used_at IS NULL')
        .run(now, hh!.bootstrap_hash)
      if (Number(consumed.changes) !== 1) fail()

      let owner = hh!.owner_user_id ? getUser(db, hh!.owner_user_id) : null
      if (!owner || owner.role !== 'admin') {
        // New install with no admin row: create the owner account now.
        const id = newId('u')
        db.query(
          `INSERT INTO users (id, username, display_name, role, pin_hash, pin_algo, pin_updated_at, accent_color, created_at, updated_at)
           VALUES (?, ?, ?, 'admin', ?, 'argon2id', ?, ?, ?, ?)`,
        ).run(id, uniqueUsername(db, displayName), displayName, hashPin(pin), now, ACCENTS[4], now, now)
        db.query('INSERT OR IGNORE INTO streaks (user_id, current_len, longest_len, updated_at) VALUES (?, 0, 0, ?)').run(id, now)
        owner = getUser(db, id)
      }
      ownerId = owner!.id
      db.query(
        `UPDATE users SET display_name = ?, avatar_key = COALESCE(?, avatar_key), pin_hash = ?, pin_algo = 'argon2id',
           pin_updated_at = ?, pin_failed_count = 0, pin_locked_until = NULL, must_change_pin = 0,
           login_state = 'active', is_active = 1, updated_at = ? WHERE id = ?`,
      ).run(displayName, avatarKey, hashPin(pin), now, now, ownerId)
      db.query('UPDATE household SET owner_user_id = ?, claimed_at = COALESCE(claimed_at, ?) WHERE id = 1').run(ownerId, now)
      revokeOtherSessions(db, ownerId, null, 'pin_reset')
      recoveryCodes = issueRecoveryCodes(db, ownerId)
      audit(db, {
        actorId: ownerId,
        actorRole: 'admin',
        action: 'household.claimed',
        entityType: 'household',
        entityId: '1',
        requestId: ctx.requestId,
        localDay: ctx.localDay,
        ip: ctx.ip,
      })
    })
    tx()
    deleteBootstrapFile()
    const owner = getUser(db, ownerId)!
    return jsonResponse(loginPayload(ctx, owner, { recoveryCodes }), ctx.requestId)
  }, { public: true }),

  // --- invite check / accept (public, one-use code) -----------------------
  route('POST', '/api/v1/auth/invite/check', (ctx) => {
    limitPublic(ctx, 'invite', 20, 200)
    const row = findUsableInvite(ctx.db, ctx.body.code)
    if (!row) invalidInvite()
    const bound = row!.user_id ? getUser(ctx.db, row!.user_id) : null
    return jsonResponse(
      {
        valid: true,
        role: row!.role,
        purpose: row!.purpose,
        // An editable default only; the person may type any name they like.
        suggestedName: bound?.display_name ?? row!.suggested_name ?? null,
        avatarKey: bound?.avatar_key ?? null,
        expiresAt: row!.expires_at,
      },
      ctx.requestId,
    )
  }, { public: true }),

  route('POST', '/api/v1/auth/invite/accept', (ctx) => {
    limitPublic(ctx, 'invite', 20, 200)
    const row = findUsableInvite(ctx.db, ctx.body.code)
    if (!row) invalidInvite()
    const displayName = validName(ctx.body)
    const pin = validPin(ctx.body)
    const avatarKey = validAvatar(ctx.body)
    const db = ctx.db
    let userId = ''
    const tx = db.transaction(() => {
      const now = isoNow()
      const burned = db
        .query('UPDATE invites SET used_at = ? WHERE id = ? AND used_at IS NULL AND canceled_at IS NULL AND expires_at > ?')
        .run(now, row!.id, now)
      if (Number(burned.changes) !== 1) invalidInvite()
      if (row!.user_id) {
        const target = getUser(db, row!.user_id)
        // A bound invite can never enroll the owner or change anyone's role.
        if (!target || target.role === 'admin' || target.role !== row!.role) invalidInvite()
        userId = target!.id
        db.query(
          `UPDATE users SET display_name = ?, avatar_key = COALESCE(?, avatar_key), pin_hash = ?, pin_algo = 'argon2id',
             pin_updated_at = ?, pin_failed_count = 0, pin_locked_until = NULL, must_change_pin = 0,
             login_state = 'active', is_active = 1, updated_at = ? WHERE id = ?`,
        ).run(displayName, avatarKey, hashPin(pin), now, now, userId)
        // The lost/old device's sessions die with the old credentials (T22/T23).
        revokeOtherSessions(db, userId, null, 'pin_reset')
      } else {
        userId = newId('u')
        // Role comes ONLY from the invite row: member or coadmin, never admin (T9).
        db.query(
          `INSERT INTO users (id, username, display_name, role, pin_hash, pin_algo, pin_updated_at, avatar_key, accent_color,
                              must_change_pin, login_state, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'argon2id', ?, ?, ?, 0, 'active', ?, ?)`,
        ).run(
          userId,
          uniqueUsername(db, displayName),
          displayName,
          row!.role,
          hashPin(pin),
          now,
          avatarKey,
          ACCENTS[Math.floor(Math.random() * ACCENTS.length)],
          now,
          now,
        )
        db.query('INSERT OR IGNORE INTO streaks (user_id, current_len, longest_len, updated_at) VALUES (?, 0, 0, ?)').run(userId, now)
      }
      db.query('UPDATE invites SET used_by = ? WHERE id = ?').run(userId, row!.id)
      audit(db, {
        actorId: userId,
        actorRole: row!.role,
        action: 'people.invite_accepted',
        entityType: 'invite',
        entityId: row!.id,
        after: { userId, role: row!.role, purpose: row!.purpose },
        requestId: ctx.requestId,
        localDay: ctx.localDay,
        ip: ctx.ip,
      })
    })
    tx()
    return jsonResponse(loginPayload(ctx, getUser(db, userId)!), ctx.requestId)
  }, { public: true }),

  // --- owner recovery with a printed recovery code (public, rate-limited) --
  route('POST', '/api/v1/auth/recover', (ctx) => {
    limitPublic(ctx, 'recover', 5, 20)
    const fail = (): never => {
      throw new ApiError(401, 'INVALID_CREDENTIALS', "That recovery code didn't work.")
    }
    const hh = getHousehold(ctx.db)
    if (!hh?.claimed_at || !hh.owner_user_id || normalizeCode(ctx.body.recoveryCode).length < 10) fail()
    const pin = validPin(ctx.body)
    const db = ctx.db
    const ownerId = hh!.owner_user_id!
    let remaining = 0
    const tx = db.transaction(() => {
      const now = isoNow()
      const used = db
        .query('UPDATE recovery_codes SET used_at = ? WHERE user_id = ? AND code_hash = ? AND used_at IS NULL')
        .run(now, ownerId, hashCode(ctx.body.recoveryCode))
      if (Number(used.changes) !== 1) fail()
      db.query(
        `UPDATE users SET pin_hash = ?, pin_algo = 'argon2id', pin_updated_at = ?, pin_failed_count = 0,
           pin_locked_until = NULL, must_change_pin = 0, login_state = 'active', updated_at = ? WHERE id = ?`,
      ).run(hashPin(pin), now, now, ownerId)
      revokeOtherSessions(db, ownerId, null, 'pin_reset')
      remaining = (db.query('SELECT COUNT(*) AS c FROM recovery_codes WHERE user_id = ? AND used_at IS NULL').get(ownerId) as { c: number }).c
      audit(db, {
        actorId: ownerId,
        actorRole: 'admin',
        action: 'household.owner_recovered',
        entityType: 'user',
        entityId: ownerId,
        after: { recoveryCodesLeft: remaining },
        requestId: ctx.requestId,
        localDay: ctx.localDay,
        ip: ctx.ip,
      })
    })
    tx()
    return jsonResponse(loginPayload(ctx, getUser(db, ownerId)!, { recoveryCodesLeft: remaining }), ctx.requestId)
  }, { public: true }),

  // --- parent: people overview (no secrets) ---------------------------------
  route('GET', '/api/v1/admin/users', (ctx) => {
    requireRole(ctx, ['admin', 'coadmin'])
    const hh = getHousehold(ctx.db)
    const rows = ctx.db
      .query(
        `SELECT * FROM users WHERE deleted_at IS NULL
         ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'coadmin' THEN 1 ELSE 2 END, created_at ASC`,
      )
      .all() as UserRow[]
    return jsonResponse(
      rows.map((u) => ({
        id: u.id,
        username: u.username,
        displayName: u.display_name,
        role: u.role,
        accentColor: u.accent_color,
        avatarKey: u.avatar_key,
        isActive: u.is_active === 1,
        chatOptIn: u.chat_opt_in === 1,
        loginState: u.login_state ?? 'active',
        isOwner: hh?.owner_user_id === u.id,
        rewardMode: (u as any).reward_mode ?? 'both',
        lastLoginAt: u.last_login_at,
      })),
      ctx.requestId,
    )
  }, { parent: true }),

  route('GET', '/api/v1/admin/people', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    const db = ctx.db
    const hh = getHousehold(db)
    const now = isoNow()
    const users = db
      .query(
        `SELECT * FROM users WHERE deleted_at IS NULL
         ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'coadmin' THEN 1 ELSE 2 END, created_at ASC`,
      )
      .all() as UserRow[]
    const sessions = db
      .query(
        `SELECT id, user_id, device_label, user_agent, issued_at, last_seen_at, expires_at FROM sessions
         WHERE revoked_at IS NULL AND expires_at > ? ORDER BY last_seen_at DESC`,
      )
      .all(now) as Array<Record<string, string>>
    const invites = db
      .query('SELECT * FROM invites WHERE used_at IS NULL AND canceled_at IS NULL AND expires_at > ? ORDER BY created_at DESC')
      .all(now) as InviteRow[]
    const recoveryLeft = hh?.owner_user_id === auth.user.id
      ? (db.query('SELECT COUNT(*) AS c FROM recovery_codes WHERE user_id = ? AND used_at IS NULL').get(auth.user.id) as { c: number }).c
      : null
    return jsonResponse(
      {
        household: { claimed: !!hh?.claimed_at, ownerUserId: hh?.owner_user_id ?? null, recoveryCodesLeft: recoveryLeft },
        me: { id: auth.user.id, role: auth.user.role, isOwner: hh?.owner_user_id === auth.user.id, sessionId: auth.session.id },
        users: users.map((u) => ({
          id: u.id,
          username: u.username,
          displayName: u.display_name,
          role: u.role,
          avatarKey: u.avatar_key,
          accentColor: u.accent_color,
          isActive: u.is_active === 1,
          loginState: u.login_state ?? 'active',
          isOwner: hh?.owner_user_id === u.id,
        rewardMode: (u as any).reward_mode ?? 'both',
          lastLoginAt: u.last_login_at,
          sessions: sessions
            .filter((s) => s.user_id === u.id)
            .map((s) => ({
              id: s.id,
              deviceLabel: s.device_label || null,
              userAgent: s.user_agent ? s.user_agent.slice(0, 80) : null,
              issuedAt: s.issued_at,
              lastSeenAt: s.last_seen_at,
              expiresAt: s.expires_at,
              current: s.id === auth.session.id,
            })),
        })),
        invites: invites.map((i) => inviteView(i, db)),
      },
      ctx.requestId,
    )
  }, { parent: true }),

  // --- parent: invites (step-up) ---------------------------------------------
  route('POST', '/api/v1/admin/invites', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    const role = ctx.body.role === 'coadmin' ? 'coadmin' : ctx.body.role === 'member' || ctx.body.role === undefined ? 'member' : null
    if (!role) throw new ApiError(422, 'VALIDATION_FAILED', 'An invite is for a kid or a grown-up helper.', { fields: { role: 'member|coadmin' } })
    if (role === 'coadmin' && auth.user.role !== 'admin') {
      throw new ApiError(403, 'INSUFFICIENT_ROLE', 'Only the household owner can invite another grown-up.')
    }
    const userId = ctx.body.userId ? String(ctx.body.userId) : null
    if (userId) {
      const target = getUser(ctx.db, userId)
      if (!target) throw new ApiError(404, 'NOT_FOUND', 'That person is not in this household.')
      assertCanManage(ctx.db, auth, target)
      if (target.role !== role) throw new ApiError(422, 'VALIDATION_FAILED', "That invite type doesn't match that person.")
    }
    const suggestedName = ctx.body.suggestedName ? validName(ctx.body, 'suggestedName') : null
    assertOwnerForPeople(auth)
    requireStepUp(ctx.db, auth, ctx.req, 'people.invite', userId)
    return jsonResponse(mintInvite(ctx, auth, { role, userId, purpose: 'join', suggestedName }), ctx.requestId, 201)
  }, { parent: true }),

  route('POST', '/api/v1/admin/invites/:id/cancel', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    const row = ctx.db.query('SELECT * FROM invites WHERE id = ?').get(ctx.params.id) as InviteRow | null
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'That invite is gone.')
    if (row.role === 'coadmin' && auth.user.role !== 'admin') {
      throw new ApiError(403, 'INSUFFICIENT_ROLE', 'Only the household owner can cancel a grown-up invite.')
    }
    assertOwnerForPeople(auth)
    requireStepUp(ctx.db, auth, ctx.req, 'people.invite_cancel', row.id)
    const res = ctx.db.query('UPDATE invites SET canceled_at = ? WHERE id = ? AND used_at IS NULL AND canceled_at IS NULL').run(isoNow(), row.id)
    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'people.invite_canceled',
      entityType: 'invite',
      entityId: row.id,
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })
    return jsonResponse({ canceled: Number(res.changes) === 1 }, ctx.requestId)
  }, { parent: true }),

  // --- parent: revoke one device session (step-up) ------------------------
  route('POST', '/api/v1/admin/sessions/:id/revoke', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    const row = ctx.db.query('SELECT id, user_id, revoked_at FROM sessions WHERE id = ?').get(ctx.params.id) as
      | { id: string; user_id: string; revoked_at: string | null }
      | null
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'That device session is gone.')
    if (row.id === auth.session.id) throw new ApiError(422, 'VALIDATION_FAILED', 'Use Sign out for this device.')
    const target = getUser(ctx.db, row.user_id)
    if (!target) throw new ApiError(404, 'NOT_FOUND', 'That person is not in this household.')
    if (target.id !== auth.user.id) {
      assertCanManage(ctx.db, auth, target)
      assertOwnerForPeople(auth) // a co-admin may still sign out their own other devices
    }
    requireStepUp(ctx.db, auth, ctx.req, 'people.revoke', row.id)
    ctx.db.query("UPDATE sessions SET revoked_at = ?, revoked_reason = 'admin' WHERE id = ? AND revoked_at IS NULL").run(isoNow(), row.id)
    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'people.session_revoked',
      entityType: 'session',
      entityId: row.id,
      after: { userId: target.id },
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })
    return jsonResponse({ revoked: true }, ctx.requestId)
  }, { parent: true }),

  // --- parent: lost device -> revoke everything + replacement invite ------
  route('POST', '/api/v1/admin/users/:id/lost-device', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    const target = getUser(ctx.db, ctx.params.id)
    if (!target) throw new ApiError(404, 'NOT_FOUND', 'That person is not in this household.')
    assertCanManage(ctx.db, auth, target)
    assertOwnerForPeople(auth)
    requireStepUp(ctx.db, auth, ctx.req, 'people.lost_device', target.id)
    const db = ctx.db
    let result: ReturnType<typeof mintInvite> | null = null
    let revoked = 0
    db.transaction(() => {
      revoked = revokeOtherSessions(db, target.id, null, 'admin')
      // PIN-only sign-in on a new phone is not enough after a loss (someone may know the
      // PIN): the person comes back through the replacement invite (§8.1).
      db.query("UPDATE users SET login_state = 'invite_only', updated_at = ? WHERE id = ?").run(isoNow(), target.id)
      result = mintInvite(ctx, auth, { role: target.role as 'member' | 'coadmin', userId: target.id, purpose: 'replace', suggestedName: null })
      audit(db, {
        actorId: auth.user.id,
        actorRole: auth.user.role,
        action: 'people.lost_device',
        entityType: 'user',
        entityId: target.id,
        after: { sessionsRevoked: revoked },
        requestId: ctx.requestId,
        localDay: ctx.localDay,
      })
    })()
    return jsonResponse({ sessionsRevoked: revoked, ...(result as unknown as object) }, ctx.requestId)
  }, { parent: true }),

  // --- owner: rotate recovery codes (step-up) -----------------------------
  route('POST', '/api/v1/admin/recovery-codes', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    if (!isOwner(ctx.db, auth.user.id)) {
      throw new ApiError(403, 'OWNER_ONLY', 'Only the household owner has recovery codes.')
    }
    requireStepUp(ctx.db, auth, ctx.req, 'people.recovery_codes', null)
    const codes = issueRecoveryCodes(ctx.db, auth.user.id)
    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'household.recovery_rotated',
      entityType: 'household',
      entityId: '1',
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })
    return jsonResponse({ recoveryCodes: codes }, ctx.requestId)
  }, { parent: true }),
]

export { isParentRole, requireAuth }
