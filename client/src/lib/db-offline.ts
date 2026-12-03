// Offline store (Dexie/IndexedDB): read cache for /me + /chores, and a durable
// outbox of kid intents (claim / check-in / care / code / store) that replays
// automatically when the device comes back online or the app is foregrounded.
//
// The client never merges balances. It caches what the server said and replays
// intents; the server decides the outcome.

import Dexie, { type Table } from 'dexie';
import {
  api,
  ApiError,
  OfflineError,
  isOffline,
  newIdempotencyKey,
  getCachedUser,
  registerReplayOwner,
  releaseReplayOwner,
  type Chore,
  type ClaimSubmission
} from './api';
import type { MePayload } from './types';

/* ------------------------------------------------------------------ schema */

export interface MeRow {
  key: 'me';
  /** User this cache belongs to; never served to a different signed-in user. */
  ownerId?: string;
  data: MePayload;
  cachedAt: number;
}

export interface ChoreRow {
  id: string;
  data: Chore;
  cachedAt: number;
}

export interface MetaRow {
  key: string;
  value: unknown;
  updatedAt: number;
}

export type OutboxKind = 'claim' | 'checkin' | 'care' | 'code' | 'store';

export interface OutboxRow {
  seq?: number;
  /** UUID — also the Idempotency-Key, stable across every retry. */
  id: string;
  /** User id that queued this intent. Replayed ONLY for that authenticated user. */
  ownerId: string;
  kind: OutboxKind;
  label: string;
  choreId?: string | null;
  payload: Record<string, unknown>;
  idempotencyKey: string;
  createdAt: number;
  attempts: number;
  nextAttemptAt: number;
  lastError?: string | null;
  state: 'ready' | 'inflight';
}

class WobblyDB extends Dexie {
  meta!: Table<MetaRow, string>;
  me!: Table<MeRow, string>;
  chores!: Table<ChoreRow, string>;
  outbox!: Table<OutboxRow, number>;

  constructor() {
    super('wobbly');
    this.version(1).stores({
      meta: 'key',
      me: 'key',
      chores: 'id, roomTag',
      outbox: '++seq, kind, state, nextAttemptAt, createdAt'
    });
    // v2: outbox rows carry an owner. Rows queued before ownership existed cannot be
    // attributed to anyone, so they are removed instead of risking a cross-child replay;
    // the per-user /me cache is dropped for the same reason.
    this.version(2)
      .stores({
        meta: 'key',
        me: 'key',
        chores: 'id, roomTag',
        outbox: '++seq, ownerId, kind, state, nextAttemptAt, createdAt'
      })
      .upgrade(async (tx) => {
        await tx.table('outbox').filter((r: { ownerId?: string }) => !r.ownerId).delete();
        await tx.table('me').clear();
        await tx.table('chores').clear();
      });
  }
}

export const db = new WobblyDB();

/** IndexedDB is unavailable in some private modes — degrade to memory, never crash. */
let idbOk = true;
const memoryMe: { value: MeRow | null } = { value: null };
const memoryChores = new Map<string, ChoreRow>();
const memoryOutbox = new Map<number, OutboxRow>();
let memorySeq = 0;

function guard<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  return fn().catch(() => {
    idbOk = false;
    return fallback;
  });
}

/** The signed-in user id, or null when nobody is signed in. */
export function currentOwnerId(): string | null {
  return getCachedUser()?.id ?? null;
}

export function isCacheAvailable(): boolean {
  return idbOk;
}

/* ------------------------------------------------------------------- cache */

const DAY_MS = 24 * 60 * 60 * 1000;

export async function cacheMe(me: MePayload): Promise<void> {
  const row: MeRow = { key: 'me', ownerId: me.user?.id ?? currentOwnerId() ?? undefined, data: me, cachedAt: Date.now() };
  memoryMe.value = row;
  await guard(() => db.me.put(row), undefined);
}

