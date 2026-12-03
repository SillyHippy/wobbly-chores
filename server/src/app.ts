/**
 * Request dispatcher: auth resolution, envelope errors, Idempotency-Key replay,
 * route matching, and SPA fallback.
 */
import { isParentRole, resolveAuth } from './auth'
import { getDb } from './db'
import {
  ApiError,
  errorResponse,
  jsonResponse,
  parseJsonBody,
  readBody,
  requestIdFor,
  serveStatic,
  sha256Hex,
  withSecurityHeaders,
} from './http'
import { adminRoutes } from './admin.routes'
import { adminParityRoutes } from './adminparity.routes'
import { claimRoutes } from './claims.routes'
import { coreRoutes } from './routes'
import { peopleRoutes } from './people.routes'
import { reminderRoutes } from './reminders.routes'
import { rewardRoutes } from './rewards.routes'
import { rewardAdminRoutes } from './rewardadmin.routes'
import { worldRoutes } from './world.routes'
import { flagRoutes } from './flags'
import { getFamilyTimezone, getLocalDay } from './tz'
import type { Ctx, Route } from './router'

const ALL_ROUTES: Route[] = [...coreRoutes, ...claimRoutes, ...rewardRoutes, ...adminRoutes, ...peopleRoutes, ...adminParityRoutes, ...reminderRoutes, ...rewardAdminRoutes, ...worldRoutes, ...flagRoutes]

/**
 * Parent-only routes declared in the older route files (they also call requireRole
 * inside the handler). Marked here so app.ts refuses a child BEFORE the handler runs.
 * server/src/login.test.ts fails if any `/admin/` route, or any handler that calls
 * requireRole(ctx, ['admin', 'coadmin']), is missing the flag.
 */
export const PARENT_ROUTE_KEYS = new Set<string>([
  'POST /api/v1/admin/nudges',
  'POST /api/v1/admin/points-adjust',
  'GET /api/v1/admin/audit',
  'GET /api/v1/admin/config',
  'PUT /api/v1/admin/config',
  'POST /api/v1/admin/step-up',
  'GET /api/v1/admin/chat-logs',
  'GET /api/v1/claims/queue',
  'POST /api/v1/claims/:id/approve',
  'POST /api/v1/claims/:id/sendback',
  'GET /api/v1/admin/codes',
  'POST /api/v1/admin/codes',
  'POST /api/v1/admin/redemptions/:id/fulfill',
  'GET /api/v1/admin/chore-templates',
  'GET /api/v1/admin/calendar',
  'POST /api/v1/chores/:id/renew',
  'POST /api/v1/admin/codes/batch',
  'POST /api/v1/chores',
  'PATCH /api/v1/chores/:id',
  'POST /api/v1/chores:batch',
  'POST /api/v1/chores/batch',
  'GET /api/v1/users/roster',
])
for (const r of ALL_ROUTES) {
  if (PARENT_ROUTE_KEYS.has(`${r.method} ${r.path}`)) r.parent = true
}

/** While must_change_pin is set, only these routes work (change the PIN, sign out, look at the session). */
const PIN_CHANGE_ALLOWED = new Set([
  '/api/v1/auth/pin',
  '/api/v1/auth/logout',
  '/api/v1/auth/session',
  '/api/v1/auth/lock',
  '/api/v1/auth/unlock',
])

const LOCK_ALLOWED = new Set([
  '/api/v1/auth/unlock',
  '/api/v1/auth/lock',
  '/api/v1/auth/logout',
  '/api/v1/auth/pin',
  '/api/v1/auth/session',
  '/api/v1/health',
  '/api/v1/auth/login',
])

function corsHeaders(req: Request): Record<string, string> {
  return {
    'access-control-allow-origin': req.headers.get('origin') || '*',
    'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    'access-control-allow-headers':
      'authorization,content-type,idempotency-key,x-step-up,x-device-id,x-request-id,if-match',
    'access-control-max-age': '86400',
    vary: 'Origin',
  }
}

/** Every response (API, SPA, static assets, errors, preflight) carries the security headers. */
export async function handleRequest(req: Request): Promise<Response> {
  return withSecurityHeaders(await dispatch(req))
}

