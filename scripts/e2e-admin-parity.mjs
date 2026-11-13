#!/usr/bin/env node
/**
 * Browser E2E for admin parity at a 390px phone viewport (Playwright + Chromium).
 *
 *   MODE=isolated BASE=http://127.0.0.1:<port> SETUP_FILE=<bootstrap file> KID_INVITE_FILE=<f> SHOTS=<dir> node scripts/e2e-admin-parity.mjs
 *   MODE=live     BASE=https://chores.daemoncloud.party ADMIN_INVITE_FILE=<f> KID_INVITE_FILE=<f> SHOTS=<dir> node scripts/e2e-admin-parity.mjs
 *
 * isolated: the admin is the QA owner (claims a throwaway household). live: the admin is a QA co-admin created by a
 * one-use ops invite (the real owner account is never touched). Secrets are read from 0600 files and never printed.
 * Fake AI key / fake provider only; QA PINs belong to throwaway QA accounts.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_CORE || '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');

const MODE = process.env.MODE || 'isolated';
const BASE = (process.env.BASE || '').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || '/tmp/e2e-parity-shots';
const CHROME = process.env.CHROME || '/root/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell';
const FAKE_PORT = Number(process.env.FAKE_PORT || 0);
const ADMIN_PIN = process.env.ADMIN_PIN || '864209';
const KID_PIN = process.env.KID_PIN || '270318';
const ADMIN_NAME = process.env.ADMIN_NAME || (MODE === 'live' ? 'QA-Admin' : 'QA-Owner');
const KID_NAME = process.env.KID_NAME || 'QA-Kid';
const FAKE_KEY = 'sk-qa-fake-0000-NOTREAL';
mkdirSync(SHOTS, { recursive: true });

const results = [];
const log = (status, name, detail = '') => {
  results.push({ status, name, detail });
  console.log(`${status} ${name}${detail ? ` :: ${detail}` : ''}`);
};
const check = (cond, name, detail) => log(cond ? 'PASS' : 'FAIL', name, detail);
const readCode = (file) => readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).find((l) => /^[A-Z0-9]{5}(-[A-Z0-9]{5})+$/.test(l));
const step = async (name, fn) => {
  try {
    await fn();
  } catch (e) {
    log('FAIL', name, String(e?.message || e).split('\n')[0].slice(0, 220));
  }
};

const MASK = (page) => [page.locator('[data-testid=invite-code]'), page.locator('.au__codes'), page.locator('#au-setup'), page.locator('#au-code'), page.locator('#au-rc')];
async function shot(page, name) {
  const path = join(SHOTS, `${name}.png`);
  await page.screenshot({ path, fullPage: false, mask: MASK(page), maskColor: '#222' });
  console.log(`shot ${path}`);
  return path;
}
async function caption(page, text) {
  await page.evaluate((t) => {
    document.getElementById('qa-caption')?.remove();
    const d = document.createElement('div');
    d.id = 'qa-caption';
    d.setAttribute('style', 'position:fixed;left:8px;right:8px;top:6px;z-index:99999;background:#111;color:#7CFC9A;font:12px/1.35 monospace;padding:6px 8px;border-radius:8px;opacity:.93;pointer-events:none');
    d.textContent = t;
    document.body.appendChild(d);
  }, text);
}
async function noOverflow(page, label) {
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  check(m.sw <= m.iw + 1, `${label}: no horizontal overflow at 390px`, `scrollWidth=${m.sw} innerWidth=${m.iw}`);
}
const phone = (browser) => browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

async function stepUp(page, pin) {
  // The sheet can take several seconds on the live host; wait for either the PIN step or the hold step.
  const pinInput = page.locator('input[aria-label="Admin PIN"]');
  const hold = page.getByText(/^Hold to (confirm|request approval)$/).first();
  try {
    await pinInput.or(hold).first().waitFor({ timeout: 15000 });
  } catch {
    // fast actions mint the token silently while the step-up window is open
    await page.waitForTimeout(800);
    return;
  }
  if (await pinInput.count()) {
    await pinInput.fill(pin);
    await page.getByRole('button', { name: 'Continue' }).click();
  }
  await hold.waitFor({ timeout: 10000 });
  const box = await hold.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1900);
  await page.mouse.up();
  await page.waitForTimeout(900);
}

async function acceptInvite(page, code, name, avatar, pin) {
  await page.goto(`${BASE}/#/join?code=${encodeURIComponent(code)}`);
  await page.locator('#au-name').waitFor({ timeout: 15000 });
  await page.locator('#au-name').fill(name);
  await page.getByRole('radio', { name: avatar }).click();
  await page.locator('#au-pin').fill(pin);
  await page.locator('#au-pin2').fill(pin);
  await page.getByRole('button', { name: "Let's go" }).click(); await page.getByRole('button', { name: 'Got it' }).click({ timeout: 8000 }).catch(() => {}); // D4 welcome panel (login name)
}
async function handleStarter(page) {
  try {
    const skip = page.getByRole('button', { name: 'Skip' });
    await skip.waitFor({ timeout: 6000 });
    await skip.click();
  } catch {
    /* no starter picker */
  }
}

