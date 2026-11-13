/**
 * Daily reminders.
 *
 *   Any member (kid or parent), for themselves:
 *     GET    /reminders            own reminders (everyone sees only their own)
 *     POST   /reminders            create one for yourself
 *     PATCH  /reminders/:id        edit one you created for yourself
 *     DELETE /reminders/:id        delete one you created for yourself
 *   Parent only (flagged `parent`, refused centrally in app.ts, and again by requireRole):
 *     GET    /admin/reminders[?userId=]   every reminder in the household
 *     POST   /admin/reminders             create a daily reminder FOR any member
 *     PATCH  /admin/reminders/:id         edit any reminder
 *     DELETE /admin/reminders/:id         delete any reminder
 *
 *   Done ticks (own reminders): POST|DELETE /reminders/:id/done — one row per (member, reminder, family local day).
 * Delete is a soft delete (deleted_at/deleted_by) so the audit trail always points at a real row.
 * Guards: max reminders per member (config reminders.max_per_user, default 20), no duplicate title+time.
 * Every write is audited (reminder.create / reminder.update / reminder.delete); done ticks are not (too noisy).
 * A reminder is a title, a local time of day (HH:MM, repeats daily) and an optional chore link.
 */
import type { Database } from 'bun:sqlite'
import { requireAuth, requireRole } from './auth'
import { audit } from './economy'
import { ApiError, isoNow, jsonResponse, newId, requireString } from './http'
import { route, type Ctx, type Route } from './router'
import { getFamilyTimezone, getLocalClock } from './tz'
import { getConfig } from './economy'

const PARENT = { parent: true } as const
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

const toMin = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** Is a wall-clock time (HH:MM) inside this member's quiet hours (their own, else the household's)? */
function inQuietHours(db: Database, user: any, hhmm: string): boolean {
  const start = toMin(user?.quiet_hours_start || getConfig(db, 'quiet_hours.start', '20:00'))
  const end = toMin(user?.quiet_hours_end || getConfig(db, 'quiet_hours.end', '08:00'))
  const t = toMin(hhmm)
  return start <= end ? t >= start && t < end : t >= start || t < end
}

interface ViewEnv {
  nowMin: number
  doneIds: Set<string>
  users: Map<string, any>
  db: Database
}

function viewEnv(db: Database, localDay: string, userIds: string[]): ViewEnv {
  const { hour, minute } = getLocalClock(getFamilyTimezone(db))
  const doneIds = new Set<string>()
  for (const row of db.query('SELECT reminder_id FROM reminder_done WHERE local_day = ?').all(localDay) as any[]) doneIds.add(row.reminder_id)
  const users = new Map<string, any>()
  for (const id of new Set(userIds)) users.set(id, db.query('SELECT id, quiet_hours_start, quiet_hours_end FROM users WHERE id = ?').get(id))
  return { nowMin: hour * 60 + minute, doneIds, users, db }
}

/**
 * dueState is computed on the server from the family clock (never the phone clock):
 *   done | now (due within the last hour) | overdue | upcoming
 * `quiet` marks a reminder whose time falls inside quiet hours: it is still shown in the app, it just never buzzes.
 */
function view(r: any, env?: ViewEnv) {
  const t = toMin(r.time_of_day)
  const done = env ? env.doneIds.has(r.id) : false
  let dueState: string | null = null
  let minutesUntil: number | null = null
  if (env) {
    if (done) dueState = 'done'
    else if (t > env.nowMin) {
      dueState = 'upcoming'
      minutesUntil = t - env.nowMin
    } else dueState = env.nowMin - t <= 60 ? 'now' : 'overdue'
  }
  return {
    id: r.id,
    userId: r.user_id,
    userName: r.user_name ?? null,
    createdBy: r.created_by,
    createdByName: r.created_by_name ?? null,
    createdByParent: r.created_by !== r.user_id,
    title: r.title,
    timeOfDay: r.time_of_day,
    choreId: r.chore_id ?? null,
    choreTitle: r.chore_title ?? null,
    choreEmoji: r.chore_emoji ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    doneToday: done,
    dueState,
    minutesUntil,
    quiet: env ? inQuietHours(env.db, env.users.get(r.user_id), r.time_of_day) : false,
  }
}