async function dispatch(req: Request): Promise<Response> {
  const url = new URL(req.url)

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(req) })
  }

  // Everything outside /api/ is the built SPA (with index.html fallback).
  if (!url.pathname.startsWith('/api/')) {
    return serveStatic(req, url)
  }

  const requestId = requestIdFor(req)
  let bodyText = ''

  try {
    const db = getDb()

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const isBatch = url.pathname.includes('chores:batch') || url.pathname.endsWith('/chores/batch')
      bodyText = await readBody(req, isBatch ? 2_000_000 : 262_144)
    }

    let matched: { route: Route; params: Record<string, string> } | null = null
    // Friendly alias documented in API-ROUTES.md.
    const pathname = url.pathname === '/api/v1/admin/queue' ? '/api/v1/claims/queue' : url.pathname
    for (const candidate of ALL_ROUTES) {
      if (candidate.method !== req.method) continue
      const m = candidate.pattern.exec(pathname)
      if (!m) continue
      const params: Record<string, string> = {}
      candidate.keys.forEach((key, i) => {
        try {
          params[key] = decodeURIComponent(m[i + 1] ?? '')
        } catch {
          throw new ApiError(400, 'BAD_REQUEST', 'That address has a broken character in it.')
        }
      })
      matched = { route: candidate, params }
      break
    }
    if (!matched) throw new ApiError(404, 'NOT_FOUND', 'That address is not part of the API.')

    const auth = resolveAuth(db, req)
    if (!matched.route.public) {
      if (!auth) throw new ApiError(401, 'AUTH_REQUIRED', 'Please sign in first.')
      // Children never reach parent routes: refused centrally, no handler, no data (T10).
      if (matched.route.parent && !isParentRole(auth.user.role)) {
        throw new ApiError(403, 'INSUFFICIENT_ROLE', 'Only a parent can do that.')
      }
      if (auth.session.idle_lock_at && !LOCK_ALLOWED.has(url.pathname)) {
        throw new ApiError(423, 'SESSION_LOCKED', 'Enter your PIN to unlock the app again.')
      }
    }

    // Offline-outbox owner isolation: a replayed request declares which user queued it.
    // The bearer token decides who is acting; if the two disagree the request is refused
    // BEFORE any handler or idempotency lookup, so one child's queued rewards can never
    // land on another child's session.
    if (auth) {
      const replayOwner = req.headers.get('x-replay-owner')?.trim()
      if (replayOwner && replayOwner !== auth.user.id) {
        throw new ApiError(409, 'OUTBOX_OWNER_MISMATCH', 'That saved item belongs to someone else, so it was not sent.')
      }
    }

    if (auth && !matched.route.public && auth.user.must_change_pin === 1 && !PIN_CHANGE_ALLOWED.has(url.pathname)) {
      throw new ApiError(403, 'PIN_CHANGE_REQUIRED', 'Pick your own PIN before anything else.')
    }

    const body = bodyText ? parseJsonBody(bodyText) : {}

    // Idempotency replay (per user, per key, verified by request hash).
    let idem: { key: string; hash: string } | null = null
    if (req.method === 'POST' && auth) {
      const rawKey = req.headers.get('idempotency-key')?.trim()
      if (rawKey) {
        if (rawKey.length < 8 || rawKey.length > 128) {
          throw new ApiError(400, 'BAD_REQUEST', 'That Idempotency-Key is the wrong length.')
        }
        const hash = sha256Hex(`${url.pathname}|${bodyText}`)
        const existing = db
          .query('SELECT * FROM idempotency_keys WHERE user_id = ? AND key = ?')
          .get(auth.user.id, rawKey) as
          | { request_hash: string; status_code: number; response_json: string }
          | null
        if (existing) {
          if (existing.request_hash !== hash) {
            throw new ApiError(409, 'IDEMPOTENCY_KEY_REUSED', 'That key was already used for a different request.')
          }
          return new Response(existing.response_json, {
            status: existing.status_code,
            headers: {
              'content-type': 'application/json; charset=utf-8',
              'cache-control': 'no-store',
              'x-request-id': requestId,
              'idempotent-replay': 'true',
            },
          })
        }
        idem = { key: rawKey, hash }
      }
    }

    const tz = getFamilyTimezone(db)
    const localDay = getLocalDay(tz)
    const ctx: Ctx = {
      db,
      req,
      url,
      requestId,
      params: matched.params,
      body,
      auth,
      localDay,
      monthKey: localDay.slice(0, 7),
      tz,
      ip: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null,
      userAgent: req.headers.get('user-agent'),
    }

    const res = await matched.route.handler(ctx)

    if (idem && res.status < 400) {
      const text = await res.clone().text()
      const expiresAt = new Date(Date.now() + 24 * 3_600_000).toISOString()
      try {
        db.query(
          `INSERT INTO idempotency_keys (user_id, key, endpoint, request_hash, status_code, response_json, created_at, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, key) DO UPDATE SET status_code = excluded.status_code,
             response_json = excluded.response_json, created_at = excluded.created_at, expires_at = excluded.expires_at`,
        ).run(auth!.user.id, idem.key, `${req.method} ${url.pathname}`, idem.hash, res.status, text, new Date().toISOString(), expiresAt)
      } catch (err) {
        console.error('[api] failed to store idempotency key', err)
      }
    }

    return res
  } catch (err) {
    return errorResponse(err, requestId)
  }
}

export { ALL_ROUTES }
