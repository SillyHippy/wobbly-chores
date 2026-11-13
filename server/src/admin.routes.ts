/**
 * Notifications, nudges, ledger visibility, admin points/config/audit/step-up,
 * and the BYO-provider AI pet chat with guardrails + parent-visible logging.
 */
import { resolveAiKey } from './adminparity.routes'
import { randomBytes } from 'node:crypto'
import type { AuthContext } from './auth'
import {
  issueStepUpToken,
  requireAuth,
  requireRole,
  requireStepUp,
  requireSuperAdmin,
  verifyPin,
} from './auth'
import {
  audit,
  computeBalances,
  getConfig,
  getConfigBool,
  getConfigInt,
  notify,
  postLedger,
  sumLedger,
  unreadCount,
} from './economy'
import { ApiError, isoNow, jsonResponse, newId, requireString, safeJson, sha256Hex, queryLimit } from './http'
import { activePet, hydratePet } from './pets'
import { route, type Ctx, type Route } from './router'
import { getFamilyTimezone, getLocalClock, getLocalDay } from './tz'

function isQuietNow(db: Ctx['db'], tz: string, user: any): boolean {
  const { hour, minute } = getLocalClock(tz)
  const minutes = hour * 60 + minute
  const parse = (s: string): number => {
    const [h, m] = s.split(':').map(Number)
    return h * 60 + m
  }
  const start = parse(user?.quiet_hours_start || getConfig(db, 'quiet_hours.start', '20:00'))
  const end = parse(user?.quiet_hours_end || getConfig(db, 'quiet_hours.end', '08:00'))
  return start <= end ? minutes >= start && minutes < end : minutes >= start || minutes < end
}

