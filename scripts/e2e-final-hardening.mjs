#!/usr/bin/env node
/**
 * Final hardening E2E at a 390px phone viewport (Playwright + Chromium):
 * pinch-zoom meta, security headers + zero CSP violations, PWA (manifest + SW), 16px inputs,
 * admin room picker from GET /api/v1/rooms (+ labeled transport fallback), prizes copy without an
 * invented earner rate, check-off celebration (online + queued offline, skippable), Home Daily draw
 * card (available -> reveal in Card Machine -> used), store "Shop" tab.
 *
 *   MODE=isolated BASE=http://127.0.0.1:<port> SETUP_FILE=<f> KID_INVITE_FILE=<f> SHOTS=<dir> node scripts/e2e-final-hardening.mjs
 *   MODE=live     BASE=https://chores.daemoncloud.party SHOTS=<dir> node scripts/e2e-final-hardening.mjs   (signed-out checks only)
 *
 * isolated uses a throwaway DB + own port (see scripts/run-final-isolated.sh). live is read-only: no account,
 * no claim, no purchase. Secrets are read from 0600 files and never printed.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_CORE || 'playwright');

const MODE = process.env.MODE || 'isolated';
const BASE = (process.env.BASE || '').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || '/tmp/e2e-final-shots';
const CHROME = process.env.CHROME || process.env.REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE || chromium.executablePath();
const ADMIN_PIN = process.env.ADMIN_PIN || '864209';
const KID_PIN = process.env.KID_PIN || '270318';
const ADMIN_NAME = 'QA-Owner';
const KID_NAME = 'QA-Kid';
mkdirSync(SHOTS, { recursive: true });

const EXPECTED_CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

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
    log('FAIL', name, String(e?.message || e).split('\n')[0].slice(0, 240));
  }
};

const MASK = (page) => [page.locator('[data-testid=invite-code]'), page.locator('.au__codes'), page.locator('#au-setup'), page.locator('#au-code'), page.locator('#au-rc')];
async function shot(page, name) {
  const path = join(SHOTS, `${name}.png`);
  await page.screenshot({ path, fullPage: false, mask: MASK(page), maskColor: '#222' });
  console.log(`shot ${path}`);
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

// ---- CSP violation capture (every page in every context)
const cspViolations = [];
async function phone(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      (window.__csp = window.__csp || []).push(`${e.violatedDirective} ${e.blockedURI}`);
      console.error(`CSP-VIOLATION ${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  ctx.on('page', (p) => watch(p));
  return ctx;
}
function watch(page) {
  page.on('console', (msg) => {
    const t = msg.text();
    if (/CSP-VIOLATION|Content Security Policy|Refused to (load|apply|execute|connect|frame)/i.test(t)) cspViolations.push(t.slice(0, 200));
  });
}

async function inputFonts(page) {
  return page.evaluate(() => {
    const els = [...document.querySelectorAll('input, select, textarea')].filter((el) => !['checkbox', 'radio', 'range', 'hidden', 'color', 'file'].includes(el.type));
    const sizes = els.map((el) => ({ id: el.id || el.getAttribute('aria-label') || el.className || el.tagName, px: parseFloat(getComputedStyle(el).fontSize) }));
    return { n: sizes.length, min: sizes.length ? Math.min(...sizes.map((s) => s.px)) : null, small: sizes.filter((s) => s.px < 16) };
  });
}
async function checkFonts(page, label) {
  const f = await inputFonts(page);
  check(f.n > 0 && f.small.length === 0, `${label}: every input/select/textarea computes >= 16px (no focus auto-zoom)`, `controls=${f.n} min=${f.min}px small=${JSON.stringify(f.small.slice(0, 4))}`);
}

async function headerChecks() {
  const html = await (await fetch(`${BASE}/`)).text();
  const asset = (html.match(/\/assets\/[^"']+\.js/) || [])[0];
  const css = (html.match(/\/assets\/[^"']+\.css/) || [])[0];
  const targets = [['SPA HTML /', '/'], ['static JS asset', asset], ['static CSS asset', css], ['manifest', '/manifest.webmanifest'], ['service worker', '/sw.js'], ['API /api/v1/health', '/api/v1/health'], ['API 401 /api/v1/me', '/api/v1/me']];
  for (const [label, path] of targets) {
    if (!path) {
      log('FAIL', `headers: ${label}`, 'path not found in index.html');
      continue;
    }
    const r = await fetch(`${BASE}${path}`, { method: 'GET' });
    const h = (k) => r.headers.get(k);
    const ok = h('content-security-policy') === EXPECTED_CSP && h('x-content-type-options') === 'nosniff' && h('x-frame-options') === 'DENY' && h('referrer-policy') === 'strict-origin-when-cross-origin';
    check(ok, `headers: ${label} carries CSP + nosniff + DENY + referrer-policy`, `status=${r.status}${ok ? '' : ` csp=${h('content-security-policy')} xcto=${h('x-content-type-options')} xfo=${h('x-frame-options')} rp=${h('referrer-policy')}`}`);
  }
  const fonts = (await (await fetch(`${BASE}${css}`)).text()).match(/\/assets\/[^)"']+\.woff2/g) || [];
  const f0 = fonts[0] ? await fetch(`${BASE}${fonts[0]}`) : null;
  check(fonts.length > 0 && f0?.status === 200 && /font\/woff2/.test(f0.headers.get('content-type') || ''), 'self-hosted fonts are served from /assets (font-src self)', `woff2 refs=${fonts.length} first=${f0?.status} ${f0?.headers.get('content-type')}`);
  const mf = await fetch(`${BASE}/manifest.webmanifest`);
  const mj = await mf.json().catch(() => null);
  check(mf.status === 200 && /manifest\+json/.test(mf.headers.get('content-type') || '') && mj?.display === 'standalone' && (mj?.icons || []).length >= 2, 'PWA manifest served (200, manifest+json, standalone, icons)');
}

async function signedOut(browser, prefix) {
  const ctx = await phone(browser);
  const page = await ctx.newPage();
  watch(page);
  await page.goto(`${BASE}/`);
  await page.getByText(/household owner|Join with an invite|Sign in/i).first().waitFor({ timeout: 20000 });
  const vp = await page.evaluate(() => document.querySelector('meta[name=viewport]')?.getAttribute('content'));
  check(vp === 'width=device-width, initial-scale=1.0, viewport-fit=cover', `${prefix}: viewport meta allows pinch-zoom`, vp);
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  check(m.sw <= m.iw + 1, `${prefix}: signed-out page fits 390px`, `scrollWidth=${m.sw}`);
  const fontOk = await page.evaluate(async () => {
    // force-load each self-hosted family (a CSP block would make load() resolve empty / reject)
    const load = async (f) => (await document.fonts.load(f).catch(() => [])).length > 0;
    return { nunito: await load('700 16px Nunito'), baloo: await load('700 16px "Baloo 2"'), fredoka: await load('600 16px Fredoka') };
  });
  check(fontOk.nunito && fontOk.baloo && fontOk.fredoka, `${prefix}: self-hosted fonts load under the CSP`, JSON.stringify(fontOk));
  const sw = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return 'unsupported';
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 8000))]);
    return reg ? reg.active?.scriptURL || 'registered' : 'none';
  });
  check(/\/sw\.js$/.test(String(sw)), `${prefix}: service worker registers and activates (PWA installable)`, String(sw));
  // owner door has text inputs; check they don't trigger focus zoom
  const door = page.getByTestId('door-owner');
  if (await door.count()) {
    await door.click();
    await page.locator('#au-pin').waitFor({ timeout: 5000 }).catch(() => {});
    await checkFonts(page, `${prefix}: owner sign-up form`);
    await page.goBack().catch(() => {});
    await page.goto(`${BASE}/`);
    await page.getByText(/household owner|Join with an invite|Sign in/i).first().waitFor({ timeout: 20000 });
  }
  const local = await page.evaluate(() => window.__csp || []);
  check(local.length === 0, `${prefix}: zero CSP violations on the signed-out page`, JSON.stringify(local));
  await caption(page, `${prefix.toUpperCase()} signed-out at 390px, zoom enabled, CSP self-only, 0 violations`);
  await shot(page, `${prefix}-signed-out-390`);
  await ctx.close();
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
      return { status: r.status, data: j?.data ?? null, code: j?.error?.code ?? null };
    },
    { path, method, body }
  );

async function acceptInvite(page, code, name, avatar, pin) {
  await page.goto(`${BASE}/#/join?code=${encodeURIComponent(code)}`);
  await page.locator('#au-name').waitFor({ timeout: 15000 });
  await page.locator('#au-name').fill(name);
  await page.getByRole('radio', { name: avatar }).click();
  await page.locator('#au-pin').fill(pin);
  await page.locator('#au-pin2').fill(pin);
  await page.getByRole('button', { name: "Let's go" }).click(); await page.getByRole('button', { name: 'Got it' }).click({ timeout: 8000 }).catch(() => {}); // D4 welcome panel (login name)
}
async function goTab(page, label) {
  await page.locator('.wc-botnav').getByText(label, { exact: true }).first().click();
  await page.waitForTimeout(1200);
}
async function dialogSelectOptions(page) {
  return page.evaluate(() => {
    const dlg = [...document.querySelectorAll('[role=dialog]')].filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden').pop() || document;
    return [...dlg.querySelectorAll('select')].map((s) => [...s.options].map((o) => o.text.trim()));
  });
}
async function waitForRoomOptions(page, expected) {
  // Room data is asynchronous. A fixed 900ms sleep produced false failures on
  // constrained machines even though the exact same candidate passed hosted CI.
  await page.waitForFunction((expected) => {
    const dialog = [...document.querySelectorAll('[role=dialog]')]
      .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden').pop();
    if (!dialog) return false;
    const wanted = [...expected].sort().join('|');
    return [...dialog.querySelectorAll('select')].some((select) =>
      [...select.options].map((option) => option.text.trim()).sort().join('|') === wanted);
  }, expected, { timeout: 15000 });
}
const sameSet = (a, b) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');

async function isolated(browser) {
  // ---------------------------------------------------------------- admin
  const adminCtx = await phone(browser);
  const admin = await adminCtx.newPage();
  watch(admin);
  await admin.goto(`${BASE}/`);
  await admin.getByText("I'm the household owner").waitFor({ timeout: 15000 });
  await admin.getByTestId('door-owner').click();
  await admin.locator('#au-setup').fill(readCode(process.env.SETUP_FILE));
  await admin.locator('#au-oname').fill(ADMIN_NAME);
  await admin.locator('#au-pin').fill(ADMIN_PIN);
  await admin.locator('#au-pin2').fill(ADMIN_PIN);
  await admin.getByRole('button', { name: 'Claim my household' }).click();
  await admin.getByText('Save your recovery codes').waitFor({ timeout: 10000 });
  await admin.getByRole('button', { name: 'I saved them' }).click();
  await admin.locator('.wc-admin').first().waitFor({ timeout: 15000 });
  log('PASS', 'isolated: QA owner signed in (throwaway household)');

  const apiRooms = (await apiCall(admin, '/api/v1/rooms')).data ?? [];
  const expected = apiRooms.map((r) => `${r.emoji} ${r.name}`);
  check(apiRooms.length > 0, 'GET /api/v1/rooms returns the household rooms', `rooms=${apiRooms.length}`);

  await step('admin chore editor room picker', async () => {
    await goTab(admin, 'Chores');
    await admin.getByRole('button', { name: /New chore/ }).first().click();
    await waitForRoomOptions(admin, expected);
    const opts = await dialogSelectOptions(admin);
    const roomOpts = opts.find((o) => o.some((t) => expected.includes(t))) || [];
    check(sameSet(roomOpts, expected), 'Chores > New chore: Room picker options == GET /api/v1/rooms', `ui=${roomOpts.length} api=${expected.length}`);
    check((await admin.getByTestId('rooms-fallback').count()) === 0, 'no sample-rooms fallback note when the API answers');
    await checkFonts(admin, 'admin chore editor');
    await caption(admin, 'ADMIN New chore: Room picker filled from GET /api/v1/rooms');
    await shot(admin, 'a01-chore-room-picker-from-api');
    await admin.keyboard.press('Escape');
    await admin.waitForTimeout(400);
  });

  await step('admin secret code composer room picker', async () => {
    await admin.goto(`${BASE}/#/admin`);
    await admin.locator('.wc-botnav').waitFor();
    await goTab(admin, 'Codes');
    await admin.getByRole('button', { name: /New code|Create a code/ }).first().click();
    await waitForRoomOptions(admin, expected);
    const opts = await dialogSelectOptions(admin);
    const roomOpts = opts.find((o) => o.some((t) => expected.includes(t))) || [];
    check(sameSet(roomOpts, expected), 'Secret codes > New code: Room picker options == GET /api/v1/rooms', `ui=${roomOpts.length} api=${expected.length}`);
    await checkFonts(admin, 'admin code composer');
    await caption(admin, 'ADMIN New secret code: Room picker from the API');
    await shot(admin, 'a02-code-room-picker-from-api');
  });

  await step('admin room picker labeled transport fallback', async () => {
    await admin.route('**/api/v1/rooms*', (route) => route.abort('internetdisconnected'));
    await admin.goto(`${BASE}/#/admin`);
    await admin.reload();
    await admin.locator('.wc-botnav').waitFor();
    await goTab(admin, 'Chores');
    await admin.getByTestId('rooms-fallback').waitFor({ timeout: 8000 });
    const txt = await admin.getByTestId('rooms-fallback').innerText();
    check(/Sample room list/.test(txt) && /could not be reached/.test(txt), 'rooms transport failure shows the clearly labeled sample-list note', txt.replace(/\s+/g, ' ').slice(0, 120));
    await caption(admin, 'ADMIN rooms request blocked (transport failure): labeled sample fallback');
    await shot(admin, 'a03-rooms-transport-fallback-labeled');
    await admin.unroute('**/api/v1/rooms*');
  });

  await step('admin prizes copy', async () => {
    await admin.goto(`${BASE}/#/admin`);
    await admin.reload();
    await admin.locator('.wc-botnav').waitFor();
    await goTab(admin, 'Prizes');
    await admin.getByRole('tab', { name: /Prize shelf/ }).first().click().catch(() => {});
    await admin.waitForTimeout(900);
    const txt = await admin.locator('.wc-admin').first().innerText();
    check(!/SC\/day|days of chores/.test(txt), 'admin Prizes shows no invented earner-rate estimate (no "95 SC/day" / "days of chores")');
    await caption(admin, 'ADMIN Prizes: no hardcoded SC/day estimate');
    await shot(admin, 'a04-prizes-no-earner-estimate');
  });

  const adminCsp = await admin.evaluate(() => window.__csp || []);
  // One full app context at a time on low-memory development machines.
  await adminCtx.close();
  // ---------------------------------------------------------------- kid
  const kidCtx = await phone(browser);
  const kid = await kidCtx.newPage();
  watch(kid);
  await acceptInvite(kid, readCode(process.env.KID_INVITE_FILE), KID_NAME, 'Dino', KID_PIN);
  try {
    await kid.getByRole('button', { name: 'Skip' }).waitFor({ timeout: 6000 });
    await kid.getByRole('button', { name: 'Skip' }).click();
  } catch { /* none */ }
  await kid.getByRole('button', { name: /Capybara/ }).first().click();
  const adoption = kid.waitForResponse((response) => response.url().endsWith('/api/v1/pets/adopt') && response.request().method() === 'POST');
  await kid.getByRole('button', { name: /Adopt Capybara/ }).click();
  const adoptedResponse = await adoption;
  if (!adoptedResponse.ok()) throw new Error(`Synthetic starter adoption failed: HTTP ${adoptedResponse.status()}`);
  // Adoption deliberately keeps the modal open for the welcome-home panel.
  // Dismiss it as a real child would before expecting the navigation to return.
  await kid.getByRole('button', { name: /Let's go see/ }).click();
  await kid.locator('.kc-appnav').waitFor({ timeout: 15000 });
  log('PASS', 'isolated: QA kid signed in');

  const navLabels = await kid.evaluate(() => [...document.querySelectorAll('.kc-appnav__label')].map((e) => e.textContent.trim()));
  log('INFO', 'kid bottom nav labels', JSON.stringify(navLabels));

  await step('Home daily draw: available', async () => {
    await kid.goto(`${BASE}/#/home`);
    await kid.getByTestId('home-daily-draw').waitFor({ timeout: 10000 });
    await kid.locator('[data-testid=home-daily-draw][data-state=available]').waitFor({ timeout: 10000 });
    check(true, 'Home Daily draw card shows AVAILABLE with a Draw now button');
    await kid.getByTestId('home-daily-draw').scrollIntoViewIfNeeded();
    await caption(kid, 'KID Home: Daily draw card (available)');
    await shot(kid, 'k01-home-daily-draw-available');
  });

  await step('Daily draw: deep link to Card Machine reveal', async () => {
    const before = (await apiCall(kid, '/api/v1/draws/state')).data;
    await kid.getByTestId('home-daily-draw-go').click();
    await kid.waitForURL(/#\/store/, { timeout: 8000 });
    await kid.locator('.kc-reveal').waitFor({ timeout: 10000 });
    const after = (await apiCall(kid, '/api/v1/draws/state')).data;
    const usedBefore = before?.dailyFree?.used ?? before?.daily_free?.used;
    const usedAfter = after?.dailyFree?.used ?? after?.daily_free?.used;
    check(usedAfter === (usedBefore ?? 0) + 1, 'Draw now ran exactly one FREE daily draw on the server', `used ${usedBefore} -> ${usedAfter}`);
    check(true, 'reveal plays in the Card Machine (store draw tab)');
    await caption(kid, 'KID Card Machine: reveal of the free daily draw started from Home');
    await shot(kid, 'k02-card-machine-reveal');
    await kid.getByRole('button', { name: 'Keep it' }).click();
    await kid.waitForTimeout(500);
    const machine = await kid.locator('.kc-gacha').innerText();
    check(!/SPIN/.test(machine) && /DRAW · \d+/.test(machine) && /Ticket/.test(machine), 'Card Machine keeps paid draw + tickets; no free spin button', machine.replace(/\s+/g, ' ').slice(0, 160));
    check((await kid.getByText('Exact odds').count()) === 1 && (await kid.getByText(/Guaranteed Rare in/).count()) === 1, 'Card Machine still shows odds + pity');
    await shot(kid, 'k03-card-machine-paid-tickets-odds');
  });

  await step('Home daily draw: used', async () => {
    await kid.goto(`${BASE}/#/home`);
    await kid.reload();
    await kid.locator('[data-testid=home-daily-draw][data-state=used]').waitFor({ timeout: 10000 });
    check((await kid.getByTestId('home-daily-draw-go').count()) === 0, 'Home Daily draw card shows USED (no Draw now button)');
    await kid.getByTestId('home-daily-draw').scrollIntoViewIfNeeded();
    await caption(kid, 'KID Home: Daily draw card (used today)');
    await shot(kid, 'k04-home-daily-draw-used');
  });

  const claimOne = async (navigate = true) => {
    if (navigate) {
      await kid.goto(`${BASE}/#/jobs`);
      await kid.locator('.kc-job').first().waitFor({ timeout: 10000 });
    }
    const tile = kid.locator('.kc-job:not(.is-done):not(.is-queued)[aria-label$="Tap to claim."]').first();
    const title = (await tile.locator('.kc-job__title').innerText()).trim();
    await tile.click();
    await kid.locator('.kc-check-row').first().waitFor({ timeout: 8000 }).catch(() => {});
    const rows = await kid.locator('.kc-check-row').count();
    for (let i = 0; i < rows; i++) await kid.locator('.kc-check-row').nth(i).click();
    await kid.getByRole('button', { name: /^Claim ·/ }).click();
    return title;
  };

  await step('check-off celebration (online)', async () => {
    const title = await claimOne();
    const cel = kid.locator('[data-testid=celebration][data-kind=claim]');
    await cel.waitFor({ timeout: 5000 });
    check(/Checked off!/.test(await cel.innerText()), 'claim submit fires the Checked off! celebration', title);
    await caption(kid, `KID claimed "${title}": check-off celebration`);
    await shot(kid, 'k05-checkoff-celebration-online');
    await kid.getByTestId('celebration-skip').click();
    await kid.waitForTimeout(400);
    check((await cel.count()) === 0, 'celebration is skippable (Keep going closes it)');
    const q = (await apiCall(kid, '/api/v1/claims?limit=20')).data;
    log('INFO', 'claims after online submit', JSON.stringify(Array.isArray(q) ? q.length : q?.claims?.length ?? null));
  });

  await step('check-off celebration (offline, queued)', async () => {
    await kid.goto(`${BASE}/#/jobs`);
    await kid.reload(); // close the previous chore sheet (same-hash goto does not reload)
    await kid.locator('.kc-job').first().waitFor({ timeout: 10000 });
    await kid.waitForTimeout(800);
    await kidCtx.setOffline(true);
    await kid.waitForTimeout(500);
    let title;
    try {
      title = await claimOne(false);
    } catch (e) {
      await shot(kid, 'debug-offline-failure').catch(() => {});
      console.log('DEBUG', JSON.stringify(await kid.evaluate(() => ({ jobs: [...document.querySelectorAll('.kc-job')].map((j) => j.getAttribute('aria-label')).slice(0, 8), dlg: [...document.querySelectorAll('[role=dialog]')].map((d) => d.innerText.slice(0, 200)) })).catch(() => null)));
      await kidCtx.setOffline(false);
      throw e;
    }
    const cel = kid.locator('[data-testid=celebration][data-kind=claim]');
    await cel.waitFor({ timeout: 5000 });
    const txt = await cel.innerText();
    check(/Checked off!/.test(txt) && /Saved on this phone/.test(txt), 'offline claim is queued AND still celebrates', title);
    await caption(kid, `KID offline: "${title}" queued on the phone, still celebrates`);
    await shot(kid, 'k06-checkoff-celebration-offline-queued');
    await kid.waitForTimeout(3600); // auto-advance
    check((await cel.count()) === 0, 'celebration auto-advances (never traps the kid)');
    await kidCtx.setOffline(false);
    let sent = false;
    for (let i = 0; i < 20 && !sent; i++) {
      await kid.waitForTimeout(1000);
      const chores = (await apiCall(kid, '/api/v1/chores?due=all&limit=100')).data ?? [];
      const row = (Array.isArray(chores) ? chores : chores.chores ?? []).find((c) => c.title === title);
      sent = Boolean(row && (row.myClaimStatus === 'pending' || row.my_claim_status === 'pending' || row.myOpenClaimId));
    }
    check(sent, 'queued claim replays to the server once back online', title);
  });

  await step('store Shop tab', async () => {
    await kid.goto(`${BASE}/#/store`);
    await kid.reload();
    await kid.locator('.kc-appnav').waitFor({ timeout: 15000 });
    const tabs = await kid.evaluate(() => [...document.querySelectorAll('.kc-store-tabs [role=tab], .kc-store-tabs button')].map((b) => b.textContent.trim()));
    check(tabs.some((t) => /Items/.test(t)) && !tabs.some((t) => /Closet/.test(t)), 'Shop screen has Card Machine, Items, no Closet tab', JSON.stringify(tabs));
    await kid.getByRole('tab', { name: /Items/ }).first().click();
    await kid.locator('.kc-prize').first().waitFor({ timeout: 10000 });
    await caption(kid, 'KID Store > Shop: outfits, houses, pet treats');
    await shot(kid, 'k07-store-shop-tab');
  });

  await step('kid text inputs >= 16px', async () => {
    await kid.goto(`${BASE}/#/reminders`);
    await kid.waitForTimeout(1200);
    const f = await inputFonts(kid);
    check(f.small.length === 0, 'kid reminders screen controls >= 16px', `controls=${f.n} min=${f.min}`);
  });

  const kidCsp = await kid.evaluate(() => window.__csp || []);
  check(kidCsp.length === 0 && adminCsp.length === 0, 'signed-in admin + kid pages: zero CSP violations', JSON.stringify([...kidCsp, ...adminCsp]).slice(0, 200));
  await kidCtx.close();
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  await step('security headers', headerChecks);
  await step('signed-out', () => signedOut(browser, MODE));
  if (MODE === 'isolated') await isolated(browser);
} catch (e) {
  log('FAIL', 'unhandled', String(e?.stack || e).split('\n').slice(0, 4).join(' | ').slice(0, 400));
}
check(cspViolations.length === 0, 'console: zero CSP violation messages across every page', JSON.stringify(cspViolations.slice(0, 5)));
await browser.close();
const fails = results.filter((r) => r.status === 'FAIL');
const passes = results.filter((r) => r.status === 'PASS');
console.log(`SUMMARY pass=${passes.length} fail=${fails.length}`);
writeFileSync(join(SHOTS, `results-${MODE}.json`), JSON.stringify(results, null, 2));
process.exit(fails.length ? 1 : 0);