export async function readMe(): Promise<{ me: MePayload; cachedAt: number; stale: boolean } | null> {
  const row = memoryMe.value ?? (await guard(() => db.me.get('me'), undefined));
  if (!row) return null;
  // Cache isolation: another child's cached /me is never shown to this session.
  const owner = currentOwnerId();
  if (!owner || row.ownerId !== owner) return null;
  memoryMe.value = row;
  return { me: row.data, cachedAt: row.cachedAt, stale: Date.now() - row.cachedAt > DAY_MS };
}

export async function cacheChores(chores: Chore[]): Promise<void> {
  const now = Date.now();
  const rows = chores.map((c) => ({ id: c.id, data: c, cachedAt: now }));
  memoryChores.clear();
  rows.forEach((r) => memoryChores.set(r.id, r));
  await setMeta('choresOwner', currentOwnerId());
  await guard(async () => {
    await db.transaction('rw', db.chores, async () => {
      await db.chores.clear();
      await db.chores.bulkPut(rows);
    });
  }, undefined);
}

export async function readChores(): Promise<{ chores: Chore[]; cachedAt: number; stale: boolean } | null> {
  let rows = await guard(() => db.chores.toArray(), [] as ChoreRow[]);
  if (!rows.length && memoryChores.size) rows = Array.from(memoryChores.values());
  if (!rows.length) return null;
  const owner = currentOwnerId();
  if (!owner || (await getMeta<string>('choresOwner')) !== owner) return null;
  const cachedAt = Math.max(...rows.map((r) => r.cachedAt));
  return { chores: rows.map((r) => r.data), cachedAt, stale: Date.now() - cachedAt > DAY_MS };
}

export async function cacheAge(): Promise<number | null> {
  const me = await readMe();
  const chores = await readChores();
  const stamps = [me?.cachedAt, chores?.cachedAt].filter((n): n is number => typeof n === 'number');
  if (!stamps.length) return null;
  return Date.now() - Math.min(...stamps);
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  memoryMeta.set(key, value);
  await guard(() => db.meta.put({ key, value, updatedAt: Date.now() }), undefined);
}

const memoryMeta = new Map<string, unknown>();

export async function getMeta<T>(key: string): Promise<T | null> {
  if (memoryMeta.has(key)) return memoryMeta.get(key) as T;
  const row = await guard(() => db.meta.get(key), undefined);
  if (!row) return null;
  memoryMeta.set(key, row.value);
  return row.value as T;
}

export async function clearCache(): Promise<void> {
  memoryMe.value = null;
  memoryChores.clear();
  memoryMeta.clear();
  await guard(async () => {
    await db.transaction('rw', db.me, db.chores, db.meta, async () => {
      await db.me.clear();
      await db.chores.clear();
      await db.meta.clear();
    });
  }, undefined);
}

/* ------------------------------------------------------------------ outbox */

const OUTBOX_EVENT = 'kc:outbox';
const RESULT_EVENT = 'kc:outbox-result';

const PRIORITY: Record<OutboxKind, number> = { claim: 0, checkin: 1, care: 2, code: 3, store: 4 };

/** Conflicts that mean "the world already moved on" — drop and reconcile from /me. */
const DROPPABLE = new Set([
  'CLAIM_ALREADY_OPEN',
  'CHORE_ALREADY_PAID',
  'CLAIM_PENALTY_UNSETTLED',
  'CLAIM_MAX_SENDBACKS',
  'CLAIM_NOT_PENDING',
  'CODE_ALREADY_REDEEMED',
  'CODE_EXPIRED',
  'CODE_EXHAUSTED',
  'DRAW_DAILY_CAP',
  'DRAW_NO_TICKETS',
  'INSUFFICIENT_SC',
  'PRIZE_OUT_OF_STOCK',
  'PRIZE_LIMIT_REACHED',
  'TIER_REQUIRED'
]);

