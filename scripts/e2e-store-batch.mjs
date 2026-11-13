#!/usr/bin/env node
/**
 * Browser E2E for the store batch (economy step-up, kid shelf, reminders, marketplace) at a 390px phone viewport (Playwright + Chromium).
 *
 *   MODE=isolated BASE=http://127.0.0.1:<port> SETUP_FILE=<bootstrap file> KID_INVITE_FILE=<f> SHOTS=<dir> node scripts/e2e-store-batch.mjs
 *   MODE=live     BASE=https://chores.daemoncloud.party ADMIN_INVITE_FILE=<f> KID_INVITE_FILE=<f> SHOTS=<dir> node scripts/e2e-store-batch.mjs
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

import { execSync } from 'node:child_process';
const finish = async () => {
  const fails = results.filter((r) => r.status === 'FAIL');
  console.log(`SUMMARY pass=${results.length - fails.length} fail=${fails.length}`);
  writeFileSync(join(SHOTS, 'results.json'), JSON.stringify(results, null, 2));
  return fails.length;
};

async function main(browser) {
  const adminCtx = await phone(browser);
  const admin = await adminCtx.newPage();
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
  await acceptInvite(kid, readCode(process.env.KID_INVITE_FILE), KID_NAME, 'Dino', KID_PIN);
  await handleStarter(kid);
  // the starter picker is a full sheet (the bottom nav is hidden under it by design): adopt one
  await kid.getByRole('button', { name: /Capybara/ }).first().click();
  await kid.getByRole('button', { name: /Adopt Capybara/ }).click();
  await kid.waitForTimeout(1500);
  await kid.locator('.kc-appnav').waitFor({ timeout: 15000 });
  log('PASS', `${MODE}: QA kid signed in`, KID_NAME);
  const kidId = ((await apiCall(kid, '/api/v1/me')).data?.user ?? {}).id;
  const adminId = ((await apiCall(admin, '/api/v1/me')).data?.user ?? {}).id;

  // ---- 4. admin phone nav: six tabs, 44px, no overflow
  await admin.goto(`${BASE}/#/admin`);
  await admin.locator('.wc-botnav').waitFor();
  const nav = await admin.evaluate(() => {
    const items = [...document.querySelectorAll('.wc-botnav__item')];
    const bar = document.querySelector('.wc-botnav').getBoundingClientRect();
    return { n: items.length, rows: new Set(items.map((i) => Math.round(i.getBoundingClientRect().top))).size, minH: Math.min(...items.map((i) => i.getBoundingClientRect().height)), minW: Math.min(...items.map((i) => i.getBoundingClientRect().width)), allInside: items.every((i) => i.getBoundingClientRect().right <= innerWidth + 1), barBottom: Math.round(bar.bottom), vh: innerHeight };
  });
  check(nav.n === 6 && nav.rows === 1, 'admin nav: six tabs on ONE row', JSON.stringify(nav));
  check(nav.minH >= 44 && nav.minW >= 44, 'admin nav: every tab is at least 44x44', `minH=${nav.minH} minW=${nav.minW}`);
  check(nav.allInside, 'admin nav: all six tabs inside the 390px viewport');
  await noOverflow(admin, 'admin dashboard');
  await caption(admin, 'ADMIN phone nav at 390px: 6 tabs, one row');
  await shot(admin, 'a01-admin-nav-six-tabs');

  // ---- 5. prize shelf buttons are 44px
  await goTab(admin, 'Prizes');
  await seg(admin, 'Prize shelf');
  await admin.waitForTimeout(800);
  const btns = await admin.evaluate(() => {
    const labels = ['Edit', 'Pause', 'Remove'];
    return [...document.querySelectorAll('button')].filter((b) => labels.includes(b.textContent.trim())).map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent.trim(), h: Math.round(r.height), w: Math.round(r.width) }; });
  });
  check(btns.length >= 3 && btns.every((b) => b.h >= 44 && b.w >= 44), 'prize shelf Edit/Pause/Remove are >=44px', JSON.stringify(btns.slice(0, 3)));
  await caption(admin, 'Prize shelf Edit / Pause / Remove at 44px');
  await shot(admin, 'a02-prize-buttons-44');

  // ---- 6. kid Real-Life shelf: one of each prize, rate line from config
  const openReal = async () => {
    await kid.goto(`${BASE}/#/store`);
    await kid.reload();
    await kid.locator('.kc-appnav').waitFor({ timeout: 15000 });
    await kid.getByRole('tab', { name: /Real-Life/ }).click();
    await kid.locator('.kc-prize').first().waitFor({ timeout: 10000 });
    await kid.waitForTimeout(500);
  };
  const shelf = async () => kid.evaluate(() => [...document.querySelectorAll('.kc-prize')].map((c) => ({ name: c.querySelector('.kc-prize__name')?.textContent?.trim(), price: c.getAttribute('aria-label') })));
  await openReal();
  const rate1 = (await kid.getByTestId('cash-rate').innerText()).trim();
  const shelf1 = await shelf();
  const names1 = shelf1.map((s) => s.name);
  check(/^100 pts = \$1/.test(rate1), 'kid rate line shows the configured 100 pts = $1', rate1);
  check(new Set(names1).size === names1.length && names1.length >= 5, 'kid Real-Life shelf shows exactly one of each prize', JSON.stringify(names1));
  const apiReal = ((await apiCall(kid, '/api/v1/store/prizes?section=real_life')).data ?? []).length + ((await apiCall(kid, '/api/v1/store/prizes?section=cash')).data ?? []).length;
  check(apiReal === shelf1.length, 'kid shelf count equals the API row count (no client merge)', `api=${apiReal} ui=${shelf1.length}`);
  await caption(kid, 'KID Real-Life shelf, rate 100 pts = $1 (from config)');
  await shot(kid, 'k01-real-shelf-rate100');

  // ---- 7. Economy save from the phone UI (the bug: config.change vs config.update)
  await goTab(admin, 'Settings');
  await admin.getByRole('tab', { name: /Economy/ }).first().click();
  await admin.waitForTimeout(500);
  for (let i = 0; i < 5; i++) await admin.getByRole('button', { name: 'Decrease' }).first().click();
  await admin.waitForTimeout(300);
  await admin.getByRole('button', { name: /Save settings/ }).click();
  await stepUp(admin, ADMIN_PIN);
  await admin.getByText('Settings saved').first().waitFor({ timeout: 10000 });
  log('PASS', 'Economy save from the phone UI succeeded (no 403 STEP_UP_DENIED)');
  await caption(admin, 'ADMIN Economy: 100 -> 50 pts per dollar saved from the 390px UI');
  await shot(admin, 'a03-economy-saved');
  const cfg = (await apiCall(admin, '/api/v1/admin/config')).data ?? [];
  check(cfg.find((c) => c.key === 'economy.points_per_dollar')?.value === '50', 'config value is 50 after the UI save');

  // ---- 8. kid copy follows the config; cash prizes recompute
  await openReal();
  const rate2 = (await kid.getByTestId('cash-rate').innerText()).trim();
  const shelf2 = await shelf();
  check(/^50 pts = \$1/.test(rate2), 'kid rate line follows config (50 pts = $1)', rate2);
  const five = shelf2.find((s) => /\$5/.test(s.name ?? ''));
  check(Boolean(five) && /250/.test(five.price ?? ''), 'existing $5 cash prize recomputed to 250 pts at the new rate', JSON.stringify(five));
  check(new Set(shelf2.map((s) => s.name)).size === shelf2.length, 'still exactly one of each prize after the rate change');
  await caption(kid, 'KID Real-Life shelf after rate change: 50 pts = $1, $5 = 250');
  await shot(kid, 'k02-real-shelf-rate50');

  // ---- 9. marketplace: full closet catalogue, buy, owned, refuse duplicate, audited
  execSync(`bun scripts/qa-fund.ts ${JSON.stringify(KID_NAME)} 500`, { cwd: process.env.TREE || '/home/workspace/Projects/kids-chore-chart', env: { ...process.env }, stdio: 'pipe' });
  await kid.goto(`${BASE}/#/store`);
  await kid.reload();
  await kid.locator('.kc-appnav').waitFor({ timeout: 15000 });
  await kid.getByRole('tab', { name: /Items/ }).first().click();
  await kid.locator('.kc-prize').first().waitFor({ timeout: 10000 });
  await kid.waitForTimeout(500);
  const digital = await apiCall(kid, '/api/v1/store/prizes?section=digital');
  const cosmetics = (digital.data ?? []).filter((p) => p.kind === 'cosmetic');
  check(cosmetics.length === 36, 'closet catalogue offers 35 sellable outfits + the Giant Wobbly pack (+ 4 perks)', `cosmetics=${cosmetics.length} digital=${(digital.data ?? []).length}`);
  check((await kid.locator('.kc-prize').count()) === (digital.data ?? []).length, 'closet UI renders every digital shelf row exactly once');
  await caption(kid, 'KID Closet shop: full catalogue');
  await shot(kid, 'k03-closet-catalogue');
  const before = (await balances(kid)).scBalance;
  await kid.getByRole('button', { name: /^Miner Hat . Copper, 40 coins/ }).click();
  await kid.getByText(/is yours/).first().waitFor({ timeout: 10000 });
  const after = (await balances(kid)).scBalance;
  check(before - after === 40, 'one-tap purchase charged exactly 40', `before=${before} after=${after}`);
  await kid.waitForTimeout(800);
  const ownedBadge = await kid.locator('.kc-prize', { hasText: 'Miner Hat' }).filter({ hasText: /Owned/ }).count();
  check(ownedBadge >= 1, 'bought item now shows Owned and is not offered again');
  await caption(kid, 'KID bought Miner Hat - Copper (40): card shows Owned');
  await shot(kid, 'k04-closet-owned');
  const dup = await apiCall(kid, '/api/v1/store/redeem', 'POST', { prizeId: 'miner-hat-copper' });
  const afterDup = (await balances(kid)).scBalance;
  check(dup.status === 409 && afterDup === after, 'duplicate redeem refused (409) with no second charge', `status=${dup.status} bal=${afterDup}`);
  const audit = await apiCall(admin, '/api/v1/admin/audit?limit=50');
  check(JSON.stringify(audit.data).includes('store.redeem'), 'the purchase is in the admin audit log (store.redeem)');

  // ---- 10. reminders: parent-set + own, Home card, done ticks, persistence
  const own = await apiCall(kid, '/api/v1/reminders', 'POST', { title: 'Pack gym bag', timeOfDay: '07:30' });
  const forKid = await apiCall(admin, '/api/v1/admin/reminders', 'POST', { userId: kidId, title: 'Feed the dog', timeOfDay: '17:00' });
  check(own.status === 201 && forKid.status === 201, 'reminders created (own + parent-for-kid)', `${own.status}/${forKid.status}`);
  await kid.goto(`${BASE}/#/home`);
  await kid.reload();
  await kid.locator('.kc-appnav').waitFor({ timeout: 15000 });
  await kid.getByTestId('home-reminders').waitFor({ timeout: 10000 });
  const rows = await kid.getByTestId('home-reminder-row').count();
  check(rows === 2, 'Home shows both reminders on the card', `rows=${rows}`);
  await kid.getByTestId('home-reminders').scrollIntoViewIfNeeded();
  await caption(kid, 'KID Home: Reminders card (before ticks)');
  await shot(kid, 'k05-home-reminders');
  const doneBtnH = await kid.getByTestId('home-reminder-done').first().evaluate((b) => Math.round(b.getBoundingClientRect().height));
  check(doneBtnH >= 44, 'Done button is >=44px tall', String(doneBtnH));
  await kid.getByTestId('home-reminder-done').first().click();
  await kid.waitForTimeout(700);
  await kid.reload();
  await kid.getByTestId('home-reminders').waitFor({ timeout: 10000 });
  const ticked = await kid.locator('[data-testid=home-reminder-done][aria-pressed=true]').count();
  check(ticked === 1, 'one done tick persists after reload', `ticked=${ticked}`);
  await kid.getByTestId('home-reminder-done').nth(0).evaluate(() => {});
  const pending = kid.locator('[data-testid=home-reminder-done][aria-pressed=false]').first();
  await pending.click();
  await kid.waitForTimeout(700);
  const allDone = await kid.getByTestId('home-reminders-alldone').count();
  check(allDone === 1, 'Home reaches the all-done state', await kid.getByTestId('home-reminders').locator('xpath=ancestor::*[contains(@class,"kc-rem-card")]').innerText().then((t) => t.replace(/\s+/g, ' ').slice(0, 120)).catch(() => ''));
  await kid.getByTestId('home-reminders').scrollIntoViewIfNeeded();
  await caption(kid, 'KID Home: all reminders done today');
  await shot(kid, 'k06-home-reminders-done');
  await kid.goto(`${BASE}/#/reminders`);
  await kid.getByTestId('reminder-row').first().waitFor({ timeout: 10000 });
  await noOverflow(kid, 'reminders tab');
  await shot(kid, 'k07-reminders-tab');
  const kidNav = await kid.evaluate(() => { const l = [...document.querySelectorAll('.kc-appnav__label')].map((e) => ({ t: e.textContent.trim(), clipped: e.scrollWidth > e.clientWidth + 1 })); return l; });
  check(kidNav.every((l) => !l.clipped), 'kid bottom nav labels are not ellipsized', JSON.stringify(kidNav.filter((l) => l.clipped)));
  await adminCtx.close();
  await kidCtx.close();
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
try {
  await main(browser);
} catch (e) {
  log('FAIL', 'unhandled', String(e?.stack || e).split('\n').slice(0, 4).join(' | ').slice(0, 400));
}
await browser.close();
const failCount = await finish();
process.exit(failCount ? 1 : 0);
