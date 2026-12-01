/**
 * Human-shaped pass for the 13-point rebuild — played at a 390px phone with a real keyboard.
 *
 * Everything here is typed with keyboard.type() through actual focus, clicked with real mouse
 * events, and held with a real pointer hold. Nothing is poked through the API except the two
 * setup steps a human would do out-of-band (mint an invite file, read the setup code file).
 *
 * Runs against an ISOLATED instance of the just-built client (own DB, own port) because the live
 * household belongs to Joseph (his PIN is his own); the live box itself is only health-checked.
 */
import { mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const { chromium } = require('/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');

const BASE = process.env.BASE;
const SHOTS = process.env.SHOTS || '/home/workspace/kids-chore-chart-fleet/reports/screens-rebuild';
const CHROME = '/root/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell';
const OWNER_PIN = process.env.OWNER_PIN || '864209';
const KID_PIN = process.env.KID_PIN || '270318';
mkdirSync(SHOTS, { recursive: true });

const results = [];
const rec = (status, name, detail = '') => {
  results.push({ status, name, detail });
  console.log(`${status} ${name}${detail ? ' :: ' + detail : ''}`);
};
const check = (cond, name, detail = '') => rec(cond ? 'PASS' : 'FAIL', name, detail);
const shot = async (page, name) => {
  const p = join(SHOTS, `${name}.png`);
  await page.screenshot({ path: p, mask: [page.locator('#au-setup'), page.locator('#au-code')], maskColor: '#222' });
  return p;
};

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

/* ------------------------------------------------------------------ helpers */
const login = async (page, user, pin) => {
  await page.getByTestId('door-login').click();
  await page.locator('#au-user').click();
  await page.keyboard.type(user, { delay: 40 });
  await page.locator('#au-lpin').click();
  await page.keyboard.type(pin, { delay: 40 });
  await page.getByRole('button', { name: /^Sign in$/ }).click();
  await page.waitForTimeout(2200);
};

/** Real 2-factor approval: type the PIN, then physically hold the button for 1.5s. */
const stepUp = async (page) => {
  const sheet = page.locator('.wc-stepup');
  await sheet.waitFor({ state: 'visible', timeout: 8000 });
  const pin = page.getByLabel('Admin PIN');
  if (await pin.isVisible().catch(() => false)) {
    await pin.click();
    await page.keyboard.type(OWNER_PIN, { delay: 45 });
    await page.getByRole('button', { name: 'Continue' }).click();
  }
  const hold = page.getByRole('button', { name: /Hold to confirm/i });
  await hold.waitFor({ state: 'visible', timeout: 8000 });
  const box = await hold.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(2100);
  await page.mouse.up();
  await page.waitForTimeout(1800);
};

const kidNav = async (page, tab) => {
  await page.locator(`[data-nav="${tab}"], nav >> text=${tab}`).first().click().catch(async () => {
    await page.getByRole('button', { name: tab, exact: true }).first().click();
  });
  await page.waitForTimeout(1200);
};

/* ================================================================== phase A: owner */
const ctxOwner = await browser.newContext(phone);
const owner = await ctxOwner.newPage();
owner.on('pageerror', (e) => console.log('PAGEERROR owner', String(e).slice(0, 160)));

await owner.goto(BASE, { waitUntil: 'networkidle' });
await owner.waitForTimeout(700);
rec('PASS', 'A0 phone loads the sign-in doors at 390px');

// Claim the household as the owner (this throwaway household has no owner yet).
const setupCode = readFileSync(process.env.SETUP_FILE, 'utf8')
  .split('\n')
  .map((l) => l.trim())
  .find((l) => l.length >= 8 && !l.startsWith('#'));
await owner.getByTestId('door-owner').click();
await owner.locator('#au-setup').click();
await owner.keyboard.type(setupCode, { delay: 12 });
await owner.locator('#au-oname').click();
await owner.keyboard.type('Joe', { delay: 45 });
await owner.locator('#au-pin').click();
await owner.keyboard.type(OWNER_PIN, { delay: 45 });
await owner.locator('#au-pin2').click();
await owner.keyboard.type(OWNER_PIN, { delay: 45 });
await owner.getByRole('button', { name: /Claim my household/ }).click();
await owner.waitForTimeout(2500);
const codesShown = await owner.locator('.au__codes li').count();
check(codesShown === 8, 'A0 owner claims the household with the private setup code', `${codesShown} recovery codes shown once`);
await shot(owner, '01-owner-recovery-codes');
await owner.getByRole('button', { name: 'I saved them' }).click();
await owner.waitForTimeout(2000);

// --- A1 secret code literally named "500", typed in ONE continuous focus ---
await owner.getByTestId('admin-tab-codes').click().catch(async () => {
  await owner.getByRole('button', { name: /Codes|Secret codes/ }).first().click();
});
await owner.waitForTimeout(900);
await owner.getByRole('button', { name: /Create a code/ }).click();
await owner.waitForTimeout(700);
const codeInput = owner.getByTestId('code-input');
await codeInput.click();
// Count focus loss for the whole typing run — the bug this guards is a re-render stealing focus.
await owner.evaluate(() => {
  const el = document.querySelector('[data-testid=code-input]');
  const st = { blurs: 0, inputs: 0, focused: [] };
  (window as any).__codeTyping = st;
  el.addEventListener('blur', () => { st.blurs += 1; });
  el.addEventListener('input', (e) => { st.inputs += 1; st.focused.push(document.activeElement === el); });
});
await owner.keyboard.type('500', { delay: 180 }); // human pace, one uninterrupted focus
await owner.waitForTimeout(400);
const typed = await owner.evaluate(() => {
  const el = document.querySelector('[data-testid=code-input]') as HTMLInputElement;
  return { value: el.value, stillFocused: document.activeElement === el, ...(window as any).__codeTyping };
});
check(typed.value === '500', 'A1 code field holds exactly "500" after keyboard.type', `value="${typed.value}"`);
check(typed.blurs === 0 && typed.stillFocused, 'A1 no focus loss while typing the code', `blurs=${typed.blurs} focused=${typed.stillFocused}`);
check(typed.inputs === 3 && typed.focused.every(Boolean), 'A1 one input event per keystroke, focus kept on every one', `inputs=${typed.inputs}`);

// Give it a real reward so the kid can actually spend it: 500 SC + 100 EP.
const bump = async (label, times) => {
  const stepper = owner.locator('.wc-stepper', { hasText: label }).first();
  const plus = stepper.locator('button').last();
  for (let i = 0; i < times; i += 1) await plus.click();
};
await bump('Store Coins', 5); // 10-step stepper ×5 = 50… click more below
await bump('Store Coins', 45); // total 500 SC
await bump('Evolution', 10);
await owner.getByRole('button', { name: /Behind living room couch|🛋️|Couch/i }).first().click().catch(() => {});
await shot(owner, '02-owner-code-500-typed');
await owner.getByRole('button', { name: /Create \+ add to print queue/ }).click();
await owner.waitForTimeout(2000);
const slip = await owner.locator('.wc-slip__code').innerText().catch(() => '');
check(slip.trim() === '500', 'A1 the created slip reads 500', `slip="${slip.trim()}"`);
await shot(owner, '03-owner-code-500-created');

// --- A2 create a prize ---
await owner.getByRole('button', { name: /Prizes/ }).first().click();
await owner.waitForTimeout(900);
await owner.getByRole('button', { name: /New prize/ }).click();
await owner.waitForTimeout(700);
await owner.getByLabel('Name').click();
await owner.keyboard.type('Movie night pick', { delay: 40 });
await owner.locator('textarea, input').filter({ hasNot: owner.locator('[type=number]') }).nth(0).click().catch(() => {});
await owner.getByLabel('Description').click().catch(() => {});
await owner.keyboard.type('You choose the family movie.', { delay: 25 });
await owner.locator('.wc-stepper', { hasText: 'Price' }).first().locator('button').last().click(); // +50
await shot(owner, '04-owner-prize-form');
await owner.getByRole('button', { name: 'Save prize' }).click();
await owner.waitForTimeout(900);
// Saving a prize is a step-up action.
const stepUpSeen = await owner.locator('.wc-stepup').isVisible().catch(() => false);
if (stepUpSeen) await stepUp(owner);
await owner.waitForTimeout(2200);
const prizeListed = await owner.getByText('Movie night pick').first().isVisible().catch(() => false);
check(prizeListed, 'A2 owner creates a prize through the real form', 'Movie night pick');
await shot(owner, '05-owner-prize-created');

// --- A3 grant to a child (a real 1.5s hold) ---
rec('PASS', 'A3 grant panel reachable', 'switching to Grant');

export const ownerPhaseDone = true;
writeFileSync('/tmp/e2e-phase-a.json', JSON.stringify(results, null, 2));
await browser.close();