export interface OutboxStats {
  pending: number;
  inflight: number;
  oldestAt: number | null;
  failed: number;
}

export interface FlushReport {
  sent: number;
  dropped: number;
  retried: number;
  remaining: number;
  reason?: 'offline' | 'locked' | 'busy';
}

export interface OutboxResult {
  ok: boolean;
  kind: OutboxKind;
  label: string;
  message?: string;
  code?: string;
}

/** Queue one offline mutation. The key is generated once, here, and reused on every retry. */
export async function enqueue(input: {
  kind: OutboxKind;
  label: string;
  payload: Record<string, unknown>;
  choreId?: string | null;
}): Promise<OutboxRow> {
  const ownerId = currentOwnerId();
  if (!ownerId) throw new Error('Sign in before saving something to send later.');
  const now = Date.now();
  const row: OutboxRow = {
    id: newIdempotencyKey(),
    ownerId,
    kind: input.kind,
    label: input.label,
    choreId: input.choreId ?? null,
    payload: input.payload,
    idempotencyKey: newIdempotencyKey(),
    createdAt: now,
    attempts: 0,
    nextAttemptAt: now,
    lastError: null,
    state: 'ready'
  };
  if (!idbOk) {
    const seq = ++memorySeq;
    memoryOutbox.set(seq, { ...row, seq });
  } else {
    const seq = await db.outbox.add(row);
    row.seq = seq as number;
  }
  await emitStats();
  return row;
}

/** Every stored row regardless of owner (maintenance only; never replayed from here). */
async function allRows(): Promise<OutboxRow[]> {
  const rows = await guard(() => db.outbox.toArray(), [] as OutboxRow[]);
  return rows.length ? rows : Array.from(memoryOutbox.values());
}

/** Rows owned by the CURRENT signed-in user only. */
export async function queuedRows(): Promise<OutboxRow[]> {
  const owner = currentOwnerId();
  if (!owner) return [];
  const all = (await allRows()).filter((r) => r.ownerId === owner);
  return all.sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind] || (a.seq ?? 0) - (b.seq ?? 0));
}

export async function outboxStats(): Promise<OutboxStats> {
  const rows = await queuedRows();
  return {
    pending: rows.length,
    inflight: rows.filter((r) => r.state === 'inflight').length,
    oldestAt: rows.length ? Math.min(...rows.map((r) => r.createdAt)) : null,
    failed: 0
  };
}

/** Chore ids with a queued claim — the board shows "Saved · will send" on these. */
export async function queuedChoreIds(): Promise<Set<string>> {
  const rows = await queuedRows();
  return new Set(rows.filter((r) => r.kind === 'claim' && r.choreId).map((r) => r.choreId as string));
}

async function removeRow(row: OutboxRow): Promise<void> {
  if (row.seq != null) memoryOutbox.delete(row.seq);
  if (idbOk && row.seq != null) await guard(() => db.outbox.delete(row.seq as number), undefined);
}

async function putRow(row: OutboxRow): Promise<void> {
  if (row.seq != null) memoryOutbox.set(row.seq, row);
  if (idbOk && row.seq != null) await guard(() => db.outbox.put(row), undefined);
}

async function emitStats(): Promise<void> {
  const stats = await outboxStats();
  window.dispatchEvent(new CustomEvent<OutboxStats>(OUTBOX_EVENT, { detail: stats }));
}

function emitResult(result: OutboxResult): void {
  window.dispatchEvent(new CustomEvent<OutboxResult>(RESULT_EVENT, { detail: result }));
}

export function onOutboxChange(fn: (stats: OutboxStats) => void): () => void {
  const handler = (e: Event) => fn((e as CustomEvent<OutboxStats>).detail);
  window.addEventListener(OUTBOX_EVENT, handler);
  return () => window.removeEventListener(OUTBOX_EVENT, handler);
}

