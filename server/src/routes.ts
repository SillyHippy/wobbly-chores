/**
 * Core routes: health, roster, auth, me, species, pets, check-ins and the chore
 * board (including Hermes `chores:batch`).
 */
import type { Database } from 'bun:sqlite'
import type {
  ChoreItem,
  MePayload,
  PetSummary,
  TierKey,
  UserSummary,
} from '../../client/src/lib/types'
import {
  assertPinNotLocked,
  clearPinMisses,
  createSession,
  hashPin,
  recordPinMiss,
  requireAuth,
  requireRole,
  requireStepUp,
  resolveAuth,
  revokeOtherSessions,
  verifyPin,
  type AuthContext,
  type UserRow,
} from './auth'
import {
  audit,
  computeBalances,
  getConfig,
  getConfigBool,
  getConfigInt,
  grantDrawTicket,
  notify,
  payPeriodKey,
  postLedger,
  tierSnapshotForUser,
  unreadCount,
} from './economy'
import {
  ApiError,
  isoNow,
  jsonResponse,
  newId,
  parseJsonBody,
  requireString,
  safeJson,
  intField,
} from './http'
import { clientIp, rateLimit } from './household'
import {
  activePet,
  advancePetStage,
  effectiveHunger,
  equippedItems,
  freeSnackLeft,
  getPet,
  getSpecies,
  hydratePet,
  parade,
  petDetail,
} from './pets'
import { CHORE_TEMPLATES } from './choreTemplates'
import { route, type Ctx, type Route } from './router'
import {
  effectiveTier,
  getLocalDay,
  listTiers,
  runMonthlyResetIfNeeded,
  tierByKey,
} from './tz'

// ---------------------------------------------------------------------------
// Shared serializers / helpers
// ---------------------------------------------------------------------------

export function userSummary(u: UserRow): UserSummary {
  return {
    id: u.id,
    username: u.username,
    displayName: u.display_name,
    role: u.role,
    avatarKey: u.avatar_key,
    accentColor: u.accent_color,
    mustChangePin: u.must_change_pin === 1,
    multiPetUnlocked: u.multi_pet_unlocked === 1,
    chatOptIn: u.chat_opt_in === 1,
  }
}

function streakRow(db: Database, userId: string): {
  current_len: number
  longest_len: number
  last_check_in_day: string | null
  freeze_tokens: number
} {
  let row = db.query('SELECT * FROM streaks WHERE user_id = ?').get(userId) as any
  if (!row) {
    db.query('INSERT INTO streaks (user_id, updated_at) VALUES (?, ?)').run(userId, isoNow())
    row = db.query('SELECT * FROM streaks WHERE user_id = ?').get(userId)
  }
  return row
}

export function buildMePayload(db: Database, user: UserRow, localDay: string, tz: string): MePayload {
  const monthKey = localDay.slice(0, 7)
  const balances = computeBalances(db, user.id, localDay)
  const petRows = db.query('SELECT * FROM pets WHERE owner_id = ? ORDER BY is_active DESC, created_at ASC').all(user.id) as any[]
  const pets = petRows.map((p) => hydratePet(db, p, localDay))
  const active = pets.find((p) => p.isActive) ?? null
  const streak = streakRow(db, user.id)
  const checkedInToday = !!db
    .query('SELECT 1 AS ok FROM check_ins WHERE user_id = ? AND local_day = ?')
    .get(user.id, localDay)

  const wobbly = db
    .query("SELECT 1 AS ok FROM inventory WHERE user_id = ? AND outfit_id = 'of_wobbly_avatar'")
    .get(user.id)

  const pendingReview =
    user.role === 'admin' || user.role === 'coadmin'
      ? (db.query("SELECT COUNT(*) AS c FROM claims WHERE status = 'pending'").get() as { c: number }).c
      : 0

  return {
    user: userSummary(user),
    balances,
    activePet: active,
    pets,
    avatarEquipped: equippedItems(db, user.id, 'avatar', null),
    hasWobblyAvatar: !!wobbly,
    streak: {
      currentLen: streak.current_len,
      longestLen: streak.longest_len,
      checkedInToday,
      freezeTokens: streak.freeze_tokens,
    },
    unreadNotifications: unreadCount(db, user.id),
    parade: parade(db, localDay) as any,
    localDay,
    monthKey,
    pendingReviewCount: pendingReview,
    /* chat is only live when it is switched on AND fully configured; otherwise kids see the sleeping pet */
    aiEnabled:
      getConfigBool(db, 'ai.enabled', false) &&
      getConfig(db, 'ai.base_url', '').trim() !== '' &&
      getConfig(db, 'ai.model', '').trim() !== '' &&
      getConfig(db, 'ai.api_key', '') !== '',
  }
}

function todayLocal(tz: string): string {
  return getLocalDay(tz)
}

// ---------------------------------------------------------------------------
// Chores
// ---------------------------------------------------------------------------

interface ChoreRow {
  id: string
  title: string
  emoji: string
  room_tag: string
  room_name: string
  points_base: number
  deep_clean_bonus: number
  detailed_instructions: string
  steps_json: string
  deep_clean_tasks_json: string
  is_daily: number
  big_chore: number
  repeat_policy: string
  max_claims_per_day: number
  deep_clean_enabled: number
  deep_clean_window_start: string | null
  deep_clean_window_end: string | null
  available_from: string | null
  available_to: string | null
  min_tier: string | null
  estimated_minutes: number | null
  focus_hint: string | null
  icon_color: string
  sort_order: number
  is_active: number
  archived_at: string | null
  version: number
}

export function choreQuery(db: Database, choreId: string): ChoreRow | null {
  return (db
    .query(
      `SELECT c.*, r.name AS room_name FROM chores c
       JOIN room_bundles r ON r.room_tag = c.room_tag
       WHERE c.id = ?`,
    )
    .get(choreId) as ChoreRow | null) ?? null
}

function checklistFor(db: Database, choreId: string) {
  return db
    .query('SELECT id, position, text, is_required FROM chore_checklist_items WHERE chore_id = ? ORDER BY position ASC')
    .all(choreId) as Array<{ id: string; position: number; text: string; is_required: number }>
}

function previewPayKey(db: Database, tz: string, repeat: string, localDay: string): string {
  return payPeriodKey(repeat, localDay, tz, 'preview')
}

interface ClaimInfo {
  status: 'none' | 'pending' | 'approved' | 'sent_back'
  openClaimId: string | null
  sendbackCount: number
  reviewNote: string | null
  reasonChips: string[]
  hasUnsettledPenalty: boolean
}

