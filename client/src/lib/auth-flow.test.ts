/**
 * Client tests for the login rebuild (login-simplification.md T5, T7, T9, T10, T12-T14).
 *
 *   cd client && bun test src
 */
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const store = new Map<string, string>();
const localStorageStub = {
  getItem: (k: string) => (store.has(k) ? (store.get(k) as string) : null),
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k)
};
const win: any = new EventTarget();
win.localStorage = localStorageStub;
win.setTimeout = setTimeout;
win.clearTimeout = clearTimeout;
win.setInterval = setInterval;
win.clearInterval = clearInterval;
win.location = { search: '', hash: '', origin: 'https://chores.example' };
win.history = { replaceState: () => undefined };
(globalThis as any).window = win;
(globalThis as any).localStorage = localStorageStub;
const doc: any = Object.assign(new EventTarget(), { visibilityState: 'visible' });
const docListeners: string[] = [];
const origAdd = doc.addEventListener.bind(doc);
doc.addEventListener = (type: string, ...rest: any[]) => {
  docListeners.push(type);
  return origAdd(type, ...rest);
};
(globalThis as any).document = doc;

interface Call {
  url: string;
  method: string;
  body: any;
}
const calls: Call[] = [];
let nextReply: { status: number; body: unknown } | null = null;
(globalThis as any).fetch = async (url: string, init: any) => {
  calls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : null });
  const reply = nextReply ?? {
    status: 200,
    body: {
      data: {
        token: 'wch_new',
        expiresAt: '2099-01-01T00:00:00.000Z',
        idleLockSeconds: 0,
        username: 'pip',
        user: { id: 'u_new', username: 'pip', displayName: 'Pip', role: 'member', avatarKey: 'av_cat', accentColor: '#fff' },
        requiresPetSetup: true,
        recoveryCodes: ['AAAAA-BBBBB-CCCCC'],
        valid: true,
        role: 'member',
        purpose: 'join',
        suggestedName: 'Tristan'
      }
    }
  };
  nextReply = null;
  return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'content-type': 'application/json' } });
};

let session: typeof import('./session');
let apiMod: typeof import('./api');
let roles: typeof import('./roles');

const result = () => ({
  token: 'wch_kid',
  expiresAt: '2099-01-01T00:00:00.000Z',
  idleLockSeconds: 0,
  user: { id: 'u_kid', username: 'kid', displayName: 'Kid', role: 'member' as const, avatarKey: null, accentColor: '#fff', mustChangePin: false, multiPetUnlocked: false, chatOptIn: false },
  requiresPetSetup: false,
  requiresPinChange: false
});

beforeAll(async () => {
  session = await import('./session');
  apiMod = await import('./api');
  roles = await import('./roles');
});

beforeEach(() => {
  calls.length = 0;
  nextReply = null;
});

describe('persistent session, no routine lock (T12, T13)', () => {
  test('backgrounding the app for 10 minutes never locks it', () => {
    session.installSessionGuards();
    expect(docListeners).not.toContain('visibilitychange');
    session.setSession(result());
    const realNow = Date.now;
    try {
      doc.visibilityState = 'hidden';
      doc.dispatchEvent(new Event('visibilitychange'));
      Date.now = () => realNow() + 10 * 60_000;
      doc.visibilityState = 'visible';
      doc.dispatchEvent(new Event('visibilitychange'));
      win.dispatchEvent(new Event('pointerdown'));
    } finally {
      Date.now = realNow;
    }
    expect(session.getSession().locked).toBe(false);
    expect(session.getSession().idleLockSeconds).toBe(0);
  });

  test('a reload (cold start) restores the same person, unlocked, even with stale old-lock keys on disk', () => {
    session.setSession(result());
    store.set('kc.idleLockSeconds', '90');
    store.set('kc.hiddenAt', String(Date.now() - 3_600_000));
    const s = session.hydrateSession();
    expect(s.token).toBe('wch_kid');
    expect(s.user?.id).toBe('u_kid');
    expect(s.locked).toBe(false);
  });

  test('the explicit manual lock still locks and tells the server', async () => {
    session.setSession(result());
    session.lockSession('manual');
    expect(session.getSession().locked).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(calls.some((c) => c.url.endsWith('/auth/lock') && c.method === 'POST')).toBe(true);
  });

  test('T14: a revoked session (401) drops the device back to the signed-out screen', async () => {
    session.setSession(result());
    nextReply = { status: 401, body: { error: { code: 'AUTH_REQUIRED', message: 'Please sign in first.' } } };
    await expect(apiMod.api.me()).rejects.toBeTruthy();
    expect(session.getSession().token).toBeNull();
    expect(session.getSession().user).toBeNull();
  });

  test('the unlock keypad fits the PIN length the person chose (never the PIN itself)', () => {
    session.setSession(result());
    session.rememberPinLength(8);
    expect(session.getPinLength()).toBe(8);
    expect([...store.values()].some((v) => v === '12345678')).toBe(false);
    session.clearSession();
    expect(session.getPinLength()).toBe(6);
  });
});

