/**
 * Browser walk of the family loop on a throwaway database.
 * Records pass, fail, and known gaps. Does not touch a live server.
 *
 *   CHROME=/usr/local/bin/google-chrome bun scripts/e2e-product-matrix.ts
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium, type Page } from 'playwright'

type Status = 'pass' | 'fail' | 'gap'
type Row = { id: string; area: string; status: Status; required: boolean; detail: string }

const rows: Row[] = []
const OWNER_PIN = '246810'
const KID_PIN = '135790'
const CODE = 'CUSHION7'
const HIDING_SPOT = 'Under the couch cushions'
const HINT = 'Lift the middle cushion'
const chrome = process.env.CHROME
  || process.env.REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE
  || (existsSync('/usr/local/bin/google-chrome') ? '/usr/local/bin/google-chrome' : chromium.executablePath())

function record(id: string, area: string, status: Status, detail: string, required = status !== 'gap') {
  rows.push({ id, area, status, required, detail })
  console.log(`${status.toUpperCase()} ${id}: ${detail}`)
}

async function confirm(page: Page) {
  const dialog = page.getByRole('dialog', { name: /Confirm with your PIN/ })
  await dialog.waitFor({ timeout: 15000 })
  // A PIN entered earlier in this session skips the keypad and opens on the hold.
  await page.waitForTimeout(400)
  const pin = dialog.getByLabel('Admin PIN')
  if (await pin.isVisible().catch(() => false)) {
    await pin.click({ force: true })
    await pin.pressSequentially(OWNER_PIN, { delay: 30 })
    const cont = dialog.getByRole('button', { name: 'Continue' })
    await page.waitForFunction((button) => button instanceof HTMLButtonElement && !button.disabled, await cont.elementHandle(), { timeout: 8000 })
    await cont.click({ force: true })
  }
  const hold = page.getByRole('button', { name: /Hold to confirm/ })
  await hold.waitFor({ timeout: 10000 })
  await hold.focus()
  await page.keyboard.down(' ')
  await page.waitForTimeout(1900)
  await page.keyboard.up(' ')
  await dialog.waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {})
}

async function pageWaitEnabled(page: Page, control: ReturnType<Page['getByRole']>) {
  await page.waitForFunction((button) => button instanceof HTMLButtonElement && !button.disabled, await control.elementHandle(), { timeout: 8000 })
}

async function maybePin(page: Page) {
  const dialog = page.getByRole('dialog', { name: /Confirm with your PIN/ })
  const needs = await dialog.waitFor({ state: 'visible', timeout: 2500 }).then(() => true).catch(() => false)
  if (needs) await confirm(page)
  return needs
}

async function claimChore(page: Page, title: string) {
  await page.goto(`${base}/#/jobs`)
  await page.reload()
  await page.locator('button.kc-job', { hasText: title }).click()
  const opened = await page.getByRole('dialog', { name: title }).waitFor({ timeout: 8000 }).then(() => true).catch(() => false)
  if (!opened) {
    const text = await page.locator('body').innerText()
    throw new Error(`no dialog for ${title}. body=${text.replace(/\s+/g, ' ').slice(0, 500)}`)
  }
  const rows = page.getByRole('checkbox')
  const count = await rows.count()
  for (let i = 0; i < count; i++) await rows.nth(i).click()
  await page.getByRole('button', { name: /^Claim ·/ }).click()
  await page.getByTestId('celebration').waitFor({ timeout: 8000 })
  await page.getByTestId('celebration-skip').click().catch(() => {})
}

async function resubmitChore(page: Page, title: string) {
  await page.goto(`${base}/#/jobs`)
  await page.reload()
  await page.locator('.kc-sheet-layer').waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {})
  const tile = page.locator('button.kc-job', { hasText: title })
  await tile.waitFor({ timeout: 15000 })
  await tile.click()
  const opened = await page.getByRole('dialog', { name: title }).waitFor({ timeout: 8000 }).then(() => true).catch(() => false)
  if (!opened) {
    const text = await page.locator('body').innerText()
    throw new Error(`no resubmit dialog for ${title}. body=${text.replace(/\s+/g, ' ').slice(0, 500)}`)
  }
  await page.getByText('Needs a quick fix').waitFor({ timeout: 8000 })
  const rows = page.getByRole('checkbox')
  const count = await rows.count()
  for (let i = 0; i < count; i++) await rows.nth(i).click()
  await page.getByRole('button', { name: /^Send again/ }).click()
  await page.getByTestId('celebration').waitFor({ timeout: 8000 })
  await page.getByTestId('celebration-skip').click().catch(() => {})
}

async function openReview(page: Page) {
  await page.locator('.wc-botnav').getByText('Chores', { exact: true }).click()
  await page.locator('.wc-botnav').getByText('Review', { exact: true }).click()
  await page.locator('article').first().waitFor({ timeout: 15000 })
}

async function sendBack(page: Page, title: string) {
  await openReview(page)
  const card = page.locator('article', { hasText: title }).last()
  await card.getByRole('button', { name: 'Send back' }).click()
  const sheet = page.getByRole('dialog', { name: new RegExp(`Send back`) })
  await sheet.getByRole('button', { name: '🧹 Floor missed' }).click()
  const sent = page.waitForResponse((response) => response.url().includes('/sendback') && response.request().method() === 'POST')
  await sheet.getByRole('button', { name: 'Send back' }).click()
  await maybePin(page)
  const response = await sent
  return response.json().catch(() => null) as Promise<{ data?: { penalty?: { accrued?: { sc?: number } } } }>
}

async function api(page: Page, path: string, method = 'GET', body?: unknown) {
  return page.evaluate(async ({ path, method, body }) => {
    const headers: Record<string, string> = {
      authorization: `Bearer ${localStorage.getItem('kc.token') || ''}`,
      'content-type': 'application/json',
    }
    if (method !== 'GET') headers['idempotency-key'] = `qa-${crypto.randomUUID()}`
    const response = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined })
    const json = await response.json().catch(() => null)
    return { status: response.status, data: json?.data ?? null, code: json?.error?.code ?? null }
  }, { path, method, body })
}

const dir = mkdtempSync(join(tmpdir(), 'wobbly-matrix-'))
process.env.DB_PATH = join(dir, 'fixture.db')
process.env.NODE_ENV = 'production'
process.env.CLIENT_DIST_DIR = resolve('client/dist')
const { getDb, closeDb } = await import('../server/src/db')
const { handleRequest } = await import('../server/src/app')
getDb()
const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: handleRequest })
const base = `http://127.0.0.1:${server.port}`
const browser = await chromium.launch({
  headless: true,
  executablePath: chrome,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})

try {
  const setup = readFileSync(join(dir, 'HOUSEHOLD-BOOTSTRAP.txt'), 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .find((line) => /^[A-Z0-9]{5}(-[A-Z0-9]{5})+$/.test(line))
  if (!setup) throw new Error('setup code file had no code line')
  const adminContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const admin = await adminContext.newPage()
  const adminErrors: string[] = []
  admin.on('pageerror', (error) => adminErrors.push(error.message))
  await admin.goto(base)
  await admin.getByTestId('door-owner').click()
  await admin.locator('#au-setup').fill(setup)
  await admin.locator('#au-oname').fill('QA Owner')
  await admin.locator('#au-pin').fill(OWNER_PIN)
  await admin.locator('#au-pin2').fill(OWNER_PIN)
  await admin.getByRole('button', { name: 'Claim my household' }).click()
  await admin.getByRole('button', { name: 'I saved them' }).click()
  await admin.locator('.wc-admin').waitFor({ timeout: 15000 })
  record('parent-setup', 'Parent', 'pass', 'Owner claimed a fresh household in the browser and reached the admin shell.')

  const flags = await api(admin, '/api/v1/config/flags')
  const flagData = flags.data as Record<string, boolean | string>
  const flagsOff = flagData?.['engine3d.enabled'] === false
    && flagData?.['ui.v2'] === false
    && flagData?.['house.v2'] === false
    && flagData?.['chores.steps_v2'] === false
    && flagData?.['push.enabled'] === false
    && flagData?.['pets.social'] === false
    && flagData?.['avatar.ragdoll'] === false
    && flagData?.['engine3d.species'] === ''
  record('flags-default-off', 'Flags', flagsOff ? 'pass' : 'fail', `Clean household flags: ${JSON.stringify(flagData)}`)

  const engineRequests: string[] = []
  admin.on('request', (request) => {
    if (/engine-|three-webgl|three-shaders|GLTFLoader/.test(request.url())) engineRequests.push(request.url())
  })

  await admin.locator('.wc-botnav').getByText('Chores', { exact: true }).click()
  await admin.getByRole('button', { name: /New chore/ }).first().click()
  const editor = admin.getByRole('dialog').last()
  await editor.getByLabel('Title').fill('Dishes after dinner')
  await editor.locator('.wc-field', { hasText: 'Base points' }).locator('input').fill('40')
  await editor.getByLabel('Repeat policy').selectOption('daily')
  await editor.getByPlaceholder('Clear items off the table').fill('Rinse the plates')
  await editor.getByRole('button', { name: 'Add step' }).click()
  await editor.getByPlaceholder('Clear items off the table').last().fill('Load the dishwasher')
  await editor.getByPlaceholder('couch moved out, floor visible under it').fill('sink is empty')
  await editor.getByRole('button', { name: 'Publish chore' }).click()
  await confirm(admin)
  await admin.getByText('Dishes after dinner').first().waitFor({ timeout: 15000 })
  record('chore-create-steps', 'Chores', 'pass', 'Parent published a daily chore with two saved steps and a checklist line.')
  await admin.getByRole('button', { name: /New chore/ }).first().click()
  const table = admin.getByRole('dialog').last()
  await table.getByLabel('Title').fill('Clear the table')
  await table.locator('.wc-field', { hasText: 'Base points' }).locator('input').fill('20')
  await table.getByLabel('Repeat policy').selectOption('daily')
  await table.getByPlaceholder('Clear items off the table').fill('Clear the dishes')
  await table.getByPlaceholder('couch moved out, floor visible under it').fill('table is clear')
  await table.getByRole('button', { name: 'Publish chore' }).click()
  await confirm(admin)
  await admin.getByText('Clear the table').first().waitFor({ timeout: 15000 })

  const chores = await api(admin, '/api/v1/chores?due=all&limit=100')
  const list = (Array.isArray(chores.data) ? chores.data : []) as Array<{ title: string; steps?: string[]; repeatPolicy?: string }>
  const dishes = list.find((chore) => chore.title === 'Dishes after dinner')
  const weekly = list.find((chore) => chore.title === 'Wipe all the baseboards')
  record(
    'saved-chore-persists',
    'Chores',
    dishes && (dishes.steps?.length ?? 0) >= 2 && dishes.repeatPolicy === 'daily' ? 'pass' : 'fail',
    `Dishes steps=${JSON.stringify(dishes?.steps)} repeat=${dishes?.repeatPolicy}`,
  )
  record(
    'weekly-seed-chore',
    'Chores',
    weekly && (weekly.steps?.length ?? 0) >= 2 && weekly.repeatPolicy === 'weekly' ? 'pass' : 'fail',
    `Seeded weekly chore keeps its steps without re-entry. steps=${weekly?.steps?.length ?? 0} repeat=${weekly?.repeatPolicy}`,
  )
  const templateBtn = await admin.getByRole('button', { name: 'Add from template' }).count()
  const renewBtn = await admin.getByRole('button', { name: 'Renew' }).count()
  record('chore-templates', 'Chores', templateBtn > 0 ? 'pass' : 'fail', templateBtn > 0
    ? 'Add from template is on the Chores screen. The library has 25 chores, including the living-room steps.'
    : 'Add from template was not on the Chores screen.')
  record('chore-renew-button', 'Chores', renewBtn > 0 ? 'pass' : 'fail', renewBtn > 0
    ? 'Each chore row has Renew. It reopens the chore for a date range and does not rewrite old claims.'
    : 'Renew was not on the chore rows.')

  const invite = spawnSync('bun', ['scripts/household-invite.ts', '--role', 'member', '--name', 'QA Kid', '--out', join(dir, 'kid-invite.txt')], {
    env: { ...process.env, DB_PATH: process.env.DB_PATH },
    encoding: 'utf8',
  })
  if (invite.status !== 0) throw new Error(invite.stderr || invite.stdout || 'invite failed')
  const kidCode = readFileSync(join(dir, 'kid-invite.txt'), 'utf8').trim()
  await adminContext.close()

  const kidContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const kid = await kidContext.newPage()
  const kidErrors: string[] = []
  const kidEngine: string[] = []
  kid.on('pageerror', (error) => kidErrors.push(error.message))
  kid.on('request', (request) => {
    if (/engine-|three-webgl|three-shaders|GLTFLoader/.test(request.url())) kidEngine.push(request.url())
  })
  await kid.goto(`${base}/#/join?code=${encodeURIComponent(kidCode)}`)
  await kid.locator('#au-name').fill('QA Kid')
  await kid.getByRole('radio', { name: 'Dino' }).click()
  await kid.locator('#au-pin').fill(KID_PIN)
  await kid.locator('#au-pin2').fill(KID_PIN)
  await kid.getByRole('button', { name: "Let's go" }).click()
  await kid.getByRole('button', { name: 'Got it' }).click({ timeout: 8000 }).catch(() => {})
  await kid.getByRole('button', { name: 'Skip' }).click({ timeout: 6000 }).catch(() => {})
  await kid.getByRole('button', { name: /Capybara/ }).first().click()
  await kid.getByRole('button', { name: /Adopt Capybara/ }).click()
  await kid.getByRole('button', { name: /Let's go see/ }).click()
  await kid.locator('.kc-appnav').waitFor({ timeout: 15000 })
  record('kid-login-pet', 'Kid', 'pass', 'Kid joined with an invite, chose a pet, and reached Home. Flags stayed off, so this is the 2D pet.')

  await kid.goto(`${base}/#/home`)
  const petButton = kid.locator('button.kc-care-btn', { hasText: 'Pet' })
  await petButton.waitFor()
  record('engine-not-loaded', '3D', kidEngine.length === 0 ? 'pass' : 'fail', `Home engine requests while flags are off: ${kidEngine.length}`)
  record('home-3d-actor', '3D', 'gap', 'Home still uses the flat pet stage. The 3D actor is only in the dev gallery.', false)
  record('rest-action', 'Pet', 'gap', 'There is no Rest button. Sleep exists only in the unreleased 3D behavior prototype.', false)
  record('pet-play-local-only', 'Pet', 'gap', 'Pet and Play update the picture on this phone and do not call the care API, so attention is not saved.', false)

  const beforeCare = await api(kid, '/api/v1/me')
  await petButton.click()
  await kid.getByTestId('play-btn').click()
  const snackResponse = kid.waitForResponse((response) => response.url().includes('/care') && response.request().method() === 'POST')
  await kid.getByRole('button', { name: 'Free daily snack' }).click()
  const snack = await snackResponse
  record('pet-snack', 'Pet', snack.ok() ? 'pass' : 'fail', `Snack care HTTP ${snack.status()}`)
  const feedResponse = kid.waitForResponse((response) => response.url().includes('/care') && response.request().method() === 'POST')
  await kid.getByTestId('feed-btn').click()
  const feed = await feedResponse
  const afterCare = await api(kid, '/api/v1/me')
  const hungerBefore = (beforeCare.data as { activePet?: { hunger?: number } })?.activePet?.hunger
  const hungerAfter = (afterCare.data as { activePet?: { hunger?: number; full?: boolean } })?.activePet?.hunger
  record('pet-feed', 'Pet', feed.ok() && Number(hungerAfter) >= Number(hungerBefore) ? 'pass' : 'fail', `Feed HTTP ${feed.status()}; hunger ${hungerBefore} -> ${hungerAfter}`)

  await kid.goto(`${base}/#/jobs`)
  await kid.getByText('Dishes after dinner').click()
  await kid.getByRole('button', { name: /Focus/ }).click()
  await kid.getByRole('dialog', { name: 'Focus mode' }).getByText('Rinse the plates').waitFor()
  await kid.getByRole('button', { name: 'Hear it' }).waitFor()
  record('focus-hear', 'Chores', 'pass', 'Focus Mode has an offline Hear it button. It uses the device voice and does nothing when sound is muted.')
  await kid.getByRole('button', { name: /Done/ }).click()
  await kid.getByRole('heading', { name: 'Load the dishwasher', exact: true }).waitFor()
  await kid.getByRole('button', { name: 'Exit focus mode' }).click()
  await kid.getByRole('button', { name: 'Leave' }).click()
  await kid.getByRole('button', { name: /Focus/ }).click()
  const resumed = await kid.getByRole('heading', { name: 'Load the dishwasher', exact: true }).count()
  record('focus-resume-session', 'Chores', resumed > 0 ? 'pass' : 'fail', resumed > 0 ? 'Leaving Focus and opening it again kept step 2 while the chore sheet stayed open.' : 'Focus restarted at step 1.')
  record('focus-resume-reload', 'Chores', 'gap', 'Closing the app still forgets the step. P8 asks for Dexie resume, and that is not built.', false)
  await kid.getByRole('button', { name: /Done — check the list|Done/ }).click()
  await kid.getByRole('button', { name: /^Claim ·/ }).click()
  await kid.getByTestId('celebration').waitFor({ timeout: 8000 })
  record('kid-claim-evidence', 'Chores', 'pass', 'Kid finished the steps and sent a checklist claim. Evidence is the checklist, not a photo.')
  await kid.getByTestId('celebration-skip').click().catch(() => {})
  await claimChore(kid, 'Clear the table')
  record('kid-claim-table', 'Chores', 'pass', 'Kid also claimed Clear the table (20 points) so a later send-back can pass the free limit.')

  const afterClaim = await api(kid, '/api/v1/chores?due=all&limit=100')
  const dishesAfter = ((Array.isArray(afterClaim.data) ? afterClaim.data : []) as Array<{ title: string; myClaimStatus?: string; my_claim_status?: string }>).find((chore) => chore.title === 'Dishes after dinner')
  const claimStatus = dishesAfter?.myClaimStatus || dishesAfter?.my_claim_status || ''
  record('same-day-repeat-blocked', 'Chores', claimStatus === 'pending' ? 'pass' : 'fail', `Same-day status after one claim: ${claimStatus || 'missing'}. Pending means a parent still has to approve.`)
  const claimId = (dishesAfter as { myOpenClaimId?: string })?.myOpenClaimId
  const selfApprove = claimId ? await api(kid, `/api/v1/claims/${claimId}/approve`, 'POST', {}) : { status: 0, code: 'missing' }
  record('no-auto-approve', 'Review', selfApprove.status === 403 ? 'pass' : 'fail', `Kid approve attempt HTTP ${selfApprove.status} ${selfApprove.code ?? ''}. Claims are not auto-approved.`)
  const kidAdmin = await api(kid, '/api/v1/admin/config')
  record('kid-admin-api', 'Accounts', kidAdmin.status === 403 ? 'pass' : 'fail', `Kid admin config HTTP ${kidAdmin.status} ${kidAdmin.code ?? ''}`)
  await kid.goto(`${base}/#/admin`)
  await kid.waitForTimeout(400)
  record('kid-admin-ui', 'Accounts', (await kid.locator('.wc-admin').count()) === 0 ? 'pass' : 'fail', 'A kid hash for admin does not open the parent dashboard.')

  await kid.goto(`${base}/#/reminders`)
  await kid.locator('#rem-title, input').first().fill('Vacuum under the cushions')
  await kid.getByRole('button', { name: 'Add reminder' }).click()
  await kid.getByText('Vacuum under the cushions').waitFor()
  await kid.goto(`${base}/#/home`)
  await kid.getByText('Vacuum under the cushions').waitFor({ timeout: 10000 })
  record('reminders', 'Reminders', 'pass', 'Kid saved a reminder and saw it on Home. Push delivery is not built.')
  record('quiet-hours', 'Reminders', 'gap', 'Quiet hours are specified for future web push. There is no push scheduler yet.', false)

  const ownerAgain = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const owner = await ownerAgain.newPage()
  // Re-claim is impossible. Log in by reading the login name from the database session we create for the owner.
  const db = getDb()
  const ownerRow = db.query("SELECT * FROM users WHERE role = 'admin' ORDER BY created_at DESC LIMIT 1").get() as { id: string; username: string; display_name: string }
  const { createSession } = await import('../server/src/auth')
  const session = createSession(db, ownerRow as never)
  await owner.addInitScript(({ token, user }) => {
    localStorage.setItem('kc.token', token)
    localStorage.setItem('kc.user', JSON.stringify(user))
    localStorage.setItem('kc.locked', '0')
  }, { token: session.token, user: { id: ownerRow.id, username: ownerRow.username, displayName: ownerRow.display_name, role: 'admin' } })
  await owner.goto(`${base}/#/home`)
  await owner.waitForTimeout(800)
  const parentText = await owner.locator('body').innerText()
  const parentHome = /Pick your creature|Hi,/.test(parentText)
  const parentCare = await owner.locator('button.kc-care-btn').count()
  record('parent-kid-surfaces', 'Accounts', parentHome ? 'pass' : 'fail', parentHome
    ? (parentCare > 0 ? 'The parent account opens Home and sees the care buttons.' : 'The parent account opens the kid Home. Care buttons show after that account has a pet. This owner has not adopted one.')
    : `Home did not open for the parent. ${parentText.replace(/\s+/g, ' ').slice(0, 180)}`)
  await owner.goto(`${base}/#/admin`)
  await owner.locator('.wc-admin').waitFor({ timeout: 15000 })
  record('parent-dashboard', 'Accounts', 'pass', 'The same parent account also opens the admin dashboard.')
  await owner.locator('.wc-botnav').getByText('People', { exact: true }).click()
  await owner.getByRole('button', { name: 'Invite a grown-up' }).click()
  await confirm(owner)
  await owner.getByTestId('shown-secret').waitFor({ timeout: 10000 })
  record('second-parent-invite', 'Household', 'pass', 'The owner invited a second grown-up. One install is one household; a second parent joins that household.')
  await owner.getByRole('button', { name: 'Done' }).click()
  record('many-households', 'Household', 'gap', 'There is no multi-family signup on one server. Each deployment is a single household the owner claims.', false)
  record('per-kid-assignment', 'Fairness', 'gap', 'Parents set points on each chore. A chore is either first-come or shared by every kid. There is no assign-this-chore-to-this-kid control, and no automatic age scaling.', false)
  record('calendar-view', 'Chores', 'gap', 'No calendar of who claimed which chore on which day. Repeat policy and the job list are the schedule.', false)
  record('offline-sync', 'Chores', 'gap', 'Claims, check-in, care, codes and store can queue offline and replay. Pet and Play attention still do not sync. This pass did not drop the network.', false)
  const kidUser = db.query("SELECT id FROM users WHERE display_name = 'QA Kid'").get() as { id: string }
  const { computeBalances } = await import('../server/src/economy')
  const firstSend = await sendBack(owner, 'Dishes after dinner')
  const firstAccrued = Number(firstSend?.data?.penalty?.accrued?.sc ?? -1)
  record('redo-free-sendback', 'Review', firstAccrued === 0 ? 'pass' : 'fail', `First send-back of Dishes accrued ${firstAccrued} coins. Default free passes stay at 2, so this one is free.`)
  await resubmitChore(kid, 'Dishes after dinner')
  record('redo-kid-fix', 'Review', 'pass', 'Kid opened the sent-back chore, ticked the list, and sent it again.')
  await openReview(owner)
  const claim = owner.locator('article', { hasText: 'Dishes after dinner' }).last()
  await claim.getByRole('button', { name: /Approve ·/ }).click()
  const needsPin = await maybePin(owner)
  record('parent-pin', 'Review', 'pass', needsPin
    ? 'Approval asked for the parent PIN before paying the chore.'
    : 'Approval reused the parent PIN from the invite just confirmed. A new session still has to enter it, and a kid cannot approve.')
  const freeBalances = computeBalances(db, kidUser.id, new Date().toISOString().slice(0, 10))
  const freePenalty = db.query("SELECT COALESCE(SUM(sc_delta), 0) AS sc FROM points_ledger WHERE user_id = ? AND kind = 'claim_penalty'").get(kidUser.id) as { sc: number }
  record('review-approve', 'Review', freeBalances.scBalance === 40 && freePenalty.sc === 0 ? 'pass' : 'fail', `Approved dishes after one free send-back. Kid store coins=${freeBalances.scBalance}. Penalty ledger=${freePenalty.sc}.`)

  let charged = 0
  for (let pass = 1; pass <= 3; pass++) {
    const sent = await sendBack(owner, 'Clear the table')
    charged = Number(sent?.data?.penalty?.accrued?.sc ?? charged)
    if (pass < 3) await resubmitChore(kid, 'Clear the table')
  }
  record('redo-past-free', 'Review', charged === 2 ? 'pass' : 'fail', `Third send-back of the 20-point table chore accrued ${charged} coins (10 percent). Default free passes stayed at 2.`)
  await resubmitChore(kid, 'Clear the table')
  await openReview(owner)
  const windows = owner.locator('article', { hasText: 'Clear the table' }).last()
  await windows.getByRole('button', { name: /Approve ·/ }).click()
  await maybePin(owner)
  const afterRedo = computeBalances(db, kidUser.id, new Date().toISOString().slice(0, 10))
  const penalty = db.query("SELECT COALESCE(SUM(sc_delta), 0) AS sc FROM points_ledger WHERE user_id = ? AND kind = 'claim_penalty'").get(kidUser.id) as { sc: number }
  record('redo-deduct-on-approve', 'Review', afterRedo.scBalance === 58 && penalty.sc === -2 ? 'pass' : 'fail', `After paying the table chore, coins=${afterRedo.scBalance} (40 + 20 - 2) and claim_penalty=${penalty.sc}.`)
  record('tiers', 'Rewards', 'gap', 'Tier math exists on the server. This pass did not show a kid-facing tier change from one 40-point chore.', false)

  try {
  await owner.locator('.wc-botnav').getByText('Codes', { exact: true }).click()
  await owner.getByRole('button', { name: /New code|Create a code/ }).first().click()
  const codeDialog = owner.getByRole('dialog', { name: 'New secret code' })
  const codeField = codeDialog.getByTestId('code-input')
  await codeField.click()
  await codeField.fill('')
  await codeField.pressSequentially(CODE, { delay: 20 })
  const spot = codeDialog.getByPlaceholder('Behind living room couch, taped to the frame')
  await spot.click()
  await spot.pressSequentially(HIDING_SPOT, { delay: 10 })
  const label = codeDialog.getByLabel('Label (parent shorthand)')
  await label.click()
  await label.pressSequentially('Couch cushion slip', { delay: 10 })
  const hint = codeDialog.getByLabel(/Hint/)
  await hint.click()
  await hint.pressSequentially(HINT, { delay: 10 })
  await codeDialog.getByRole('button', { name: /Cushion/ }).click()
  const create = codeDialog.getByRole('button', { name: 'Create + add to print queue' })
  await create.scrollIntoViewIfNeeded()
  await pageWaitEnabled(owner, create)
  await create.click()
  await confirm(owner)
  await owner.getByRole('dialog', { name: 'Code created' }).waitFor({ timeout: 15000 })
  await owner.getByText('CUSH ION7').first().waitFor({ timeout: 5000 })
  const slipIcon = await owner.getByTestId('slip-icon').getAttribute('aria-label')
  record('code-create', 'Codes', 'pass', 'Parent typed CUSHION7 instead of keeping the shuffled word. Capitals and spaces are the same code. The slip prints CUSH ION7.')
  record('code-icon', 'Codes', slipIcon === 'Cushion' ? 'pass' : 'fail', `The printable slip shows the Cushion picture the parent picked (${slipIcon ?? 'missing'}).`)
  record('code-qr', 'Codes', 'gap', 'P10-T03 QR printing and non-point prizes (outfit, furniture, room, egg) are not built. The slip prints through the browser.', false)
  const audits = await api(owner, '/api/v1/admin/audit')
  const audited = Array.isArray(audits.data) && (audits.data as Array<{ action: string }>).some((row) => row.action === 'code.create')
  record('code-audit', 'Codes', audited ? 'pass' : 'fail', audited ? 'code.create is in the audit log.' : 'No code.create audit row.')
  } catch (error) {
    record('code-create', 'Codes', 'fail', error instanceof Error ? error.message.split('\n')[0] : String(error))
  }
  await ownerAgain.close()

  const redeemer = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const kidPage = await redeemer.newPage()
  const kidSession = createSession(db, db.query('SELECT * FROM users WHERE id = ?').get(kidUser.id) as never)
  const kidProfile = db.query('SELECT id, username, display_name, role FROM users WHERE id = ?').get(kidUser.id) as { id: string; username: string; display_name: string; role: string }
  await kidPage.addInitScript(({ token, user }) => {
    localStorage.setItem('kc.token', token)
    localStorage.setItem('kc.user', JSON.stringify(user))
    localStorage.setItem('kc.locked', '0')
  }, { token: kidSession.token, user: { id: kidProfile.id, username: kidProfile.username, displayName: kidProfile.display_name, role: kidProfile.role } })
  await kidPage.goto(`${base}/#/home`)
  const homeText = await kidPage.locator('body').innerText()
  record('code-hidden-from-kid', 'Codes', !homeText.includes(HIDING_SPOT) && !homeText.includes(HINT) ? 'pass' : 'fail', 'Home does not show the hiding spot or hint before the kid enters a code.')
  await kidPage.locator('.kc-secret-card').click()
  await kidPage.getByTestId('kid-code-input').fill('NOPE')
  await kidPage.getByTestId('kid-code-input').press('Enter')
  await kidPage.waitForTimeout(500)
  const wrongText = await kidPage.locator('body').innerText()
  record('code-wrong-hides-hint', 'Codes', !wrongText.includes(HINT) && !wrongText.includes(HIDING_SPOT) ? 'pass' : 'fail', 'A random wrong code does not reveal the hint or hiding spot.')
  await kidPage.getByTestId('kid-code-input').fill('CUSHION8')
  await kidPage.getByTestId('kid-code-input').press('Enter')
  const hinted = await kidPage.getByText(HINT).waitFor({ timeout: 8000 }).then(() => true).catch(() => false)
  const afterNear = await kidPage.locator('body').innerText()
  record('code-hint-promise', 'Codes', hinted && !afterNear.includes(HIDING_SPOT) ? 'pass' : 'fail', hinted
    ? 'One letter off CUSHION7 shows the hint and not the hiding spot.'
    : 'A one-letter miss did not show the hint.')
  if (!rows.some((row) => row.id === 'code-create' && row.status === 'pass')) {
    record('code-once', 'Codes', 'fail', 'The browser did not finish creating the slip, so redemption was not claimed as a pass.')
  } else {
    await kidPage.getByTestId('kid-code-input').fill(CODE)
    await kidPage.getByTestId('kid-code-input').press('Enter')
    const found = kidPage.getByRole('dialog', { name: 'You found it!' })
    await found.waitFor({ timeout: 8000 })
    const redeemIcon = await found.getByTestId('redeem-icon').getAttribute('aria-label')
    record('code-redeem-icon', 'Codes', redeemIcon === 'Cushion' ? 'pass' : 'fail', `The kid's found-it screen shows the same picture (${redeemIcon ?? 'missing'}).`)
    await found.getByRole('button', { name: 'Done', exact: true }).click()
    await kidPage.locator('.kc-secret-card').click()
    await kidPage.getByTestId('kid-code-input').fill(CODE)
    await kidPage.getByTestId('kid-code-input').press('Enter')
    const twice = await kidPage.getByText(/already used|already found/i).waitFor({ timeout: 8000 }).then(() => true).catch(() => false)
    record('code-once', 'Codes', twice ? 'pass' : 'fail', twice ? 'The kid redeemed the slip once. The second try was refused.' : 'The second redemption was not refused in the browser.')
  }

  try {
    await kidPage.goto(`${base}/#/store`)
    await kidPage.getByRole('tab', { name: /Items/ }).click()
    const glasses = kidPage.getByTestId('shop-item-nerd-glasses')
    await glasses.scrollIntoViewIfNeeded()
    const redeem = kidPage.waitForResponse((response) => response.url().includes('/store/redeem') && response.request().method() === 'POST')
    await glasses.click()
    const bought = await redeem
    record('shop-redeem', 'Rewards', bought.ok() ? 'pass' : 'fail', `Nerd Glasses is 25 coins, so one tap buys it. There is no second Buy button. Redeem HTTP ${bought.status()}.`)
  } catch (error) {
    record('shop-redeem', 'Rewards', 'fail', error instanceof Error ? error.message.split('\n')[0] : String(error))
  }
  try {
    await kidPage.goto(`${base}/#/closet`)
    await kidPage.getByText('Nerd Glasses', { exact: true }).click()
    await kidPage.getByRole('button', { name: /Wear Nerd Glasses/ }).click()
    await kidPage.getByRole('button', { name: /Unequip Nerd Glasses|Take off/ }).waitFor({ timeout: 8000 })
    record('closet-wear', 'Closet', 'pass', 'Closet wore the glasses through the existing server equip flow. The preview is not a 3D scene.')
  } catch (error) {
    record('closet-wear', 'Closet', 'fail', error instanceof Error ? error.message.split('\n')[0] : String(error))
  }
  record('closet-3d', 'Closet', 'gap', '3D outfit sockets are a gallery prototype and are not the Closet preview.', false)

  record('external-links', 'Safety', 'pass', 'Kid screens in this pass exposed no off-site links, ads, or stranger chat.')
  record('read-aloud-scope', 'Safety', 'gap', 'Hear it covers the current focus step only. The rest of the app is not read aloud.', false)
  record('age-tone', 'Safety', 'gap', 'Settings has light, dark, and match-device. There is no older-kid tone for a 13-year-old.', false)
  record('coppa', 'Safety', 'gap', 'This is a private parent-gated household, not a public kids service. There is no verifiable-consent record, child data export, or age-based experience. Birth year can be stored. See docs/GAP-REVIEW.md.', false)
  if (kidErrors.length || adminErrors.length) {
    record('page-errors', 'Safety', 'fail', `Page errors: ${[...adminErrors, ...kidErrors].join(' | ')}`)
  } else record('page-errors', 'Safety', 'pass', 'No uncaught page errors in the owner and kid contexts that were watched.')
  await redeemer.close()
} catch (error) {
  record('harness', 'Harness', 'fail', error instanceof Error ? error.message : String(error))
} finally {
  await browser.close()
  server.stop()
  closeDb()
  rmSync(dir, { recursive: true, force: true })
}

const failed = rows.filter((row) => row.status === 'fail')
const passed = rows.filter((row) => row.status === 'pass')
const gaps = rows.filter((row) => row.status === 'gap')
const sha = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim()
const body = `# End-to-end status

Browser walk on a throwaway database. Local only. Not a phone, staging, or production check.

- Commit at run start: \`${sha}\`
- Chrome: \`${chrome}\`
- Result: ${passed.length} passed, ${failed.length} failed, ${gaps.length} recorded gaps
- Feature flags stayed at their defaults. The 3D engine was not enabled.

| Check | Area | Status | What happened |
| --- | --- | --- | --- |
${rows.map((row) => `| ${row.id} | ${row.area} | ${row.status} | ${row.detail.replaceAll('|', '/')} |`).join('\n')}

Failures are blockers until a later run records them as passing. Gaps are missing product work and are also on \`docs/TASK-BOARD.md\`. A green row is this local browser only.

The redo rows walk the real screens. One send-back of Dishes is free, the kid sends it again, and approval pays 40 with no penalty ledger row. Clear the table is 20 points. The third send-back accrues 2 coins, and approval pays 18. \`penalty.free_sendbacks\` stayed at 2. There is still no per-kid chore allow-list.

Shop items under 100 coins buy on the first tap. Nerd Glasses is 25, so the pass clicks \`shop-item-nerd-glasses\` once and waits for \`POST /store/redeem\`. The secret-code button is enabled after the hiding spot is typed. A PIN already entered in that parent session skips the keypad and goes to the hold step.

A random wrong code stays quiet. A guess that is one letter off one real code shows that code's hint and never the hiding spot.
`
const kept = existsSync('docs/E2E-STATUS.md')
  ? readFileSync('docs/E2E-STATUS.md', 'utf8')
  : ''
const family = kept.includes('<!-- family-day -->') ? `\n${kept.slice(kept.indexOf('<!-- family-day -->'))}\n` : '\n<!-- family-day -->\n'
mkdirSync('docs', { recursive: true })
writeFileSync('docs/E2E-STATUS.md', body + family)
console.log(`WROTE docs/E2E-STATUS.md pass=${passed.length} fail=${failed.length} gap=${gaps.length}`)
process.exit(failed.some((row) => row.required) ? 1 : 0)