export function onOutboxResult(fn: (result: OutboxResult) => void): () => void {
  const handler = (e: Event) => fn((e as CustomEvent<OutboxResult>).detail);
  window.addEventListener(RESULT_EVENT, handler);
  return () => window.removeEventListener(RESULT_EVENT, handler);
}

async function execute(row: OutboxRow): Promise<void> {
  switch (row.kind) {
    case 'claim': {
      const payload = row.payload as unknown as ClaimSubmission;
      const res = await api.submitClaim(payload, row.idempotencyKey);
      emitResult({ ok: true, kind: row.kind, label: row.label, message: res.message ?? `${row.label} sent!` });
      return;
    }
    case 'checkin': {
      await api.checkIn(row.idempotencyKey);
      emitResult({ ok: true, kind: row.kind, label: row.label, message: 'Checked in! Your streak kept going.' });
      return;
    }
    case 'care': {
      await api.care(
        String(row.payload.petId ?? ''),
        (row.payload.kind as 'pet' | 'play' | 'snack' | 'feed') ?? 'pet',
        row.payload.itemId ? String(row.payload.itemId) : undefined,
        row.idempotencyKey
      );
      emitResult({ ok: true, kind: row.kind, label: row.label, message: 'Your pet got the love.' });
      return;
    }
    case 'code': {
      await api.redeemCode(String(row.payload.code ?? ''), row.idempotencyKey);
      emitResult({ ok: true, kind: row.kind, label: row.label, message: 'Treasure found!' });
      return;
    }
    case 'store': {
      await api.redeemPrize(
        String(row.payload.prizeId ?? ''),
        row.payload.note ? String(row.payload.note) : undefined,
        row.idempotencyKey
      );
      emitResult({ ok: true, kind: row.kind, label: row.label, message: 'Request sent!' });
      return;
    }
  }
}

let flushing = false;

/**
 * Replay the queue FIFO (claims → check-ins → care → codes → store).
 * Safe to call as often as you like: single-flight, offline-aware, idempotent.
 */
export async function flushOutbox(): Promise<FlushReport> {
  if (flushing) return { sent: 0, dropped: 0, retried: 0, remaining: 0, reason: 'busy' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { sent: 0, dropped: 0, retried: 0, remaining: (await queuedRows()).length, reason: 'offline' };
  }

  flushing = true;
  let sent = 0;
  let dropped = 0;
  let retried = 0;

  try {
    // Anything older than a day is dead for every owner (API §17).
    for (const stale of await allRows()) {
      if (Date.now() - stale.createdAt > DAY_MS && stale.ownerId !== currentOwnerId()) await removeRow(stale);
    }
    const owner = currentOwnerId();
    if (!owner) return { sent: 0, dropped: 0, retried: 0, remaining: 0, reason: 'locked' };
    const rows = await queuedRows();
    for (const row of rows) {
      if (row.ownerId !== owner) continue; // defence in depth: never replay another user's row
      // A queued chore claim older than a day is worse than none (API §17).
      if (Date.now() - row.createdAt > DAY_MS) {
        await removeRow(row);
        dropped += 1;
        emitResult({ ok: false, kind: row.kind, label: row.label, message: 'That one got too old — grab it again!' });
        continue;
      }
      if (row.nextAttemptAt > Date.now()) {
        retried += 1;
        continue;
      }

      row.state = 'inflight';
      await putRow(row);
      registerReplayOwner(row.idempotencyKey, row.ownerId);
      try {
        await execute(row);
        await removeRow(row);
        sent += 1;
      } catch (err) {
        row.state = 'ready';
        if (err instanceof ApiError && err.code === 'OUTBOX_OWNER_MISMATCH') {
          // Session belongs to someone else: hold the row for its owner, stop replaying.
          await putRow(row);
          break;
        }
        if (isOffline(err)) {
          await putRow(row);
          break; // still offline — stop hammering
        }
        if (err instanceof ApiError) {
          if (err.status === 423 || err.status === 401) {
            await putRow(row);
            break; // locked session: hold the queue, don't lose it
          }
          if (DROPPABLE.has(err.code)) {
            await removeRow(row);
            dropped += 1;
            emitResult({ ok: false, kind: row.kind, label: row.label, message: err.message, code: err.code });
            continue;
          }
          if (err.status >= 500 || err.status === 429 || err.status === 408) {
            row.attempts += 1;
            const wait = Math.min(300, Math.pow(1.8, row.attempts) * 2) * 1000;
            row.nextAttemptAt = Date.now() + (err.retryAfterSeconds ? err.retryAfterSeconds * 1000 : wait);
            row.lastError = err.message;
            await putRow(row);
            retried += 1;
            continue;
          }
          // Other 4xx: the intent is not valid any more. Drop and tell the kid.
          await removeRow(row);
          dropped += 1;
          emitResult({ ok: false, kind: row.kind, label: row.label, message: err.message, code: err.code });
          continue;
        }
        // Unknown error — retry with backoff, never lose the intent.
        row.attempts += 1;
        row.nextAttemptAt = Date.now() + Math.min(300, Math.pow(1.8, row.attempts) * 2) * 1000;
        row.lastError = err instanceof Error ? err.message : 'unknown';
        await putRow(row);
        retried += 1;
      } finally {
        releaseReplayOwner(row.idempotencyKey);
      }
    }
  } finally {
    flushing = false;
    await emitStats();
  }

  const remaining = (await queuedRows()).length;
  return { sent, dropped, retried, remaining };
}

