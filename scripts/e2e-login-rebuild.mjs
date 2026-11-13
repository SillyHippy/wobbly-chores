#!/usr/bin/env node
/**
 * Browser E2E for the login rebuild at a 390px phone viewport (Playwright + Chromium).
 *
 *   MODE=isolated BASE=http://127.0.0.1:<port> SETUP_FILE=/tmp/x/HOUSEHOLD-BOOTSTRAP.txt SHOTS=dir node scripts/e2e-login-rebuild.mjs
 *   MODE=live     BASE=https://chores.daemoncloud.party COADMIN_INVITE_FILE=f1 KID_INVITE_FILE=f2 SHOTS=dir node scripts/e2e-login-rebuild.mjs
 *
 * Secrets (setup code, invite codes, recovery codes) are read from 0600 files, typed
 * into the page, masked in every screenshot, and NEVER printed or written to results.
 * PINs used here are throwaway QA PINs for throwaway QA accounts.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_CORE || '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');

const MODE = process.env.MODE || 'isolated';
const BASE = (process.env.BASE || '').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || '/tmp/e2e-shots';
const CHROME = process.env.CHROME || '/root/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell';
mkdirSync(SHOTS, { recursive: true });

const results = [];
const log = (status, name, detail = '') => {
  results.push({ status, name, detail });
  console.log(`${status} ${name}${detail ? ` :: ${detail}` : ''}`);
};
const check = (cond, name, detail) => log(cond ? 'PASS' : 'FAIL', name, detail);
const readCode = (file) => readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).find((l) => /^[A-Z0-9]{5}(-[A-Z0-9]{5})+$/.test(l));

const MASK = (page) => [
  page.locator('[data-testid=invite-code]'),
  page.locator('.au__codes'),
  page.locator('.wc-people__codes'),
  page.locator('#au-setup'),
  page.locator('#au-code'),
  page.locator('#au-rc')
];

async function shot(page, name) {
  const path = join(SHOTS, `${name}.png`);
  await page.screenshot({ path, fullPage: false, mask: MASK(page), maskColor: '#222' });
  console.log(`shot ${path}`);
  return path;
}

async function noOverflow(page, label) {
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  check(m.sw <= m.iw + 1, `${label}: no horizontal overflow at 390px`, `scrollWidth=${m.sw} innerWidth=${m.iw}`);
}

async function phone(browser) {
  return browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
}

async function stepUp(page, pin) {
  const input = page.locator('input[aria-label="Admin PIN"]');
  try {
    await input.waitFor({ timeout: 4000 });
    await input.fill(pin);
    await page.getByRole('button', { name: 'Continue' }).click();
  } catch {
    /* PIN cached for this session: the sheet opens on the hold step */
  }
  const hold = page.getByText(/^Hold to (confirm|request approval)$/).first();
  await hold.waitFor({ timeout: 8000 });
  const box = await hold.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1900);
  await page.mouse.up();
  await page.waitForTimeout(800);
}

async function acceptInvite(page, code, name, avatar, pin, shotName) {
  await page.goto(`${BASE}/#/join?code=${encodeURIComponent(code)}`);
  await page.locator('#au-name').waitFor({ timeout: 15000 });
  await page.locator('#au-name').fill(name);
  await page.getByRole('radio', { name: avatar }).click();
  await page.locator('#au-pin').fill(pin);
  await page.locator('#au-pin2').fill(pin);
  if (shotName) await shot(page, shotName);
  await page.getByRole('button', { name: "Let's go" }).click(); await page.getByRole('button', { name: 'Got it' }).click({ timeout: 8000 }).catch(() => {}); // D4 welcome panel (login name)
}

