/**
 * HTTP primitives: envelope helpers, kid-safe errors, body parsing, and SPA
 * static serving.
 */
import { createHash } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve } from 'node:path'

export interface ApiErrorShape {
  code: string
  message: string
  details?: unknown
}

export class ApiError extends Error {
  status: number
  code: string
  details: unknown

  constructor(status: number, code: string, message: string, details: unknown = null) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

export const isoNow = (): string => new Date().toISOString()
export const newId = (prefix: string): string =>
  `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`

export const sha256Hex = (input: string): string =>
  createHash('sha256').update(input).digest('hex')

export function requestIdFor(req: Request): string {
  const given = req.headers.get('x-request-id')
  if (given && given.length >= 4 && given.length <= 128) return given
  return newId('req')
}

export function jsonResponse(
  data: unknown,
  requestId: string,
  status = 200,
  extra: Record<string, unknown> = {},
): Response {
  return new Response(JSON.stringify({ data, meta: { requestId, ...extra } }), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-request-id': requestId,
    },
  })
}

export function errorResponse(err: unknown, requestId: string): Response {
  let status = 500
  let code = 'INTERNAL'
  let message = 'Something went wrong on our side. Please try again.'
  let details: unknown = null

  if (err instanceof ApiError) {
    status = err.status
    code = err.code
    message = err.message
    details = err.details
  } else if (err instanceof Error) {
    const m = err.message || ''
    if (m.includes('insufficient_store_coins')) {
      status = 409
      code = 'INSUFFICIENT_SC'
      message = 'Not enough Store Coins for that yet.'
    } else if (m.includes('insufficient_evolution_points')) {
      status = 409
      code = 'INSUFFICIENT_EP'
      message = 'Not enough Evolution Points for that yet.'
    } else if (m.includes('chore_already_paid_for_period')) {
      status = 409
      code = 'CHORE_ALREADY_PAID'
      message = 'That chore is already paid for this period.'
    } else if (m.includes('unsettled_recheck_penalty')) {
      status = 409
      code = 'CLAIM_PENALTY_UNSETTLED'
      message = 'Finish the recheck penalty before claiming that chore again.'
    } else if (m.includes('illegal_claim_transition')) {
      status = 409
      code = 'CLAIM_NOT_PENDING'
      message = 'That claim has already been settled.'
    } else if (m.includes('secret_code_inactive')) {
      status = 410
      code = 'CODE_EXPIRED'
      message = 'That code is no longer active.'
    } else if (m.includes('secret_code_expired')) {
      status = 410
      code = 'CODE_EXPIRED'
      message = 'That code has expired.'
    } else if (m.includes('secret_code_per_user_limit')) {
      status = 409
      code = 'CODE_ALREADY_REDEEMED'
      message = 'You already used that code.'
    } else if (m.includes('secret_code_exhausted')) {
      status = 410
      code = 'CODE_EXHAUSTED'
      message = 'That code has already been found by everyone.'
    } else if (m.includes('UNIQUE constraint failed')) {
      status = 409
      code = 'CONFLICT'
      message = 'That already exists.'
      details = { reason: m }
    } else if (m.includes('CHECK constraint failed')) {
      status = 422
      code = 'VALIDATION_FAILED'
      message = 'Some of those details are not allowed.'
      details = { reason: m }
    } else if (m.includes('FOREIGN KEY constraint failed')) {
      status = 422
      code = 'VALIDATION_FAILED'
      message = 'Something referenced here does not exist.'
      details = { reason: m }
    } else {
      console.error('[api] unhandled', err)
    }
  }

  return new Response(
    JSON.stringify({
      error: { code, message, details, requestId },
      data: null,
      meta: { requestId },
    }),
    {
      status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-request-id': requestId,
      },
    },
  )
}

export async function readBody(req: Request, maxBytes: number): Promise<string> {
  const declared = Number(req.headers.get('content-length') || 0)
  if (declared > maxBytes) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'That request is too large.')
  }
  const text = await req.text()
  if (text.length > maxBytes) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'That request is too large.')
  }
  return text
}

export function parseJsonBody(text: string): Record<string, any> {
  if (!text || text.trim() === '') return {}
  try {
    const parsed = JSON.parse(text)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object')
    }
    return parsed
  } catch {
    throw new ApiError(400, 'BAD_REQUEST', 'That request body is not valid JSON.')
  }
}

export function requireString(body: Record<string, any>, field: string, opts: { min?: number; max?: number } = {}): string {
  const value = body[field]
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ApiError(422, 'VALIDATION_FAILED', `Please fill in ${field}.`, { fields: { [field]: 'required' } })
  }
  const v = value.trim()
  if (opts.min !== undefined && v.length < opts.min) {
    throw new ApiError(422, 'VALIDATION_FAILED', `${field} is too short.`, { fields: { [field]: `min ${opts.min}` } })
  }
  if (opts.max !== undefined && v.length > opts.max) {
    throw new ApiError(422, 'VALIDATION_FAILED', `${field} is too long.`, { fields: { [field]: `max ${opts.max}` } })
  }
  return v
}