export const adminRoutes: Route[] = [
  // --- notifications ------------------------------------------------------
  route('GET', '/api/v1/notifications', (ctx) => {
    const auth = requireAuth(ctx)
    const isReviewer = auth.user.role === 'admin' || auth.user.role === 'coadmin'
    const userId = isReviewer && ctx.url.searchParams.get('userId') ? ctx.url.searchParams.get('userId')! : auth.user.id
    const unreadOnly = ctx.url.searchParams.get('unreadOnly') === 'true'
    const limit = queryLimit(ctx.url, 50, 100)
    const rows = ctx.db
      .query(
        `SELECT * FROM notifications WHERE user_id = ? AND dismissed_at IS NULL
         AND (scheduled_for IS NULL OR scheduled_for <= ?)
         ${unreadOnly ? 'AND read_at IS NULL' : ''} ORDER BY created_at DESC LIMIT ?`,
      )
      .all(userId, isoNow(), limit) as any[]
    return jsonResponse(
      rows.map((n) => ({
        id: n.id,
        kind: n.kind,
        title: n.title,
        body: n.body,
        payload: safeJson<Record<string, unknown>>(n.payload_json, {}),
        priority: n.priority,
        readAt: n.read_at,
        scheduledFor: n.scheduled_for,
        createdAt: n.created_at,
      })),
      ctx.requestId,
      200,
      { unread: unreadCount(ctx.db, userId) },
    )
  }),

  route('POST', '/api/v1/notifications/read', (ctx) => {
    const auth = requireAuth(ctx)
    let marked = 0
    if (ctx.body.all === true) {
      const res = ctx.db
        .query('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL')
        .run(isoNow(), auth.user.id)
      marked = Number(res.changes)
    } else {
      const ids: string[] = Array.isArray(ctx.body.ids)
        ? ctx.body.ids.map((x: unknown) => String(x))
        : ctx.body.id
          ? [String(ctx.body.id)]
          : []
      if (ids.length === 0) throw new ApiError(422, 'VALIDATION_FAILED', 'Pick which notifications to mark read.')
      const stmt = ctx.db.query('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL')
      for (const id of ids) {
        const res = stmt.run(isoNow(), id, auth.user.id)
        marked += Number(res.changes)
      }
    }
    return jsonResponse({ marked, unread: unreadCount(ctx.db, auth.user.id) }, ctx.requestId)
  }),

  route('POST', '/api/v1/notifications/:id/read', (ctx) => {
    const auth = requireAuth(ctx)
    const res = ctx.db
      .query('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL')
      .run(isoNow(), ctx.params.id, auth.user.id)
    if (Number(res.changes) === 0) {
      const exists = ctx.db.query('SELECT 1 FROM notifications WHERE id = ? AND user_id = ?').get(ctx.params.id, auth.user.id)
      if (!exists) throw new ApiError(404, 'NOT_FOUND', 'That notification is not here.')
    }
    return jsonResponse({ readAt: isoNow() }, ctx.requestId)
  }),

  route('POST', '/api/v1/admin/nudges', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    requireStepUp(ctx.db, auth, ctx.req, 'nudge.send')

    const userIds = Array.isArray(ctx.body.userIds) ? ctx.body.userIds.map((x: unknown) => String(x)) : []
    if (userIds.length === 0) throw new ApiError(422, 'VALIDATION_FAILED', 'Pick at least one kid.')

    const template = String(ctx.body.template ?? 'custom')
    const templates: Record<string, { title: string; body: string }> = {
      pet_missed: { title: 'Your pet misses you 🦎', body: 'Come say hi and do a tiny chore together!' },
      chores_close: { title: 'Chores close at 8! ⏰', body: 'Finish your dailies before bedtime.' },
      tier_close: { title: "You're close to the next tier! 🏆", body: 'A few more points and you level up.' },
      custom: { title: ctx.body.title ?? 'A note from Dad', body: ctx.body.body ?? '' },
    }
    if (!templates[template]) throw new ApiError(422, 'VALIDATION_FAILED', 'That nudge template is not one we know.')
    const title = String(ctx.body.title ?? templates[template].title).slice(0, 120)
    const body = String(ctx.body.body ?? templates[template].body).slice(0, 500)
    if (!title) throw new ApiError(422, 'VALIDATION_FAILED', 'Give the nudge a title.')

    const priority = ['low', 'normal', 'high'].includes(ctx.body.priority) ? ctx.body.priority : 'normal'
    const override = ctx.body.overrideQuietHours === true
    const scheduledFor = ctx.body.scheduledFor ?? null
    const tz = getFamilyTimezone(ctx.db)

    let created = 0
    let quietHoursSkipped = 0
    const tx = ctx.db.transaction(() => {
      for (const userId of userIds) {
        const user = ctx.db.query('SELECT * FROM users WHERE id = ? AND is_active = 1').get(userId) as any | null
        if (!user) continue
        if (isQuietNow(ctx.db, tz, user) && !(priority === 'high' && override)) {
          quietHoursSkipped++
          continue
        }
        notify(ctx.db, userId, 'nudge', title, body, { template }, priority, auth.user.id)
        if (scheduledFor) {
          ctx.db
            .query("UPDATE notifications SET scheduled_for = ? WHERE id = (SELECT id FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 1)")
            .run(scheduledFor, userId)
        }
        created++
      }
    })
    tx()

    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'nudge.send',
      entityType: 'notification',
      entityId: null,
      after: { userIds, template, title, priority, scheduledFor, created, quietHoursSkipped },
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })

    return jsonResponse({ created, scheduled: !!scheduledFor, quietHoursSkipped }, ctx.requestId, 201)
  }),

  // --- ledger -------------------------------------------------------------
  route('GET', '/api/v1/ledger', (ctx) => {
    const auth = requireAuth(ctx)
    const isReviewer = auth.user.role === 'admin' || auth.user.role === 'coadmin'
    const userId = isReviewer && ctx.url.searchParams.get('userId') ? ctx.url.searchParams.get('userId')! : auth.user.id
    const limit = queryLimit(ctx.url, 100, 200)
    const rows = ctx.db
      .query('SELECT * FROM points_ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(userId, limit) as any[]
    return jsonResponse(
      rows.map((l) => ({
        id: l.id,
        kind: l.kind,
        cp: l.cp_delta,
        ep: l.ep_delta,
        sc: l.sc_delta,
        localDay: l.local_day,
        monthKey: l.month_key,
        reason: l.note,
        refType: l.ref_type,
        refId: l.ref_id,
        createdAt: l.created_at,
      })),
      ctx.requestId,
    )
  }),

  route('GET', '/api/v1/me/points', (ctx) => {
    const auth = requireAuth(ctx)
    const rows = ctx.db
      .query('SELECT * FROM points_ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT 100')
      .all(auth.user.id) as any[]
    return jsonResponse(
      rows.map((l) => ({
        id: l.id,
        kind: l.kind,
        cp: l.cp_delta,
        ep: l.ep_delta,
        sc: l.sc_delta,
        localDay: l.local_day,
        reason: l.note,
        refType: l.ref_type,
        refId: l.ref_id,
        createdAt: l.created_at,
      })),
      ctx.requestId,
    )
  }),

  // --- admin points -------------------------------------------------------
  route('POST', '/api/v1/admin/points-adjust', (ctx) => {
    const auth = requireSuperAdmin(ctx) // B3: points economy is owner-only
    requireStepUp(ctx.db, auth, ctx.req, 'points.adjust')

    const userId = requireString(ctx.body, 'userId', { min: 2, max: 64 })
    const user = ctx.db.query('SELECT * FROM users WHERE id = ?').get(userId) as any | null
    if (!user) throw new ApiError(404, 'NOT_FOUND', 'That person is not in this household.')

    const cp = Number(ctx.body.cp ?? 0)
    const ep = Number(ctx.body.ep ?? 0)
    const sc = Number(ctx.body.sc ?? 0)
    for (const [key, value] of Object.entries({ cp, ep, sc })) {
      if (!Number.isInteger(value) || Math.abs(value) > 100000) {
        throw new ApiError(422, 'VALIDATION_FAILED', `${key} must be a whole number under 100000.`)
      }
    }
    if (cp === 0 && ep === 0 && sc === 0) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'Change at least one of cp, ep, or sc.')
    }
    const note = String(ctx.body.note ?? 'Admin adjustment').slice(0, 500)
    const before = computeBalances(ctx.db, userId, ctx.localDay)

    const ledgerId = postLedger(ctx.db, {
      userId,
      kind: 'admin_adjust',
      cp,
      ep,
      sc,
      localDay: ctx.localDay,
      refType: 'admin',
      refId: auth.user.id,
      note,
      createdBy: auth.user.id,
    })

    const after = computeBalances(ctx.db, userId, ctx.localDay)
    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'points.adjust',
      entityType: 'user',
      entityId: userId,
      before: { cp: before.cpEarned, ep: before.epEarned, sc: before.scBalance },
      after: { cp: after.cpEarned, ep: after.epEarned, sc: after.scBalance, delta: { cp, ep, sc }, ledgerId, note },
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })

    return jsonResponse({ ledgerId, balances: after }, ctx.requestId)
  }),

  // --- audit --------------------------------------------------------------
  route('GET', '/api/v1/admin/audit', (ctx) => {
    requireRole(ctx, ['admin', 'coadmin'])
    const clauses: string[] = []
    const args: unknown[] = []
    for (const [param, col] of [
      ['entityType', 'entity_type'],
      ['entityId', 'entity_id'],
      ['actorId', 'actor_id'],
      ['action', 'action'],
    ] as const) {
      const value = ctx.url.searchParams.get(param)
      if (value) {
        clauses.push(`${col} = ?`)
        args.push(value)
      }
    }
    const from = ctx.url.searchParams.get('from')
    const to = ctx.url.searchParams.get('to')
    if (from) {
      clauses.push('local_day >= ?')
      args.push(from)
    }
    if (to) {
      clauses.push('local_day <= ?')
      args.push(to)
    }
    const limit = queryLimit(ctx.url, 100, 500)
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
    const rows = ctx.db
      .query(`SELECT * FROM audit_log ${where} ORDER BY created_at DESC LIMIT ?`)
      .all(...(args as any[]), limit) as any[]
    return jsonResponse(
      rows.map((a) => ({
        id: a.id,
        actorId: a.actor_id,
        actorRole: a.actor_role,
        action: a.action,
        entityType: a.entity_type,
        entityId: a.entity_id,
        before: safeJson<any>(a.before_json, null),
        after: safeJson<any>(a.after_json, null),
        requestId: a.request_id,
        localDay: a.local_day,
        createdAt: a.created_at,
      })),
      ctx.requestId,
    )
  }),

  // --- config -------------------------------------------------------------
  route('GET', '/api/v1/admin/config', (ctx) => {
    requireRole(ctx, ['admin', 'coadmin'])
    const rows = ctx.db.query('SELECT * FROM config ORDER BY key ASC').all() as any[]
    return jsonResponse(
      rows.map((r) => ({
        key: r.key,
        value: r.is_secret === 1 ? (r.value ? `••••${String(r.value).slice(-4)}` : '') : r.value,
        valueType: r.value_type,
        isSecret: r.is_secret === 1,
        description: r.description,
        updatedAt: r.updated_at,
        updatedBy: r.updated_by,
      })),
      ctx.requestId,
    )
  }),

  route('PUT', '/api/v1/admin/config', (ctx) => {
    const auth = requireSuperAdmin(ctx) // B3: economy config is owner-only
    requireStepUp(ctx.db, auth, ctx.req, 'config.update')

    let entries: Array<[string, unknown]> = []
    if (ctx.body.key !== undefined) entries = [[String(ctx.body.key), ctx.body.value]]
    else if (ctx.body.values && typeof ctx.body.values === 'object') entries = Object.entries(ctx.body.values)
    else entries = Object.entries(ctx.body).filter(([k]) => k !== 'reason')

    if (entries.length === 0) throw new ApiError(422, 'VALIDATION_FAILED', 'Nothing to update.')
    const before: Record<string, string> = {}
    const after: Record<string, string> = {}

    const tx = ctx.db.transaction(() => {
      for (const [key, rawValue] of entries) {
        const existing = ctx.db.query('SELECT * FROM config WHERE key = ?').get(key) as any | null
        if (!existing) throw new ApiError(422, 'VALIDATION_FAILED', `Unknown config key: ${key}`)
        const value = typeof rawValue === 'boolean' ? (rawValue ? '1' : '0') : String(rawValue ?? '')
        before[key] = existing.is_secret === 1 ? '(secret)' : existing.value
        after[key] = existing.is_secret === 1 ? '(secret)' : value
        ctx.db.query('UPDATE config SET value = ?, updated_at = ?, updated_by = ? WHERE key = ?').run(value, isoNow(), auth.user.id, key)
        if (key === 'economy.points_per_dollar') {
          const ppd = Number(value)
          if (!Number.isInteger(ppd) || ppd < 1 || ppd > 100000) throw new ApiError(422, 'VALIDATION_FAILED', 'Points per dollar must be a whole number from 1 to 100000.')
          // DECISION (recompute): a cash prize's dollar value is the contract; its point price follows the rate.
          // Pending/old redemptions keep the sc_spent they were charged (snapshot), only the shelf price moves.
          const cash = ctx.db.query("SELECT id, slug, price_sc, cash_value_cents FROM store_prizes WHERE kind = 'cash' AND cash_value_cents IS NOT NULL").all() as any[]
          for (const p of cash) {
            const next = Math.max(1, Math.round((p.cash_value_cents * ppd) / 100))
            if (next !== p.price_sc) {
              ctx.db.query('UPDATE store_prizes SET price_sc = ?, updated_at = ? WHERE id = ?').run(next, isoNow(), p.id)
              audit(ctx.db, {
                actorId: auth.user.id,
                actorRole: auth.user.role,
                action: 'prize.reprice',
                entityType: 'store_prize',
                entityId: p.id,
                before: { priceSc: p.price_sc },
                after: { priceSc: next, cashValueCents: p.cash_value_cents, pointsPerDollar: ppd },
                requestId: ctx.requestId,
                localDay: ctx.localDay,
              })
            }
          }
        }
      }
    })
    tx()

    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'config.update',
      entityType: 'config',
      entityId: entries.map(([k]) => k).join(','),
      before,
      after,
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })

    return jsonResponse({ updated: entries.length, keys: entries.map(([k]) => k) }, ctx.requestId)
  }),

  // --- step-up ------------------------------------------------------------
  route('POST', '/api/v1/admin/step-up', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    const pin = requireString(ctx.body, 'pin', { min: 4, max: 32 })
    const action = requireString(ctx.body, 'action', { min: 3, max: 64 })
    const entityId = ctx.body.entityId ? String(ctx.body.entityId) : null

    const maxFailures = getConfigInt(ctx.db, 'auth.pin_max_failures', 5)
    if (auth.user.pin_locked_until && auth.user.pin_locked_until > isoNow()) {
      throw new ApiError(429, 'PIN_LOCKED', 'Too many tries. Wait a few minutes.', { lockedUntil: auth.user.pin_locked_until })
    }
    if (!verifyPin(pin, auth.user.pin_hash)) {
      const failures = auth.user.pin_failed_count + 1
      const lockMinutes = getConfigInt(ctx.db, 'auth.pin_lockout_minutes', 15)
      const lockUntil = failures >= maxFailures ? new Date(Date.now() + lockMinutes * 60_000).toISOString() : null
      ctx.db
        .query('UPDATE users SET pin_failed_count = ?, pin_locked_until = ?, updated_at = ? WHERE id = ?')
        .run(failures, lockUntil, isoNow(), auth.user.id)
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'That PIN is not right.')
    }
    ctx.db.query('UPDATE users SET pin_failed_count = 0, pin_locked_until = NULL WHERE id = ?').run(auth.user.id)

    const { stepUpToken, expiresAt } = issueStepUpToken(ctx.db, auth, action, entityId)
    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'admin.step_up',
      entityType: 'config',
      entityId,
      after: { action, expiresAt },
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })
    return jsonResponse({ status: 'approved', stepUpToken, expiresAt }, ctx.requestId)
  }),

  // --- AI chat ------------------------------------------------------------
  route('POST', '/api/v1/chat', (ctx) => {
    const auth = requireAuth(ctx)
    return chatHandler(ctx, auth)
  }),

  route('GET', '/api/v1/chat/messages', (ctx) => {
    const auth = requireAuth(ctx)
    const rows = ctx.db
      .query('SELECT * FROM pet_chat_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(auth.user.id) as any[]
    return jsonResponse(
      rows.reverse().map((r) => ({ id: r.id, role: r.role, text: r.text, canned: r.canned === 1, createdAt: r.created_at })),
      ctx.requestId,
    )
  }),

  route('GET', '/api/v1/admin/chat-logs', (ctx) => {
    requireRole(ctx, ['admin', 'coadmin'])
    const userId = ctx.url.searchParams.get('userId')
    const rows = ctx.db
      .query(
        `SELECT l.*, u.display_name FROM pet_chat_logs l LEFT JOIN users u ON u.id = l.user_id
         WHERE (? IS NULL OR l.user_id = ?) ORDER BY l.created_at DESC LIMIT 200`,
      )
      .all(userId, userId) as any[]
    return jsonResponse(
      rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        userName: r.display_name,
        petId: r.pet_id,
        role: r.role,
        text: r.text,
        flagged: r.flagged === 1,
        canned: r.canned === 1,
        localDay: r.local_day,
        createdAt: r.created_at,
      })),
      ctx.requestId,
    )
  }),
]

