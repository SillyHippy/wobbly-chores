/**
 * PIN sessions and admin step-up tokens.
 *
 * The raw session token is never stored — only its SHA-256. Step-up tokens are
 * short-lived, single-use, and bound to (user, session, action, entity).
 */
import type { Database } from 'bun:sqlite'
import { randomBytes } from 'node:crypto'
import { ApiError, isoNow, newId, sha256Hex } from './http'

export interface SessionRow {
  id: string
  user_id: string
  device_id: string | null
  issued_at: string
  last_seen_at?: string
  expires_at: string
  idle_lock_at: string | null
  admin_step_up_until: string | null
  revoked_at: string | null
}

export interface UserRow {
  id: string
  username: string
  display_name: string
  role: 'admin' | 'coadmin' | 'member'
  pin_hash: string
  pin_algo: string
  pin_failed_count: number
  pin_locked_until: string | null
  must_change_pin: number
  avatar_key: string | null
  accent_color: string
  birth_year: number | null
  chat_opt_in: number
  quiet_hours_start: string | null
  quiet_hours_end: string | null
  push_enabled: number
  is_active: number
  multi_pet_unlocked: number
  tier_carry_key: string | null
  tier_carry_until: string | null
  grandfathered_store_until: string | null
  last_login_at: string | null
  created_at: string
  /** active | pending (not yet claimed / joined) | invite_only (lost device: needs a replacement invite). */
  login_state?: string
}

export interface AuthContext {
  session: SessionRow
  user: UserRow
}

export function hashPin(pin: string): string {
  return Bun.password.hashSync(pin, { algorithm: 'argon2id', memoryCost: 19456, timeCost: 2 })
}

export function verifyPin(pin: string, hash: string): boolean {
  try {
    return Bun.password.verifySync(pin, hash)
  } catch {
    return false
  }
}

function cfgInt(db: Database, key: string, fallback: number): number {
  const row = db.query('SELECT value FROM config WHERE key = ?').get(key) as { value: string } | null
  const n = Number(row?.value)
  return Number.isFinite(n) ? n : fallback
}