const apiCall = (page, path, method = 'GET', body) =>
  page.evaluate(
    async ({ path, method, body }) => {
      const t = localStorage.getItem('kc.token') || localStorage.getItem('wc_token');
      const headers = { authorization: `Bearer ${t}`, 'content-type': 'application/json' };
      if (method !== 'GET') headers['idempotency-key'] = `qa-${crypto.randomUUID()}`;
      const r = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
      const text = await r.text();
      let j = null;
      try { j = JSON.parse(text); } catch { /* not json */ }
      return { status: r.status, data: j?.data ?? null, code: j?.error?.code ?? null, text };
    },
    { path, method, body }
  );
const balances = async (page) => (await apiCall(page, '/api/v1/me')).data?.balances ?? {};

async function goTab(page, label) {
  const nav = page.locator('.wc-botnav').getByText(label, { exact: true }).first();
  await nav.click();
  await page.waitForTimeout(1200);
}
async function seg(page, name) {
  await page.getByRole('tab', { name: new RegExp(name) }).first().click();
  await page.waitForTimeout(700);
}
async function tabHealth(page, label) {
  const txt = await page.locator('main, .wc-admin').first().innerText();
  const loadErrors = await page.locator('[data-testid=load-error]').count();
  check(!/not part of the API/i.test(txt) && loadErrors === 0, `${label}: no load errors and no "not part of the API"`, `loadErrors=${loadErrors}`);
}
async function selectByText(page, selectLocator, needle) {
  const label = await selectLocator.evaluate((el, n) => [...el.options].map((o) => o.text).find((t) => t.includes(n)) || null, needle);
  if (!label) throw new Error(`no option containing ${needle}`);
  await selectLocator.selectOption({ label });
}

const notInApi = [];
let dbgPage = null;
const recent = [];
const watch = (page, who) =>
  page.on('response', async (r) => {
    const u = r.url();
    if (!u.includes('/api/')) return;
    if (r.request().method() !== 'GET') recent.push(`${who} ${r.request().method()} ${new URL(u).pathname} -> ${r.status()}`);
    if (r.status() === 404) {
      const t = await r.text().catch(() => '');
      if (/not part of the API/i.test(t)) notInApi.push(`${who} ${r.request().method()} ${new URL(u).pathname}`);
    }
  });