function claimInfoFor(db: Database, userId: string, chore: ChoreRow, localDay: string, tz: string): ClaimInfo {
  const open = db
    .query(
      `SELECT * FROM claims WHERE user_id = ? AND chore_id = ? AND status IN ('pending','sent_back')
       ORDER BY created_at DESC LIMIT 1`,
    )
    .get(userId, chore.id) as any | null

  let approved: any | null = null
  if (chore.repeat_policy !== 'always') {
    approved = db
      .query(
        `SELECT * FROM claims WHERE user_id = ? AND chore_id = ? AND status = 'approved' AND pay_period_key = ?
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(userId, chore.id, previewPayKey(db, tz, chore.repeat_policy, localDay)) as any | null
  }

  const latest =
    open ??
    approved ??
    (db.query('SELECT * FROM claims WHERE user_id = ? AND chore_id = ? ORDER BY created_at DESC LIMIT 1').get(userId, chore.id) as any | null)

  let reviewNote: string | null = null
  let chips: string[] = []
  if (latest) {
    const review = db
      .query('SELECT note, reason_chips_json FROM claim_reviews WHERE claim_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(latest.id) as { note: string | null; reason_chips_json: string } | null
    reviewNote = review?.note ?? null
    chips = safeJson<string[]>(review?.reason_chips_json, [])
  }

  const penalty = db
    .query(
      'SELECT accrued_cp FROM recheck_penalties WHERE user_id = ? AND chore_id = ? AND local_day = ? AND settled_at IS NULL AND accrued_cp > realized_cp LIMIT 1',
    )
    .get(userId, chore.id, localDay) as { accrued_cp: number } | null

  const status: ClaimInfo['status'] = open
    ? (open.status as 'pending' | 'sent_back')
    : approved
      ? 'approved'
      : 'none'

  return {
    status,
    openClaimId: open?.id ?? null,
    sendbackCount: latest?.sendback_count ?? 0,
    reviewNote,
    reasonChips: chips,
    hasUnsettledPenalty: !!penalty,
  }
}

/** H4: who else already has this chore in its pay bucket (null if nobody, or the chore is shared). */
function takenByFor(db: Database, chore: ChoreRow, userId: string, localDay: string, tz: string): ChoreItem['takenBy'] {
  if ((chore as any).shared === 1) return null
  const always = chore.repeat_policy === 'always'
  const bucket = always ? localDay : previewPayKey(db, tz, chore.repeat_policy, localDay)
  const row = db
    .query(
      `SELECT c.user_id, c.status, u.display_name FROM claims c JOIN users u ON u.id = c.user_id
       WHERE c.chore_id = ? AND c.user_id <> ? AND c.status IN ('pending','sent_back','approved') AND ${always ? 'c.local_day' : 'c.pay_period_key'} = ?
       ORDER BY CASE c.status WHEN 'approved' THEN 0 ELSE 1 END, c.created_at LIMIT 1`,
    )
    .get(chore.id, userId, bucket) as { user_id: string; status: string; display_name: string } | null
  return row ? { userId: row.user_id, displayName: row.display_name, status: row.status as 'pending' | 'sent_back' | 'approved' } : null
}

/** H5: an 'always' chore may not be set to pay more than once a day. */
export function assertRepeatCap(repeatPolicy: string, maxClaimsPerDay: number): void {
  if (!['daily', 'weekly', 'once', 'always'].includes(repeatPolicy)) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'repeatPolicy is not valid.')
  }
  if (repeatPolicy === 'always' && maxClaimsPerDay > 1) {
    throw new ApiError(422, 'VALIDATION_FAILED', "An 'any time' chore pays once a day. Make separate chores if it really happens more often.", {
      fields: { maxClaimsPerDay: 'must be 1 when repeatPolicy is always' },
    })
  }
}

export function choreItem(db: Database, chore: ChoreRow, userId: string, localDay: string, tz: string): ChoreItem {
  const info = claimInfoFor(db, userId, chore, localDay, tz)
  const items = checklistFor(db, chore.id)
  return {
    id: chore.id,
    title: chore.title,
    emoji: chore.emoji,
    roomTag: chore.room_tag,
    roomName: chore.room_name,
    pointsBase: chore.points_base,
    deepCleanBonus: chore.deep_clean_bonus,
    deepCleanEnabled: chore.deep_clean_enabled === 1,
    deepCleanTasks: safeJson<string[]>(chore.deep_clean_tasks_json, []),
    detailedInstructions: chore.detailed_instructions,
    steps: safeJson<string[]>(chore.steps_json, []),
    checklist: items.map((i) => ({ id: i.id, position: i.position, text: i.text, isRequired: i.is_required === 1 })),
    isDaily: chore.is_daily === 1,
    bigChore: chore.big_chore === 1,
    repeatPolicy: chore.repeat_policy as ChoreItem['repeatPolicy'],
    estimatedMinutes: chore.estimated_minutes,
    focusHint: chore.focus_hint,
    iconColor: chore.icon_color,
    myClaimStatus: info.status,
    myOpenClaimId: info.openClaimId,
    mySendbackCount: info.sendbackCount,
    myReviewNote: info.reviewNote,
    myReasonChips: info.reasonChips,
    hasUnsettledPenalty: info.hasUnsettledPenalty,
    takenBy: info.status === 'none' ? takenByFor(db, chore, userId, localDay, tz) : null,
    shared: (chore as any).shared === 1,
  }
}

function ensureRoom(db: Database, roomTag: string, name?: string, emoji?: string): { id: string; room_tag: string } {
  const existing = db.query('SELECT id, room_tag FROM room_bundles WHERE room_tag = ?').get(roomTag) as
    | { id: string; room_tag: string }
    | null
  if (existing) return existing
  const id = newId('rb')
  db.query(
    `INSERT INTO room_bundles (id, room_tag, name, emoji, bonus_cp, bonus_ep, bonus_sc, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, 0, 0, ?, ?)`,
  ).run(id, roomTag, name || roomTag.replace(/_/g, ' '), emoji || '🏠', isoNow(), isoNow())
  return { id, room_tag: roomTag }
}

function normalizeChecklist(raw: unknown): Array<{ text: string; required: boolean }> {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'Add at least one checklist item.', { fields: { checklist: 'required' } })
  }
  return raw.map((item, i) => {
    if (typeof item === 'string') {
      const text = item.trim()
      if (text.length < 3 || text.length > 160) {
        throw new ApiError(422, 'VALIDATION_FAILED', `Checklist item ${i + 1} must be 3–160 characters.`, {
          fields: { [`checklist[${i}]`]: 'text 3..160' },
        })
      }
      return { text, required: true }
    }
    const obj = item as Record<string, any>
    const text = String(obj.text ?? '').trim()
    if (text.length < 3 || text.length > 160) {
      throw new ApiError(422, 'VALIDATION_FAILED', `Checklist item ${i + 1} must be 3–160 characters.`, {
        fields: { [`checklist[${i}].text`]: 'text 3..160' },
      })
    }
    return { text, required: obj.required !== false }
  })
}

function stringArray(raw: unknown, field: string): string[] {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw)) throw new ApiError(422, 'VALIDATION_FAILED', `${field} must be a list.`)
  return raw.map((x) => String(x).trim()).filter(Boolean)
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

/** Shared by POST /chores and POST /chores:batch. */
export function createChoreRecord(db: Database, body: Record<string, any>, actorId: string): string {
  const title = requireString(body, 'title', { min: 2, max: 80 })
  const roomTag = requireString(body, 'roomTag', { min: 2, max: 32 })
  const room = ensureRoom(db, roomTag, body.roomName, body.roomEmoji)

  const pointsBase = intField(body, 'pointsBase', 10, 0, 10000)
  const deepBonus = intField(body, 'deepCleanBonus', 0, 0, 10000)
  const steps = stringArray(body.steps, 'steps')
  const deepTasks = stringArray(body.deepCleanTasks, 'deepCleanTasks')
  if (deepBonus > 0 && deepTasks.length === 0) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'Deep-clean points need at least one deep-clean task.', {
      fields: { deepCleanTasks: 'required when deepCleanBonus > 0' },
    })
  }
  const checklist = normalizeChecklist(body.checklist)

  const deepEnabled = body.deepCleanEnabled === true
  const windowStart = body.deepCleanWindowStart ?? null
  const windowEnd = body.deepCleanWindowEnd ?? null
  if (windowStart !== null && !DAY_RE.test(String(windowStart))) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'deepCleanWindowStart must be YYYY-MM-DD.')
  }
  if (windowEnd !== null && !DAY_RE.test(String(windowEnd))) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'deepCleanWindowEnd must be YYYY-MM-DD.')
  }
  if (windowStart && windowEnd && String(windowEnd) < String(windowStart)) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'Deep-clean window ends before it starts.')
  }

  const repeat = String(body.repeatPolicy ?? 'daily')
  assertRepeatCap(repeat, intField(body, 'maxClaimsPerDay', 1, 1, 20))

  const id = newId('ch')
  db.query(
    `INSERT INTO chores (id, title, emoji, room_tag, bundle_id, points_base, deep_clean_bonus,
                         detailed_instructions, steps_json, deep_clean_tasks_json, is_daily, big_chore,
                         repeat_policy, max_claims_per_day, deep_clean_enabled, deep_clean_window_start,
                         deep_clean_window_end, available_from, available_to, min_tier, estimated_minutes,
                         focus_hint, icon_color, sort_order, is_active, created_by, created_at, updated_at, version)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 1)`,
  ).run(
    id,
    title,
    String(body.emoji ?? '🧹').slice(0, 8),
    roomTag,
    room.id,
    pointsBase,
    deepBonus,
    String(body.detailedInstructions ?? '').slice(0, 8000),
    JSON.stringify(steps),
    JSON.stringify(deepTasks),
    body.isDaily === false ? 0 : 1,
    body.bigChore === true ? 1 : 0,
    repeat,
    intField(body, 'maxClaimsPerDay', 1, 1, 20),
    deepEnabled ? 1 : 0,
    deepEnabled ? windowStart : null,
    deepEnabled ? windowEnd : null,
    body.availableFrom ?? null,
    body.availableTo ?? null,
    body.minTier ?? null,
    body.estimatedMinutes === undefined || body.estimatedMinutes === null ? null : intField(body, 'estimatedMinutes', 10, 1, 480),
    body.focusHint ? String(body.focusHint).slice(0, 200) : null,
    String(body.iconColor ?? '#6C5CE7').slice(0, 16),
    intField(body, 'sortOrder', 500, 0, 10000),
    actorId,
    isoNow(),
    isoNow(),
  )

  // H4: a shared chore (yard work) may pay several kids the same day; default is one payer.
  if (body.shared === true) db.query('UPDATE chores SET shared = 1 WHERE id = ?').run(id)

  checklist.forEach((item, i) => {
    db.query(
      'INSERT INTO chore_checklist_items (id, chore_id, position, text, is_required) VALUES (?, ?, ?, ?, ?)',
    ).run(newId('ci'), id, i + 1, item.text, item.required ? 1 : 0)
  })

  return id
}

function replaceChecklist(db: Database, choreId: string, raw: unknown): void {
  const items = normalizeChecklist(raw)
  db.query('DELETE FROM chore_checklist_items WHERE chore_id = ?').run(choreId)
  items.forEach((item, i) => {
    db.query(
      'INSERT INTO chore_checklist_items (id, chore_id, position, text, is_required) VALUES (?, ?, ?, ?, ?)',
    ).run(newId('ci'), choreId, i + 1, item.text, item.required ? 1 : 0)
  })
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

export const coreRoutes: Route[] = [
  // --- public ------------------------------------------------------------
  route('GET', '/api/v1/health', (ctx) => {
    return jsonResponse({ ok: true, localDay: ctx.localDay, version: '1.0.0' }, ctx.requestId)
  }, { public: true }),

  // No longer public (login-simplification.md §6.7 / T5): a public roster is a face picker in API form.
  route('GET', '/api/v1/users/roster', (ctx) => {
    requireRole(ctx, ['admin', 'coadmin'])
    const rows = ctx.db
      .query(
        `SELECT id, username, display_name, role, avatar_key, accent_color
         FROM users WHERE is_active = 1 AND deleted_at IS NULL
         ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'coadmin' THEN 1 ELSE 2 END, created_at ASC`,
      )
      .all() as any[]
    return jsonResponse(
      rows.map((u) => ({
        id: u.id,
        username: u.username,
        displayName: u.display_name,
        role: u.role,
        avatarKey: u.avatar_key,
        accentColor: u.accent_color,
      })),
      ctx.requestId,
    )
  }),

  route('POST', '/api/v1/auth/login', (ctx) => {
    const username = requireString(ctx.body, 'username', { min: 2, max: 32 }).toLowerCase()
    const pin = requireString(ctx.body, 'pin', { min: 4, max: 32 })
    const loginIp = clientIp(ctx.req)
    if (loginIp) rateLimit(`login:ip:${loginIp}`, 30, 15 * 60_000)
    const user = ctx.db.query('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(username) as UserRow | null

    // Not yet claimed / joined, or a lost device that needs a replacement invite: the
    // seeded or old PIN must not work. Same generic answer as a wrong PIN.
    if (user && user.login_state && user.login_state !== 'active') {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'That username or PIN is not right.')
    }

    const maxFailures = getConfigInt(ctx.db, 'auth.pin_max_failures', 5)
    const lockMinutes = getConfigInt(ctx.db, 'auth.pin_lockout_minutes', 15)

    if (user?.pin_locked_until && user.pin_locked_until > isoNow()) {
      throw new ApiError(429, 'PIN_LOCKED', 'Too many tries. Wait a few minutes and try again.', {
        lockedUntil: user.pin_locked_until,
      })
    }

    if (!user || !user.is_active || !verifyPin(pin, user.pin_hash)) {
      if (user) {
        const failures = user.pin_failed_count + 1
        const lockUntil = failures >= maxFailures ? new Date(Date.now() + lockMinutes * 60_000).toISOString() : null
        ctx.db
          .query('UPDATE users SET pin_failed_count = ?, pin_locked_until = ?, updated_at = ? WHERE id = ?')
          .run(failures, lockUntil, isoNow(), user.id)
        if (lockUntil) {
          throw new ApiError(429, 'PIN_LOCKED', 'Too many tries. Wait a few minutes and try again.', {
            lockedUntil: lockUntil,
          })
        }
      }
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'That username or PIN is not right.')
    }

    ctx.db
      .query('UPDATE users SET pin_failed_count = 0, pin_locked_until = NULL, updated_at = ? WHERE id = ?')
      .run(isoNow(), user.id)

    const { token, session } = createSession(ctx.db, user, {
      deviceId: ctx.body.deviceId ?? ctx.req.headers.get('x-device-id') ?? null,
      deviceLabel: ctx.body.deviceLabel ?? null,
      userAgent: ctx.userAgent,
      ip: ctx.ip,
    })

    audit(ctx.db, {
      actorId: user.id,
      actorRole: user.role,
      action: 'auth.login',
      entityType: 'session',
      entityId: session.id,
      requestId: ctx.requestId,
      localDay: ctx.localDay,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    })

    const hasPet = !!activePet(ctx.db, user.id)
    return jsonResponse(
      {
        token,
        expiresAt: session.expires_at,
        // No routine background lock (login-simplification.md §6.4). 0 = never; the manual lock stays.
        idleLockSeconds: 0,
        user: userSummary(user),
        requiresPetSetup: !hasPet,
        requiresPinChange: user.must_change_pin === 1,
      },
      ctx.requestId,
    )
  }, { public: true }),

  // --- auth --------------------------------------------------------------
  route('POST', '/api/v1/auth/unlock', (ctx) => {
    const auth = requireAuth(ctx)
    const pin = requireString(ctx.body, 'pin', { min: 4, max: 32 })
    assertPinNotLocked(ctx.db, auth.user)
    if (!verifyPin(pin, auth.user.pin_hash)) {
      recordPinMiss(ctx.db, auth.user)
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'That PIN is not right.')
    }
    clearPinMisses(ctx.db, auth.user)
    const { token, session } = createSession(ctx.db, auth.user, {
      deviceId: auth.session.device_id,
      userAgent: ctx.userAgent,
      ip: ctx.ip,
    })
    ctx.db
      .query('UPDATE sessions SET revoked_at = ?, revoked_reason = ? WHERE id = ?')
      .run(isoNow(), 'replaced', auth.session.id)
    return jsonResponse({ token, expiresAt: session.expires_at }, ctx.requestId)
  }),

  route('POST', '/api/v1/auth/lock', (ctx) => {
    const auth = requireAuth(ctx)
    ctx.db.query('UPDATE sessions SET idle_lock_at = ? WHERE id = ?').run(isoNow(), auth.session.id)
    return jsonResponse({ locked: true }, ctx.requestId)
  }),

  route('POST', '/api/v1/auth/logout', (ctx) => {
    const auth = requireAuth(ctx)
    ctx.db
      .query('UPDATE sessions SET revoked_at = ?, revoked_reason = ? WHERE id = ?')
      .run(isoNow(), 'logout', auth.session.id)
    return jsonResponse({ loggedOut: true }, ctx.requestId)
  }),

  route('GET', '/api/v1/auth/session', (ctx) => {
    const auth = requireAuth(ctx)
    return jsonResponse(
      {
        userId: auth.user.id,
        role: auth.user.role,
        issuedAt: auth.session.issued_at,
        expiresAt: auth.session.expires_at,
        idleLocked: !!auth.session.idle_lock_at,
        adminStepUpUntil: auth.session.admin_step_up_until,
        deviceId: auth.session.device_id,
      },
      ctx.requestId,
    )
  }),

  route('POST', '/api/v1/auth/pin', (ctx) => {
    const auth = requireAuth(ctx)
    const currentPin = requireString(ctx.body, 'currentPin', { min: 4, max: 32 })
    const newPin = requireString(ctx.body, 'newPin', { min: 6, max: 12 })
    if (!/^\d{6,12}$/.test(newPin)) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'Your new PIN must be 6–12 digits.', { fields: { newPin: 'digits' } })
    }
    assertPinNotLocked(ctx.db, auth.user)
    if (!verifyPin(currentPin, auth.user.pin_hash)) {
      recordPinMiss(ctx.db, auth.user)
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'That current PIN is not right.')
    }
    if (currentPin === newPin) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'Pick a different PIN.')
    }
    ctx.db
      .query(
        "UPDATE users SET pin_hash = ?, pin_algo = 'argon2id', pin_updated_at = ?, pin_failed_count = 0, must_change_pin = 0, updated_at = ? WHERE id = ?",
      )
      .run(hashPin(newPin), isoNow(), isoNow(), auth.user.id)
    const revoked = revokeOtherSessions(ctx.db, auth.user.id, auth.session.id, 'pin_reset')
    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'auth.pin_change',
      entityType: 'user',
      entityId: auth.user.id,
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })
    return jsonResponse({ changed: true, otherSessionsRevoked: revoked }, ctx.requestId)
  }),

  // --- me ----------------------------------------------------------------
  route('GET', '/api/v1/me', (ctx) => {
    const auth = requireAuth(ctx)
    runMonthlyResetIfNeeded(ctx.db)
    return jsonResponse(buildMePayload(ctx.db, auth.user, ctx.localDay, ctx.tz), ctx.requestId)
  }),

  route('PATCH', '/api/v1/me', (ctx) => {
    const auth = requireAuth(ctx)
    const allowed = ['displayName', 'avatarKey', 'accentColor', 'chatOptIn', 'pushEnabled', 'quietHoursStart', 'quietHoursEnd']
    const sets: string[] = []
    const args: unknown[] = []
    for (const key of Object.keys(ctx.body)) {
      if (!allowed.includes(key)) {
        throw new ApiError(422, 'UNKNOWN_FIELD', `${key} is not something you can change here.`)
      }
    }
    if (ctx.body.displayName !== undefined) {
      sets.push('display_name = ?')
      args.push(requireString(ctx.body, 'displayName', { min: 1, max: 48 }))
    }
    if (ctx.body.avatarKey !== undefined) {
      sets.push('avatar_key = ?')
      args.push(String(ctx.body.avatarKey).slice(0, 32))
    }
    if (ctx.body.accentColor !== undefined) {
      sets.push('accent_color = ?')
      args.push(String(ctx.body.accentColor).slice(0, 16))
    }
    if (ctx.body.chatOptIn !== undefined) {
      sets.push('chat_opt_in = ?')
      args.push(ctx.body.chatOptIn ? 1 : 0)
    }
    if (ctx.body.pushEnabled !== undefined) {
      sets.push('push_enabled = ?')
      args.push(ctx.body.pushEnabled ? 1 : 0)
    }
    for (const k of ['quietHoursStart', 'quietHoursEnd'] as const) {
      if (ctx.body[k] !== undefined) {
        const col = k === 'quietHoursStart' ? 'quiet_hours_start' : 'quiet_hours_end'
        const v = ctx.body[k] === null ? null : String(ctx.body[k])
        if (v !== null && !/^[0-2]\d:[0-5]\d$/.test(v)) throw new ApiError(422, 'VALIDATION_FAILED', `${k} must be HH:MM.`)
        sets.push(`${col} = ?`)
        args.push(v)
      }
    }
    if (sets.length === 0) return jsonResponse(userSummary(auth.user), ctx.requestId)
    sets.push('updated_at = ?')
    args.push(isoNow(), auth.user.id)
    ctx.db.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...(args as any[]))
    const updated = ctx.db.query('SELECT * FROM users WHERE id = ?').get(auth.user.id) as UserRow
    return jsonResponse(userSummary(updated), ctx.requestId)
  }),

  route('GET', '/api/v1/me/tier', (ctx) => {
    const auth = requireAuth(ctx)
    const snap = tierSnapshotForUser(ctx.db, auth.user.id, ctx.localDay)
    const cpMonth = snap.cpMonth as number
    const tier = effectiveTier(ctx.db, auth.user.id, ctx.localDay.slice(0, 7))
    return jsonResponse(
      {
        monthKey: ctx.monthKey,
        cpMonth,
        tier: tier.key,
        ladder: listTiers(ctx.db).map((t) => ({ key: t.key, label: t.label, minCp: t.min_cp_month, reached: cpMonth >= t.min_cp_month })),
        resetMode: ctx.db.query("SELECT value FROM config WHERE key='tier.reset_mode'").get() ?? 'soft',
        ...snap,
      },
      ctx.requestId,
    )
  }),

  route('GET', '/api/v1/me/streak', (ctx) => {
    const auth = requireAuth(ctx)
    const streak = streakRow(ctx.db, auth.user.id)
    const checked = !!ctx.db.query('SELECT 1 FROM check_ins WHERE user_id = ? AND local_day = ?').get(auth.user.id, ctx.localDay)
    return jsonResponse(
      {
        current: streak.current_len,
        longest: streak.longest_len,
        lastCheckInDay: streak.last_check_in_day,
        freezesLeft: streak.freeze_tokens,
        checkedInToday: checked,
      },
      ctx.requestId,
    )
  }),

  // --- species ------------------------------------------------------------
  route('GET', '/api/v1/species', (ctx) => {
    requireAuth(ctx)
    const rows = ctx.db.query('SELECT * FROM species WHERE is_active = 1 ORDER BY sort_order ASC').all() as any[]
    const owned = new Set(
      (ctx.db.query('SELECT DISTINCT species_id FROM pets WHERE owner_id = ?').all((ctx.auth as AuthContext).user.id) as Array<{
        species_id: string
      }>).map((r) => r.species_id),
    )
    const map = (s: any) => ({
      id: s.id,
      slug: s.slug,
      displayName: s.display_name,
      family: s.family,
      rarity: s.rarity,
      isStarter: s.is_starter === 1,
      isDrawable: s.is_drawable === 1,
      variantOf: s.variant_of,
      svgBodyKey: s.svg_body_key,
      paletteKey: s.palette_key,
      power: s.power_key ? { key: s.power_key, description: s.power_description } : null,
      stageThresholds: { teen: s.stage_teen_ep, adult: s.stage_adult_ep, elite: s.stage_elite_ep },
      owned: owned.has(s.id),
    })
    return jsonResponse(
      {
        starters: rows.filter((s) => s.is_starter === 1).map(map),
        collection: rows.filter((s) => s.is_starter === 0).map(map),
      },
      ctx.requestId,
    )
  }),

  // --- pets ---------------------------------------------------------------
  route('GET', '/api/v1/pets', (ctx) => {
    const auth = requireAuth(ctx)
    const rows = ctx.db.query('SELECT * FROM pets WHERE owner_id = ? ORDER BY is_active DESC, created_at ASC').all(auth.user.id) as any[]
    return jsonResponse(rows.map((p) => hydratePet(ctx.db, p, ctx.localDay)), ctx.requestId)
  }),

  route('GET', '/api/v1/pets/parade', (ctx) => {
    requireAuth(ctx)
    return jsonResponse(parade(ctx.db, ctx.localDay), ctx.requestId)
  }),

  route('GET', '/api/v1/pets:parade', (ctx) => {
    requireAuth(ctx)
    return jsonResponse(parade(ctx.db, ctx.localDay), ctx.requestId)
  }),

  route('GET', '/api/v1/pets/:id', (ctx) => {
    const auth = requireAuth(ctx)
    const pet = getPet(ctx.db, ctx.params.id)
    if (!pet || pet.owner_id !== auth.user.id) throw new ApiError(404, 'NOT_FOUND', 'That pet is not here.')
    return jsonResponse(petDetail(ctx.db, pet, ctx.localDay), ctx.requestId)
  }),

  route('POST', '/api/v1/pets/adopt', (ctx) => {
    const auth = requireAuth(ctx)
    const speciesId = requireString(ctx.body, 'speciesId', { min: 2, max: 64 })
    const name = requireString(ctx.body, 'name', { min: 1, max: 24 })
    const species = getSpecies(ctx.db, speciesId)
    if (!species || species.is_drawable !== 1) throw new ApiError(422, 'VALIDATION_FAILED', 'Pick a creature from the list.')

    const owned = ctx.db.query('SELECT COUNT(*) AS c FROM pets WHERE owner_id = ?').get(auth.user.id) as { c: number }
    if (owned.c > 0 && auth.user.multi_pet_unlocked !== 1) {
      throw new ApiError(409, 'CONFLICT', 'Grow your first pet to Adult before adopting another.', { reason: 'multi_pet_locked' })
    }
    if (owned.c === 0 && species.is_starter !== 1) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'Pick one of the starter creatures for your first pet.')
    }

    const hasActive = !!activePet(ctx.db, auth.user.id)
    const id = newId('pet')
    const now = isoNow()
    ctx.db.query(
      `INSERT INTO pets (id, owner_id, species_id, name, stage, growth_ep, hunger, mood, is_skeleton,
                         last_care_at, last_chore_at, source, is_active, hatched_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'baby', 0, 80, 'happy', 0, ?, NULL, 'starter', ?, ?, ?, ?)`,
    ).run(id, auth.user.id, species.id, name, now, hasActive ? 0 : 1, now, now, now)

    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'pet.adopt',
      entityType: 'pet',
      entityId: id,
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })

    return jsonResponse(petDetail(ctx.db, getPet(ctx.db, id)!, ctx.localDay), ctx.requestId, 201)
  }),

  route('PATCH', '/api/v1/pets/:id', (ctx) => {
    const auth = requireAuth(ctx)
    const pet = getPet(ctx.db, ctx.params.id)
    if (!pet || pet.owner_id !== auth.user.id) throw new ApiError(404, 'NOT_FOUND', 'That pet is not here.')
    const sets: string[] = []
    const args: unknown[] = []
    if (ctx.body.name !== undefined) {
      sets.push('name = ?')
      args.push(requireString(ctx.body, 'name', { min: 1, max: 24 }))
    }
    if (ctx.body.setActive === true) {
      if (pet.is_active !== 1) {
        ctx.db.query('UPDATE pets SET is_active = 0, updated_at = ? WHERE owner_id = ? AND is_active = 1').run(isoNow(), auth.user.id)
        sets.push('is_active = 1')
      }
    }
    if (sets.length) {
      sets.push('updated_at = ?')
      args.push(isoNow(), pet.id)
      ctx.db.query(`UPDATE pets SET ${sets.join(', ')} WHERE id = ?`).run(...(args as any[]))
    }
    return jsonResponse(petDetail(ctx.db, getPet(ctx.db, pet.id)!, ctx.localDay), ctx.requestId)
  }),

  route('POST', '/api/v1/pets/:id/activate', (ctx) => {
    const auth = requireAuth(ctx)
    const pet = getPet(ctx.db, ctx.params.id)
    if (!pet || pet.owner_id !== auth.user.id) throw new ApiError(404, 'NOT_FOUND', 'That pet is not here.')
    const previous = activePet(ctx.db, auth.user.id)
    if (previous && previous.id !== pet.id) {
      ctx.db.query('UPDATE pets SET is_active = 0, updated_at = ? WHERE id = ?').run(isoNow(), previous.id)
    }
    ctx.db.query('UPDATE pets SET is_active = 1, updated_at = ? WHERE id = ?').run(isoNow(), pet.id)
    return jsonResponse({ activePetId: pet.id, deactivated: previous && previous.id !== pet.id ? previous.id : null }, ctx.requestId)
  }),

  route('POST', '/api/v1/pets/:id/care', (ctx) => {
    const auth = requireAuth(ctx)
    return careHandler(ctx, auth)
  }),

  route('POST', '/api/v1/pets/:id/revive', (ctx) => {
    const auth = requireAuth(ctx)
    const pet = getPet(ctx.db, ctx.params.id)
    if (!pet || pet.owner_id !== auth.user.id) throw new ApiError(404, 'NOT_FOUND', 'That pet is not here.')
    ctx.db
      .query("UPDATE pets SET is_skeleton = 0, skeleton_since = NULL, mood = 'celebrating', last_care_at = ?, updated_at = ? WHERE id = ?")
      .run(isoNow(), isoNow(), pet.id)
    ctx.db.query(
      `INSERT INTO pet_care_events (id, pet_id, user_id, kind, sc_cost, growth_ep_gain, hunger_delta, local_day, created_at)
       VALUES (?, ?, ?, 'revive', 0, 0, 0, ?, ?)`,
    ).run(newId('pc'), pet.id, auth.user.id, ctx.localDay, isoNow())
    return jsonResponse(
      {
        pet: hydratePet(ctx.db, getPet(ctx.db, pet.id)!, ctx.localDay),
        celebration: { animation: 'lightning_revive', skippable: true },
      },
      ctx.requestId,
    )
  }),

  route('POST', '/api/v1/pets/:id/evolve', (ctx) => {
    const auth = requireAuth(ctx)
    const pet = getPet(ctx.db, ctx.params.id)
    if (!pet || pet.owner_id !== auth.user.id) throw new ApiError(404, 'NOT_FOUND', 'That pet is not here.')
    const result = advancePetStage(ctx.db, pet.id)
    return jsonResponse(
      { pet: hydratePet(ctx.db, getPet(ctx.db, pet.id)!, ctx.localDay), ...result },
      ctx.requestId,
    )
  }),

  // --- check-ins ----------------------------------------------------------
  route('POST', '/api/v1/checkins', (ctx) => {
    const auth = requireAuth(ctx)
    const existing = ctx.db
      .query('SELECT id FROM check_ins WHERE user_id = ? AND local_day = ?')
      .get(auth.user.id, ctx.localDay) as { id: string } | null

    const pet = activePet(ctx.db, auth.user.id)
    if (existing) {
      return jsonResponse(
        {
          alreadyCheckedIn: true,
          localDay: ctx.localDay,
          streak: streakRow(ctx.db, auth.user.id),
          awards: { cp: 0, ep: 0, streakBonus: null },
          pet: pet ? hydratePet(ctx.db, pet, ctx.localDay) : null,
          balances: computeBalances(ctx.db, auth.user.id, ctx.localDay),
        },
        ctx.requestId,
      )
    }

    const tz = ctx.tz
    const yesterday = getLocalDay(tz, new Date(Date.now() - 86_400_000))
    const streak = streakRow(ctx.db, auth.user.id)
    const before = streak.current_len
    const after = streak.last_check_in_day === yesterday ? before + 1 : 1
    const longest = Math.max(streak.longest_len, after)

    const baseCp = getConfigInt(ctx.db, 'checkin.base_cp', 5)
    const baseEp = getConfigInt(ctx.db, 'checkin.base_ep', 5)
    const bonusEvery = getConfigInt(ctx.db, 'checkin.streak_bonus_every', 7)
    const bonusCp = getConfigInt(ctx.db, 'checkin.streak_bonus_cp', 15)
    const bonusEp = getConfigInt(ctx.db, 'checkin.streak_bonus_cp', 15)
    const streakBonus = bonusEvery > 0 && after % bonusEvery === 0 ? { cp: bonusCp, ep: bonusEp, every: bonusEvery } : null

    let ledgerId: string | null = null
    const tx = ctx.db.transaction(() => {
      ledgerId = postLedger(ctx.db, {
        userId: auth.user.id,
        kind: 'checkin_bonus',
        cp: baseCp,
        ep: baseEp,
        sc: 0,
        localDay: ctx.localDay,
        refType: 'checkin',
        dedupeKey: `checkin:${auth.user.id}:${ctx.localDay}`,
        note: 'Daily check-in',
      })
      if (streakBonus) {
        postLedger(ctx.db, {
          userId: auth.user.id,
          kind: 'streak_bonus',
          cp: streakBonus.cp,
          ep: streakBonus.ep,
          sc: 0,
          localDay: ctx.localDay,
          refType: 'checkin',
          dedupeKey: `streak:${auth.user.id}:${ctx.localDay}`,
          note: `${after}-day streak bonus`,
        })
      }

      ctx.db
        .query(
          `UPDATE streaks SET current_len = ?, longest_len = ?, last_check_in_day = ?, updated_at = ? WHERE user_id = ?`,
        )
        .run(after, longest, ctx.localDay, isoNow(), auth.user.id)

      let petId: string | null = null
      if (pet) {
        petId = pet.id
        const current = effectiveHunger(ctx.db, pet)
        const fed = Math.min(100, current + 10)
        ctx.db
          .query(
            `UPDATE pets SET hunger = ?, mood = 'celebrating', last_care_at = ?, last_fed_at = ?,
                             is_skeleton = 0, skeleton_since = NULL, updated_at = ? WHERE id = ?`,
          )
          .run(fed, isoNow(), isoNow(), isoNow(), pet.id)
        ctx.db.query(
          `INSERT INTO pet_care_events (id, pet_id, user_id, kind, sc_cost, growth_ep_gain, hunger_delta, local_day, created_at)
           VALUES (?, ?, ?, 'feed', 0, 0, 10, ?, ?)`,
        ).run(newId('pc'), pet.id, auth.user.id, ctx.localDay, isoNow())
      }

      ctx.db.query(
        `INSERT INTO check_ins (id, user_id, local_day, streak_before, streak_after, cp_awarded, ep_awarded,
                                pet_id, pet_fed, ledger_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        newId('cin'),
        auth.user.id,
        ctx.localDay,
        before,
        after,
        baseCp + (streakBonus?.cp ?? 0),
        baseEp + (streakBonus?.ep ?? 0),
        petId,
        petId ? 1 : 0,
        ledgerId,
        isoNow(),
      )
    })
    tx()

    return jsonResponse(
      {
        alreadyCheckedIn: false,
        localDay: ctx.localDay,
        streak: { before, after, longest, freezeUsed: false },
        awards: { cp: baseCp, ep: baseEp, streakBonus },
        pet: pet ? hydratePet(ctx.db, getPet(ctx.db, pet.id)!, ctx.localDay) : null,
        balances: computeBalances(ctx.db, auth.user.id, ctx.localDay),
      },
      ctx.requestId,
    )
  }),

  route('GET', '/api/v1/checkins', (ctx) => {
    const auth = requireAuth(ctx)
    const from = ctx.url.searchParams.get('from')
    const to = ctx.url.searchParams.get('to')
    const rows = ctx.db
      .query(
        `SELECT local_day, streak_after, cp_awarded, ep_awarded, pet_fed FROM check_ins
         WHERE user_id = ? AND (? IS NULL OR local_day >= ?) AND (? IS NULL OR local_day <= ?)
         ORDER BY local_day DESC LIMIT 90`,
      )
      .all(auth.user.id, from, from, to, to) as any[]
    return jsonResponse(
      rows.map((r) => ({
        localDay: r.local_day,
        streakAfter: r.streak_after,
        cpAwarded: r.cp_awarded,
        epAwarded: r.ep_awarded,
        petFed: r.pet_fed === 1,
      })),
      ctx.requestId,
    )
  }),

  // --- chore board --------------------------------------------------------
  route('GET', '/api/v1/chores', (ctx) => {
    const auth = requireAuth(ctx)
    const room = ctx.url.searchParams.get('room')
    const due = ctx.url.searchParams.get('due') || 'today'
    const tier = effectiveTier(ctx.db, auth.user.id, ctx.localDay.slice(0, 7))

    let rows = ctx.db
      .query(
        `SELECT c.*, r.name AS room_name FROM chores c
         JOIN room_bundles r ON r.room_tag = c.room_tag
         WHERE c.is_active = 1 AND c.archived_at IS NULL
         ORDER BY c.sort_order ASC, c.title ASC`,
      )
      .all() as ChoreRow[]

    if (room) rows = rows.filter((r) => r.room_tag === room)
    if (due === 'today') {
      rows = rows.filter((r) => {
        if (r.available_from && r.available_from > ctx.localDay) return false
        if (r.available_to && r.available_to < ctx.localDay) return false
        return true
      })
    }
    rows = rows.filter((r) => {
      if (!r.min_tier) return true
      const min = tierByKey(ctx.db, r.min_tier)
      return !min || tier.sort_order >= min.sort_order
    })

    return jsonResponse(rows.map((r) => choreItem(ctx.db, r, auth.user.id, ctx.localDay, ctx.tz)), ctx.requestId)
  }),

  route('GET', '/api/v1/chores/:id', (ctx) => {
    const auth = requireAuth(ctx)
    const chore = choreQuery(ctx.db, ctx.params.id)
    if (!chore || chore.is_active !== 1 || chore.archived_at) throw new ApiError(404, 'NOT_FOUND', 'That chore is not here.')
    const item = choreItem(ctx.db, chore, auth.user.id, ctx.localDay, ctx.tz)
    const schedule = ctx.db
      .query('SELECT * FROM chore_schedules WHERE chore_id = ? AND is_active = 1')
      .get(chore.id) as any | null
    const deepInWindow =
      chore.deep_clean_enabled === 1 &&
      (!chore.deep_clean_window_start || chore.deep_clean_window_start <= ctx.localDay) &&
      (!chore.deep_clean_window_end || chore.deep_clean_window_end >= ctx.localDay)
    return jsonResponse(
      {
        ...item,
        deepClean: { enabled: chore.deep_clean_enabled === 1, inWindow: deepInWindow, tasks: item.deepCleanTasks, windowEnd: chore.deep_clean_window_end },
        schedule: schedule
          ? {
              frequency: schedule.frequency,
              daysOfWeek: schedule.days_of_week,
              startsOn: schedule.starts_on,
              endsOn: schedule.ends_on,
            }
          : null,
        version: chore.version,
      },
      ctx.requestId,
    )
  }),

  route('POST', '/api/v1/chores', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    requireStepUp(ctx.db, auth, ctx.req, 'chore.create')
    const id = createChoreRecord(ctx.db, ctx.body, auth.user.id)
    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'chore.create',
      entityType: 'chore',
      entityId: id,
      after: ctx.body,
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })
    return jsonResponse({ id, version: 1 }, ctx.requestId, 201)
  }),

  route('GET', '/api/v1/admin/chore-templates', (ctx) => {
    requireRole(ctx, ['admin', 'coadmin'])
    return jsonResponse(CHORE_TEMPLATES, ctx.requestId)
  }),

  route('POST', '/api/v1/chores/:id/renew', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    const chore = ctx.db.query('SELECT * FROM chores WHERE id = ?').get(ctx.params.id) as { id: string; version: number; title: string } | null
    if (!chore) throw new ApiError(404, 'NOT_FOUND', 'That chore is not here.')
    requireStepUp(ctx.db, auth, ctx.req, 'chore.renew', chore.id)
    const from = String(ctx.body.availableFrom ?? ctx.localDay)
    const to = String(ctx.body.availableTo ?? ctx.localDay)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'Pick a start and end date.')
    }
    ctx.db.query(
      `UPDATE chores SET archived_at = NULL, is_active = 1, available_from = ?, available_to = ?,
                         version = version + 1, updated_at = ? WHERE id = ?`,
    ).run(from, to, isoNow(), chore.id)
    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'chore.renew',
      entityType: 'chore',
      entityId: chore.id,
      after: { availableFrom: from, availableTo: to, version: chore.version + 1 },
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })
    return jsonResponse({ id: chore.id, version: chore.version + 1, availableFrom: from, availableTo: to }, ctx.requestId)
  }),

  route('GET', '/api/v1/admin/calendar', (ctx) => {
    requireRole(ctx, ['admin', 'coadmin'])
    const rows = ctx.db.query(
      `SELECT cl.local_day AS day, cl.status, cl.points_total AS points, u.display_name AS kid, ch.title AS chore
       FROM claims cl
       JOIN users u ON u.id = cl.user_id
       JOIN chores ch ON ch.id = cl.chore_id
       WHERE cl.local_day >= date(?, '-14 days')
       ORDER BY cl.local_day DESC, u.display_name ASC`,
    ).all(ctx.localDay) as Array<{ day: string; status: string; points: number; kid: string; chore: string }>
    return jsonResponse(rows, ctx.requestId)
  }),

  route('PATCH', '/api/v1/chores/:id', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    const chore = ctx.db.query('SELECT * FROM chores WHERE id = ?').get(ctx.params.id) as any | null
    if (!chore) throw new ApiError(404, 'NOT_FOUND', 'That chore is not here.')
    requireStepUp(ctx.db, auth, ctx.req, 'chore.update', chore.id)

    const ifMatch = ctx.req.headers.get('if-match')
    if (ifMatch && Number(ifMatch) !== chore.version) {
      throw new ApiError(409, 'VERSION_CONFLICT', 'This chore changed since you opened it.', {
        expected: chore.version,
        got: Number(ifMatch),
      })
    }

    const sets: string[] = []
    const args: unknown[] = []
    const map: Record<string, [string, (v: any) => unknown]> = {
      title: ['title', (v) => requireString(ctx.body, 'title', { min: 2, max: 80 })],
      emoji: ['emoji', (v) => String(v).slice(0, 8)],
      pointsBase: ['points_base', (v) => intField(ctx.body, 'pointsBase', 10, 0, 10000)],
      deepCleanBonus: ['deep_clean_bonus', (v) => intField(ctx.body, 'deepCleanBonus', 0, 0, 10000)],
      detailedInstructions: ['detailed_instructions', (v) => String(v).slice(0, 8000)],
      steps: ['steps_json', (v) => JSON.stringify(stringArray(v, 'steps'))],
      deepCleanTasks: ['deep_clean_tasks_json', (v) => JSON.stringify(stringArray(v, 'deepCleanTasks'))],
      isDaily: ['is_daily', (v) => (v ? 1 : 0)],
      bigChore: ['big_chore', (v) => (v ? 1 : 0)],
      repeatPolicy: ['repeat_policy', (v) => String(v)],
      shared: ['shared', (v) => (v ? 1 : 0)],
      maxClaimsPerDay: ['max_claims_per_day', (v) => intField(ctx.body, 'maxClaimsPerDay', 1, 1, 20)],
      deepCleanEnabled: ['deep_clean_enabled', (v) => (v ? 1 : 0)],
      deepCleanWindowStart: ['deep_clean_window_start', (v) => v],
      deepCleanWindowEnd: ['deep_clean_window_end', (v) => v],
      availableFrom: ['available_from', (v) => v],
      availableTo: ['available_to', (v) => v],
      minTier: ['min_tier', (v) => v],
      estimatedMinutes: ['estimated_minutes', (v) => (v === null ? null : intField(ctx.body, 'estimatedMinutes', 10, 1, 480))],
      focusHint: ['focus_hint', (v) => (v === null ? null : String(v).slice(0, 200))],
      iconColor: ['icon_color', (v) => String(v).slice(0, 16)],
      sortOrder: ['sort_order', (v) => intField(ctx.body, 'sortOrder', 0, 0, 10000)],
    }

    // H5: validate the resulting (repeatPolicy, maxClaimsPerDay) pair, not just the fields sent.
    if (ctx.body.repeatPolicy !== undefined || ctx.body.maxClaimsPerDay !== undefined) {
      assertRepeatCap(
        String(ctx.body.repeatPolicy ?? chore.repeat_policy),
        ctx.body.maxClaimsPerDay !== undefined ? intField(ctx.body, 'maxClaimsPerDay', 1, 1, 20) : chore.max_claims_per_day,
      )
    }
    for (const [key, [col, conv]] of Object.entries(map)) {
      if (ctx.body[key] !== undefined) {
        sets.push(`${col} = ?`)
        args.push(conv(ctx.body[key]))
      }
    }
    if (ctx.body.checklist !== undefined) replaceChecklist(ctx.db, chore.id, ctx.body.checklist)
    if (ctx.body.roomTag !== undefined) {
      const room = ensureRoom(ctx.db, String(ctx.body.roomTag), ctx.body.roomName, ctx.body.roomEmoji)
      sets.push('room_tag = ?', 'bundle_id = ?')
      args.push(room.room_tag, room.id)
    }

    sets.push('version = version + 1', 'updated_at = ?')
    args.push(isoNow(), chore.id)
    ctx.db.query(`UPDATE chores SET ${sets.join(', ')} WHERE id = ?`).run(...(args as any[]))

    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'chore.update',
      entityType: 'chore',
      entityId: chore.id,
      before: { version: chore.version },
      after: ctx.body,
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })
    const updated = ctx.db.query('SELECT version FROM chores WHERE id = ?').get(chore.id) as { version: number }
    return jsonResponse({ id: chore.id, version: updated.version }, ctx.requestId)
  }),

  route('POST', '/api/v1/chores:batch', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    requireStepUp(ctx.db, auth, ctx.req, 'chore.batch')
    return batchHandler(ctx, auth)
  }),

  route('POST', '/api/v1/chores/batch', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    requireStepUp(ctx.db, auth, ctx.req, 'chore.batch')
    return batchHandler(ctx, auth)
  }),

  route('GET', '/api/v1/rooms', (ctx) => {
    requireAuth(ctx)
    const rows = ctx.db
      .query(
        `SELECT r.*, (SELECT COUNT(*) FROM chores c WHERE c.room_tag = r.room_tag AND c.is_active = 1) AS chore_count
         FROM room_bundles r ORDER BY r.name ASC`,
      )
      .all() as any[]
    return jsonResponse(
      rows.map((r) => ({
        roomTag: r.room_tag,
        name: r.name,
        emoji: r.emoji,
        choreCount: r.chore_count,
        bundle: { bonusCp: r.bonus_cp, bonusEp: r.bonus_ep, bonusSc: r.bonus_sc, rewardLabel: r.reward_label },
      })),
      ctx.requestId,
    )
  }),
]

