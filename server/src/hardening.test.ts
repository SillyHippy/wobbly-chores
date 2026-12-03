/**
 * Final hardening: security headers on every response class (API, SPA HTML, static assets,
 * errors, preflight) and the rooms list the admin room picker now reads.
 * Throwaway DB; never touches data/chores.db.
 *   bun test server/src/hardening.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIR = mkdtempSync(join(tmpdir(), 'wch-hardening-'))
const DB_PATH = join(DIR, 'hardening.db')
const prevFixedAtLoad = process.env.SEED_FIXED_PINS
process.env.SEED_FIXED_PINS = '1'

let handleRequest: (req: Request) => Promise<Response>
let closeDb: () => void
let prevDbPath: string | undefined
let prevFixed: string | undefined
let ipSeq = 0
const freshIp = () => `10.9.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`
const PINS: Record<string, string> = { joseph: '730111', tristan: '730333' }
const tok: Record<string, string> = {}

async function call(path: string, init: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': freshIp(), ...(init.headers || {}) }
  if (init.token) headers.authorization = `Bearer ${init.token}`
  const res = await handleRequest(
    new Request(`http://localhost${path}`, {
      method: init.method || 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }),
  )
  const text = await res.text()
  let json: any = null
  try {
    json = JSON.parse(text)
  } catch {
    json = null
  }
  return { status: res.status, headers: res.headers, json, text }
}

function expectSecurityHeaders(h: Headers, label: string) {
  const csp = h.get('content-security-policy') || ''
  expect(csp, `${label}: CSP`).toContain("default-src 'self'")
  expect(csp, `${label}: script-src`).toContain("script-src 'self'")
  expect(csp, `${label}: no inline script`).not.toMatch(/script-src[^;]*unsafe-inline/)
  expect(csp, `${label}: no JavaScript eval`).not.toContain("'unsafe-eval'")
  expect(csp, `${label}: WebAssembly decoder allowed`).toContain("'wasm-unsafe-eval'")
  expect(csp, `${label}: frame-ancestors`).toContain("frame-ancestors 'none'")
  expect(csp, `${label}: no third-party hosts`).not.toMatch(/https?:\/\//)
  expect(h.get('x-content-type-options'), `${label}: nosniff`).toBe('nosniff')
  expect(h.get('x-frame-options'), `${label}: XFO`).toBe('DENY')
  expect(h.get('referrer-policy'), `${label}: referrer`).toBe('strict-origin-when-cross-origin')
  expect(h.get('strict-transport-security'), `${label}: HSTS left to the edge`).toBeNull()
}

beforeAll(async () => {
  prevDbPath = process.env.DB_PATH
  prevFixed = prevFixedAtLoad
  const dbModule = await import('./db')
  dbModule.closeDb()
  process.env.DB_PATH = DB_PATH
  process.env.SEED_FIXED_PINS = '1'
  const app = await import('./app')
  handleRequest = app.handleRequest
  closeDb = dbModule.closeDb
  dbModule.getDb()
  for (const u of Object.keys(PINS)) {
    const r = await call('/api/v1/auth/login', { method: 'POST', body: { username: u, pin: PINS[u] } })
    expect(r.status).toBe(200)
    tok[u] = r.json.data.token
  }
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

describe('security headers on every response', () => {
  test('API success (health)', async () => {
    const r = await call('/api/v1/health')
    expect(r.status).toBe(200)
    expectSecurityHeaders(r.headers, 'health')
  })
  test('API auth error, API 404, authed API', async () => {
    const unauth = await call('/api/v1/me')
    expect(unauth.status).toBe(401)
    expectSecurityHeaders(unauth.headers, '401')
    const missing = await call('/api/v1/definitely-not-a-route')
    expect(missing.status).toBe(404)
    expectSecurityHeaders(missing.headers, '404')
    const me = await call('/api/v1/me', { token: tok.tristan })
    expect(me.status).toBe(200)
    expectSecurityHeaders(me.headers, 'me')
  })
  test('idempotent replay response also carries them', async () => {
    const headers = { 'idempotency-key': 'hardening-replay-0001' }
    const a = await call('/api/v1/auth/lock', { method: 'POST', token: tok.joseph, body: {}, headers })
    const b = await call('/api/v1/auth/lock', { method: 'POST', token: tok.joseph, body: {}, headers })
    expect(a.status).toBe(b.status)
    expectSecurityHeaders(b.headers, 'replay')
    // fresh session for the remaining tests (the lock above is not under test here)
    const again = await call('/api/v1/auth/login', { method: 'POST', body: { username: 'joseph', pin: PINS.joseph } })
    expect(again.status).toBe(200)
    tok.joseph = again.json.data.token
  })
  test('SPA HTML, static asset path, deep link fallback, 405, preflight', async () => {
    const spa = await call('/')
    expectSecurityHeaders(spa.headers, 'spa /')
    if ((spa.headers.get('content-type') || '').includes('text/html') && spa.text.includes('/assets/')) {
      // built SPA HTML must not be rewritten at the edge (Cloudflare beacon injection would break the CSP)
      expect(spa.headers.get('cache-control')).toContain('no-transform')
    }
    expectSecurityHeaders((await call('/manifest.webmanifest')).headers, 'manifest')
    expectSecurityHeaders((await call('/assets/does-not-exist.js')).headers, 'asset path')
    expectSecurityHeaders((await call('/some/deep/link')).headers, 'deep link')
    const post = await call('/', { method: 'POST', body: {} })
    expect(post.status).toBe(405)
    expectSecurityHeaders(post.headers, '405')
    const pre = await handleRequest(new Request('http://localhost/api/v1/me', { method: 'OPTIONS' }))
    expect(pre.status).toBe(204)
    expectSecurityHeaders(pre.headers, 'preflight')
  })
})

describe('rooms list for the admin room picker', () => {
  test('parent gets the real room_bundles rows (no client fixture needed)', async () => {
    const r = await call('/api/v1/rooms', { token: tok.joseph })
    expect(r.status).toBe(200)
    expect(Array.isArray(r.json.data)).toBe(true)
    expect(r.json.data.length).toBeGreaterThan(0)
    for (const room of r.json.data) {
      expect(typeof room.roomTag).toBe('string')
      expect(typeof room.name).toBe('string')
      expect(typeof room.emoji).toBe('string')
      expect(typeof room.choreCount).toBe('number')
    }
  })
  test('signed-out callers are refused', async () => {
    expect((await call('/api/v1/rooms')).status).toBe(401)
  })
})
