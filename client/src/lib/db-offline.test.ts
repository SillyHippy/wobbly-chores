/**
 * Outbox owner-isolation regression tests (Dexie + fake-indexeddb, mocked network).
 *
 *   cd client && bun test src
 *
 * CRITICAL finding being pinned: the outbox had no owner, so one child's queued
 * rewards could be replayed under another child's session.
 */
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { indexedDB as fakeIdb, IDBKeyRange as fakeKeyRange } from 'fake-indexeddb';
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';

(Dexie as any).dependencies.indexedDB = fakeIdb;
(Dexie as any).dependencies.IDBKeyRange = fakeKeyRange;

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
win.location = { search: '' };
(globalThis as any).window = win;
(globalThis as any).localStorage = localStorageStub;
(globalThis as any).document = Object.assign(new EventTarget(), { visibilityState: 'visible' });

interface Call {
  url: string;
  method: string;
  auth: string | null;
  replayOwner: string | null;
}
const calls: Call[] = [];
/** token -> user id, standing in for the server's session table. */
const sessions: Record<string, string> = { wch_a: 'u_a', wch_b: 'u_b' };

(globalThis as any).fetch = async (url: string, init: any) => {
  const headers = init.headers as Record<string, string>;
  const token = (headers.Authorization || '').replace('Bearer ', '');
  const replayOwner = headers['X-Replay-Owner'] ?? null;
  calls.push({ url, method: init.method, auth: token || null, replayOwner });
  const actor = sessions[token];
  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  if (!actor) return reply(401, { error: { code: 'AUTH_REQUIRED', message: 'Please sign in first.' } });
  // Same rule the real server enforces (server/src/app.ts).
  if (replayOwner && replayOwner !== actor) {
    return reply(409, { error: { code: 'OUTBOX_OWNER_MISMATCH', message: 'That saved item belongs to someone else.' } });
  }
  return reply(200, { data: { ok: true, alreadyCheckedIn: false } });
};

function signIn(id: string, token: string) {
  store.set('kc.user', JSON.stringify({ id, username: id, displayName: id, role: 'member', accentColor: '#fff', avatarKey: null, mustChangePin: false, multiPetUnlocked: false }));
  store.set('kc.token', token);
}

let off: typeof import('./db-offline');
let apiMod: typeof import('./api');

beforeAll(async () => {
  apiMod = await import('./api');
  // Discover the real storage keys instead of hard-coding them.
  apiMod.setCachedUser({ id: 'probe' } as any);
  apiMod.setToken('probe');
  const keys = [...store.keys()];
  store.clear();
  (globalThis as any).__keys = keys;

  // A v1 database with a legacy, owner-less outbox row, created BEFORE db-offline loads.
  const legacy = new Dexie('wobbly');
  legacy.version(1).stores({
    meta: 'key',
    me: 'key',
    chores: 'id, roomTag',
    outbox: '++seq, kind, state, nextAttemptAt, createdAt'
  });
  await legacy.table('outbox').add({
    id: 'legacy-1',
    kind: 'checkin',
    label: 'old',
    payload: {},
    idempotencyKey: 'legacy-key-0001',
    createdAt: Date.now(),
    attempts: 0,
    nextAttemptAt: Date.now(),
    state: 'ready'
  });
  legacy.close();

  off = await import('./db-offline');

  // bun executes every test file in one process. If another file imported db-offline
  // first (hunger-band does, via screens/kid/HomeScreen), the `db` singleton was
  // constructed before the fake IDB existed — Dexie snapshots dependencies into
  // _deps at `new Dexie()`, so that instance stays poisoned no matter what the
  // shared `Dexie.dependencies` table says afterwards. Point both the shared table
  // and the poisoned instance's _deps at the fakes, then re-open it so it runs the
  // v2 upgrade against the legacy v1 database exactly like it does in isolation.
  const sharedDeps = (Dexie as any).dependencies;
  sharedDeps.indexedDB = fakeIdb;
  sharedDeps.IDBKeyRange = fakeKeyRange;
  const singleton = off.db as any;
  if (!singleton.idbdb && singleton._deps.indexedDB !== fakeIdb) {
    singleton._deps.indexedDB = fakeIdb;
    singleton._deps.IDBKeyRange = fakeKeyRange;
    singleton.close({ disableAutoOpen: false });
    await singleton.open();
  }
});

function asUser(id: string, token: string) {
  apiMod.setCachedUser({ id, username: id, displayName: id, role: 'member', accentColor: '#fff', avatarKey: null, mustChangePin: false, multiPetUnlocked: false } as any);
  apiMod.setToken(token);
}

beforeEach(() => {
  calls.length = 0;
});

describe('outbox owner isolation', () => {
  test('legacy owner-less rows are purged by the v2 upgrade, never replayed', async () => {
    asUser('u_a', 'wch_a');
    const all = await off.db.outbox.toArray();
    expect(all.find((r) => r.id === 'legacy-1')).toBeUndefined();
    const report = await off.flushOutbox();
    expect(report.sent).toBe(0);
    expect(calls).toHaveLength(0);
  });

  test('enqueue refuses to run with nobody signed in', async () => {
    apiMod.setCachedUser(null);
    apiMod.setToken(null);
    await expect(off.queueCheckIn()).rejects.toThrow(/Sign in/);
  });

  test('rows are stamped with the owning user', async () => {
    asUser('u_a', 'wch_a');
    await off.queueCheckIn();
    const rows = await off.db.outbox.toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0].ownerId).toBe('u_a');
  });

  test('another child signing in on the same device does NOT replay it and cannot see it', async () => {
    asUser('u_b', 'wch_b');
    expect(await off.queuedRows()).toHaveLength(0);
    expect((await off.outboxStats()).pending).toBe(0);
    const report = await off.flushOutbox();
    expect(report.sent).toBe(0);
    expect(calls).toHaveLength(0); // nothing went to the server under B's token
    // A's intent is still safely stored for A.
    expect(await off.db.outbox.count()).toBe(1);
  });

  test('the owner replays it, declaring ownership to the server', async () => {
    asUser('u_a', 'wch_a');
    const report = await off.flushOutbox();
    expect(report.sent).toBe(1);
    expect(calls).toHaveLength(1);
    expect(calls[0].auth).toBe('wch_a');
    expect(calls[0].replayOwner).toBe('u_a');
    expect(await off.db.outbox.count()).toBe(0);
  });

  test('server mismatch (stale local user vs another token) keeps the row and sends nothing twice', async () => {
    asUser('u_a', 'wch_a');
    await off.queueCheckIn();
    // Inconsistent client state: local user says A, but the bearer token is B's.
    apiMod.setToken('wch_b');
    const report = await off.flushOutbox();
    expect(report.sent).toBe(0);
    expect(calls).toHaveLength(1);
    expect(calls[0].replayOwner).toBe('u_a');
    // The server refused with OUTBOX_OWNER_MISMATCH; the intent was neither dropped nor delivered.
    expect(await off.db.outbox.count()).toBe(1);
    await off.clearOutbox();
  });

  test('cached /me and chores are never served to a different user', async () => {
    asUser('u_a', 'wch_a');
    await off.cacheMe({ user: { id: 'u_a' } } as any);
    await off.cacheChores([{ id: 'c1' } as any]);
    expect((await off.readMe())?.me.user.id).toBe('u_a');
    expect((await off.readChores())?.chores).toHaveLength(1);
    asUser('u_b', 'wch_b');
    expect(await off.readMe()).toBeNull();
    expect(await off.readChores()).toBeNull();
  });
});
