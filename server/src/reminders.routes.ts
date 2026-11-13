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
 * Every write is audited (reminder.create / reminder.update / reminder.delete).
 * A reminder is a title, a local time of day (HH:MM, repeats daily) and an optional chore link.
 */
import type { Database } from 'bun:sqlite'
import { requireAuth, requireRole } from './auth'
import { audit } from './economy'
import { ApiError, isoNow, jsonResponse, newId, requireString } from './http'
import { route, type Ctx, type Route } from './router'

const PARENT = { parent: true } as const
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

function view(r: any) {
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
  }
}

const SELECT = `
  SELECT r.*, u.display_name AS user_name, cb.display_name AS created_by_name,
         c.title AS chore_title, c.emoji AS chore_emoji
  FROM reminders r
  JOIN users u ON u.id = r.user_id
  LEFT JOIN users cb ON cb.id = r.created_by
  LEFT JOIN chores c ON c.id = r.chore_id`

function fetchOne(db: Database, id: string): any | null {
  return db.query(`${SELECT} WHERE r.id = ?`).get(id) as any | null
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
  const id = newId('rm')
  const now = isoNow()
  ctx.db
    .query(
      `INSERT INTO reminders (id, user_id, created_by, title, time_of_day, chore_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, userId, actor.id, title, time, choreId, now, now)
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
  return jsonResponse({ reminder: view(row) }, ctx.requestId, 201)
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
  ctx.db
    .query('UPDATE reminders SET title = ?, time_of_day = ?, chore_id = ?, updated_at = ? WHERE id = ?')
    .run(next.title, next.time_of_day, next.chore_id, isoNow(), existing.id)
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
  return jsonResponse({ reminder: view(fetchOne(ctx.db, existing.id)) }, ctx.requestId)
}

function deleteReminder(ctx: Ctx, actor: { id: string; role: string }, existing: any) {
  ctx.db.query('DELETE FROM reminders WHERE id = ?').run(existing.id)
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
    const rows = ctx.db.query(`${SELECT} WHERE r.user_id = ? ORDER BY r.time_of_day ASC, r.created_at ASC`).all(auth.user.id) as any[]
    return jsonResponse({ reminders: rows.map(view) }, ctx.requestId)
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
      const rows = (userId
        ? ctx.db.query(`${SELECT} WHERE r.user_id = ? ORDER BY r.time_of_day ASC, r.created_at ASC`).all(userId)
        : ctx.db.query(`${SELECT} ORDER BY u.display_name ASC, r.time_of_day ASC, r.created_at ASC`).all()) as any[]
      return jsonResponse({ reminders: rows.map(view) }, ctx.requestId)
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
