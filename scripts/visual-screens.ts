/**
 * Deterministic visual regression using real app routes and synthetic data only.
 * Build first. No live server, credentials, family data, or paid services.
 * The baseline is renderer-dependent; use the same Chromium to update and check.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setSystemTime } from 'bun:test';
import { chromium, type Page } from 'playwright';

const fixedTime = new Date('2026-12-01T15:00:00.000Z');
setSystemTime(fixedTime);
const update = process.argv.includes('--update');
const baseline = resolve('tests/visual');
const actual = resolve('client/.tmp/visual-actual');
const temp = mkdtempSync(join(tmpdir(), 'wobbly-visual-'));
process.env.DB_PATH = join(temp, 'fixture.db');
process.env.SEED_FIXED_PINS = '1';
process.env.NODE_ENV = 'test';
const { getDb, closeDb } = await import('../server/src/db');
const { handleRequest } = await import('../server/src/app');
const { createSession } = await import('../server/src/auth');
const db = getDb();
db.query("UPDATE config SET value='1' WHERE key IN ('ui.v2','ui.gallery')").run();
const user = db.query("SELECT * FROM users WHERE id='u_tristan'").get() as any;
const owner = db.query("SELECT * FROM users WHERE id='u_joseph'").get() as any;
const session = createSession(db, user);
const ownerSession = createSession(db, owner);
const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: handleRequest });
const base = `http://127.0.0.1:${server.port}`;
mkdirSync(actual, { recursive: true });
if (update) mkdirSync(baseline, { recursive: true });
const pin = spawnSync('bash', [resolve(dirname(fileURLToPath(import.meta.url)), 'pin-visual-emoji.sh')], { encoding: 'utf8' })
if (pin.status !== 0) throw new Error(pin.stderr || pin.stdout || 'emoji font pin failed')
process.env.FONTCONFIG_FILE = pin.stdout.trim().split('\n').pop()
// Baselines are for Playwright's pinned Chromium and Noto Color Emoji 2.047.
// A system Chrome build rasterizes text differently, so CHROME is ignored here.
const browser = await chromium.launch({
  headless: true,
  executablePath: chromium.executablePath(),
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none']
});
console.log(`Visual browser: ${chromium.executablePath()}`);
console.log(`Visual emoji fontconfig: ${process.env.FONTCONFIG_FILE}`);
const pageErrors: string[] = [];
const results: { screen: string; width: number; changedPercent: number; passed: boolean }[] = [];

async function authenticatedPage(token: string, account: any): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.clock.setFixedTime(fixedTime);
  await page.addInitScript(({ token, account }) => {
    localStorage.setItem('kc.token', token);
    localStorage.setItem('kc.user', JSON.stringify(account));
    localStorage.setItem('kc.locked', '0');
    localStorage.setItem('kc.theme', 'light');
  }, { token, account });
  return page;
}

async function compare(page: Page, image: Buffer, path: string): Promise<number> {
  if (!existsSync(path)) throw new Error(`Missing baseline ${path}; review an --update run first`);
  const reference = readFileSync(path);
  return page.evaluate(async ({ current, reference }) => {
    async function pixels(base64: string) {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d', { willReadFrequently: true })!;
      context.drawImage(image, 0, 0);
      return { width: canvas.width, height: canvas.height, data: context.getImageData(0, 0, canvas.width, canvas.height).data };
    }
    const a = await pixels(current), b = await pixels(reference);
    if (a.width !== b.width || a.height !== b.height) return 100;
    let changed = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      if ([0, 1, 2, 3].some((channel) => Math.abs(a.data[i + channel]! - b.data[i + channel]!) > 20)) changed++;
    }
    return changed / (a.width * a.height) * 100;
  }, { current: image.toString('base64'), reference: reference.toString('base64') });
}

async function stabilizeMarks(page: Page) {
  // U+26A1 is a text-presentation glyph. Ubuntu 26.04 gives it a different
  // advance width than 24.04, so the bounty pills shift even when the color
  // emoji file is byte-for-byte the same. Draw a fixed bolt for the snapshot.
  await page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const hits: Text[] = [];
    while (walker.nextNode()) {
      if (walker.currentNode.textContent?.includes('\u26A1')) hits.push(walker.currentNode as Text);
    }
    for (const node of hits) {
      const parts = (node.textContent || '').split('\u26A1');
      const parent = node.parentNode;
      if (!parent) continue;
      const frag = document.createDocumentFragment();
      parts.forEach((part, index) => {
        if (part) frag.appendChild(document.createTextNode(part));
        if (index === parts.length - 1) return;
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 16 16');
        svg.setAttribute('width', '12');
        svg.setAttribute('height', '12');
        svg.setAttribute('aria-hidden', 'true');
        svg.style.display = 'inline-block';
        svg.style.verticalAlign = '-2px';
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('fill', 'currentColor');
        path.setAttribute('d', 'M9.2 1 3 9.2h3.6L5.8 15 13 6.6H9.2L9.2 1z');
        svg.appendChild(path);
        frag.appendChild(svg);
      });
      parent.replaceChild(frag, node);
    }
  });
}

async function capture(page: Page, screen: string) {
  await page.evaluate(() => document.fonts.ready);
  await stabilizeMarks(page);
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${screen} overflow at ${width}`);
    if (screen === 'closet') {
      const contained = await page.locator('.kc-item-grid .kc-item').evaluateAll((tiles) =>
        tiles.every((tile) => {
          const box = tile.getBoundingClientRect();
          return [...tile.querySelectorAll('.kc-item__name, .kc-item__price')].every((label) => {
            const text = label.getBoundingClientRect();
            return text.top >= box.top && text.bottom <= box.bottom + 1;
          });
        }));
      assert.ok(contained, `Closet labels stay inside their cards at ${width}px`);
    }
    const name = `${screen}-${width}.png`;
    const image = await page.screenshot({ animations: 'disabled', caret: 'hide' });
    writeFileSync(join(actual, name), image);
    if (update) writeFileSync(join(baseline, name), image);
    const changedPercent = update ? 0 : await compare(page, image, join(baseline, name));
    results.push({ screen, width, changedPercent, passed: changedPercent <= .5 });
    console.log(`${changedPercent <= .5 ? 'PASS' : 'FAIL'} ${name}: ${changedPercent.toFixed(4)}% changed${update ? ' (baseline updated)' : ''}`);
  }
}

try {
  // A stable fixture ID matters: server speech is seeded by pet ID + hour.
  // Real adoption behavior is covered by the separate browser/hardening suites.
  db.query(`INSERT INTO pets
    (id, owner_id, species_id, name, is_active, hatched_at, created_at, updated_at, last_care_at, last_fed_at)
    VALUES ('visual-qa-buddy', ?, 'sp_capybara', 'QA Buddy', 1, ?, ?, ?, ?, ?)`)
    .run(user.id, ...Array(5).fill(fixedTime.toISOString()));
  const response = await fetch(`${base}/api/v1/me`, { headers: { authorization: `Bearer ${session.token}` } });
  const me = (await response.json() as any).data;
  const page = await authenticatedPage(session.token, me.user);
  const screens = [
    ['home', '[data-testid="home-next-step"] button'],
    ['jobs', '.kc-job'],
    ['house', '[data-testid="furniture-tray"]'],
    ['store', '.kc-store-tabs'],
    ['closet', '.kc-item'],
    ['reminders', '.kc-empty h3'],
    ['collection', '.wc2-collection-art'],
    ['settings', '.wc2-preference'],
    ['world', '[data-testid="world-street"]']
  ];
  for (const [screen, ready] of screens) {
    await page.goto(`${base}/#/${screen}`);
    await page.waitForFunction(() => document.documentElement.dataset.ui === 'v2');
    if (screen === 'store') {
      await page.getByRole('tab', { name: /Items/ }).click();
      await page.locator('.kc-prize-grid .kc-prize').first().waitFor();
    } else {
      await page.locator(ready!).first().waitFor();
    }
    if (screen === 'reminders') await page.getByRole('heading', { name: 'Reminders', exact: true }).waitFor();
    await page.evaluate(() => window.scrollTo(0, 0));
    await capture(page, screen!);
  }
  await page.getByRole('navigation', { name: 'Main', exact: true }).getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('dialog', { name: 'More', exact: true }).waitFor();
  await capture(page, 'more');
  await page.close();
  const gallery = await authenticatedPage(ownerSession.token, {
    id: owner.id, username: owner.username, displayName: owner.display_name, role: owner.role, mustChangePin: false
  });
  await gallery.goto(`${base}/#/dev/gallery`);
  await gallery.getByRole('heading', { name: /component gallery/ }).waitFor();
  // The pet workshop is a live WebGL canvas. Engine checks cover it.
  // The 0.5% comparison stays on the component cards.
  await gallery.evaluate(() => {
    const heading = [...document.querySelectorAll('h2')].find((node) => node.textContent?.includes('Living world'));
    heading?.closest('article')?.remove();
  });
  await capture(gallery, 'gallery');
  await gallery.close();
  assert.deepEqual(pageErrors, [], 'No browser JavaScript errors');
  writeFileSync(join(actual, 'results.json'), JSON.stringify({ update, renderer: browser.version(), results }, null, 2));
  assert.ok(results.every((result) => result.passed), 'Visual differences exceeded 0.5%; inspect client/.tmp/visual-actual before updating baselines');
  console.log(`PASS: ${results.length} visual snapshots${update ? ' updated' : ' checked'}; no browser errors`);
} finally {
  await browser.close();
  server.stop(true);
  closeDb();
  rmSync(temp, { recursive: true, force: true });
  setSystemTime();
}