// ---------------------------------------------------------------------------
// Care + batch handlers
// ---------------------------------------------------------------------------

function careHandler(ctx: Ctx, auth: AuthContext) {
  const pet = getPet(ctx.db, ctx.params.id)
  if (!pet || pet.owner_id !== auth.user.id) throw new ApiError(404, 'NOT_FOUND', 'That pet is not here.')
  const kind = String(ctx.body.kind ?? 'pet')
  if (!['pet', 'play', 'snack', 'feed', 'revive', 'rest'].includes(kind)) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'That care action is not one we know.')
  }

  const wasSkeleton = pet.is_skeleton === 1
  let scSpent = 0
  let hungerDelta = 0
  let growthGain = 0
  let mood = 'happy'
  let fedAt = pet.last_fed_at
  let usedItem: string | null = null

  if (kind === 'snack') {
    if (!freeSnackLeft(ctx.db, auth.user.id, pet.id, ctx.localDay)) {
      throw new ApiError(409, 'CONFLICT', 'You already used the free snack today.', { reason: 'snack_already_used' })
    }
    hungerDelta = 10
    mood = 'happy'
  } else if (kind === 'feed') {
    const kibble = ctx.db
      .query("SELECT * FROM inventory WHERE user_id = ? AND outfit_id = 'of_food_kibble' AND quantity > 0")
      .get(auth.user.id) as { id: string; quantity: number } | null
    const gourmet = ctx.db
      .query("SELECT * FROM inventory WHERE user_id = ? AND outfit_id = 'of_food_gourmet' AND quantity > 0")
      .get(auth.user.id) as { id: string; quantity: number } | null
    const cake = ctx.db
      .query("SELECT * FROM inventory WHERE user_id = ? AND outfit_id = 'of_food_cake' AND quantity > 0")
      .get(auth.user.id) as { id: string; quantity: number } | null

    if (kibble) {
      ctx.db.query('UPDATE inventory SET quantity = quantity - 1, updated_at = ? WHERE id = ?').run(isoNow(), kibble.id)
      usedItem = 'of_food_kibble'
      hungerDelta = 100
    } else if (gourmet) {
      ctx.db.query('UPDATE inventory SET quantity = quantity - 1, updated_at = ? WHERE id = ?').run(isoNow(), gourmet.id)
      usedItem = 'of_food_gourmet'
      hungerDelta = 100
    } else if (cake) {
      // Gap 4 (audit 2026-11-14): Birthday Cake was sold but never consumed — a kid spent
      // 12 SC on nothing. Cake is the celebration food: full bar, party mood, bonus growth.
      ctx.db.query('UPDATE inventory SET quantity = quantity - 1, updated_at = ? WHERE id = ?').run(isoNow(), cake.id)
      usedItem = 'of_food_cake'
      hungerDelta = 100
      growthGain = 10
      mood = 'celebrating'
    } else {
      // One meal reaches FULL (the delta is +100, capped at 100 below) — a meal that only
      // nudges the bar by 25 never produced the FULL state Joe asked for.
      // A kid with no coins still eats: the meal is free (no ledger row, scSpent 0) instead
      // of a 409 that reads to a child as "my pet is broken".
      const price = getConfigInt(ctx.db, 'pet.feed_cost_sc', 5)
      if (computeBalances(ctx.db, auth.user.id, ctx.localDay).scBalance >= price) {
        postLedger(ctx.db, {
          userId: auth.user.id,
          kind: 'pet_feed',
          sc: -price,
          localDay: ctx.localDay,
          refType: 'pet',
          refId: pet.id,
          petId: pet.id,
          note: 'Pet feed',
        })
        scSpent = price
      }
      hungerDelta = 100
    }
    // Every meal earns base growth; the cake branch already set its own bigger bonus.
    growthGain = Math.max(growthGain, 5)
    mood = mood === 'celebrating' ? mood : 'celebrating'
    fedAt = isoNow()
  } else if (kind === 'play') {
    hungerDelta = 0
    mood = 'happy'
  } else if (kind === 'pet') {
    hungerDelta = 0
    mood = 'happy'
  } else if (kind === 'rest') {
    hungerDelta = 0
    mood = 'sleeping'
  }

  const currentHunger = effectiveHunger(ctx.db, pet)
  const nextHunger = Math.max(0, Math.min(100, currentHunger + hungerDelta))
  /** What actually landed, so a +100 meal on a nearly-full pet never records a lie. */
  const appliedHunger = nextHunger - currentHunger
  const revived = wasSkeleton

  const tx = ctx.db.transaction(() => {
    ctx.db
      .query(
        `UPDATE pets SET hunger = ?, mood = ?, last_care_at = ?, last_fed_at = ?, growth_ep = growth_ep + ?,
                         is_skeleton = 0, skeleton_since = NULL, updated_at = ? WHERE id = ?`,
      )
      .run(nextHunger, revived ? 'celebrating' : mood, isoNow(), fedAt, growthGain, isoNow(), pet.id)

    ctx.db.query(
      `INSERT INTO pet_care_events (id, pet_id, user_id, kind, item_id, sc_cost, growth_ep_gain, hunger_delta, local_day, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(newId('pc'), pet.id, auth.user.id, kind === 'rest' ? 'visit' : kind === 'revive' ? 'revive' : kind, usedItem, scSpent, growthGain, appliedHunger, ctx.localDay, isoNow())

    if (revived) {
      ctx.db.query(
        `INSERT INTO pet_care_events (id, pet_id, user_id, kind, sc_cost, growth_ep_gain, hunger_delta, local_day, created_at)
         VALUES (?, ?, ?, 'revive', 0, 0, 0, ?, ?)`,
      ).run(newId('pc'), pet.id, auth.user.id, ctx.localDay, isoNow())
    }
  })
  tx()

  const evolve = advancePetStage(ctx.db, pet.id)
  return jsonResponse(
    {
      pet: hydratePet(ctx.db, getPet(ctx.db, pet.id)!, ctx.localDay),
      scSpent,
      balances: computeBalances(ctx.db, auth.user.id, ctx.localDay),
      revived,
      evolved: evolve.evolved,
      celebration: { animation: revived ? 'lightning_revive' : 'hearts', skippable: true },
    },
    ctx.requestId,
  )
}

class DryRunRollback extends Error {}

function batchHandler(ctx: Ctx, auth: AuthContext) {
  const dryRun = ctx.body.dryRun === true
  const rooms = Array.isArray(ctx.body.rooms) ? ctx.body.rooms : []
  const chores = Array.isArray(ctx.body.chores) ? ctx.body.chores : []
  if (chores.length > 200) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Add at most 200 chores per batch.')

  const result = {
    roomsCreated: 0,
    roomsReused: 0,
    choresCreated: 0,
    choresUpdated: 0,
    choresSkipped: 0,
    results: [] as any[],
  }

  const run = ctx.db.transaction(() => {
    for (const r of rooms) {
      const roomTag = requireString(r, 'roomTag', { min: 2, max: 32 })
      const exists = ctx.db.query('SELECT 1 FROM room_bundles WHERE room_tag = ?').get(roomTag)
      const bundle = r.bundle ?? {}
      ctx.db.query(
        `INSERT INTO room_bundles (id, room_tag, name, emoji, bonus_cp, bonus_ep, bonus_sc, reward_label, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
         ON CONFLICT(room_tag) DO UPDATE SET
           name = excluded.name, emoji = excluded.emoji,
           bonus_cp = excluded.bonus_cp, bonus_ep = excluded.bonus_ep, bonus_sc = excluded.bonus_sc,
           reward_label = COALESCE(excluded.reward_label, room_bundles.reward_label), updated_at = excluded.updated_at`,
      ).run(
        newId('rb'),
        roomTag,
        String(r.name ?? roomTag.replace(/_/g, ' ')),
        String(r.emoji ?? '🏠').slice(0, 8),
        Number(bundle.bonusCp ?? 0) || 0,
        Number(bundle.bonusEp ?? 0) || 0,
        Number(bundle.bonusSc ?? 0) || 0,
        bundle.rewardLabel ?? null,
        isoNow(),
        isoNow(),
      )
      if (exists) result.roomsReused++
      else result.roomsCreated++
    }

    for (const [index, raw] of chores.entries()) {
      try {
        const title = requireString(raw, 'title', { min: 2, max: 80 })
        const roomTag = requireString(raw, 'roomTag', { min: 2, max: 32 })
        const existing = ctx.db
          .query('SELECT id FROM chores WHERE title = ? AND room_tag = ? AND is_active = 1')
          .get(title, roomTag) as { id: string } | null
        if (existing) {
          // Update the board row in place (keeps claim history intact).
          const sets: string[] = []
          const args: unknown[] = []
          if (raw.pointsBase !== undefined) {
            sets.push('points_base = ?')
            args.push(intField(raw, 'pointsBase', 10, 0, 10000))
          }
          if (raw.deepCleanBonus !== undefined) {
            sets.push('deep_clean_bonus = ?')
            args.push(intField(raw, 'deepCleanBonus', 0, 0, 10000))
          }
          if (raw.steps !== undefined) {
            sets.push('steps_json = ?')
            args.push(JSON.stringify(stringArray(raw.steps, 'steps')))
          }
          if (raw.deepCleanTasks !== undefined) {
            sets.push('deep_clean_tasks_json = ?')
            args.push(JSON.stringify(stringArray(raw.deepCleanTasks, 'deepCleanTasks')))
          }
          if (raw.detailedInstructions !== undefined) {
            sets.push('detailed_instructions = ?')
            args.push(String(raw.detailedInstructions).slice(0, 8000))
          }
          if (raw.isDaily !== undefined) {
            sets.push('is_daily = ?')
            args.push(raw.isDaily ? 1 : 0)
          }
          if (raw.bigChore !== undefined) {
            sets.push('big_chore = ?')
            args.push(raw.bigChore ? 1 : 0)
          }
          if (sets.length) {
            sets.push('version = version + 1', 'updated_at = ?')
            args.push(isoNow(), existing.id)
            ctx.db.query(`UPDATE chores SET ${sets.join(', ')} WHERE id = ?`).run(...(args as any[]))
          }
          if (raw.checklist !== undefined) replaceChecklist(ctx.db, existing.id, raw.checklist)
          result.choresUpdated++
          result.results.push({ clientRef: raw.clientRef ?? null, choreId: existing.id, action: 'updated' })
        } else {
          const id = createChoreRecord(ctx.db, raw, auth.user.id)
          result.choresCreated++
          result.results.push({ clientRef: raw.clientRef ?? null, choreId: id, action: 'created' })
        }
      } catch (err) {
        if (err instanceof ApiError) {
          throw new ApiError(err.status, err.code, err.message, {
            ...(err.details as object),
            index,
            field: `chores[${index}]`,
          })
        }
        throw err
      }
    }

    if (dryRun) throw new DryRunRollback('dry-run')
  })

  try {
    run()
  } catch (err) {
    if (!(err instanceof DryRunRollback)) throw err
  }

  audit(ctx.db, {
    actorId: auth.user.id,
    actorRole: auth.user.role,
    action: dryRun ? 'chore.batch.dry_run' : 'chore.batch',
    entityType: 'chore',
    entityId: null,
    after: { rooms: rooms.length, chores: chores.length, ...result, results: undefined },
    requestId: ctx.requestId,
    localDay: ctx.localDay,
  })

  return jsonResponse(result, ctx.requestId, dryRun ? 200 : 201)
}