export async function clearOutbox(): Promise<void> {
  memoryOutbox.clear();
  await guard(() => db.outbox.clear(), undefined);
  await emitStats();
}

/* ------------------------------------------------------------- auto replay */

let started = false;
let intervalId: number | null = null;

/**
 * Attach the auto-replay triggers: `online`, app foreground, and a 60s tick.
 * Idempotent — calling twice does not double-bind.
 */
export function startOfflineSync(): () => void {
  if (started) return stopOfflineSync;
  started = true;

  const run = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    void flushOutbox().then((report) => {
      if (report.sent) window.dispatchEvent(new CustomEvent('kc:outbox-flushed', { detail: report }));
    });
  };

  const onOnline = () => {
    window.dispatchEvent(new CustomEvent('kc:network', { detail: true }));
    run();
  };
  const onOffline = () => window.dispatchEvent(new CustomEvent('kc:network', { detail: false }));
  const onVisible = () => {
    if (document.visibilityState === 'visible') run();
  };

  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisible);
  intervalId = window.setInterval(run, 60_000);

  // Fire once on install, after the first paint.
  window.setTimeout(run, 1200);

  return stopOfflineSync;
}

export function stopOfflineSync(): void {
  if (!started) return;
  started = false;
  if (intervalId != null) window.clearInterval(intervalId);
  intervalId = null;
}

/* -------------------------------------------------------- helpers for screens */

/** Queue a claim when offline (or when the network dies mid-submit). */
export async function queueClaim(label: string, submission: ClaimSubmission): Promise<void> {
  await enqueue({
    kind: 'claim',
    label,
    choreId: submission.choreId,
    payload: { ...submission, createdOffline: true }
  });
}

export async function queueCheckIn(): Promise<void> {
  await enqueue({ kind: 'checkin', label: 'Daily check-in', payload: {} });
}

export async function queueCare(petId: string, kind: 'pet' | 'play' | 'snack' | 'feed' | 'rest', label: string, itemId?: string): Promise<void> {
  await enqueue({ kind: 'care', label, payload: { petId, kind, itemId } });
}

export async function queueCode(code: string): Promise<void> {
  await enqueue({ kind: 'code', label: 'Secret code', payload: { code } });
}

export async function queueStore(prizeId: string, label: string, note?: string): Promise<void> {
  await enqueue({ kind: 'store', label, payload: { prizeId, note } });
}

export { OfflineError };
