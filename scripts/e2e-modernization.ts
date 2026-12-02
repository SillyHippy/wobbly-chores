/**
 * Built-client regression checks against a throwaway database and real Chromium.
 * Run from the repo root after building the client:
 * CHROME="$(command -v chromium)" bun scripts/e2e-modernization.ts
 * Requires playwright in the Node resolution path. Never accesses the VPS.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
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
  const executablePath = process.env.CHROME || process.env.REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE
  browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  })
  let page = await browser.newPage({ viewport: { width: 390, height: 844 } })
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
  const home = page.getByTestId('home-v2')
  await home.waitFor()
  const next = home.getByTestId('home-next-step')
  const start = next.getByRole('button', { name: /^Start / })
  await start.waitFor()
  assert.equal(await home.getByRole('meter').count(), 3)
  assert.equal(await page.getByRole('region', { name: "Today's jobs", exact: true }).count(), 0)
  assert.equal(await home.locator('.kc-carebar > button').count(), 4)
  const title = await next.locator('h3').innerText()
  const claimsBefore = (db.query('SELECT COUNT(*) AS n FROM claims').get() as any).n
  await start.click()
  const detail = page.getByRole('dialog', { name: title, exact: true })
  await detail.waitFor()
  assert.equal((db.query('SELECT COUNT(*) AS n FROM claims').get() as any).n, claimsBefore)
  await page.keyboard.press('Escape')
  await detail.waitFor({ state: 'hidden' })
  console.log('PASS: Home v2 has three status rings, four care buttons, and one next job; Start opens details without claiming')

  for (const [id, time] of [['qa-rem-1', '08:00'], ['qa-rem-2', '09:00'], ['qa-rem-3', '10:00']]) {
    db.query(`INSERT INTO reminders(id,user_id,created_by,title,time_of_day,created_at,updated_at,updated_by)
      VALUES(?,?,?,?,?,?,?,?)`).run(id!, user.id, user.id, `Small reminder ${id!.slice(-1)}`, time!, now, now, user.id)
  }
  await page.reload()
  await home.getByTestId('home-reminder-row').first().waitFor()
  assert.equal(await home.getByTestId('home-reminder-row').count(), 2)
  const markReminder = home.getByRole('button', { name: 'Mark Small reminder 1 done', exact: true })
  const reminderSaved = page.waitForResponse((r) => r.url().includes('/reminders/qa-rem-1/') && r.request().method() === 'POST')
  await markReminder.click()
  assert.equal((await reminderSaved).status(), 200)
  await home.getByRole('button', { name: 'Mark Small reminder 3 done', exact: true }).waitFor()
  assert.equal(await home.getByTestId('home-reminder-row').count(), 2)
  console.log('PASS: compact reminders show only two unfinished rows and advance after a done tick')

  await home.getByRole('button', { name: 'Pet QA Buddy', exact: true }).click()
  await home.getByTestId('play-btn').click()
  const feed = page.waitForResponse((r) => r.url().includes('/care') && r.request().method() === 'POST')
  await home.getByTestId('feed-btn').click()
  assert.equal((await feed).status(), 200)
  await home.getByTestId('hunger-full').waitFor()
  assert.equal((await call('/me')).activePet.hunger, 100)
  console.log('PASS: v2 Pet, Play and Feed use the existing care path and server-confirmed FULL state')

  const screenshotDir = process.env.HOME_SCREENSHOT_DIR || 'client/.tmp/home-v2'
  mkdirSync(screenshotDir, { recursive: true })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => {
      localStorage.setItem('kc.theme', value)
    }, theme)
    await page.reload()
    await home.getByTestId('home-next-step').getByRole('button', { name: /^Start / }).waitFor()
    await page.evaluate(() => document.fonts.ready)
    for (const width of [360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 })
      await home.getByRole('meter', { name: 'Food', exact: true }).waitFor()
      const primaryButton = home.getByTestId('home-next-step').getByRole('button', { name: /^Start / })
      assert.equal(await primaryButton.evaluate((el) => getComputedStyle(el).color), 'rgb(255, 255, 255)', 'V2 primary buttons use the contrast-checked foreground')
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Home does not overflow at ${width}px in ${theme}`)
      const careWidths = await home.locator('.kc-carebar > button').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width))
      assert.ok(Math.max(...careWidths) - Math.min(...careWidths) < 1)
      const [checkin, draw] = await Promise.all([
        home.locator('.wc2-home__checkin').boundingBox(), home.getByRole('region', { name: 'Daily draw', exact: true }).boundingBox()
      ])
      assert.ok(checkin && draw && Math.abs(checkin.height - draw.height) < 1, 'Daily cards are equal height')
      await page.screenshot({ path: join(screenshotDir, `${width}-${theme}.png`), fullPage: true, animations: 'disabled' })
    }
  }
  await home.getByRole('button', { name: /Found a Secret Code/ }).scrollIntoViewIfNeeded()
  const secretBounds = await home.getByRole('button', { name: /Found a Secret Code/ }).boundingBox()
  const tabBounds = await page.getByRole('navigation', { name: 'Main', exact: true }).boundingBox()
  assert.ok(secretBounds && tabBounds && secretBounds.y + secretBounds.height <= tabBounds.y, 'Home actions clear bottom navigation')
  console.log('PASS: Home has no overflow, equal care/daily cards, and screenshots at 360/390/430px in light and dark; actions clear navigation')

  // P1-T06: existing handlers in the new layouts, with real browser CSS.
  const listScreenshotDir = process.env.LIST_SCREENSHOT_DIR || 'client/.tmp/lists-v2'
  mkdirSync(listScreenshotDir, { recursive: true })
  await page.goto(`${base}/#/jobs`)
  const filters = page.getByRole('group', { name: 'Job type', exact: true })
  await filters.waitFor()
  await page.locator('.kc-job').first().waitFor()
  await filters.getByRole('button', { name: /Quick < 10 min/ }).click()
  await page.waitForFunction(() => document.querySelector('.wc2-job-filter[aria-pressed="true"]')?.textContent?.includes('Quick'))
  const quickJobs = await page.locator('.kc-job__meta').allTextContents()
  for (const meta of quickJobs) assert.match(meta, /[1-9] min/, 'Quick jobs have a known short estimate')
  await filters.getByRole('button', { name: /Daily/, exact: false }).click()
  for (const meta of await page.locator('.kc-job__meta').allTextContents()) assert.match(meta, /daily/)
  await filters.getByRole('button', { name: /Deep clean/ }).click()
  assert.equal(await filters.getByRole('button', { name: /Deep clean/ }).getAttribute('aria-pressed'), 'true')
  await filters.getByRole('button', { name: /All/, exact: false }).click()
  await page.locator('.kc-job').first().waitFor()
  const claimsBeforeBrowse = (db.query('SELECT COUNT(*) AS n FROM claims').get() as any).n
  console.log('PASS: Jobs v2 type filters are selectable and short/daily results match their labels')
  for (const route of ['jobs', 'store', 'closet']) {
    await page.goto(`${base}/#/${route}`)
    if (route === 'jobs') await page.locator('.kc-job').first().waitFor()
    if (route === 'store') {
      await page.getByRole('tab', { name: /Items/ }).click()
      await page.locator('.kc-prize-grid .kc-prize').first().waitFor()
    }
    if (route === 'closet') await page.getByTestId('closet-preview').waitFor()
    for (const width of [360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 })
      await page.evaluate(() => document.fonts.ready)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${route} has no horizontal overflow at ${width}px`)
      if (route === 'jobs') {
        const tileWidth = await page.locator('.kc-job__emoji').first().evaluate((el) => el.getBoundingClientRect().width)
        assert.equal(tileWidth, 64)
      }
      if (route === 'closet') {
        const columns = await page.locator('.kc-item-grid').first().evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)
        assert.equal(columns, 4, `Closet has four columns at ${width}px`)
        const contained = await page.locator('.kc-item-grid .kc-item').evaluateAll((tiles) => tiles.every((tile) => {
          const box = tile.getBoundingClientRect()
          return [...tile.querySelectorAll('.kc-item__name, .kc-item__price')].every((label) => label.getBoundingClientRect().bottom <= box.bottom + 1)
        }))
        assert.ok(contained, `Closet names and prices stay inside their cards at ${width}px`)
      }
      if (route === 'store') {
        for (const shelf of await page.locator('.kc-prize-grid').all()) {
          const cards = await shelf.locator('.kc-prize').evaluateAll((els) => els.map((el) => {
            const rect = el.getBoundingClientRect()
            const price = el.querySelector('.kc-prize__price')?.getBoundingClientRect()
            return { top: rect.top, height: rect.height, priceBottom: price?.bottom }
          }))
          for (const a of cards) for (const b of cards) if (Math.abs(a.top - b.top) < 1) {
            assert.ok(Math.abs(a.height - b.height) < 1, 'Shop cards have equal heights')
            if (a.priceBottom && b.priceBottom) assert.ok(Math.abs(a.priceBottom - b.priceBottom) < 1, 'Shop prices align')
          }
        }
        await page.evaluate(() => window.scrollTo(0, 600))
        const header = await page.locator('.kc-topbar').boundingBox()
        const tabs = await page.locator('.kc-store-tabs').boundingBox()
        assert.ok(header && Math.abs(header.y) < 1, 'Shop balance header stays visible while scrolling')
        assert.ok(tabs && header && tabs.y >= header.y + header.height - 1 && tabs.y < header.height + 20, 'Shop tabs stick below the measured header')
        await page.evaluate(() => window.scrollTo(0, 0))
      }
      // The complete Shop is taller than Chromium's capture limit. Capture the
      // phone viewport; the geometry assertions above still inspect every shelf.
      await page.screenshot({ path: join(listScreenshotDir, `${route}-${width}.png`), animations: 'disabled' })
    }
  }
  assert.equal((db.query('SELECT COUNT(*) AS n FROM claims').get() as any).n, claimsBeforeBrowse)
  console.log('PASS: Jobs/Shop/Closet layouts at 360/390/430px: no overflow, fixed job art, aligned shelves, sticky Shop, four-column Closet; browsing creates no claims')
  await page.goto(`${base}/#/home`)
  await home.waitFor()

  // Switching the rollout flag off restores the existing Home presentation.
  db.query("UPDATE config SET value = '0' WHERE key = 'ui.v2'").run()
  await page.reload()
  await page.getByRole('region', { name: "Today's jobs", exact: true }).waitFor()
  assert.equal(await page.getByTestId('home-v2').count(), 0)
  assert.equal(await page.locator('.kc-carebar > button').count(), 5)
  db.query("UPDATE config SET value = '1' WHERE key = 'ui.v2'").run()
  await page.reload()
  await home.waitFor()
  console.log('PASS: switching ui.v2 off restores legacy Home and all five legacy care actions')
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
  // This sandbox has a small memory limit. Never keep two full app contexts
  // alive just to test roles; real screens still run, one account at a time.
  await page.close()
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
  await gallery.close()
  page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  page.on('pageerror', (err) => errors.push(err.message))
  await page.addInitScript(({ token, user }) => {
    localStorage.setItem('kc.token', token)
    localStorage.setItem('kc.user', JSON.stringify(user))
    localStorage.setItem('kc.locked', '0')
  }, { token: session.token, user: me.user })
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
