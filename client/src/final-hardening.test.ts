import { beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dailyDrawState } from './lib/daily-draw';
import { wantsDailyDraw } from './lib/deeplink';

const read = (p: string) => readFileSync(join(import.meta.dir, p), 'utf8');
const readRoot = (p: string) => readFileSync(join(import.meta.dir, '..', p), 'utf8');

let hooks: typeof import('./screens/admin/hooks');
let adminApiMod: typeof import('./screens/admin/api');

beforeAll(async () => {
  (globalThis as any).window = globalThis;
  (globalThis as any).localStorage = { getItem: () => null, setItem: () => {} };
  adminApiMod = await import('./screens/admin/api');
  hooks = await import('./screens/admin/hooks');
});

describe('pinch-zoom + PWA', () => {
  test('viewport allows zoom and keeps safe-area fit', () => {
    const html = readRoot('index.html');
    expect(html).toContain('content="width=device-width, initial-scale=1.0, viewport-fit=cover"');
    expect(html).not.toContain('maximum-scale');
    expect(html).not.toContain('user-scalable');
  });
  test('no third-party font hosts (CSP is self-only); fonts are self-hosted', () => {
    const html = readRoot('index.html');
    expect(html).not.toMatch(/fonts\.googleapis|fonts\.gstatic/);
    expect(read('main.tsx')).toContain("import './fonts';");
    expect(read('fonts.ts')).toContain('@fontsource/nunito');
  });
  test('PWA intact: manifest link, manifest file, service worker registration', () => {
    expect(readRoot('index.html')).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    const manifest = JSON.parse(readRoot('public/manifest.webmanifest'));
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.length).toBeGreaterThan(0);
    expect(existsSync(join(import.meta.dir, '..', 'public', 'sw.js'))).toBe(true);
    expect(read('main.tsx')).toContain("navigator.serviceWorker.register('/sw.js')");
  });
  test('text controls default to 16px and the known small admin rules were raised', () => {
    expect(read('tokens.css')).toMatch(/input,\s*select,\s*textarea\s*\{\s*font-size:\s*16px;/);
    const admin = read('screens/admin/admin.css');
    expect(admin).toContain('font-size: max(16px, 1em);');
    expect(admin).not.toMatch(/\.wc-search input \{[^}]*font-size: 13px/);
    expect(admin).not.toMatch(/\.wc-batch__input textarea \{[^}]*font-size: 12\.5px/);
  });
});

describe('admin room picker reads GET /api/v1/rooms', () => {
  test('no demoRooms default; ChoreManager + SecretCodes use useRooms', () => {
    const chores = read('screens/admin/ChoreManagerTab.tsx');
    expect(chores).not.toContain('ROOM_FALLBACK');
    expect(chores).not.toContain('demoRooms');
    expect(chores).toContain('useRooms(api)');
    const codes = read('screens/admin/SecretCodesTab.tsx');
    expect(codes).not.toContain('demoRooms');
    expect(codes).toContain('useRooms(api)');
    expect(read('screens/admin/hooks.ts')).toContain(".get<RoomOption[]>('/rooms')");
  });
  test('only a transport failure counts as fallback; HTTP errors do not', async () => {
    const { isTransportError } = hooks;
    const net = adminApiMod.createAdminApi({ fetchImpl: (async () => { throw new TypeError('Failed to fetch'); }) as any, token: () => 't' });
    const err500 = adminApiMod.createAdminApi({
      fetchImpl: (async () => new Response(JSON.stringify({ error: { code: 'INTERNAL', message: 'x' } }), { status: 500 })) as any,
      token: () => 't'
    });
    const e1 = await net.get('/rooms').catch((e) => e);
    const e2 = await err500.get('/rooms').catch((e) => e);
    expect(isTransportError(e1)).toBe(true);
    expect(isTransportError(e2)).toBe(false);
    expect(isTransportError(new adminApiMod.ApiError(403, 'INSUFFICIENT_ROLE', 'no'))).toBe(false);
  });
  test('the sample list is labeled when shown', () => {
    const ui = read('screens/admin/ui.tsx');
    expect(ui).toContain('data-testid="rooms-fallback"');
    expect(ui).toContain('Sample room list.');
  });
});

describe('admin prizes copy invents no earner rate', () => {
  test('no hardcoded 95 SC/day estimate', () => {
    const src = read('screens/admin/PrizesAndNudgesTab.tsx');
    expect(src).not.toContain('95 SC/day');
    expect(src).not.toContain('/ 95');
    expect(src).not.toContain('days of chores');
  });
});

describe('Manus UX batch', () => {
  test('check-off celebration: claim kind, fires for sent AND queued claims, skippable', () => {
    expect(read('pet/CelebrationOverlay.tsx')).toContain("claim: { emoji: '✅', title: 'Checked off!' }");
    expect(read('pet/CelebrationOverlay.tsx')).toContain('data-testid="celebration-skip"');
    const modal = read('screens/kid/ChoreDetailModal.tsx');
    expect((modal.match(/setCelebrating\('queued'\)/g) ?? []).length).toBe(2);
    expect(modal).toContain("setCelebrating('pending')");
    expect(modal).toContain('kind="claim"');
  });
  test('daily draw card state rule', () => {
    const s = (remaining: number) => ({ dailyFree: { total: 1, used: 1 - remaining, remaining } });
    expect(dailyDrawState(true, s(1), false)).toBe('available');
    expect(dailyDrawState(true, s(0), false)).toBe('used');
    expect(dailyDrawState(false, s(1), false)).toBe('offline');
    expect(dailyDrawState(true, null, true)).toBe('error');
    expect(dailyDrawState(true, null, false)).toBe('loading');
  });
  test('Home has the Daily draw card; the Card Machine no longer has the free spin button', () => {
    expect(read('screens/kid/HomeScreen.tsx')).toContain('<DailyDrawCard');
    const store = read('screens/kid/StoreAndGachaScreen.tsx');
    expect(store).not.toContain('SPIN · FREE');
    expect(store).not.toContain("doDraw('daily')}");
    expect(store).toContain("doDraw('purchased')");
    expect(store).toContain("doDraw('ticket')");
    expect(store).toContain('Exact odds');
    expect(store).toContain('Guaranteed Rare in');
  });
  test('deep link #/store?draw=daily', () => {
    expect(wantsDailyDraw('#/store?draw=daily')).toBe(true);
    expect(wantsDailyDraw('#store?draw=daily')).toBe(true);
    expect(wantsDailyDraw('#/store')).toBe(false);
    expect(wantsDailyDraw('#/home?draw=daily')).toBe(false);
  });
  test('store tab is labeled Shop (it sells outfits, houses and pet treats)', () => {
    const store = read('screens/kid/StoreAndGachaScreen.tsx');
    expect(store).toContain("{ value: 'shop', label: 'Items'");
    expect(store).not.toContain("label: 'Closet'");
  });
});
