/**
 * Built-client regression checks against a throwaway database and real Chromium.
 * Run from the repo root after building the client:
 * CHROME="$(command -v chromium)" bun scripts/e2e-modernization.ts
 * Requires playwright in the Node resolution path. Never accesses the VPS.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'

const dir = mkdtempSync(join(tmpdir(), 'wobbly-browser-'))
process.env.DB_PATH = join(dir, 'fixture.db')
process.env.SEED_FIXED_PINS = '1'
process.env.NODE_ENV = 'test'
const { getDb, closeDb } = await import('../server/src/db')
const { handleRequest } = await import('../server/src/app')
const { createSession } = await import('../server/src/auth')
const db = getDb()
const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: handleRequest })
const base = `http://127.0.0.1:${server.port}`
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
try {
  const user = db.query("SELECT * FROM users WHERE id = 'u_tristan'").get() as any
  const session = createSession(db, user)
  const headers = { authorization: `Bearer ${session.token}`, 'content-type': 'application/json' }
  const call = async (path: string, body?: unknown) => {
    const res = await fetch(`${base}/api/v1${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    })
    const payload = await res.json() as any
    assert.ok(res.ok, `${path}: ${res.status} ${payload.error?.code ?? ''}`)
    return payload.data
  }
  const pet = await call('/pets/adopt', { speciesId: 'sp_capybara', name: 'QA Buddy' })
  const now = new Date().toISOString()
  for (const [id, outfitId] of [
    ['qa-hat', 'of_hat_cowboy'],
    ['qa-glasses', 'of_face_sunglasses'],
    ['qa-cape', 'of_back_cape']
  ]) {
    db.query(`INSERT INTO inventory
      (id,user_id,outfit_id,quantity,slot,equipped,acquired_via,acquired_at,updated_at)
      SELECT ?,?,id,1,layer_slot,0,'admin',?,? FROM outfits WHERE id=?`)
      .run(id!, user.id, now, now, outfitId!)
  }
  const me = await call('/me')
  browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
    args: ['--no-sandbox']
  })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.addInitScript(({ token, user }) => {
    localStorage.setItem('kc.token', token)
    localStorage.setItem('kc.user', JSON.stringify(user))
    localStorage.setItem('kc.locked', '0')
  }, { token: session.token, user: me.user })
  await page.goto(`${base}/#/closet`)
  await page.getByTestId('closet-preview').waitFor()
  const item = (name: string) => page.locator('button.kc-item').filter({
    has: page.locator('.kc-item__name', { hasText: new RegExp(`^${name}$`) })
  })
  const wear = async (name: string) => {
    await item(name).click()
    const response = page.waitForResponse((r) => r.url().includes('/equip') && r.request().method() === 'POST')
    await page.getByRole('button', { name: `Wear ${name}`, exact: true }).click()
    assert.equal((await response).status(), 200)
    await page.waitForTimeout(250)
  }
  await wear('Cowboy Hat')
  await page.getByRole('tab', { name: /Face/ }).click()
  await wear('Sunglasses')
  await page.getByRole('tab', { name: /Back/ }).click()
  await wear('Superhero Cape')
  for (const slot of ['head', 'face', 'back']) {
    assert.equal(await page.getByTestId(`slot-chip-${slot}`).getAttribute('data-worn'), 'true')
  }
  const wornIds = (await call('/me')).activePet.equipped.map((i: any) => i.outfitId).sort()
  assert.deepEqual(wornIds, ['of_back_cape', 'of_face_sunglasses', 'of_hat_cowboy'].sort())
  console.log('PASS: wear hat, glasses and cape across tabs; UI and server preserve all three')

  await page.reload()
  await page.getByTestId('closet-preview').waitFor()
  await page.waitForTimeout(350)
  for (const slot of ['head', 'face', 'back']) {
    assert.equal(await page.getByTestId(`slot-chip-${slot}`).getAttribute('data-worn'), 'true')
  }
  console.log('PASS: outfit loadout persists across page reload')
  await item('Sunglasses').click()
  const unequip = page.waitForResponse((r) => r.url().includes('/unequip'))
  await page.getByRole('button', { name: 'Unequip Sunglasses', exact: true }).click()
  assert.equal((await unequip).status(), 200)
  await page.waitForTimeout(300)
  assert.equal(await page.getByTestId('slot-chip-face').getAttribute('data-worn'), 'false')
  assert.equal(await page.getByTestId('slot-chip-head').getAttribute('data-worn'), 'true')
  assert.equal(await page.getByTestId('slot-chip-back').getAttribute('data-worn'), 'true')
  console.log('PASS: taking off glasses preserves hat and cape')
  await page.getByRole('tab', { name: 'Me', exact: true }).click()
  await item('Cowboy Hat').click()
  await wear('Cowboy Hat')
  const moved = await call('/me')
  assert.ok(moved.avatarEquipped.some((outfit: any) => outfit.outfitId === 'of_hat_cowboy'))
  assert.ok(!moved.activePet.equipped.some((outfit: any) => outfit.outfitId === 'of_hat_cowboy'))
  await page.getByRole('tab', { name: 'Pet', exact: true }).click()
  assert.equal(await page.getByTestId('slot-chip-head').getAttribute('data-worn'), 'false')
  assert.equal(await page.getByTestId('slot-chip-back').getAttribute('data-worn'), 'true')
  await item('Cowboy Hat').click()
  await page.getByRole('button', { name: 'Wear Cowboy Hat', exact: true }).waitFor()
  console.log('PASS: moving a hat to the avatar does not mark it worn on the pet or remove the pet cape')

  // Exercise the actual canvas-free SVG turntable while browser CSS is applied.
  await page.goto(`${base}/#/home`)
  await page.getByTestId('pet-rotate').waitFor()
  await page.getByRole('slider', { name: /Turn.*around/ }).focus()
  await page.keyboard.press('End')
  const front = page.locator('.kc-ps__side--front').first()
  assert.equal(await front.evaluate((el) => getComputedStyle(el).opacity), '1')
  assert.equal((await call('/me')).activePet.id, pet.id)
  console.log('PASS: capybara front remains visible at 180-degree turn')
  assert.equal(await page.locator('html').getAttribute('data-ui'), 'v1')
  console.log('PASS: ui.v2 is off by default')
  db.query("UPDATE config SET value = '1' WHERE key = 'ui.v2'").run()
  db.query("UPDATE config SET value = '1' WHERE key = 'ui.gallery'").run()
  await page.reload()
  await page.waitForFunction(() => document.documentElement.dataset.ui === 'v2')
  assert.equal(await front.evaluate((el) => getComputedStyle(el).opacity), '1')
  console.log('PASS: enabled rollout flag applies the new design without hiding the pet')
  const nav = page.getByRole('navigation', { name: 'Main', exact: true })
  assert.deepEqual(await nav.locator('button').allTextContents(), ['Home', 'Jobs', 'House', 'Shop', 'More'])
  await nav.getByRole('button', { name: 'More', exact: true }).click()
  const more = page.getByRole('dialog', { name: 'More', exact: true })
  await more.waitFor()
  assert.equal(await more.getByRole('button', { name: /Grown-ups/ }).count(), 0)
  for (const label of ['Closet', 'World (Town)', 'Reminders', 'Collection', 'Settings']) {
    assert.ok(await more.getByRole('button', { name: new RegExp(label.replace(/[()]/g, '\\$&')) }).isVisible())
  }
  await page.keyboard.press('Escape')
  await more.waitFor({ state: 'hidden' })
  assert.ok((await page.evaluate(() => document.activeElement?.textContent))?.includes('More'))
  console.log('PASS: exactly five v2 tabs; More exposes all member destinations, hides admin, and restores keyboard focus')
  await nav.getByRole('button', { name: 'House', exact: true }).click()
  await page.getByRole('heading', { name: 'Your house', exact: true }).waitFor()
  await page.getByTestId('world-pane').waitFor()
  console.log('PASS: House tab opens the existing persisted room editor')
  await nav.getByRole('button', { name: 'More', exact: true }).click()
  await more.getByRole('button', { name: /^Settings/ }).click()
  await page.getByRole('heading', { name: 'Settings', exact: true }).waitFor()
  await page.getByRole('combobox', { name: 'Theme', exact: true }).selectOption('dark')
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  await page.getByRole('switch', { name: 'Little sound effects' }).uncheck()
  await page.reload()
  await page.getByRole('heading', { name: 'Settings', exact: true }).waitFor()
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
  assert.equal(await page.getByRole('switch', { name: 'Little sound effects' }).isChecked(), false)
  console.log('PASS: theme and sound settings persist after reload')
  await nav.getByRole('button', { name: 'More', exact: true }).click()
  await more.getByRole('button', { name: /^Collection/ }).click()
  await page.getByRole('heading', { name: 'Your creatures', exact: true }).waitFor()
  for (const [width, height] of [[360, 640], [430, 932]]) {
    await page.setViewportSize({ width: width!, height: height! })
    await page.getByRole('button', { name: 'Meet a new friend', exact: true }).scrollIntoViewIfNeeded()
    const bottom = await page.getByRole('button', { name: 'Meet a new friend', exact: true }).boundingBox()
    const bar = await nav.boundingBox()
    assert.ok(bottom && bar && bottom.y + bottom.height <= bar.y, `Last collection action clears nav at ${width}px`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  console.log('PASS: Collection last action stays above the safe-area tab bar at 360×640 and 430×932')
  const owner = db.query("SELECT * FROM users WHERE id = 'u_joseph'").get() as any
  const ownerSession = createSession(db, owner)
  const gallery = await browser.newPage()
  gallery.on('pageerror', (err) => errors.push(err.message))
  await gallery.addInitScript(({ token, user }) => {
    localStorage.setItem('kc.token', token)
    localStorage.setItem('kc.user', JSON.stringify(user))
    localStorage.setItem('kc.locked', '0')
  }, {
    token: ownerSession.token,
    user: { id: owner.id, username: owner.username, displayName: owner.display_name, role: owner.role, mustChangePin: false }
  })
  await gallery.goto(`${base}/#/dev/gallery`)
  await gallery.getByRole('heading', { name: /component gallery/ }).waitFor()
  for (const width of [320, 390, 768, 1200]) {
    await gallery.setViewportSize({ width, height: 900 })
    const layout = await gallery.evaluate(() => {
      const cards = [...document.querySelectorAll('.wc2-card')].map((el) => {
        const rect = el.getBoundingClientRect()
        const button = el.querySelector('button')!.getBoundingClientRect()
        return { top: rect.top, height: rect.height, bottom: button.bottom }
      })
      return { cards, overflow: document.documentElement.scrollWidth > innerWidth }
    })
    assert.equal(layout.overflow, false, `No horizontal overflow at ${width}px`)
    for (const a of layout.cards) for (const b of layout.cards) {
      if (Math.abs(a.top - b.top) < 1) {
        assert.ok(Math.abs(a.height - b.height) < 1, `Equal row heights at ${width}px`)
        assert.ok(Math.abs(a.bottom - b.bottom) < 1, `Aligned buttons at ${width}px`)
      }
    }
  }
  await gallery.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await gallery.locator('.wc2-button').first().evaluate((el) => getComputedStyle(el).transitionDuration), '0s')
  console.log('PASS: gallery cards align without horizontal overflow at 320, 390, 768 and 1200px; reduced-motion animations disabled')
  await gallery.getByRole('navigation', { name: 'Main', exact: true }).getByRole('button', { name: 'More', exact: true }).click()
  assert.ok(await gallery.getByRole('dialog', { name: 'More', exact: true }).getByRole('button', { name: /Grown-ups/ }).isVisible())
  await gallery.keyboard.press('Escape')
  console.log('PASS: grown-up accounts retain the admin destination in More')
  await page.goto(`${base}/#/dev/gallery`)
  await page.waitForTimeout(350)
  assert.equal(await page.getByRole('heading', { name: /component gallery/ }).count(), 0)
  console.log('PASS: member accounts cannot open the admin component gallery')
  assert.deepEqual(errors, [], 'No browser JavaScript errors')
  console.log('PASS: no browser JavaScript errors')
} finally {
  await browser?.close()
  server.stop(true)
  closeDb()
  rmSync(dir, { recursive: true, force: true })
}
