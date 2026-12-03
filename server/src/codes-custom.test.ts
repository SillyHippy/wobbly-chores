import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const DB_PATH = join('/tmp', `wch-codes-${process.pid}-${Date.now()}.db`)
process.env.DB_PATH = DB_PATH
process.env.SEED_FIXED_PINS = '1'
process.env.NODE_ENV = 'test'

let handleRequest: (req: Request) => Promise<Response>
let closeDb: () => void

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
  const result = await api('/api/v1/auth/login', undefined, {
    method: 'POST',
    body: { username, pin },
  })
  if (result.status !== 200) throw new Error(`login ${username} failed`)
  return result.json.data.token as string
}

beforeAll(async () => {
  const app = await import('./app')
  const dbModule = await import('./db')
  handleRequest = app.handleRequest
  closeDb = dbModule.closeDb
  dbModule.getDb()
})

afterAll(() => {
  closeDb?.()
  for (const suffix of ['', '-wal', '-shm']) {
    const path = DB_PATH + suffix
    if (existsSync(path)) rmSync(path, { force: true })
  }
})

describe('custom secret codes', () => {
  test('a typed code ignores case and spaces, keeps its picture, and is unique', async () => {
    const joseph = await login('joseph', '730111')
    const tristan = await login('tristan', '730333')
    const step = await api('/api/v1/admin/step-up', joseph, {
      method: 'POST',
      body: { pin: '730111', action: 'code.create' },
    })
    expect(step.status).toBe(200)
    const created = await api('/api/v1/admin/codes', joseph, {
      method: 'POST',
      stepUp: step.json.data.stepUpToken,
      body: {
        code: 'cush ion7',
        label: 'Couch cushion',
        locationNote: 'Under the couch cushions',
        hint: 'Lift the middle cushion',
        iconKey: 'cushion',
        awards: { cp: 0, ep: 0, sc: 15, drawTickets: 0 },
        redemptionMode: 'single_use',
      },
    })
    expect(created.status).toBe(201)
    expect(created.json.data.code).toBe('CUSHION7')
    expect(created.json.data.iconKey).toBe('cushion')

    const again = await api('/api/v1/admin/step-up', joseph, {
      method: 'POST',
      body: { pin: '730111', action: 'code.create' },
    })
    const duplicate = await api('/api/v1/admin/codes', joseph, {
      method: 'POST',
      stepUp: again.json.data.stepUpToken,
      body: {
        code: 'CUSHION7',
        label: 'Same word',
        iconKey: 'star',
        awards: { sc: 5 },
      },
    })
    expect(duplicate.status).toBe(409)
    expect(duplicate.json.error.code).toBe('CODE_TAKEN')

    const tooLong = await api('/api/v1/admin/step-up', joseph, {
      method: 'POST',
      body: { pin: '730111', action: 'code.create' },
    })
    const long = await api('/api/v1/admin/codes', joseph, {
      method: 'POST',
      stepUp: tooLong.json.data.stepUpToken,
      body: { code: 'A'.repeat(25), label: 'Too long', awards: { sc: 5 } },
    })
    expect(long.status).toBe(422)

    const random = await api('/api/v1/codes/redeem', tristan, { method: 'POST', body: { code: 'NOPE' } })
    expect(random.status).toBe(404)
    expect(random.json.error.details?.hint).toBeUndefined()
    expect(JSON.stringify(random.json)).not.toContain('Under the couch')

    const near = await api('/api/v1/codes/redeem', tristan, { method: 'POST', body: { code: 'cushion8' } })
    expect(near.status).toBe(404)
    expect(near.json.error.details.hint).toBe('Lift the middle cushion')
    expect(JSON.stringify(near.json)).not.toContain('Under the couch')

    const found = await api('/api/v1/codes/redeem', tristan, { method: 'POST', body: { code: 'CUSH ION7' } })
    expect(found.status).toBe(200)
    expect(found.json.data.redemption.iconKey).toBe('cushion')
    expect(found.json.data.redemption.location).toBeUndefined()
  })
})