/** `?limit=` parsing: numeric values are clamped to 1..max; anything non-numeric is a 422, never a 500. */
export function queryLimit(url: URL, fallback: number, max: number): number {
  const raw = url.searchParams.get('limit')
  if (raw === null || raw.trim() === '') return fallback
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(raw.trim())) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'limit must be a number.', { fields: { limit: `number 1..${max}` } })
  }
  const n = Number(raw)
  if (!Number.isFinite(n)) return max
  return Math.min(max, Math.max(1, Math.floor(n)))
}

export function intField(body: Record<string, any>, field: string, fallback: number, min: number, max: number): number {
  const raw = body[field]
  if (raw === undefined || raw === null || raw === '') return fallback
  const n = Number(raw)
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ApiError(422, 'VALIDATION_FAILED', `${field} is out of range.`, {
      fields: { [field]: `integer ${min}..${max}` },
    })
  }
  return n
}

export const safeJson = <T>(raw: string | null | undefined, fallback: T): T => {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

// ---------------------------------------------------------------------------
// Security headers (every response: API, SPA HTML, static assets, errors)
// ---------------------------------------------------------------------------

/**
 * Self-only CSP checked against the real hashed Vite build:
 * - script-src 'self' plus wasm-unsafe-eval: only first-party modules and the
 *   WebAssembly decoder/physics runtime; never inline scripts or JavaScript eval.
 * - style-src 'unsafe-inline': the app shell renders a <style> element (App.tsx SHELL_CSS)
 *   and components use style attributes. No inline SCRIPT is ever allowed.
 * - font-src 'self': fonts are self-hosted (@fontsource, bundled), never a third-party host.
 * - img-src data:: small inline SVG/data images.
 * - connect-src/manifest-src/worker-src 'self': same-origin API, PWA manifest, /sw.js.
 * HSTS is deliberately not set here (Cloudflare edge owns TLS).
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

export const SECURITY_HEADERS: Record<string, string> = {
  'content-security-policy': CONTENT_SECURITY_POLICY,
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
}

/** Adds the security headers to a response (copies it if its headers are immutable). */
export function withSecurityHeaders(res: Response): Response {
  try {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v)
    return res
  } catch {
    const headers = new Headers(res.headers)
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v)
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
  }
}

// ---------------------------------------------------------------------------
// Static SPA serving
// ---------------------------------------------------------------------------

// CLIENT_DIST_DIR lets an isolated QA instance serve a candidate build without touching client/dist.
const DIST_DIR = process.env.CLIENT_DIST_DIR ? resolve(process.env.CLIENT_DIST_DIR) : resolve(import.meta.dir, '..', '..', 'client', 'dist')

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
}

function fileIfExists(path: string): string | null {
  try {
    const st = statSync(path)
    if (st.isFile()) return path
  } catch {
    /* ignore */
  }
  return null
}

/**
 * Serve `client/dist`. Unknown non-asset paths fall back to index.html so the
 * SPA router owns deep links. Missing builds get a friendly placeholder.
 */
export async function serveStatic(req: Request, url: URL): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405 })
  }

  const pathname = decodeURIComponent(url.pathname)
  const rel = normalize(pathname).replace(/^(\.\.[/\\])+/, '').replace(/^\/+/, '')
  const candidate = resolve(DIST_DIR, rel || 'index.html')

  if (!candidate.startsWith(DIST_DIR)) {
    return new Response('Forbidden', { status: 403 })
  }

  let file = fileIfExists(candidate)
  if (!file && !extname(pathname)) file = fileIfExists(join(DIST_DIR, 'index.html'))
  if (!file) file = fileIfExists(join(DIST_DIR, 'index.html'))

  if (!file) {
    if (pathname === '/' || pathname === '/index.html') {
      return new Response(
        '<!doctype html><html><head><meta charset="utf-8"><title>Wobbly Chores</title></head>' +
          '<body style="font-family:system-ui;padding:2rem"><h1>Wobbly Chores API</h1>' +
          '<p>The server is running. Build the client with <code>bun run build</code> to serve the app here.</p>' +
          '<p><a href="/api/v1/health">/api/v1/health</a></p></body></html>',
        { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } },
      )
    }
    return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } })
  }

  const headers: Record<string, string> = {
    'content-type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
  }
  // no-transform on the SPA HTML: the Cloudflare edge would otherwise inject its Web Analytics
  // beacon (a third-party <script>) into the page, which the self-only CSP blocks (console violation).
  if (file.endsWith('index.html')) headers['cache-control'] = 'no-cache, no-transform'
  else headers['cache-control'] = 'public, max-age=3600'

  if (req.method === 'HEAD') return new Response(null, { headers })
  return new Response(Bun.file(file), { headers })
}

/** True when the request targets a client build that exists. */
export function hasClientBuild(): boolean {
  return existsSync(join(DIST_DIR, 'index.html'))
}
