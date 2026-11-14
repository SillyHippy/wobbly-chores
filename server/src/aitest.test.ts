/**
 * AI Settings: SETUP NEEDED state, one-tap Test connection, key is write-only.
 * Throwaway SQLite file + a fake local provider. Never uses a real key; never touches data/chores.db.
 *
 *   bun test server/src/aitest.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIR = mkdtempSync(join(tmpdir(), 'wch-aitest-'))
const DB_PATH = join(DIR, 'ai.db')
process.env.SEED_FIXED_PINS = '1'
// Scope the SSRF-guard bypass to this file: saved here, restored in afterAll.
// (An unscoped set leaks into later test files — adminparity's SSRF test then
// silently flips from 422 to 502 depending on file order. See world.test.ts lane.)
const PREV_ALLOW_PRIVATE = process.env.AI_MODELS_ALLOW_PRIVATE
process.env.AI_MODELS_ALLOW_PRIVATE = '1' // the fake provider lives on loopback

let handleRequest: (req: Request) => Promise<Response>
let db: any
let closeDb: () => void
let prevDbPath: string | undefined
let ipSeq = 0
const freshIp = () => `10.14.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`
const tok: Record<string, string> = {}
const PINS: Record<string, string> = { joseph: '730111', kimberly: '730222', tristan: '730333' }
const FAKE_KEY = 'sk-FAKE-TEST-KEY-9z8y7x6w'

let provider: ReturnType<typeof Bun.serve>
let providerMode: 'ok' | 'deny' | 'garbage' = 'ok'
let seenAuth = ''
let seenModel = ''

async function api(path: string, opts: { method?: string; body?: unknown; token?: string; key?: string; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(opts.headers || {}) }
  if (opts.token) headers.authorization = `Bearer ${opts.token}`
  if (opts.key) headers['idempotency-key'] = `idem-${opts.key}`.slice(0, 128)
  headers['cf-connecting-ip'] = freshIp()
  const res = await handleRequest(new Request(`http://localhost${path}`, { method: opts.method || 'GET', headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }))
  const text = await res.text()
  let json: any = null
  try { json = JSON.parse(text) } catch { json = text }
  return { status: res.status, json, text }
}
async function login(u: string) {
  const r = await api('/api/v1/auth/login', { method: 'POST', body: { username: u, pin: PINS[u] } })
  expect(r.status).toBe(200)
  tok[u] = r.json.data.token
}
async function su(user: string, action: string, entityId?: string) {
  const r = await api('/api/v1/admin/step-up', { method: 'POST', token: tok[user], body: { pin: PINS[user], action, ...(entityId ? { entityId } : {}) } })
  expect(r.status).toBe(200)
  return r.json.data.stepUpToken as string
}
let seq = 0
async function saveConfig(body: Record<string, unknown>, as = 'joseph') {
  const t = await su(as, 'ai.config', 'ai')
  return api('/api/v1/admin/ai/config', { method: 'PUT', token: tok[as], key: `ai-${++seq}`, headers: { 'x-step-up': t }, body })
}
const runTest = (as = 'joseph') => api('/api/v1/admin/ai/test', { method: 'POST', token: tok[as], body: {} })

beforeAll(async () => {
  provider = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(req) {
      const url = new URL(req.url)
      if (!url.pathname.endsWith('/chat/completions')) return new Response('nope', { status: 404 })
      seenAuth = req.headers.get('authorization') || ''
      return req.json().then((b: any) => {
        seenModel = b.model
        if (providerMode === 'deny') {
          // a hostile provider echoes the key back in its error: the server must scrub it
          return new Response(JSON.stringify({ error: { message: `Invalid API key ${FAKE_KEY} for model ${b.model}` } }), { status: 401, headers: { 'content-type': 'application/json' } })
        }
        if (providerMode === 'garbage') return new Response(JSON.stringify({ hello: 'world' }), { status: 200 })
        return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'OK' } }] }), { status: 200, headers: { 'content-type': 'application/json' } })
      })
    },
  })
  prevDbPath = process.env.DB_PATH
  const dbModule = await import('./db')
  dbModule.closeDb()
  process.env.DB_PATH = DB_PATH
  const app = await import('./app')
  handleRequest = app.handleRequest
  closeDb = dbModule.closeDb
  db = dbModule.getDb()
  for (const u of ['joseph', 'kimberly', 'tristan']) await login(u)
  process.env.AI_TEST_MIN_GAP_MS = '0'
})

afterAll(() => {
  provider?.stop(true)
  closeDb?.()
  if (PREV_ALLOW_PRIVATE === undefined) delete process.env.AI_MODELS_ALLOW_PRIVATE
  else process.env.AI_MODELS_ALLOW_PRIVATE = PREV_ALLOW_PRIVATE
  if (prevDbPath === undefined) delete process.env.DB_PATH
  else process.env.DB_PATH = prevDbPath
  rmSync(DIR, { recursive: true, force: true })
})

describe('AI settings: setup needed', () => {
  test('fresh household: GET says setupNeeded with exactly what is missing; chat is off for kids', async () => {
    const r = await api('/api/v1/admin/ai/config', { token: tok.joseph })
    expect(r.status).toBe(200)
    expect(r.json.data.enabled).toBe(false)
    expect(r.json.data.setupNeeded).toBe(true)
    expect(r.json.data.missing).toEqual(['base_url', 'model', 'api_key'])
    expect(r.json.data.hasKey).toBe(false)
    const me = await api('/api/v1/me', { token: tok.tristan })
    expect(me.json.data.aiEnabled).toBe(false)
  })

  test('Test connection with nothing set reports exactly what is missing (no network call)', async () => {
    const r = await runTest()
    expect(r.status).toBe(200)
    expect(r.json.data.ok).toBe(false)
    expect(r.json.data.stage).toBe('setup')
    expect(r.json.data.missing).toEqual(['base_url', 'model', 'api_key'])
    expect(r.json.data.message).toContain('base URL')
    expect(r.json.data.message).toContain('API key')
  })

  test('partial setup: only the missing parts are named', async () => {
    const r1 = await saveConfig({ enabled: false, baseUrl: `http://127.0.0.1:${provider.port}/v1`, model: 'tiny-model' })
    expect(r1.status).toBe(200)
    const t = await runTest()
    expect(t.json.data.missing).toEqual(['api_key'])
    expect(t.json.data.message).toContain('API key')
    expect(t.json.data.message).not.toContain('model,')
  })
})

describe('AI settings: key is write-only', () => {
  test('saving a key: GET/PUT/audit/me/test never contain it; only hasKey + last four', async () => {
    const r = await saveConfig({ apiKey: FAKE_KEY })
    expect(r.status).toBe(200)
    expect(r.text).not.toContain(FAKE_KEY)
    const g = await api('/api/v1/admin/ai/config', { token: tok.joseph })
    expect(g.text).not.toContain(FAKE_KEY)
    expect(g.json.data.hasKey).toBe(true)
    expect(g.json.data.keyLast4).toBe(FAKE_KEY.slice(-4))
    expect(g.json.data.setupNeeded).toBe(false)
    const g2 = await api('/api/v1/admin/ai/config', { token: tok.kimberly })
    expect(g2.text).not.toContain(FAKE_KEY)
    const audit = JSON.stringify(db.query('SELECT before_json, after_json FROM audit_log').all())
    expect(audit).not.toContain(FAKE_KEY)
    const me = await api('/api/v1/me', { token: tok.joseph })
    expect(me.text).not.toContain(FAKE_KEY)
    // a masked read-back saved again keeps the stored key
    const again = await saveConfig({ apiKey: g.json.data.apiKey, maxReplyChars: 500 })
    expect(again.status).toBe(200)
    const stored = db.query("SELECT value FROM config WHERE key = 'ai.api_key'").get() as { value: string }
    expect(stored.value).toBe(FAKE_KEY)
  })

  test('ai.enabled stays 0 after saving the provider (enabling is a separate, explicit act)', async () => {
    const row = db.query("SELECT value FROM config WHERE key = 'ai.enabled'").get() as { value: string }
    expect(row.value).toBe('0')
    const me = await api('/api/v1/me', { token: tok.tristan })
    expect(me.json.data.aiEnabled).toBe(false)
  })

  test('owner-only + step-up rules from edae366 still hold', async () => {
    const t = await su('kimberly', 'ai.config', 'ai')
    const co = await api('/api/v1/admin/ai/config', { method: 'PUT', token: tok.kimberly, key: 'ai-co', headers: { 'x-step-up': t }, body: { model: 'x' } })
    expect(co.status).toBe(403)
    const noStep = await api('/api/v1/admin/ai/config', { method: 'PUT', token: tok.joseph, key: 'ai-nostep', body: { model: 'x' } })
    expect(noStep.status).toBe(403)
    expect(noStep.json.error.code).toBe('STEP_UP_REQUIRED')
  })
})

describe('Test connection against the provider', () => {
  test('success: ok true, the saved key + model are what the provider sees, key not echoed', async () => {
    providerMode = 'ok'
    const r = await runTest()
    expect(r.status).toBe(200)
    expect(r.json.data.ok).toBe(true)
    expect(r.json.data.model).toBe('tiny-model')
    expect(typeof r.json.data.latencyMs).toBe('number')
    expect(seenAuth).toBe(`Bearer ${FAKE_KEY}`)
    expect(seenModel).toBe('tiny-model')
    expect(r.text).not.toContain(FAKE_KEY)
  })

  test('provider error is reported exactly (status + message) with the key scrubbed', async () => {
    providerMode = 'deny'
    const r = await runTest('kimberly') // parents may test
    expect(r.json.data.ok).toBe(false)
    expect(r.json.data.stage).toBe('provider')
    expect(r.json.data.status).toBe(401)
    expect(r.json.data.message).toContain('Invalid API key')
    expect(r.text).not.toContain(FAKE_KEY)
  })

  test('wrong response shape and unreachable provider are named', async () => {
    providerMode = 'garbage'
    const g = await runTest()
    expect(g.json.data.ok).toBe(false)
    expect(g.json.data.message).toContain('expected chat format')
    await saveConfig({ baseUrl: 'http://127.0.0.1:1/v1' })
    const u = await runTest()
    expect(u.json.data.ok).toBe(false)
    expect(u.json.data.stage).toBe('network')
    await saveConfig({ baseUrl: `http://127.0.0.1:${provider.port}/v1` })
    providerMode = 'ok'
  })

  test('kids cannot test or read AI config; tests are rate limited', async () => {
    expect((await runTest('tristan')).status).toBe(403)
    expect((await api('/api/v1/admin/ai/config', { token: tok.tristan })).status).toBe(403)
    process.env.AI_TEST_MIN_GAP_MS = '60000'
    await runTest()
    const limited = await runTest()
    expect(limited.status).toBe(429)
    process.env.AI_TEST_MIN_GAP_MS = '0'
  })

  test('with provider fully set and enabled, kids see chat on /me; disabling hides it again', async () => {
    const on = await saveConfig({ enabled: true })
    expect(on.status).toBe(200)
    expect((await api('/api/v1/me', { token: tok.tristan })).json.data.aiEnabled).toBe(true)
    await saveConfig({ enabled: false })
    expect((await api('/api/v1/me', { token: tok.tristan })).json.data.aiEnabled).toBe(false)
  })
})