const SELECT = `
  SELECT r.*, u.display_name AS user_name, cb.display_name AS created_by_name,
         c.title AS chore_title, c.emoji AS chore_emoji
  FROM reminders r
  JOIN users u ON u.id = r.user_id
  LEFT JOIN users cb ON cb.id = r.created_by
  LEFT JOIN chores c ON c.id = r.chore_id`
const ACTIVE = 'r.deleted_at IS NULL'

function listFor(ctx: Ctx, where: string, args: any[], order: string) {
  const rows = ctx.db.query(`${SELECT} WHERE ${ACTIVE}${where ? ' AND ' + where : ''} ${order}`).all(...args) as any[]
  const env = viewEnv(ctx.db, ctx.localDay, rows.map((r) => r.user_id))
  return jsonResponse({ reminders: rows.map((r) => view(r, env)) }, ctx.requestId, 200, { localDay: ctx.localDay, nowMinutes: env.nowMin })
}

function oneView(ctx: Ctx, id: string) {
  const row = fetchOne(ctx.db, id)
  return view(row, viewEnv(ctx.db, ctx.localDay, [row.user_id]))
}

function fetchOne(db: Database, id: string): any | null {
  return db.query(`${SELECT} WHERE r.id = ? AND r.deleted_at IS NULL`).get(id) as any | null
}

function readTime(body: Record<string, any>, required: boolean): string | undefined {
  const raw = body.timeOfDay ?? body.time_of_day
  if (raw === undefined || raw === null || raw === '') {
    if (required) throw new ApiError(422, 'VALIDATION_FAILED', 'Pick a time of day (HH:MM).', { fields: { timeOfDay: 'required' } })
    return undefined
  }
  if (typeof raw !== 'string' || !TIME_RE.test(raw)) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'timeOfDay must look like 07:30 (24-hour).', { fields: { timeOfDay: 'HH:MM' } })
  }
  return raw
}

function readChore(db: Database, body: Record<string, any>): string | null | undefined {
  if (!('choreId' in body)) return undefined
  const raw = body.choreId
  if (raw === null || raw === '') return null
  if (typeof raw !== 'string') throw new ApiError(422, 'VALIDATION_FAILED', 'choreId must be a chore id.', { fields: { choreId: 'string' } })
  const chore = db.query('SELECT id FROM chores WHERE id = ? AND is_active = 1').get(raw) as { id: string } | null
  if (!chore) throw new ApiError(422, 'VALIDATION_FAILED', 'That chore does not exist.', { fields: { choreId: 'unknown chore' } })
  return chore.id
}

function readTitle(body: Record<string, any>, required: boolean): string | undefined {
  if (!required && body.title === undefined) return undefined
  return requireString(body, 'title', { min: 1, max: 80 })
}