export function createSession(
  db: Database,
  user: UserRow,
  opts: { deviceId?: string | null; deviceLabel?: string | null; userAgent?: string | null; ip?: string | null } = {},
): { token: string; session: SessionRow } {
  const ttlDays = cfgInt(db, 'session.ttl_days', 30)
  const token = `wch_${randomBytes(32).toString('base64url')}`
  const now = new Date()
  const expires = new Date(now.getTime() + ttlDays * 86_400_000).toISOString()
  const id = newId('sess')

  db.query(
    `INSERT INTO sessions (id, user_id, token_hash, device_id, device_label, user_agent, ip,
                           issued_at, last_seen_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    user.id,
    sha256Hex(token),
    opts.deviceId ?? null,
    opts.deviceLabel ?? null,
    opts.userAgent ?? null,
    opts.ip ?? null,
    now.toISOString(),
    now.toISOString(),
    expires,
  )

  db.query('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?').run(now.toISOString(), now.toISOString(), user.id)

  return {
    token,
    session: {
      id,
      user_id: user.id,
      device_id: opts.deviceId ?? null,
      issued_at: now.toISOString(),
      expires_at: expires,
      idle_lock_at: null,
      admin_step_up_until: null,
      revoked_at: null,
    },
  }
}

export const SESSION_ABSOLUTE_CAP_DAYS = 90

export function isParentRole(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'coadmin'
}

/** Resolve `Authorization: Bearer wch_…` to a live session + user. */
export function resolveAuth(db: Database, req: Request): AuthContext | null {
  const header = req.headers.get('authorization') || ''
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  if (!match) return null
  const token = match[1].trim()
  if (!token.startsWith('wch_')) return null

  const session = db
    .query('SELECT * FROM sessions WHERE token_hash = ?')
    .get(sha256Hex(token)) as SessionRow | null
  if (!session) return null
  if (session.revoked_at) return null
  if (session.expires_at <= isoNow()) return null

  const user = db.query('SELECT * FROM users WHERE id = ?').get(session.user_id) as UserRow | null
  if (!user || !user.is_active) return null
  // A person who has not claimed/joined yet, or whose device was reported lost, has no
  // usable session even if an old token survived somewhere.
  if (user.login_state && user.login_state !== 'active') return null

  // Touch last_seen_at at most once a minute (compare against last_seen_at, not issued_at).
  const nowMs = Date.now()
  const lastSeen = new Date(session.last_seen_at || session.issued_at).getTime()
  if (!Number.isFinite(lastSeen) || nowMs - lastSeen > 60_000) {
    // Sliding expiry: "sign in once, stay signed in". When less than half the TTL is left,
    // extend to now + TTL, capped at an absolute 90 days from issue.
    const ttlMs = cfgInt(db, 'session.ttl_days', 30) * 86_400_000
    const capMs = new Date(session.issued_at).getTime() + SESSION_ABSOLUTE_CAP_DAYS * 86_400_000
    const expMs = new Date(session.expires_at).getTime()
    let expires = session.expires_at
    if (expMs - nowMs < ttlMs / 2) {
      const next = Math.min(nowMs + ttlMs, capMs)
      if (next > expMs) expires = new Date(next).toISOString()
    }
    db.query('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?').run(isoNow(), expires, session.id)
    session.expires_at = expires
  }

  return { session, user }
}

export function requireAuth(ctx: { auth: AuthContext | null }): AuthContext {
  if (!ctx.auth) throw new ApiError(401, 'AUTH_REQUIRED', 'Please sign in first.')
  return ctx.auth
}

export function requireRole(ctx: { auth: AuthContext | null }, roles: Array<'admin' | 'coadmin' | 'member'> = ['admin', 'coadmin']): AuthContext {
  const auth = requireAuth(ctx)
  if (!roles.includes(auth.user.role)) {
    throw new ApiError(403, 'INSUFFICIENT_ROLE', 'Only a parent can do that.')
  }
  return auth
}

/**
 * Admin power split (red-team B3). The household owner (role 'admin') is the super admin: economy
 * config, grants (including to self, audited), people / reward settings, prize CRUD, cash settlement.
 * A co-admin runs the day-to-day (review queue, chores, codes, reminders, fulfilment) and is refused here.
 */
export function requireSuperAdmin(ctx: { auth: AuthContext | null }): AuthContext {
  const auth = requireRole(ctx, ['admin', 'coadmin'])
  if (auth.user.role !== 'admin') {
    throw new ApiError(403, 'OWNER_ONLY', 'Only the household owner can do that.')
  }
  return auth
}

/**
 * Step-up that accepts any of several action names (used where the client and older callers
 * name the same act differently, e.g. fulfilment: 'prize.fulfil' / 'redemption.fulfill').
 */
export function requireStepUpAny(
  db: Database,
  auth: AuthContext,
  req: Request,
  actions: string[],
  entityId: string | null = null,
): void {
  const token = req.headers.get('x-step-up')?.trim()
  if (!token) throw new ApiError(403, 'STEP_UP_REQUIRED', 'A parent approval is needed for that.')
  const row = db.query('SELECT action FROM step_up_tokens WHERE token_hash = ?').get(sha256Hex(token)) as { action: string } | null
  const action = row && actions.includes(row.action) ? row.action : actions[0]!
  requireStepUp(db, auth, req, action, entityId)
}

/** Does this session currently carry a step-up window? */
export function hasStepUpWindow(auth: AuthContext): boolean {
  return !!(auth.session.admin_step_up_until && auth.session.admin_step_up_until > isoNow())
}

export function issueStepUpToken(
  db: Database,
  auth: AuthContext,
  action: string,
  entityId: string | null,
): { stepUpToken: string; expiresAt: string } {
  const ttlMin = cfgInt(db, 'admin.step_up_ttl_minutes', 15)
  const token = `sup_${randomBytes(24).toString('base64url')}`
  const expiresAt = new Date(Date.now() + ttlMin * 60_000).toISOString()
  db.query(
    `INSERT INTO step_up_tokens (token_hash, user_id, session_id, action, entity_id, expires_at, used_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`,
  ).run(sha256Hex(token), auth.user.id, auth.session.id, action, entityId, expiresAt, isoNow())
  db.query('UPDATE sessions SET admin_step_up_until = ? WHERE id = ?').run(expiresAt, auth.session.id)
  return { stepUpToken: token, expiresAt }
}

/**
 * Admin mutation gate. Every role must present a live, single-use `X-Step-Up`
 * token for the exact action (and entity, when the route has one). The primary
 * admin self-approves by re-entering their PIN at `POST /admin/step-up`; that is
 * the contract in API-ROUTES.md:156 and SECURITY-AND-AUTH.md §7. A bare session
 * token is never enough — the passed-around-phone case is exactly the threat.
 */
export function requireStepUp(
  db: Database,
  auth: AuthContext,
  req: Request,
  action: string,
  entityId: string | null = null,
): void {
  const token = req.headers.get('x-step-up')?.trim()
  if (!token) throw new ApiError(403, 'STEP_UP_REQUIRED', 'A parent approval is needed for that.')

  const row = db
    .query('SELECT * FROM step_up_tokens WHERE token_hash = ?')
    .get(sha256Hex(token)) as
    | {
        token_hash: string
        user_id: string
        session_id: string | null
        action: string
        entity_id: string | null
        expires_at: string
        used_at: string | null
      }
    | null

  if (!row || row.used_at || row.expires_at <= isoNow()) {
    throw new ApiError(410, 'STEP_UP_EXPIRED', 'That approval expired. Ask a parent again.')
  }
  if (row.user_id !== auth.user.id) {
    throw new ApiError(403, 'STEP_UP_DENIED', 'That approval belongs to someone else.')
  }
  // Bound to the session that minted it: a token must not survive logout/re-login.
  if (row.session_id && row.session_id !== auth.session.id) {
    throw new ApiError(403, 'STEP_UP_DENIED', 'That approval was for a different session.')
  }
  if (row.action !== action) {
    throw new ApiError(403, 'STEP_UP_DENIED', 'That approval was for a different action.')
  }
  if (row.entity_id && entityId && row.entity_id !== entityId) {
    throw new ApiError(403, 'STEP_UP_DENIED', 'That approval was for a different item.')
  }
  db.query('UPDATE step_up_tokens SET used_at = ? WHERE token_hash = ?').run(isoNow(), row.token_hash)
}

/* ------------------------------------------------------------ PIN attempts */

type PinOwner = { id: string; pin_failed_count: number; pin_locked_until: string | null }

/**
 * Every place that verifies a PIN must go through this pair, or the PIN becomes a
 * guessing oracle. `/auth/unlock` and `/auth/pin` used to verify without any
 * counter, so a locked phone allowed unlimited guesses at a parent's PIN.
 */
export function assertPinNotLocked(db: Database, user: PinOwner): void {
  if (user.pin_locked_until && user.pin_locked_until > isoNow()) {
    throw new ApiError(429, 'PIN_LOCKED', 'Too many tries. Wait a few minutes.', {
      lockedUntil: user.pin_locked_until,
    })
  }
}

/** Record a miss; throws PIN_LOCKED once the account hits the configured cap. */
export function recordPinMiss(db: Database, user: PinOwner): void {
  const maxFailures = cfgInt(db, 'auth.pin_max_failures', 5)
  const lockMinutes = cfgInt(db, 'auth.pin_lockout_minutes', 15)
  const failures = user.pin_failed_count + 1
  const lockUntil = failures >= maxFailures ? new Date(Date.now() + lockMinutes * 60_000).toISOString() : null
  db.query('UPDATE users SET pin_failed_count = ?, pin_locked_until = ?, updated_at = ? WHERE id = ?').run(
    failures,
    lockUntil,
    isoNow(),
    user.id,
  )
  if (lockUntil) {
    throw new ApiError(429, 'PIN_LOCKED', 'Too many tries. Wait a few minutes.', { lockedUntil: lockUntil })
  }
}

export function clearPinMisses(db: Database, user: PinOwner): void {
  db.query('UPDATE users SET pin_failed_count = 0, pin_locked_until = NULL, updated_at = ? WHERE id = ?').run(
    isoNow(),
    user.id,
  )
}

/** Revoke every session for a user except one (PIN change / admin reset). */
export function revokeOtherSessions(db: Database, userId: string, keepSessionId: string | null, reason: string): number {
  const now = isoNow()
  const res = keepSessionId
    ? db
        .query('UPDATE sessions SET revoked_at = ?, revoked_reason = ? WHERE user_id = ? AND id <> ? AND revoked_at IS NULL')
        .run(now, reason, userId, keepSessionId)
    : db
        .query('UPDATE sessions SET revoked_at = ?, revoked_reason = ? WHERE user_id = ? AND revoked_at IS NULL')
        .run(now, reason, userId)
  return Number(res.changes)
}