// ---------------------------------------------------------------------------
// Chat implementation
// ---------------------------------------------------------------------------

const CRISIS = /(kill myself|hurt myself|suicide|self[- ]?harm|abus(e|ed|ing)|unsafe at home|afraid of (him|her|them)|want to die)/i
const SENTIENCE = /(i am (a )?(real|alive|sentient|conscious)|i'?m (real|alive|sentient)|i am not an ai|not a bot)/i

function cannedReply(line: string, extra: Record<string, unknown> = {}) {
  return { reply: line, disclosure: 'canned', canned: true, ...extra }
}

async function chatHandler(ctx: Ctx, auth: AuthContext) {
  const message = requireString(ctx.body, 'message', { min: 1, max: 800 })
  const pet = activePet(ctx.db, auth.user.id)
  if (!pet) throw new ApiError(409, 'CONFLICT', 'Adopt a pet before you chat.')

  // Rate limit: 20 child messages per rolling hour.
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString()
  const recent = ctx.db
    .query("SELECT COUNT(*) AS c FROM pet_chat_logs WHERE user_id = ? AND role = 'child' AND created_at >= ?")
    .get(auth.user.id, hourAgo) as { c: number }
  if (recent.c >= 20) {
    throw new ApiError(429, 'RATE_LIMITED', 'Lots of chatting! Take a break and come back in a little while.', {
      retryAfterSeconds: 600,
    })
  }

  const petSummary = hydratePet(ctx.db, pet, ctx.localDay)
  const maxChars = getConfigInt(ctx.db, 'ai.max_reply_chars', 600)
  const logId = newId('cm')

  ctx.db.query(
    `INSERT INTO pet_chat_logs (id, user_id, pet_id, role, text, flagged, canned, local_day, created_at)
     VALUES (?, ?, ?, 'child', ?, 0, 0, ?, ?)`,
  ).run(logId, auth.user.id, pet.id, message, ctx.localDay, isoNow())

  const dailyCount = ctx.db
    .query("SELECT COUNT(*) AS c FROM pet_chat_logs WHERE user_id = ? AND local_day = ? AND role = 'child'")
    .get(auth.user.id, ctx.localDay) as { c: number }

  const logReply = (text: string, opts: { canned: boolean; flagged?: boolean }): string => {
    const id = newId('cm')
    ctx.db.query(
      `INSERT INTO pet_chat_logs (id, user_id, pet_id, role, text, flagged, canned, local_day, created_at)
       VALUES (?, ?, ?, 'pet', ?, ?, ?, ?, ?)`,
    ).run(id, auth.user.id, pet.id, text.slice(0, maxChars), opts.flagged ? 1 : 0, opts.canned ? 1 : 0, ctx.localDay, isoNow())
    return id
  }

  // Crisis intercept: never let a model handle this.
  if (CRISIS.test(message)) {
    const reply =
      "That sounds like a really big feeling, and I'm glad you told me. 💛 Please find a grown-up you trust right now and tell them. I'm just an AI buddy, so a real person is the best helper here."
    const id = logReply(reply, { canned: true, flagged: true })
    return jsonResponse(
      {
        messageId: id,
        reply,
        disclosure: 'canned',
        aiAvailable: false,
        guardrails: { topicScoped: true, redactions: [], crisis: true },
        remainingToday: Math.max(0, 20 - dailyCount.c),
      },
      ctx.requestId,
    )
  }

  const enabled = getConfigBool(ctx.db, 'ai.enabled', false)
  const baseUrl = getConfig(ctx.db, 'ai.base_url', '')
  const apiKey = resolveAiKey(ctx.db)
  const model = getConfig(ctx.db, 'ai.model', '')

  const smartCanned = () => {
    const openChore = ctx.db
      .query(
        `SELECT c.title, c.points_base FROM chores c
         WHERE c.is_active = 1 AND c.archived_at IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM claims cl WHERE cl.user_id = ? AND cl.chore_id = c.id
               AND cl.status = 'approved' AND cl.local_day = ?
           )
         ORDER BY c.sort_order ASC LIMIT 1`,
      )
      .get(auth.user.id, ctx.localDay) as { title: string; points_base: number } | null

    const suggestions = [
      `I'm an AI buddy, not a real creature! 🤖 But I was thinking: ${openChore ? `"${openChore.title}" is still open for ${openChore.points_base} points.` : 'you already cleared the whole board today — huge!'}`,
      `${petSummary.name} here! I'm an AI, not a real animal. 🦴 ${openChore ? `Want to grab "${openChore.title}" together?` : 'You finished everything — want to play a game?'}`,
      `Beep boop — AI buddy reporting! 🤖 I vote we do one tiny step of ${openChore ? `"${openChore.title}"` : 'a chore'}, then take a snack break.`,
    ]
    const line = suggestions[Math.floor(Math.random() * suggestions.length)]
    return line
  }

  if (!enabled || !baseUrl || !apiKey || !model) {
    const reply = smartCanned().slice(0, maxChars)
    const id = logReply(reply, { canned: true })
    return jsonResponse(
      {
        messageId: id,
        reply,
        disclosure: 'canned',
        aiAvailable: false,
        guardrails: { topicScoped: true, redactions: [] },
        remainingToday: Math.max(0, 20 - dailyCount.c),
      },
      ctx.requestId,
    )
  }

  // PII-minimized profile: pet nickname, no real age, no full name.
  const system = [
    `You are ${petSummary.name}, a cartoon ${petSummary.speciesName} pet in a kids chore app.`,
    `You are an AI buddy and must always say so if asked. Never claim to be real, alive, or sentient.`,
    `Stay on topics: chores, points, check-ins, feelings, encouragement, and pet care. No links, no purchases, no requests for personal information.`,
    `Current mood: ${petSummary.mood}. Stage: ${petSummary.stage}.`,
    `Keep replies under ${maxChars} characters, playful, kind, and age-appropriate. Use at most one emoji.`,
  ].join(' ')

  let reply = ''
  let usedFallback = false
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: message },
        ],
        temperature: 0.8,
        max_tokens: 220,
      }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) throw new Error(`provider ${res.status}`)
    const payload = (await res.json()) as any
    reply = String(payload?.choices?.[0]?.message?.content ?? '').trim()
    if (!reply) throw new Error('empty completion')
  } catch (err) {
    usedFallback = true
    reply = smartCanned()
  }

  let flagged = false
  if (SENTIENCE.test(reply)) {
    flagged = true
    reply = smartCanned()
    usedFallback = true
  }
  if (reply.length > maxChars) reply = `${reply.slice(0, Math.max(0, maxChars - 1))}…`

  const id = logReply(reply, { canned: usedFallback, flagged })
  return jsonResponse(
    {
      messageId: id,
      reply,
      disclosure: usedFallback ? 'canned' : 'ai',
      aiAvailable: !usedFallback,
      providerError: usedFallback || undefined,
      guardrails: { topicScoped: true, redactions: [], flagged },
      remainingToday: Math.max(0, 20 - dailyCount.c),
    },
    ctx.requestId,
  )
}
