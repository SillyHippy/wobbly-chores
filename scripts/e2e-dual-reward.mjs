#!/usr/bin/env node
/**
 * Browser E2E for the dual-reward build (P1-P5) at a 390px phone viewport (Playwright + Chromium).
 *
 *   MODE=isolated BASE=http://127.0.0.1:<port> SETUP_FILE=<bootstrap file> SHOTS=<dir> node scripts/e2e-dual-reward.mjs
 *
 * Runs against a THROWAWAY household (own DB, own port; see run-dualreward-isolated.sh). QA PINs belong to
 * throwaway QA accounts only. Invite/recovery codes are masked in screenshots and never printed.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_CORE || '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');

const BASE = (process.env.BASE || '').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || '/tmp/e2e-dualreward-shots';
const CHROME = process.env.CHROME || '/root/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell';
const OWNER_PIN = '864209';
const CO_PIN = '519382';
const KID_PIN = '270318';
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
const MASK = (page) => [page.locator('[data-testid=invite-code]'), page.locator('[data-testid=shown-secret]'), page.locator('.au__codes'), page.locator('#au-setup'), page.locator('#au-code')];
async function shot(page, name) {
  const path = join(SHOTS, `${name}.png`);
  await page.screenshot({ path, fullPage: false, mask: MASK(page), maskColor: '#222' });
  console.log(`shot ${path}`);
}
async function noOverflow(page, label) {
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  check(m.sw <= m.iw + 1, `${label}: no horizontal overflow at 390px`, `scrollWidth=${m.sw} innerWidth=${m.iw}`);
}
const phone = (browser) => browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

async function stepUpUi(page, pin) {
  const pinInput = page.locator('input[aria-label="Admin PIN"]');
  const hold = page.getByText(/^Hold to (confirm|request approval)$/).first();
  try {
    await pinInput.or(hold).first().waitFor({ timeout: 15000 });
  } catch {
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

const api = (page, path, method = 'GET', body, headers = {}) =>
  page.evaluate(
    async ({ path, method, body, headers }) => {
      const t = localStorage.getItem('kc.token') || localStorage.getItem('wc_token');
      const h = { authorization: `Bearer ${t}`, 'content-type': 'application/json', ...headers };
      if (method !== 'GET') h['idempotency-key'] = `qa-${crypto.randomUUID()}`;
      const r = await fetch(path, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
      const text = await r.text();
      let j = null;
      try { j = JSON.parse(text); } catch { /* not json */ }
      return { status: r.status, data: j?.data ?? null, code: j?.error?.code ?? null };
    },
    { path, method, body, headers }
  );
async function su(page, pin, action, entityId) {
  const r = await api(page, '/api/v1/admin/step-up', 'POST', { pin, action, ...(entityId ? { entityId } : {}) });
  if (r.status !== 200) throw new Error(`step-up ${action} -> ${r.status} ${r.code}`);
  return r.data.stepUpToken;
}
const apiSu = async (page, pin, action, entityId, path, method, body) => api(page, path, method, body, { 'x-step-up': await su(page, pin, action, entityId) });

async function goAdminTab(page, label) {
  await page.locator('.wc-botnav').getByText(label, { exact: true }).first().click();
  await page.waitForTimeout(1200);
}
async function seg(page, name) {
  await page.getByRole('tab', { name: new RegExp(name) }).first().click();
  await page.waitForTimeout(700);
}
async function goKidTab(page, label) {
  await page.locator('.kc-appnav').getByText(label, { exact: true }).first().click();
  await page.waitForTimeout(1200);
}

async function acceptInvite(page, code, name, avatar, pin) {
  await page.goto(`${BASE}/#/join?code=${encodeURIComponent(code)}`);
  await page.locator('#au-name').waitFor({ timeout: 15000 });
  await page.locator('#au-name').fill(name);
  await page.getByRole('radio', { name: avatar }).click();
  await page.locator('#au-pin').fill(pin);
  await page.locator('#au-pin2').fill(pin);
  await page.getByRole('button', { name: "Let's go" }).click();
}
async function adoptPet(page, label) {
  await page.getByRole('button', { name: 'Skip' }).click({ timeout: 10000 });
  await page.locator('.kc-start').first().click();
  await page.waitForTimeout(500);
  const nameInput = page.locator('.kc-sheet input[type=text], [role=dialog] input[type=text], [role=dialog] input:not([type])').first();
  if (await nameInput.count()) await nameInput.fill('Bolt');
  await page.getByRole('button', { name: /^Adopt / }).click();
  await page.getByText('Welcome home!').waitFor({ timeout: 10000 });
  check(true, `${label}: L1 adopt success panel "Welcome home!" is visible`);
}

