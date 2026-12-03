import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { CHORE_TEMPLATES } from './choreTemplates'

const DB_PATH = join('/tmp', `wch-build-${process.pid}-${Date.now()}.db`)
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
  const result = await api('/api/v1/auth/login', undefined, { method: 'POST', body: { username, pin } })
  if (result.status !== 200) throw new Error(`login ${username}`)
  return result.json.data.token as string
}

async function step(token: string, action: string) {
  const result = await api('/api/v1/admin/step-up', token, { method: 'POST', body: { pin: '730111', action } })
  expect(result.status).toBe(200)
  return result.json.data.stepUpToken as string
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

describe('templates, renew, rest, and code batches', () => {
  test('the library has Joseph’s living-room words and at least 25 templates', () => {
    expect(CHORE_TEMPLATES.length).toBeGreaterThanOrEqual(25)
    const living = CHORE_TEMPLATES.find((template) => template.id === 'living-room-pickup')
    expect(living?.steps[0]).toBe('Dust the shelves')
    expect(living?.steps[2]).toBe('Take the cushions off the couch, then put them back neatly')
    expect(living?.deepCleanTasks[0]).toBe('Vacuum under and inside the couch (take the cushions off first)')
    expect(living?.deepCleanTasks[4]).toBe('Put clean blankets on the cat tree')
  })

  test('a parent can list templates, publish one, and renew it without touching old claims', async () => {
    const joseph = await login('joseph', '730111')
    const listed = await api('/api/v1/admin/chore-templates', joseph)
    expect(listed.status).toBe(200)
    expect(listed.json.data.length).toBeGreaterThanOrEqual(25)
    const created = await api('/api/v1/chores', joseph, {
      method: 'POST',
      stepUp: await step(joseph, 'chore.create'),
      body: {
        title: 'Pick up the living room',
        roomTag: 'living_room',
        pointsBase: 25,
        steps: ['Dust the shelves'],
        checklist: [{ text: 'shelves are dusted', required: true }],
      },
    })
    expect(created.status).toBe(201)
    const renewed = await api(`/api/v1/chores/${created.json.data.id}/renew`, joseph, {
      method: 'POST',
      stepUp: await step(joseph, 'chore.renew'),
      body: { availableFrom: '2026-12-03', availableTo: '2026-12-10' },
    })
    expect(renewed.status).toBe(200)
    expect(renewed.json.data.version).toBe(2)
  })

  test('pet, play, and rest are saved on the server', async () => {
    const tristan = await login('tristan', '730333')
    const adopted = await api('/api/v1/pets/adopt', tristan, {
      method: 'POST',
      body: { speciesId: 'sp_capybara', name: 'Chonky' },
    })
    expect(adopted.status).toBe(201)
    const petId = adopted.json.data.id as string
    for (const kind of ['pet', 'play', 'rest']) {
      const care = await api(`/api/v1/pets/${petId}/care`, tristan, { method: 'POST', body: { kind } })
      expect(care.status).toBe(200)
    }
    expect((await api(`/api/v1/pets/${petId}/care`, tristan, { method: 'POST', body: { kind: 'rest' } })).json.data.pet.mood).toBe('sleeping')
  })

  test('a batch of slips is one-time and a duplicate word is refused', async () => {
    const joseph = await login('joseph', '730111')
    const tristan = await login('tristan', '730333')
    const batch = await api('/api/v1/admin/codes/batch', joseph, {
      method: 'POST',
      stepUp: await step(joseph, 'code.batch'),
      body: {
        codes: [
          { code: 'BATCHONE', iconKey: 'star', awards: { sc: 5 } },
          { code: 'BATCHTWO', iconKey: 'moon', awards: { sc: 8 } },
        ],
      },
    })
    expect(batch.status).toBe(201)
    expect(batch.json.data.codes).toHaveLength(2)
    const found = await api('/api/v1/codes/redeem', tristan, { method: 'POST', body: { code: 'batch one' } })
    expect(found.status).toBe(200)
    const again = await api('/api/v1/codes/redeem', tristan, { method: 'POST', body: { code: 'BATCHONE' } })
    expect(again.status).toBe(409)
    const dup = await api('/api/v1/admin/codes/batch', joseph, {
      method: 'POST',
      stepUp: await step(joseph, 'code.batch'),
      body: { codes: [{ code: 'BATCHTWO', awards: { sc: 5 } }] },
    })
    expect(dup.status).toBe(409)
  })
})
