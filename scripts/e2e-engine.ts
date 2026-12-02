/** Real WebGL lifecycle checks using an isolated synthetic household. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium, type Page } from 'playwright';

const temp = mkdtempSync(join(tmpdir(), 'wobbly-engine-'));
process.env.DB_PATH = join(temp, 'fixture.db');
process.env.SEED_FIXED_PINS = '1';
process.env.NODE_ENV = 'test';
const { getDb, closeDb } = await import('../server/src/db');
const { handleRequest } = await import('../server/src/app');
const { createSession } = await import('../server/src/auth');
const db = getDb();
db.query("UPDATE config SET value='1' WHERE key IN ('ui.v2','ui.gallery')").run();
const owner = db.query("SELECT * FROM users WHERE id='u_joseph'").get() as any;
const session = createSession(db, owner);
const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: handleRequest });
const base = `http://127.0.0.1:${server.port}`;
const output = resolve('client/.tmp/engine-proof');
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME || process.env.REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE || chromium.executablePath(),
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const errors: string[] = [];
const results: { name: string; detail: any }[] = [];
function pass(name: string, detail: any = true) {
  results.push({ name, detail });
  console.log(`PASS ${name}: ${JSON.stringify(detail)}`);
}
async function authenticate(page: Page) {
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(({ token, owner }) => {
    localStorage.setItem('kc.token', token);
    localStorage.setItem('kc.user', JSON.stringify(owner));
    localStorage.setItem('kc.locked', '0');
    localStorage.setItem('kc.theme', 'light');
  }, { token: session.token, owner });
}
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await authenticate(page);
  const engineRequests: string[] = [];
  page.on('request', (request) => { if (/\/assets\/engine-.*\.js/.test(request.url())) engineRequests.push(new URL(request.url()).pathname); });
  await page.goto(base + '/#/home');
  await page.getByRole('navigation', { name: 'Main', exact: true }).waitFor();
  assert.equal(engineRequests.length, 0);
  pass('the engine chunk is not requested on the existing Home screen');
  await page.goto(base + '/#/dev/gallery');
  await page.locator('[data-testid="scene3d"][data-state="ready"]').waitFor({ timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('[data-testid="engine-stats"]')?.textContent?.includes('triangles'));
  assert.equal(engineRequests.length, 1);
  const gl = await page.locator('[data-testid="scene3d"] canvas').evaluate((canvas: HTMLCanvasElement) => {
    const context = canvas.getContext('webgl2')!;
    return { supported: Boolean(context), error: context?.getError(), width: canvas.width, height: canvas.height };
  });
  assert.equal(gl.supported, true);
  assert.equal(gl.error, 0);
  pass('real WebGL2 renders without a GL error', gl);
  await page.locator('[data-testid="scene3d"] canvas').evaluate((canvas) => { canvas.dataset.identity = 'original-canvas'; });
  for (const model of ['capybara', 'axolotl', 'cat', 'corgi', 'frog', 'trex', 'penguin', 'dragon']) {
    await page.getByRole('combobox', { name: '3D pet species' }).selectOption(model);
    await page.locator(`[data-testid="scene3d"][data-state="ready"][data-rendered-model="${model}"]`).waitFor();
    assert.equal(await page.locator('[data-testid="scene3d"] canvas').getAttribute('data-identity'), 'original-canvas');
    await page.locator('[data-testid="scene3d"]').screenshot({ path: join(output, model + '.png') });
  }
  pass('all eight GLB pets render in the same canvas without recreating the scene');
  await page.getByRole('combobox', { name: '3D pet species' }).selectOption('capybara');
  await page.locator('[data-rendered-model="capybara"][data-state="ready"]').waitFor();
  await page.getByRole('button', { name: 'Feed preview', exact: true }).click();
  await page.getByTestId('pet-state').getByText('Pet state: eat', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Play preview', exact: true }).click();
  await page.getByTestId('pet-state').getByText('Pet state: play', { exact: true }).waitFor();
  const petCanvas = page.locator('[data-testid="scene3d"] canvas');
  await petCanvas.scrollIntoViewIfNeeded();
  const bounds = (await petCanvas.boundingBox())!;
  let x = bounds.x + bounds.width * .5, y = bounds.y + bounds.height * .53;
  await page.mouse.click(x, y);
  await page.getByTestId('pet-state').getByText('Pet state: happy', { exact: true }).waitFor();
  pass('feed, play and raycast tap reach the appropriate pet states');
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + 65, y, { steps: 8 }); await page.mouse.up();
  await page.waitForFunction(() => Math.abs(Number(document.querySelector('[data-testid="engine-stats"]')?.getAttribute('data-yaw'))) > .2);
  pass('drag rotates the real 3D pet');
  await page.getByRole('button', { name: 'Reset view', exact: true }).click();
  await petCanvas.scrollIntoViewIfNeeded();
  const heldBounds = (await petCanvas.boundingBox())!;
  x = heldBounds.x + heldBounds.width * .5; y = heldBounds.y + heldBounds.height * .53;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.waitForTimeout(520);
  await page.mouse.move(x + 40, y + 10, { steps: 6 }); await page.mouse.up();
  await page.getByTestId('pet-moves').getByText('1 move events', { exact: true }).waitFor();
  pass('long-press plus drag moves the pet and emits a position event');
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('[data-testid="scene3d"]').screenshot({ path: join(output, `engine-${width}.png`) });
  }
  pass('the canvas fits all three phone widths');
  for (let cycle = 0; cycle < 20; cycle++) {
    await page.getByRole('button', { name: 'Unmount scene', exact: true }).click();
    await page.locator('[data-testid="engine-disposed"]').getByText('0 geometries · 0 textures after disposal', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Mount scene', exact: true }).click();
    await page.locator('[data-testid="scene3d"][data-state="ready"]').waitFor();
  }
  pass('twenty mount/unmount cycles release all registered geometries and textures', 20);
  await page.screenshot({ path: join(output, 'gallery-engine.png'), fullPage: true });
  await page.close();
  const fallback = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await authenticate(fallback);
  await fallback.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind: string, ...args: any[]) {
      if (kind === 'webgl' || kind === 'webgl2' || kind === 'experimental-webgl') return null;
      return (original as any).call(this, kind, ...args);
    } as any;
  });
  await fallback.goto(base + '/#/dev/gallery');
  await fallback.locator('[data-testid="scene3d"][data-state="error"]').waitFor();
  await fallback.getByText('3D isn’t available here.', { exact: false }).waitFor();
  assert.ok(await fallback.getByRole('button', { name: 'Unmount scene' }).isVisible());
  pass('unsupported WebGL falls back without crashing the application');
  await fallback.close();
  assert.deepEqual(errors, []);
  pass('zero uncaught JavaScript errors');
  writeFileSync(join(output, 'results.json'), JSON.stringify({ browser: browser.version(), softwareRenderer: true, results }, null, 2));
  console.log(`PASS ${results.length} engine checks; software rendering does not certify phone FPS`);
} finally {
  await browser.close();
  server.stop(true);
  closeDb();
  rmSync(temp, { recursive: true, force: true });
}
