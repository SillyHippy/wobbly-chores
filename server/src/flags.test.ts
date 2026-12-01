import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const DB_PATH = join('/tmp', `wch-flags-${process.pid}-${Date.now()}.db`)
process.env.DB_PATH = DB_PATH
process.env.SEED_FIXED_PINS = '1'

let handleRequest: (req: Request) => Promise<Response>
let closeDb: () => void
let token = ''

async function api(path: string, authToken?: string) {
  const headers: Record<string, string> = {}
  if (authToken) headers.authorization = `Bearer ${authToken}`
  const response = await handleRequest(new Request(`http://localhost${path}`, { headers }))
  return { status: response.status, json: await response.json() as any }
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
})