describe('children never get admin screens (T10)', () => {
  test('tab gating by role', () => {
    expect(roles.visibleTabs('member')).not.toContain('admin');
    expect(roles.visibleTabs('admin')).toContain('admin');
    expect(roles.visibleTabs('coadmin')).toContain('admin');
    expect(roles.visibleTabs(undefined)).not.toContain('admin');
    expect(roles.resolveTab('admin', 'member')).toBe('home');
    expect(roles.resolveTab('admin', 'coadmin')).toBe('admin');
    expect(roles.canSeeAdmin('member')).toBe(false);
  });

  test('App only mounts the admin dashboard behind the role check; the dashboard has its own member wall', () => {
    const app = readFileSync(join(import.meta.dir, '..', 'App.tsx'), 'utf8');
    expect(app).toContain("const isAdmin = canSeeAdmin(session.user?.role);");
    expect(app).toMatch(/if \(tab === 'admin' && isAdmin\) \{/);
    expect(app.match(/<AdminDashboard/g)?.length).toBe(1);
    const dash = readFileSync(join(import.meta.dir, '..', 'screens', 'admin', 'AdminDashboard.tsx'), 'utf8');
    expect(dash).toContain("if (initialUser.role === 'member') {");
  });
});

describe('signed-out screen has no roster or names (T5)', () => {
  test('no roster call, no household fallback, no face picker', () => {
    const signedOut = readFileSync(join(import.meta.dir, '..', 'screens', 'auth', 'SignedOutScreen.tsx'), 'utf8');
    const login = readFileSync(join(import.meta.dir, '..', 'screens', 'kid', 'LoginScreen.tsx'), 'utf8');
    const app = readFileSync(join(import.meta.dir, '..', 'App.tsx'), 'utf8');
    for (const src of [signedOut, login]) {
      expect(src).not.toMatch(/roster|HOUSEHOLD_FALLBACK|Pick your face|Tristan|Isabella|Jackson|Kimberly/);
    }
    expect(app).not.toMatch(/api\.roster|HOUSEHOLD_FALLBACK/);
    expect(login).not.toMatch(/90 seconds|locks itself/);
  });
});

describe('auth API calls (T3, T7, T9, T24)', () => {
  test('claim sends the setup code + own name + own PIN to /auth/claim and returns the recovery codes', async () => {
    const r = await apiMod.api.claim({ setupCode: 'abcde-fghij', displayName: 'Joe', pin: '864209' });
    const c = calls.at(-1)!;
    expect(c.url).toBe('/api/v1/auth/claim');
    expect(c.body.setupCode).toBe('abcde-fghij');
    expect(c.body.displayName).toBe('Joe');
    expect(c.body.pin).toBe('864209');
    expect(r.token).toBe('wch_new');
    expect(r.recoveryCodes).toEqual(['AAAAA-BBBBB-CCCCC']);
    expect(r.idleLockSeconds).toBe(0);
  });

  test('invite accept never sends a role (the server decides) and lands a normal session', async () => {
    const info = await apiMod.api.checkInvite('ABCDE-FGHIJ-KLMNO');
    expect(calls.at(-1)!.url).toBe('/api/v1/auth/invite/check');
    expect(info.suggestedName).toBe('Tristan');
    const r = await apiMod.api.acceptInvite({ code: 'ABCDE-FGHIJ-KLMNO', displayName: 'Pip', avatarKey: 'av_cat', pin: '270318' });
    const c = calls.at(-1)!;
    expect(c.url).toBe('/api/v1/auth/invite/accept');
    expect(c.body).not.toHaveProperty('role');
    expect(c.body.displayName).toBe('Pip');
    expect(c.body.avatarKey).toBe('av_cat');
    expect(r.user.role).toBe('member');
  });

  test('owner recovery posts to /auth/recover', async () => {
    await apiMod.api.recover({ recoveryCode: 'AAAAA-BBBBB-CCCCC', pin: '739204' });
    expect(calls.at(-1)!.url).toBe('/api/v1/auth/recover');
  });
});

describe('invite links and PIN rules', () => {
  test('invite code is read from the URL fragment only', () => {
    expect(roles.parseInviteCode('#/join?code=ABCDE-FGHIJ-KLMNO')).toBe('ABCDE-FGHIJ-KLMNO');
    expect(roles.parseInviteCode('#/join?code=abcde-fghij-klmno')).toBe('ABCDE-FGHIJ-KLMNO');
    expect(roles.parseInviteCode('#join/ABCDEFGHIJKLMNO')).toBe('ABCDEFGHIJKLMNO');
    expect(roles.parseInviteCode('#/join?code=%3Cscript%3E')).toBeNull();
    expect(roles.parseInviteCode('#/home')).toBeNull();
    expect(roles.isJoinHash('#/join')).toBe(true);
  });

  test('PIN rules mirror the server', () => {
    expect(roles.pinProblem('12345')).toBeTruthy();
    expect(roles.pinProblem('111111')).toBeTruthy();
    expect(roles.pinProblem('123456')).toBeTruthy();
    expect(roles.pinProblem('270318', '270319')).toBeTruthy();
    expect(roles.pinProblem('270318', '270318')).toBeNull();
    expect(roles.pinProblem('2703189911')).toBeNull();
  });
});

describe('join links survive the first render (E2E regression)', () => {
  test('App never rewrites a signed-out #/join hash to #/home before SignedOutScreen reads it', () => {
    const app = readFileSync(join(import.meta.dir, '..', 'App.tsx'), 'utf8');
    expect(app).toMatch(/if \(!session\.user && isJoinHash\(window\.location\.hash\)\) return;\s*writeHash\(tab\);/);
  });
});