const recent = [];
const watch = (page, who) => page.on('response', async (r) => { if (r.url().includes('/api/') && r.request().method() !== 'GET') { let extra = ''; if (r.status() >= 400 && r.status() !== 403) { try { const j = JSON.parse(await r.text()); extra = ` ${j?.error?.code} ${j?.error?.message} req=${r.request().postData()}`; } catch {} } recent.push(`${who} ${r.request().method()} ${new URL(r.url()).pathname} -> ${r.status()}${extra}`); } });

async function main(browser) {
  // ---- owner claims the throwaway household (D4 on the claim panel)
  const ownerCtx = await phone(browser);
  const owner = await ownerCtx.newPage();
  watch(owner, 'owner');
  await owner.goto(`${BASE}/`);
  await owner.getByTestId('door-owner').click({ timeout: 15000 });
  await owner.locator('#au-setup').fill(readCode(process.env.SETUP_FILE));
  await owner.locator('#au-oname').fill('QA-Owner');
  await owner.locator('#au-pin').fill(OWNER_PIN);
  await owner.locator('#au-pin2').fill(OWNER_PIN);
  await owner.getByRole('button', { name: 'Claim my household' }).click();
  await owner.getByText('Save your recovery codes').waitFor({ timeout: 10000 });
  await step('D4 owner claim shows login name', async () => {
    const t = await owner.getByTestId('login-name').innerText();
    check(/^Your login name is \S+/.test(t), 'D4: owner claim panel shows "Your login name is ..."', t.replace(/is (\S+)/, 'is <name>'));
    await shot(owner, '01-d4-owner-claim-login-name');
  });
  await owner.getByRole('button', { name: 'I saved them' }).click();
  await owner.locator('.wc-admin').first().waitFor({ timeout: 15000 });

  const invite = async (role, suggestedName) => {
    const r = await apiSu(owner, OWNER_PIN, 'people.invite', undefined, '/api/v1/admin/invites', 'POST', { role, suggestedName });
    if (r.status !== 201 && r.status !== 200) throw new Error(`invite ${role} -> ${r.status} ${r.code}`);
    return r.data.code;
  };
  const codeBoth = await invite('member', 'QA-Both');
  const codeInt = await invite('member', 'QA-Inapp');
  const codeCo = await invite('coadmin', 'QA-Helper');

  // ---- kid (both): invite welcome panel (D4) + adopt panel (L1)
  const bothCtx = await phone(browser);
  const both = await bothCtx.newPage();
  await acceptInvite(both, codeBoth, 'QA-Both', 'Dino', KID_PIN);
  await step('D4 invite welcome shows login name', async () => {
    await both.getByTestId('login-name').waitFor({ timeout: 10000 });
    const t = await both.getByTestId('login-name').innerText();
    check(/^Your login name is \S+/.test(t), 'D4: invite completion shows "Your login name is ..."');
    await shot(both, '02-d4-invite-welcome-login-name');
    await noOverflow(both, 'invite welcome');
    await both.getByRole('button', { name: 'Got it' }).click();
  });
  await step('L1 adopt panel (kid both)', async () => {
    await adoptPet(both, 'kid both');
    await shot(both, '03-l1-adopt-welcome-home');
    await both.getByRole('button', { name: /Let's go see/ }).click();
    await both.waitForTimeout(800);
    check((await both.getByText('Welcome home!').count()) === 0, 'L1: "Let\'s go see" closes the panel');
  });
  await both.locator('.kc-appnav').waitFor({ timeout: 15000 });

  const intCtx = await phone(browser);
  const inapp = await intCtx.newPage();
  await acceptInvite(inapp, codeInt, 'QA-Inapp', 'Robot', KID_PIN);
  await inapp.getByRole('button', { name: 'Got it' }).click({ timeout: 10000 });
  await step('adopt (kid in-app)', async () => {
    await adoptPet(inapp, 'kid in-app');
    await inapp.getByRole('button', { name: /Let's go see/ }).click();
  });
  await inapp.locator('.kc-appnav').waitFor({ timeout: 15000 });

  const users = (await api(owner, '/api/v1/admin/users')).data || [];
  const idOf = (n) => users.find((u) => u.displayName === n)?.id;
  const bothId = idOf('QA-Both');
  const intId = idOf('QA-Inapp');
  check(!!bothId && !!intId, 'QA kids are in the household roster');

  // Silver + coins so the real-life shelf is open for the "both" kid (owner-only grant, step-up).
  for (const id of [bothId, intId]) {
    const g = await apiSu(owner, OWNER_PIN, 'grant.create', id, '/api/v1/admin/grants', 'POST', { userId: id, cp: 150, sc: 3000, note: 'QA seed (throwaway household)' });
    check(g.status === 201, `owner grant to ${id === bothId ? 'QA-Both' : 'QA-Inapp'} (audited)`, `status=${g.status}`);
  }

  // ---- P1: owner sets QA-Inapp to In-app only from the People tab (UI + step-up)
  await step('P1 People mode control', async () => {
    await goAdminTab(owner, 'People');
    const group = owner.getByRole('radiogroup', { name: "QA-Inapp's rewards" });
    await group.scrollIntoViewIfNeeded();
    await group.getByRole('radio', { name: /In-app only/ }).click();
    await stepUpUi(owner, OWNER_PIN);
    await owner.waitForTimeout(1200);
    const r = await api(owner, `/api/v1/admin/users/${intId}/rewards`);
    check(r.data?.rewardMode === 'internal', 'P1: People tab switches QA-Inapp to In-app only (server confirms)', `mode=${r.data?.rewardMode}`);
    await group.scrollIntoViewIfNeeded();
    await shot(owner, '04-p1-people-reward-mode');
    await noOverflow(owner, 'People tab');
    check((await owner.getByTestId(`cash-cap-${bothId}`).count()) === 1, 'P2: per-child money cap control shown for the both-mode kid');
    check((await owner.getByTestId(`cash-cap-${intId}`).count()) === 0, 'P2: no money cap control for the in-app-only kid');
  });

  // ---- P1: in-app kid sees zero real-life / cash, server refuses cash
  await step('P1 in-app kid store', async () => {
    await inapp.reload();
    await inapp.locator('.kc-appnav').waitFor({ timeout: 15000 });
    await goKidTab(inapp, 'Store');
    await inapp.waitForTimeout(1200);
    const text = await inapp.locator('body').innerText();
    check(!/Real-Life/.test(text), 'P1: in-app kid has no Real-Life tab');
    check(!/\$\s?\d/.test(text), 'P1: in-app kid sees no dollar amounts');
    await shot(inapp, '05-p1-inapp-kid-store');
    await noOverflow(inapp, 'in-app store');
    const shelf = await api(inapp, '/api/v1/store/prizes');
    const ext = (shelf.data?.prizes ?? shelf.data ?? []).filter?.((p) => p.kind === 'cash' || p.cashValueCents != null || (p.section && p.section !== 'digital')) ?? [];
    check(ext.length === 0, 'P1: /store/prizes returns zero external/cash prizes for the in-app kid', `external=${ext.length}`);
    const red = await api(inapp, '/api/v1/store/redeem', 'POST', { prizeId: 'pr_cash_1' });
    check(red.status === 403, 'P1: server refuses a cash redeem from the in-app kid', `status=${red.status} code=${red.code}`);
  });

  let cashRid = null;
  await step('P1 both kid store + P2 redeem', async () => {
    await both.reload();
    await both.locator('.kc-appnav').waitFor({ timeout: 15000 });
    await goKidTab(both, 'Store');
    const text = await both.locator('body').innerText();
    check(/Real-Life/.test(text), 'P1: both-mode kid sees the Real-Life tab');
    await shot(both, '06-p1-both-kid-store');
    const red = await api(both, '/api/v1/store/redeem', 'POST', { prizeId: 'pr_cash_1' });
    check(red.status === 201, 'P2: both-mode kid can request $1 cash', `status=${red.status} code=${red.code}`);
    cashRid = red.data?.redemption?.id ?? null;
  });

  // ---- P2: owner sees promised / fulfilled this month
  await step('P2 cash month card', async () => {
    await goAdminTab(owner, 'Prizes');
    const card = owner.getByTestId('cash-month');
    await card.waitFor({ timeout: 10000 });
    const promised = await owner.getByTestId('cash-promised').innerText();
    check(promised.includes('1.00'), 'P2: admin card shows $1.00 promised this month', promised);
    await card.scrollIntoViewIfNeeded();
    await shot(owner, '07-p2-cash-this-month');
    await noOverflow(owner, 'Prizes / fulfilment');
  });

  // ---- P3: owner prize delete controls
  await step('P3 owner prize delete', async () => {
    await seg(owner, 'Prize shelf');
    const del = owner.getByRole('button', { name: /^Delete / });
    check((await del.count()) > 0, 'P3: owner sees a Delete control on prize cards', `count=${await del.count()}`);
    await shot(owner, '08-p3-prize-shelf-owner-delete');
    await owner.getByRole('button', { name: 'Edit' }).first().click();
    await owner.getByTestId('prize-delete').waitFor({ timeout: 8000 });
    check(true, 'P3: prize editor has a "Delete prize" control');
    await shot(owner, '09-p3-prize-editor-delete');
    await owner.getByRole('button', { name: 'Cancel' }).first().click();
  });

  // ---- P3: co-admin is a standard admin
  const coCtx = await phone(browser);
  const co = await coCtx.newPage();
  await acceptInvite(co, codeCo, 'QA-Helper', 'Robot', CO_PIN);
  await co.getByRole('button', { name: 'Got it' }).click({ timeout: 10000 });
  await co.locator('.wc-admin').first().waitFor({ timeout: 15000 });
  await step('P3 co-admin UI', async () => {
    await goAdminTab(co, 'Prizes');
    const tabs = await co.getByRole('tab').allInnerTexts();
    check(!tabs.some((t) => /Grant/.test(t)), 'P3: co-admin has no Grant tab', tabs.join(' | '));
    await seg(co, 'Prize shelf');
    check((await co.getByTestId('prizes-owner-only').count()) === 1, 'P3: co-admin sees "owner-only" note instead of prize CRUD');
    check((await co.getByRole('button', { name: /^Delete / }).count()) === 0, 'P3: co-admin has no prize Delete controls');
    await shot(co, '10-p3-coadmin-prize-shelf');
    await goAdminTab(co, 'Settings');
    await seg(co, 'Economy');
    check((await co.getByTestId('owner-only-economy').count()) === 1, 'P3: co-admin economy settings are owner-only');
    await shot(co, '11-p3-coadmin-economy-owner-only');
    await noOverflow(co, 'co-admin settings');
  });
  await step('P3 co-admin API', async () => {
    const cfg = await apiSu(co, CO_PIN, 'config.update', undefined, '/api/v1/admin/config', 'PUT', { values: { 'economy.points_per_dollar': 1 } });
    check(cfg.status === 403 && cfg.code === 'OWNER_ONLY', 'P3: co-admin economy config write refused (OWNER_ONLY)', `status=${cfg.status}`);
    const gr = await apiSu(co, CO_PIN, 'grant.create', bothId, '/api/v1/admin/grants', 'POST', { userId: bothId, sc: 5 });
    check(gr.status === 403, 'P3: co-admin grant refused', `status=${gr.status}`);
    if (cashRid) {
      const bare = await api(co, `/api/v1/admin/redemptions/${cashRid}/fulfill`, 'POST', {});
      check(bare.status === 403 && bare.code === 'STEP_UP_REQUIRED', 'P3: fulfilment without step-up refused', `status=${bare.status}`);
      const ok = await apiSu(co, CO_PIN, 'prize.fulfil', cashRid, `/api/v1/admin/redemptions/${cashRid}/fulfill`, 'POST', { note: 'QA hand-over' });
      check(ok.status === 200, 'P3: co-admin fulfils with step-up', `status=${ok.status}`);
      const cash = await api(owner, '/api/v1/admin/cash');
      check(cash.data?.fulfilledCents === 100, 'P2: fulfilled total moves to $1.00 after hand-over', `fulfilled=${cash.data?.fulfilledCents}`);
    }
  });

  // ---- P4 + P5/L2: deep clean is opt-in; one payer per chore
  await step('P4/L2 deep clean + taken-by', async () => {
    const mk = await apiSu(owner, OWNER_PIN, 'chore.create', undefined, '/api/v1/chores', 'POST', {
      title: 'QA Deep Bathroom', roomTag: 'qa_bath', pointsBase: 10, deepCleanEnabled: true, deepCleanBonus: 15, deepCleanTasks: ['Scrub the grout'], checklist: ['Wipe the sink']
    });
    check(mk.status === 201, 'P4: owner creates a deep-clean chore', `status=${mk.status}`);
    const choreId = mk.data?.id;
    await both.reload();
    await both.locator('.kc-appnav').waitFor({ timeout: 15000 });
    await goKidTab(both, 'Jobs');
    await both.getByText('QA Deep Bathroom').first().click();
    await both.getByTestId('deep-clean-toggle').waitFor({ timeout: 8000 });
    const role = await both.getByTestId('deep-clean-toggle').getAttribute('role');
    check(role === 'switch', 'L2: deep-clean toggle has role=switch (distinct from checklist rows)', `role=${role}`);
    await both.getByTestId('deep-clean-toggle').scrollIntoViewIfNeeded();
    await shot(both, '12-l2-deep-clean-switch');
    const items = (await api(both, '/api/v1/chores')).data.find((c) => c.id === choreId).checklist;
    const sub = await api(both, '/api/v1/claims', 'POST', { choreId, deepClean: true, checklist: items.map((i) => ({ itemId: i.id, acknowledged: true })) });
    check(sub.status === 201 && sub.data.claim.pointsTotal === 25, 'P4: kid claims deep clean (25 pts held)', `status=${sub.status}`);
    const taken = await api(inapp, '/api/v1/claims', 'POST', { choreId, checklist: items.map((i) => ({ itemId: i.id, acknowledged: true })) });
    check(taken.status === 409 && taken.code === 'CHORE_TAKEN', 'P4/H4: sibling cannot claim the same chore', `status=${taken.status} code=${taken.code}`);
    await inapp.reload();
    await inapp.locator('.kc-appnav').waitFor({ timeout: 15000 });
    await goKidTab(inapp, 'Jobs');
    const pill = inapp.getByText('QA-Both has this one').first();
    await pill.scrollIntoViewIfNeeded();
    check((await pill.count()) === 1, 'P4/H4: sibling board shows "QA-Both has this one"');
    await shot(inapp, '13-p4-taken-by');

    await goAdminTab(owner, 'Review');
    await owner.getByText('I checked the deep clean (+15)').first().waitFor({ timeout: 10000 });
    const btn = owner.getByRole('button', { name: /Approve · \+10/ }).first();
    check((await btn.count()) === 1, 'P4/H3: queue shows "Approve · +10" until the parent ticks the deep clean');
    await shot(owner, '14-p4-review-deep-clean-tick');
    await btn.click();
    await stepUpUi(owner, OWNER_PIN);
    await owner.waitForTimeout(1500);
    const claim = await api(owner, `/api/v1/claims/${sub.data.claim.id}`);
    const pts = claim.data?.claim?.pointsTotal ?? claim.data?.pointsTotal;
    const st = claim.data?.claim?.status ?? claim.data?.status;
    check(pts === 10 && st === 'approved', 'P4/H3: approving without the tick paid base points only (10)', `status=${st} pointsTotal=${pts} posts=${recent.slice(-4).join(' ; ')}`);
  });

  const fails = results.filter((r) => r.status === 'FAIL').length;
  writeFileSync(join(SHOTS, 'results.json'), JSON.stringify({ base: 'isolated', at: new Date().toISOString(), pass: results.length - fails, fail: fails, results }, null, 2));
  console.log(`SUMMARY pass=${results.length - fails} fail=${fails}`);
  return fails;
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
let fails = 1;
try {
  fails = await main(browser);
} catch (e) {
  log('FAIL', 'run aborted', String(e?.message || e).split('\n')[0].slice(0, 300));
  const f = results.filter((r) => r.status === 'FAIL').length;
  writeFileSync(join(SHOTS, 'results.json'), JSON.stringify({ base: 'isolated', at: new Date().toISOString(), pass: results.length - f, fail: f, results }, null, 2));
  console.log(`SUMMARY pass=${results.length - f} fail=${f}`);
} finally {
  await browser.close();
}
process.exit(fails ? 1 : 0);