function insertReminder(ctx: Ctx, actor: { id: string; role: string }, userId: string, body: Record<string, any>) {
  const title = readTitle(body, true)!
  const time = readTime(body, true)!
  const choreId = readChore(ctx.db, body) ?? null
  const max = Math.max(1, Number(getConfig(ctx.db, 'reminders.max_per_user', '20')) || 20)
  const active = ctx.db.query('SELECT COUNT(*) AS c FROM reminders WHERE user_id = ? AND deleted_at IS NULL').get(userId) as { c: number }
  if (active.c >= max) throw new ApiError(409, 'REMINDER_LIMIT', `That is the most reminders (${max}). Delete one first.`)
  const dup = ctx.db
    .query('SELECT id FROM reminders WHERE user_id = ? AND deleted_at IS NULL AND lower(title) = lower(?) AND time_of_day = ?')
    .get(userId, title, time)
  if (dup) throw new ApiError(409, 'DUPLICATE_REMINDER', 'That reminder already exists at that time.')
  const id = newId('rm')
  const now = isoNow()
  ctx.db
    .query(
      `INSERT INTO reminders (id, user_id, created_by, title, time_of_day, chore_id, created_at, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, userId, actor.id, title, time, choreId, now, now, actor.id)
  const row = fetchOne(ctx.db, id)
  audit(ctx.db, {
    actorId: actor.id,
    actorRole: actor.role,
    action: 'reminder.create',
    entityType: 'reminder',
    entityId: id,
    after: { userId, title, timeOfDay: time, choreId, forOther: userId !== actor.id },
    requestId: ctx.requestId,
    localDay: ctx.localDay,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  })
  return jsonResponse({ reminder: oneView(ctx, id) }, ctx.requestId, 201)
}

function updateReminder(ctx: Ctx, actor: { id: string; role: string }, existing: any) {
  const title = readTitle(ctx.body, false)
  const time = readTime(ctx.body, false)
  const choreId = readChore(ctx.db, ctx.body)
  if (title === undefined && time === undefined && choreId === undefined) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'Change at least one of title, timeOfDay, or choreId.')
  }
  const next = {
    title: title ?? existing.title,
    time_of_day: time ?? existing.time_of_day,
    chore_id: choreId === undefined ? existing.chore_id : choreId,
  }
  const dup = ctx.db
    .query('SELECT id FROM reminders WHERE user_id = ? AND deleted_at IS NULL AND lower(title) = lower(?) AND time_of_day = ? AND id <> ?')
    .get(existing.user_id, next.title, next.time_of_day, existing.id)
  if (dup) throw new ApiError(409, 'DUPLICATE_REMINDER', 'That reminder already exists at that time.')
  ctx.db
    .query('UPDATE reminders SET title = ?, time_of_day = ?, chore_id = ?, updated_at = ?, updated_by = ? WHERE id = ?')
    .run(next.title, next.time_of_day, next.chore_id, isoNow(), actor.id, existing.id)
  audit(ctx.db, {
    actorId: actor.id,
    actorRole: actor.role,
    action: 'reminder.update',
    entityType: 'reminder',
    entityId: existing.id,
    before: { title: existing.title, timeOfDay: existing.time_of_day, choreId: existing.chore_id },
    after: { title: next.title, timeOfDay: next.time_of_day, choreId: next.chore_id, userId: existing.user_id },
    requestId: ctx.requestId,
    localDay: ctx.localDay,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  })
  return jsonResponse({ reminder: oneView(ctx, existing.id) }, ctx.requestId)
}

function deleteReminder(ctx: Ctx, actor: { id: string; role: string }, existing: any) {
  ctx.db.query('UPDATE reminders SET deleted_at = ?, deleted_by = ?, updated_at = ? WHERE id = ?').run(isoNow(), actor.id, isoNow(), existing.id)
  audit(ctx.db, {
    actorId: actor.id,
    actorRole: actor.role,
    action: 'reminder.delete',
    entityType: 'reminder',
    entityId: existing.id,
    before: { userId: existing.user_id, title: existing.title, timeOfDay: existing.time_of_day, choreId: existing.chore_id },
    requestId: ctx.requestId,
    localDay: ctx.localDay,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  })
  return jsonResponse({ deleted: true, id: existing.id }, ctx.requestId)
}

function ownEditable(ctx: Ctx, auth: { user: { id: string } }): any {
  const row = fetchOne(ctx.db, ctx.params.id)
  // Someone else's reminder looks like it does not exist.
  if (!row || row.user_id !== auth.user.id) throw new ApiError(404, 'NOT_FOUND', 'That reminder is not here.')
  if (row.created_by !== auth.user.id) {
    throw new ApiError(403, 'FORBIDDEN', 'A parent set that reminder. Ask them to change it.')
  }
  return row
}

export const reminderRoutes: Route[] = [
  route('GET', '/api/v1/reminders', (ctx) => {
    const auth = requireAuth(ctx)
    return listFor(ctx, 'r.user_id = ?', [auth.user.id], 'ORDER BY r.time_of_day ASC, r.created_at ASC')
  }),

  // Per-day done tick. Idempotent; the day is the family's local day, never sent by the client.
  route('POST', '/api/v1/reminders/:id/done', (ctx) => {
    const auth = requireAuth(ctx)
    const row = fetchOne(ctx.db, ctx.params.id)
    if (!row || row.user_id !== auth.user.id) throw new ApiError(404, 'NOT_FOUND', 'That reminder is not here.')
    ctx.db.query('INSERT OR IGNORE INTO reminder_done (user_id, reminder_id, local_day, done_at) VALUES (?, ?, ?, ?)').run(auth.user.id, row.id, ctx.localDay, isoNow())
    return jsonResponse({ reminder: oneView(ctx, row.id) }, ctx.requestId)
  }),

  route('DELETE', '/api/v1/reminders/:id/done', (ctx) => {
    const auth = requireAuth(ctx)
    const row = fetchOne(ctx.db, ctx.params.id)
    if (!row || row.user_id !== auth.user.id) throw new ApiError(404, 'NOT_FOUND', 'That reminder is not here.')
    ctx.db.query('DELETE FROM reminder_done WHERE user_id = ? AND reminder_id = ? AND local_day = ?').run(auth.user.id, row.id, ctx.localDay)
    return jsonResponse({ reminder: oneView(ctx, row.id) }, ctx.requestId)
  }),

  route('POST', '/api/v1/reminders', (ctx) => {
    const auth = requireAuth(ctx)
    const target = ctx.body.userId
    if (target !== undefined && target !== null && target !== auth.user.id) {
      throw new ApiError(403, 'FORBIDDEN', 'You can only make reminders for yourself.')
    }
    return insertReminder(ctx, auth.user, auth.user.id, ctx.body)
  }),

  route('PATCH', '/api/v1/reminders/:id', (ctx) => {
    const auth = requireAuth(ctx)
    return updateReminder(ctx, auth.user, ownEditable(ctx, auth))
  }),

  route('DELETE', '/api/v1/reminders/:id', (ctx) => {
    const auth = requireAuth(ctx)
    return deleteReminder(ctx, auth.user, ownEditable(ctx, auth))
  }),

  // --- parent-only --------------------------------------------------------
  route(
    'GET',
    '/api/v1/admin/reminders',
    (ctx) => {
      requireRole(ctx, ['admin', 'coadmin'])
      const userId = ctx.url.searchParams.get('userId')
      return userId
        ? listFor(ctx, 'r.user_id = ?', [userId], 'ORDER BY r.time_of_day ASC, r.created_at ASC')
        : listFor(ctx, '', [], 'ORDER BY u.display_name ASC, r.time_of_day ASC, r.created_at ASC')
    },
    PARENT,
  ),

  route(
    'POST',
    '/api/v1/admin/reminders',
    (ctx) => {
      const auth = requireRole(ctx, ['admin', 'coadmin'])
      const userId = requireString(ctx.body, 'userId', { min: 2, max: 64 })
      const user = ctx.db.query('SELECT id FROM users WHERE id = ? AND is_active = 1').get(userId) as { id: string } | null
      if (!user) throw new ApiError(422, 'VALIDATION_FAILED', 'That person is not in the household.', { fields: { userId: 'unknown member' } })
      return insertReminder(ctx, auth.user, user.id, ctx.body)
    },
    PARENT,
  ),

  route(
    'PATCH',
    '/api/v1/admin/reminders/:id',
    (ctx) => {
      const auth = requireRole(ctx, ['admin', 'coadmin'])
      const row = fetchOne(ctx.db, ctx.params.id)
      if (!row) throw new ApiError(404, 'NOT_FOUND', 'That reminder is not here.')
      return updateReminder(ctx, auth.user, row)
    },
    PARENT,
  ),

  route(
    'DELETE',
    '/api/v1/admin/reminders/:id',
    (ctx) => {
      const auth = requireRole(ctx, ['admin', 'coadmin'])
      const row = fetchOne(ctx.db, ctx.params.id)
      if (!row) throw new ApiError(404, 'NOT_FOUND', 'That reminder is not here.')
      return deleteReminder(ctx, auth.user, row)
    },
    PARENT,
  ),
]