async function handleStarter(page) {
  try {
    const skip = page.getByRole('button', { name: 'Skip' });
    await skip.waitFor({ timeout: 6000 });
    await skip.click();
    await page.locator('.kc-start').first().click();
    await page.locator('.kc-name-input').waitFor({ timeout: 5000 });
    await page.locator('.kc-name-input').fill('Biscuit');
    const adopt = page.getByRole('button', { name: /^Adopt/ });
    await adopt.waitFor({ timeout: 5000 });
    await adopt.click();
    // App.handleAdopted closes the picker straight away; older builds show "Let's go see".
    await page.waitForFunction(() => !document.querySelector('.kc-name-input') || [...document.querySelectorAll('button')].some((b) => /^Let's go see/.test(b.textContent || '')), null, { timeout: 10000 });
    const go = page.getByRole('button', { name: /^Let's go see/ });
    if (await go.count()) await go.click();
    log('PASS', 'child adopted a starter pet through the UI');
  } catch (e) {
    log('INFO', 'starter picker not completed through the UI', String(e.message || e).slice(0, 120));
  }
}

async function claimChore(page) {
  await page.goto(`${BASE}/#/jobs`);
  const card = page.locator('[aria-label$="Tap to claim."]').first();
  await card.waitFor({ timeout: 15000 });
  const title = (await card.getAttribute('aria-label')).split('.')[0];
  await card.click();
  const boxes = page.locator('.kc-check-row[aria-checked="false"]');
  for (let i = 0; i < 20 && (await boxes.count()) > 0; i++) await boxes.first().click();
  const claim = page.getByRole('button', { name: /^Claim ·/ });
  await claim.click();
  await page.getByText(/Waiting for a grown-up|Sent to a grown-up|grown-up/i).first().waitFor({ timeout: 10000 });
  return title;
}

async function parentApprove(page, pin) {
  await page.goto(`${BASE}/#/admin`);
  await page.reload();
  await page.getByRole('button', { name: /Review/ }).first().click();
  const approve = page.getByRole('button', { name: /^Approve · \+/ }).first();
  await approve.waitFor({ timeout: 15000 });
  await approve.click();
  await stepUp(page, pin);
  await page.getByText(/Approved/).first().waitFor({ timeout: 10000 });
}

async function apiProbe(page, path, method = 'GET') {
  return page.evaluate(
    async ({ path, method }) => {
      const t = localStorage.getItem('kc.token');
      const r = await fetch(path, { method, headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: method === 'GET' ? undefined : '{}' });
      const j = await r.json().catch(() => null);
      return { status: r.status, code: j?.error?.code ?? null, hasData: j?.data != null };
    },
    { path, method }
  );
}

async function childBlocked(page, shotName) {
  await page.goto(`${BASE}/#/admin`);
  await page.waitForTimeout(1500);
  const adminMounted = await page.locator('.wc-admin:not(.wc-admin--blocked)').count();
  const hash = await page.evaluate(() => window.location.hash);
  const navHasGrownups = await page.locator('.kc-appnav').getByText('Grown-ups').count();
  check(adminMounted === 0, 'child opening #/admin never mounts the admin dashboard', `hash now ${hash}`);
  check(navHasGrownups === 0, 'child nav has no Grown-ups tab');
  const probes = [];
  for (const [p, m] of [['/api/v1/admin/people', 'GET'], ['/api/v1/claims/queue', 'GET'], ['/api/v1/admin/invites', 'POST'], ['/api/v1/admin/config', 'GET']]) {
    const r = await apiProbe(page, p, m);
    probes.push(`${m} ${p} -> ${r.status} ${r.code}`);
    check(r.status === 403 && r.code === 'INSUFFICIENT_ROLE' && !r.hasData, `child ${m} ${p} refused`, `${r.status} ${r.code}`);
  }
  await page.evaluate((lines) => {
    const d = document.createElement('div');
    d.setAttribute('style', 'position:fixed;left:8px;right:8px;top:8px;z-index:99999;background:#111;color:#7CFC9A;font:12px/1.4 monospace;padding:8px;border-radius:8px;opacity:.92');
    d.textContent = 'QA probe (child session, real responses): opened #/admin -> ' + window.location.hash + ' | ' + lines.join(' | ');
    document.body.appendChild(d);
  }, probes);
  await shot(page, shotName);
}

async function noRoutineLock(page, label) {
  await page.reload();
  await page.waitForTimeout(2000);
  const signedOut = await page.locator('.au').count();
  const pinpad = await page.locator('.kc-pinpad').count();
  check(signedOut === 0 && pinpad === 0, `${label}: reload opens the dashboard (no picker, no PIN pad)`);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    const real = Date.now;
    Date.now = () => real() + 10 * 60_000;
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(800);
  check((await page.locator('.kc-pinpad').count()) === 0, `${label}: 10 min in the background does not lock`);
}

async function isolated(browser) {
  const setupCode = readCode(process.env.SETUP_FILE);
  if (!setupCode) throw new Error('setup code file unreadable');
  const ownerPin = '864209';
  const kidPin = '270318';

  const ownerCtx = await phone(browser);
  const owner = await ownerCtx.newPage();
  await owner.goto(`${BASE}/`);
  await owner.getByText("I'm the household owner").waitFor({ timeout: 15000 });
  check((await owner.content()).match(/Tristan|Isabella|Jackson|Kimberly/) === null, 'signed-out screen shows no family names');
  await noOverflow(owner, 'signed-out home');
  await shot(owner, 'i01-signed-out-home');

  await owner.getByTestId('door-owner').click();
  await owner.locator('#au-setup').fill('WRONG-WRONG-WRONG-WRONG-WRONG');
  await owner.locator('#au-oname').fill('Mallory');
  await owner.locator('#au-pin').fill('531864');
  await owner.locator('#au-pin2').fill('531864');
  await owner.getByRole('button', { name: 'Claim my household' }).click();
  await owner.getByRole('alert').waitFor({ timeout: 8000 });
  check(/didn't work/.test(await owner.getByRole('alert').innerText()), 'wrong setup code is refused (generic message)');

  await owner.locator('#au-setup').fill(setupCode);
  await owner.locator('#au-oname').fill('Joe QA');
  await owner.locator('#au-pin').fill(ownerPin);
  await owner.locator('#au-pin2').fill(ownerPin);
  await noOverflow(owner, 'owner claim form');
  await shot(owner, 'i02-owner-claim-form');
  await owner.getByRole('button', { name: 'Claim my household' }).click();
  await owner.getByText('Save your recovery codes').waitFor({ timeout: 10000 });
  check((await owner.locator('.au__codes li').count()) === 8, 'owner sees 8 one-time recovery codes once');
  await shot(owner, 'i03-owner-recovery-codes-masked');
  await owner.getByRole('button', { name: 'I saved them' }).click();
  await owner.locator('.wc-admin').first().waitFor({ timeout: 10000 });
  check(true, 'owner lands on the grown-up dashboard after claiming');

  await owner.getByRole('button', { name: /People/ }).first().click();
  await owner.getByTestId('people-tab').waitFor({ timeout: 10000 });
  await noOverflow(owner, 'parent People tab');
  await shot(owner, 'i04-parent-people');
  await owner.getByRole('button', { name: 'Invite a kid' }).click();
  await stepUp(owner, ownerPin);
  await owner.getByTestId('invite-code').waitFor({ timeout: 10000 });
  const kidCode = (await owner.getByTestId('invite-code').innerText()).trim();
  check(/^[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(kidCode), 'parent got a one-use kid invite after step-up (code masked)');
  await shot(owner, 'i05-parent-invite-shown-masked');

  const kidCtx = await phone(browser);
  const kid = await kidCtx.newPage();
  await acceptInvite(kid, kidCode, 'Pip', 'Cat', kidPin, 'i06-child-invite-accept');
  await handleStarter(kid);
  await kid.locator('.kc-appnav').waitFor({ timeout: 15000 });
  await noOverflow(kid, 'child dashboard');
  await shot(kid, 'i07-child-dashboard');
  await noRoutineLock(kid, 'child');

  const title = await claimChore(kid);
  check(Boolean(title), 'child claimed a chore through the UI', title);
  await shot(kid, 'i08-child-chore-claimed');
  await parentApprove(owner, ownerPin);
  check(true, 'parent approved the claim with step-up through the UI');
  await shot(owner, 'i09-parent-approved');
  await childBlocked(kid, 'i10-child-admin-blocked');

  // second invite use refused
  const reuse = await kid.evaluate(async (code) => (await fetch('/api/v1/auth/invite/accept', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, displayName: 'Evil', pin: '415927' }) })).status, kidCode);
  check(reuse === 404, 'the used invite cannot be used again', String(reuse));

  // lost device
  await owner.goto(`${BASE}/#/admin`);
  await owner.getByRole('button', { name: /People/ }).first().click();
  await owner.locator('.wc-people__person', { hasText: 'Pip' }).getByRole('button', { name: 'Lost device' }).click();
  await stepUp(owner, ownerPin);
  await owner.getByTestId('invite-code').waitFor({ timeout: 10000 });
  const replaceCode = (await owner.getByTestId('invite-code').innerText()).trim();
  await shot(owner, 'i11-parent-lost-device-masked');
  await kid.goto(`${BASE}/#/home`);
  await kid.reload();
  await kid.getByText('I have an invite').waitFor({ timeout: 15000 });
  check(true, 'lost device falls back to the signed-out screen after revoke');
  await shot(kid, 'i12-child-after-revoke');
  const kid2Ctx = await phone(browser);
  const kid2 = await kid2Ctx.newPage();
  await acceptInvite(kid2, replaceCode, 'Pip', 'Fox', '381649');
  await kid2.locator('.kc-appnav').waitFor({ timeout: 15000 });
  check(true, 'replacement invite restores the same kid on a new device');
  await shot(kid2, 'i13-child-new-device');
  await browser.close();
}

async function live(browser) {
  const helperCode = readCode(process.env.COADMIN_INVITE_FILE);
  const kidCode = readCode(process.env.KID_INVITE_FILE);
  if (!helperCode || !kidCode) throw new Error('invite files unreadable');
  const helperPin = process.env.HELPER_PIN || '592653';
  const kidPin = process.env.KID_PIN || '270318';

  const anonCtx = await phone(browser);
  const anon = await anonCtx.newPage();
  await anon.goto(`${BASE}/`);
  await anon.getByText("I'm the household owner").waitFor({ timeout: 20000 });
  check((await anon.content()).match(/Tristan|Isabella|Jackson|Kimberly/) === null, 'live signed-out screen shows no family names');
  await noOverflow(anon, 'live signed-out home');
  await shot(anon, 'l01-live-signed-out');
  await anon.getByTestId('door-owner').click();
  await shot(anon, 'l02-live-owner-claim-screen');
  const roster = await anon.evaluate(async () => (await fetch('/api/v1/users/roster')).status);
  check(roster === 401, 'live public roster is gone', String(roster));

  const helperCtx = await phone(browser);
  const helper = await helperCtx.newPage();
  await acceptInvite(helper, helperCode, 'QA Helper', 'Robot', helperPin, 'l03-live-helper-invite-accept');
  await helper.locator('.wc-admin').first().waitFor({ timeout: 15000 });
  check(true, 'live co-admin QA account joined by invite and landed on the grown-up dashboard');
  await shot(helper, 'l04-live-helper-dashboard');

  const kidCtx = await phone(browser);
  const kid = await kidCtx.newPage();
  await acceptInvite(kid, kidCode, 'QA Kid', 'Dino', kidPin, 'l05-live-child-invite-accept');
  await handleStarter(kid);
  await kid.locator('.kc-appnav').waitFor({ timeout: 15000 });
  await noOverflow(kid, 'live child dashboard');
  await shot(kid, 'l06-live-child-dashboard');
  await noRoutineLock(kid, 'live child');

  const title = await claimChore(kid);
  check(Boolean(title), 'live child claimed a chore', title);
  await shot(kid, 'l07-live-child-chore-claimed');
  await parentApprove(helper, helperPin);
  check(true, 'live grown-up approved the claim with step-up');
  await shot(helper, 'l08-live-parent-approved');
  await childBlocked(kid, 'l09-live-child-admin-blocked');
  await browser.close();
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
try {
  if (MODE === 'live') await live(browser);
  else await isolated(browser);
} catch (err) {
  log('FAIL', 'run aborted', String(err?.message || err).split('\n')[0].slice(0, 200));
  try { await browser.close(); } catch { /* ignore */ }
}
const out = process.env.RESULTS || join(SHOTS, `e2e-${MODE}-results.json`);
writeFileSync(out, JSON.stringify({ mode: MODE, base: BASE, at: new Date().toISOString(), results }, null, 2));
const fails = results.filter((r) => r.status === 'FAIL').length;
console.log(`SUMMARY ${results.filter((r) => r.status === 'PASS').length} pass / ${fails} fail -> ${out}`);
process.exit(fails ? 1 : 0);
