import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const DB_PATH = join('/tmp', `wch-flags-${process.pid}-${Date.now()}.db`)
process.env.DB_PATH = DB_PATH
process.env.SEED_FIXED_PINS = '1'

let handleRequest: (req: Request) => Promise<Response>
let closeDb: () => void
let token = ''

async function api(path: string, authToken?: string, init?: { method?: string; body?: unknown; stepUp?: string }) {
  const headers: Record<string, string> = {}
  if (authToken) headers.authorization = `Bearer ${authToken}`
  if (init?.body !== undefined) headers['content-type'] = 'application/json'
  if (init?.stepUp) headers['x-step-up'] = init.stepUp
  const response = await handleRequest(new Request(`http://localhost${path}`, {
    method: init?.method ?? 'GET',
    headers,
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  }))
  return { status: response.status, json: await response.json() as any }
}

async function login(username: string, pin: string) {
  const response = await handleRequest(new Request('http://localhost/api/v1/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, pin }),
  }))
  const result = await response.json() as any
  if (response.status !== 200) throw new Error(`login ${username} failed: ${response.status}`)
  return result.data.token as string
}

beforeAll(async () => {
  const app = await import('./app')
  const dbModule = await import('./db')
  handleRequest = app.handleRequest
  closeDb = dbModule.closeDb
  dbModule.getDb()
  const login = await handleRequest(new Request('http://localhost/api/v1/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'tristan', pin: '730333' }),
  }))
  const result = await login.json() as any
  token = result.data.token
})

afterAll(() => {
  closeDb?.()
  for (const suffix of ['', '-wal', '-shm']) {
    const path = DB_PATH + suffix
    if (existsSync(path)) rmSync(path, { force: true })
  }
})

describe('feature flags', () => {
  test('requires a signed-in user and returns only the allow-listed client flags', async () => {
    expect((await api('/api/v1/config/flags')).status).toBe(401)
    const response = await api('/api/v1/config/flags', token)
    expect(response.status).toBe(200)
    expect(response.json.data).toEqual({
      'ui.v2': false,
      'ui.gallery': false,
      'engine3d.enabled': false,
      'engine3d.species': '',
      'house.v2': false,
      'chores.steps_v2': false,
      'push.enabled': false,
      'pets.social': false,
      'avatar.ragdoll': false,
    })
    expect(JSON.stringify(response.json)).not.toContain('ai.api_key')
  })

  test('bootstraps defaults without overwriting existing choices', async () => {
    const { getDb, closeDb: close } = await import('./db')
    const db = getDb()
    db.query("UPDATE config SET value = '1' WHERE key = 'ui.v2'").run()
    const { ensureFeatureFlags } = await import('./flags')
    ensureFeatureFlags(db)
    expect(db.query("SELECT value FROM config WHERE key = 'ui.v2'").get()).toEqual({ value: '1' })
    expect(db.query("SELECT value FROM config WHERE key = 'avatar.ragdoll'").get()).toEqual({ value: '0' })
    close()
  })

  test('changing a flag requires the owner step-up and writes an audit row', async () => {
    const joseph = await login('joseph', '730111')
    const kimberly = await login('kimberly', '730222')
    const member = await api('/api/v1/admin/config', token, { method: 'PUT', body: { key: 'engine3d.enabled', value: true } })
    expect(member.status).toBe(403)
    expect(member.json.error.code).toBe('INSUFFICIENT_ROLE')

    const coadmin = await api('/api/v1/admin/config', kimberly, { method: 'PUT', body: { key: 'engine3d.enabled', value: true } })
    expect(coadmin.status).toBe(403)
    expect(coadmin.json.error.code).toBe('OWNER_ONLY')

    const bare = await api('/api/v1/admin/config', joseph, { method: 'PUT', body: { key: 'engine3d.enabled', value: true } })
    expect(bare.status).toBe(403)
    expect(bare.json.error.code).toBe('STEP_UP_REQUIRED')

    const unknown = await api('/api/v1/admin/config', joseph, {
      method: 'PUT',
      body: { key: 'engine3d.not-a-flag', value: true },
      stepUp: await stepUp(joseph, 'config.update'),
    })
    expect(unknown.status).toBe(422)

    const step = await stepUp(joseph, 'config.update')
    const updated = await api('/api/v1/admin/config', joseph, {
      method: 'PUT',
      body: { key: 'engine3d.enabled', value: true },
      stepUp: step,
    })
    expect(updated.status).toBe(200)
    const flags = await api('/api/v1/config/flags', token)
    expect(flags.json.data['engine3d.enabled']).toBe(true)
    expect(flags.json.data['avatar.ragdoll']).toBe(false)

    const audit = await api('/api/v1/admin/audit', joseph)
    expect(audit.status).toBe(200)
    const row = audit.json.data.find((entry: any) => entry.action === 'config.update' && String(entry.entityId).includes('engine3d.enabled'))
    expect(row?.before?.['engine3d.enabled']).toBe('0')
    expect(row?.after?.['engine3d.enabled']).toBe('1')

    const { getDb } = await import('./db')
    const { ensureFeatureFlags } = await import('./flags')
    const db = getDb()
    ensureFeatureFlags(db)
    expect(db.query("SELECT value FROM config WHERE key = 'engine3d.enabled'").get()).toEqual({ value: '1' })
    db.query("UPDATE config SET value = '0' WHERE key = 'engine3d.enabled'").run()
  })
})

async function stepUp(authToken: string, action: string) {
  const response = await api('/api/v1/admin/step-up', authToken, {
    method: 'POST',
    body: { pin: '730111', action },
  })
  expect(response.status).toBe(200)
  return response.json.data.stepUpToken as string
}