async function main(browser) {
  let fake = null;
  if (MODE === 'isolated' && FAKE_PORT) {
    fake = createServer((req, res) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ data: [{ id: 'qa-model-small' }, { id: 'qa-model-large' }] }));
    }).listen(FAKE_PORT, '127.0.0.1');
  }

  // ---- sign in the QA admin and the QA kid
  const adminCtx = await phone(browser);
  const admin = await adminCtx.newPage();
  dbgPage = admin;
  watch(admin, 'admin');
  if (MODE === 'isolated') {
    const setupCode = readCode(process.env.SETUP_FILE);
    await admin.goto(`${BASE}/`);
    await admin.getByText("I'm the household owner").waitFor({ timeout: 15000 });
    await admin.getByTestId('door-owner').click();
    await admin.locator('#au-setup').fill(setupCode);
    await admin.locator('#au-oname').fill(ADMIN_NAME);
    await admin.locator('#au-pin').fill(ADMIN_PIN);
    await admin.locator('#au-pin2').fill(ADMIN_PIN);
    await admin.getByRole('button', { name: 'Claim my household' }).click();
    await admin.getByText('Save your recovery codes').waitFor({ timeout: 10000 });
    await admin.getByRole('button', { name: 'I saved them' }).click();
  } else {
    await acceptInvite(admin, readCode(process.env.ADMIN_INVITE_FILE), ADMIN_NAME, 'Robot', ADMIN_PIN);
  }
  await admin.locator('.wc-admin').first().waitFor({ timeout: 15000 });
  log('PASS', `${MODE}: QA admin signed in`, ADMIN_NAME);

  const kidCtx = await phone(browser);
  const kid = await kidCtx.newPage();
  watch(kid, 'kid');
  await acceptInvite(kid, readCode(process.env.KID_INVITE_FILE), KID_NAME, 'Dino', KID_PIN);
  await handleStarter(kid);
  await kid.locator('.kc-appnav').waitFor({ timeout: 15000 });
  log('PASS', `${MODE}: QA kid signed in`, KID_NAME);
  const me = (await apiCall(admin, '/api/v1/me')).data;
  const adminId = me?.user?.id ?? me?.id;
  const kidId = ((await apiCall(kid, '/api/v1/me')).data?.user ?? (await apiCall(kid, '/api/v1/me')).data)?.id;
  check(Boolean(adminId && kidId), 'resolved QA user ids');

  // ---- 1. every admin tab loads clean
  await admin.goto(`${BASE}/#/admin`);
  await admin.locator('.wc-admin').first().waitFor();
  await noOverflow(admin, 'admin dashboard');
  for (const label of ['Review', 'Chores', 'Codes', 'Prizes', 'People', 'Settings']) {
    await step(`tab ${label}`, async () => {
      await goTab(admin, label);
      await tabHealth(admin, `tab ${label}`);
    });
  }

  // ---- 2. kid balance BEFORE
  const kidBefore = await balances(kid);
  await kid.goto(`${BASE}/#/home`);
  await kid.reload();
  await kid.locator('.kc-appnav').waitFor({ timeout: 15000 });
  await caption(kid, `QA-Kid BEFORE grant: SC ${kidBefore.scBalance ?? '?'} | CP ${kidBefore.cpEarned ?? '?'} | tickets ${kidBefore.drawTickets ?? '?'}`);
  await shot(kid, 'k01-kid-balance-before');

  // ---- 3. grants: self-grant + grant to the child (reload so the roster includes the kid who joined after the admin)
  await admin.goto(`${BASE}/#/admin`);
  await admin.reload();
  await admin.locator('.wc-admin').first().waitFor();
  await goTab(admin, 'Prizes');
  await seg(admin, 'Grant');
  const adminBefore = await balances(admin);
  await admin.locator('.wc-stepper__value').nth(0).fill('50');
  await admin.locator('.wc-stepper__value').nth(1).fill('30');
  await admin.locator('.wc-stepper__value').nth(2).fill('1');
  await admin.getByPlaceholder('QA grant').fill('QA-self-grant');
  await noOverflow(admin, 'grant panel');
  await admin.getByRole('button', { name: /Grant to myself/ }).click();
  await stepUp(admin, ADMIN_PIN);
  await admin.getByRole('status').filter({ hasText: /Granted to you/ }).first().waitFor({ timeout: 10000 });
  const adminAfter = await balances(admin);
  check(adminAfter.scBalance === (adminBefore.scBalance ?? 0) + 30 && adminAfter.cpEarned === (adminBefore.cpEarned ?? 0) + 50 && adminAfter.drawTickets === (adminBefore.drawTickets ?? 0) + 1,
    'self-grant lands in the QA admin own balance (+30 SC, +50 CP, +1 ticket)', JSON.stringify({ before: [adminBefore.scBalance, adminBefore.cpEarned, adminBefore.drawTickets], after: [adminAfter.scBalance, adminAfter.cpEarned, adminAfter.drawTickets] }));
  await admin.locator('.wc-grantresult').scrollIntoViewIfNeeded();
  await caption(admin, `Self-grant by ${ADMIN_NAME}: SC ${adminBefore.scBalance ?? 0} -> ${adminAfter.scBalance}, CP ${adminBefore.cpEarned ?? 0} -> ${adminAfter.cpEarned}`);
  await shot(admin, 'p03-self-grant-confirmation');
  const audit = await apiCall(admin, '/api/v1/admin/audit?limit=20');
  check(JSON.stringify(audit.data).includes('grant.create'), 'self-grant wrote an audit row (grant.create)');

  await admin.locator('.wc-grantpanel select').nth(0).evaluate(() => {});
  await selectByText(admin, admin.locator('.wc-grantpanel select').nth(0), KID_NAME);
  await admin.locator('.wc-stepper__value').nth(0).fill('20');
  await admin.locator('.wc-stepper__value').nth(1).fill('300');
  await admin.locator('.wc-stepper__value').nth(2).fill('1');
  await admin.getByPlaceholder('QA grant').fill('QA-kid-grant');
  await admin.getByRole('button', { name: new RegExp(`Grant to ${KID_NAME}`) }).click();
  await stepUp(admin, ADMIN_PIN);
  await admin.getByRole('status').filter({ hasText: new RegExp(`Granted to ${KID_NAME}`) }).first().waitFor({ timeout: 10000 });
  const kidAfter = await balances(kid);
  check(kidAfter.scBalance === (kidBefore.scBalance ?? 0) + 300 && kidAfter.cpEarned === (kidBefore.cpEarned ?? 0) + 20 && kidAfter.drawTickets === (kidBefore.drawTickets ?? 0) + 1,
    'grant to the child lands in the child balance (+300 SC, +20 CP, +1 ticket)', JSON.stringify({ before: [kidBefore.scBalance, kidBefore.cpEarned], after: [kidAfter.scBalance, kidAfter.cpEarned] }));
  await kid.reload();
  await kid.locator('.kc-appnav').waitFor({ timeout: 15000 });
  await caption(kid, `QA-Kid AFTER grant: SC ${kidAfter.scBalance} (was ${kidBefore.scBalance ?? 0}) | CP ${kidAfter.cpEarned} (was ${kidBefore.cpEarned ?? 0}) | tickets ${kidAfter.drawTickets}`);
  await shot(kid, 'k02-kid-balance-after');
  const kidDash = await apiCall(kid, '/api/v1/me/points');
  check(JSON.stringify(kidDash.data).includes('QA-kid-grant'), 'kid ledger (what the kid dashboard reads) shows the grant');

  // ---- 4. prize shelf CRUD through the UI, then a real redemption through decide + fulfill
  await seg(admin, 'Prize shelf');
  await admin.getByRole('button', { name: 'New prize' }).click();
  await admin.getByPlaceholder('YouTube Premium').fill('QA-Prize');
  await admin.locator('.wc-stepper__value').first().fill('50');
  await admin.getByRole('button', { name: 'Save prize' }).click();
  await stepUp(admin, ADMIN_PIN);
  await admin.getByText('Prize added').first().waitFor({ timeout: 10000 });
  const shelf = (await apiCall(admin, '/api/v1/admin/prizes')).data ?? [];
  const prize = shelf.find((p) => p.name === 'QA-Prize');
  check(Boolean(prize) && prize.priceSc === 50, 'prize created through the UI shows on /admin/prizes', prize?.id);
  await shot(admin, 'p04-prize-shelf-created');

  const r1 = await apiCall(kid, '/api/v1/store/redeem', 'POST', { prizeId: prize.id });
  check(r1.status === 201, 'kid requested the prize (SC deducted at request time)', String(r1.status));
  const kidMid = await balances(kid);
  await admin.reload();
  await goTab(admin, 'Prizes');
  await admin.getByText('QA-Prize').first().waitFor({ timeout: 10000 });
  await tabHealth(admin, 'Prizes tab with a real redemption');
  await noOverflow(admin, 'prizes fulfilment');
  await shot(admin, 'p02-prizes-real-redemption-request');

  // decline path first (needs a reason; refunds in full), then the kid asks again and it goes approve -> fulfill
  await admin.getByRole('button', { name: 'Decline' }).first().click();
  await admin.getByPlaceholder('Out of stock').fill('QA decline reason');
  await admin.getByRole('button', { name: /^Decline · refund/ }).click();
  await admin.waitForTimeout(1500);
  await stepUp(admin, ADMIN_PIN);
  await admin.getByText('Declined and refunded').first().waitFor({ timeout: 10000 });
  const kidRefunded = await balances(kid);
  check(kidRefunded.scBalance === (kidMid.scBalance ?? 0) + 50, 'declined redemption refunded the kid in full (+50 SC)', `${kidMid.scBalance} -> ${kidRefunded.scBalance}`);
  const den = (await apiCall(admin, '/api/v1/admin/redemptions?status=denied')).data ?? [];
  check(den.some((r) => r.note === 'QA decline reason'), 'decline reason stored and shown');

  const r2 = await apiCall(kid, '/api/v1/store/redeem', 'POST', { prizeId: prize.id });
  check(r2.status === 201, 'kid asked again after the decline', String(r2.status));
  await admin.reload();
  await goTab(admin, 'Prizes');
  await admin.getByText('QA-Prize').first().waitFor({ timeout: 10000 });
  await admin.getByRole('button', { name: 'Mark fulfilled' }).first().click();
  await stepUp(admin, ADMIN_PIN);
  await admin.getByText('Prize marked fulfilled').first().waitFor({ timeout: 10000 });
  const full = (await apiCall(admin, '/api/v1/admin/redemptions?status=fulfilled')).data ?? [];
  check(full.some((r) => r.prizeName === 'QA-Prize' && r.userId === kidId), 'redemption went decide(approve) -> fulfill and is fulfilled on the server');
  await shot(admin, 'p05-prize-fulfilled');

  await seg(admin, 'Prize shelf');
  await admin.locator('.wc-prize', { hasText: 'QA-Prize' }).getByRole('button', { name: 'Remove' }).click();
  await stepUp(admin, ADMIN_PIN);
  await admin.getByText(/Prize (retired|removed)/).first().waitFor({ timeout: 10000 });
  const shelf2 = (await apiCall(admin, '/api/v1/admin/prizes')).data ?? [];
  check(shelf2.find((p) => p.id === prize.id)?.active === false, 'prize with history was retired (not hard-deleted)');

  // ---- 5. Settings: approvals strip + AI config saving
  await goTab(admin, 'Settings');
  await tabHealth(admin, 'Settings (security / approvals strip)');
  await shot(admin, 's01-settings-security-clean');
  const origAi = (await apiCall(admin, '/api/v1/admin/ai/config')).data;
  await seg(admin, 'AI chat');
  await admin.getByLabel('Base URL').fill(MODE === 'isolated' ? `http://127.0.0.1:${FAKE_PORT}/v1` : 'https://llm.example.com/v1');
  await admin.getByLabel('API key').fill(FAKE_KEY);
  if (MODE === 'isolated') {
    await admin.getByRole('button', { name: 'Fetch models' }).click();
    await admin.getByText(/2 models found/).first().waitFor({ timeout: 10000 });
    await admin.locator('.wc-modelrow select').selectOption('qa-model-large');
    await admin.getByRole('switch', { name: /Enable pet chat/ }).click().catch(async () => admin.getByLabel('Enable pet chat').click());
  }
  const optSwitch = admin.getByRole('switch', { name: new RegExp(`${KID_NAME} chat opt-in`) });
  if (await optSwitch.count()) await optSwitch.click();
  await admin.getByRole('button', { name: 'Save AI settings' }).click();
  await stepUp(admin, ADMIN_PIN);
  await admin.getByText('AI settings saved').first().waitFor({ timeout: 10000 });
  await tabHealth(admin, 'Settings AI section after save');
  await shot(admin, 's02-settings-ai-saved');
  const ai = await apiCall(admin, '/api/v1/admin/ai/config');
  check(ai.status === 200 && ai.data.baseUrl.startsWith(MODE === 'isolated' ? 'http://127.0.0.1' : 'https://llm.example.com') && ai.data.hasKey === true, 'AI config persisted (base URL + key stored)');
  check(!ai.text.includes(FAKE_KEY) && ai.data.keyRef.startsWith('stored:'), 'AI key is never echoed back (masked key ref only)');
  check(MODE !== 'isolated' || (ai.data.enabled === true && ai.data.model === 'qa-model-large'), 'AI enabled with the fetched model (isolated)');
  const users = (await apiCall(admin, '/api/v1/admin/users')).data ?? [];
  check(users.find((u) => u.id === kidId)?.chatOptIn === true, 'per-child opt-in saved for QA-Kid');
  await admin.reload();
  await goTab(admin, 'Settings');
  await seg(admin, 'AI chat');
  check((await admin.getByLabel('Base URL').inputValue()).length > 0, 'AI settings survive a reload');

  // approvals strip live data: a pending approval row renders and can be decided (isolated only: needs a second parent)
  const pending = await apiCall(admin, '/api/v1/admin/approvals?status=pending');
  check(pending.status === 200 && Array.isArray(pending.data), 'GET /admin/approvals answers with a list', `n=${pending.data?.length}`);

  // ---- 6. final sweep: all tabs again, and no "not part of the API" 404 anywhere in the session
  await admin.goto(`${BASE}/#/admin`);
  for (const label of ['Review', 'Chores', 'Codes', 'Prizes', 'People', 'Settings']) {
    await step(`final sweep ${label}`, async () => {
      await goTab(admin, label);
      await tabHealth(admin, `final sweep ${label}`);
    });
  }
  check(notInApi.length === 0, 'zero "not part of the API" responses seen by any QA browser session', notInApi.join(' | '));

  // ---- 7. revert live-only config (live AI settings are restored to what they were)
  if (MODE === 'live' && origAi) {
    await step('restore live AI config', async () => {
      const t = await admin.evaluate(async ({ pin }) => {
        const tk = localStorage.getItem('kc.token') || localStorage.getItem('wc_token');
        const r = await fetch('/api/v1/admin/step-up', { method: 'POST', headers: { authorization: `Bearer ${tk}`, 'content-type': 'application/json' }, body: JSON.stringify({ pin, action: 'ai.config', entityId: 'ai' }) });
        return (await r.json()).data?.stepUpToken;
      }, { pin: ADMIN_PIN });
      const res = await admin.evaluate(async ({ t, orig, kidId }) => {
        const tk = localStorage.getItem('kc.token') || localStorage.getItem('wc_token');
        const r = await fetch('/api/v1/admin/ai/config', { method: 'PUT', headers: { authorization: `Bearer ${tk}`, 'content-type': 'application/json', 'x-step-up': t }, body: JSON.stringify({ enabled: orig.enabled, baseUrl: orig.baseUrl, model: orig.model, clearKey: !orig.hasKey, maxReplyChars: orig.maxReplyChars, logRetentionDays: orig.logRetentionDays, perChildOptIn: { [kidId]: false } }) });
        return r.status;
      }, { t, orig: origAi, kidId });
      check(res === 200, 'live AI config restored to its original values', String(res));
    });
  }

  writeFileSync(join(SHOTS, `e2e-parity-${MODE}-results.json`), JSON.stringify({ mode: MODE, results, ids: { adminId, kidId } }, null, 2));
  fake?.close();
  await browser.close();
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
try {
  await main(browser);
} catch (err) {
  log('FAIL', 'run aborted', String(err?.message || err).split('\n')[0].slice(0, 240));
  if (dbgPage) {
    try {
      console.log('TOASTS:', (await dbgPage.locator('.wc-toasts').innerText()).replace(/\n/g, ' | ').slice(0, 400));
      console.log('RECENT:', recent.slice(-8).join(' ; '));
      console.log('BODY:', (await dbgPage.locator('body').innerText()).replace(/\n/g, ' | ').slice(0, 700));
      await dbgPage.screenshot({ path: join(SHOTS, 'zz-failure.png') });
    } catch { /* ignore */ }
  }
  writeFileSync(join(SHOTS, `e2e-parity-${MODE}-results.json`), JSON.stringify({ mode: MODE, results }, null, 2));
  try { await browser.close(); } catch { /* ignore */ }
  process.exitCode = 1;
}
const failed = results.filter((r) => r.status === 'FAIL').length;
console.log(`SUMMARY pass=${results.filter((r) => r.status === 'PASS').length} fail=${failed}`);
if (failed) process.exitCode = 1;
process.exit(process.exitCode ?? 0);
