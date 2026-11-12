// Session state.
//
// Rules (login-simplification.md §6.4, Joe-approved): each person signs in once on
// their own device and stays signed in; reopening the app goes straight to their own
// dashboard. There is NO routine background lock (the old 90s grace timer is gone).
// The explicit manual lock button stays, and a server 423 is still honoured.

import {
  api,
  getCachedUser,
  getToken,
  isSessionLocked,
  onSessionExpired,
  onSessionLocked,
  setCachedUser,
  setToken,
  type LoginResult
} from './api';
import type { UserSummary } from './types';

const LOCKED_KEY = 'kc.locked';
const HIDDEN_KEY = 'kc.hiddenAt';
const IDLE_KEY = 'kc.idleLockSeconds';
const STATE_EVENT = 'kc:session';

export const PIN_LENGTH = 6;
/** Kept for API compatibility; 0 means "never lock in the background". */
export const DEFAULT_GRACE_SECONDS = 0;
const PIN_LEN_KEY = 'kc.pinLen';

/** Length of this person's own PIN, so the manual-unlock keypad fits it (never the PIN itself). */
export function getPinLength(): number {
  const n = Number(read(PIN_LEN_KEY));
  return Number.isInteger(n) && n >= 6 && n <= 12 ? n : PIN_LENGTH;
}

export function rememberPinLength(len: number): void {
  if (Number.isInteger(len) && len >= 6 && len <= 12) write(PIN_LEN_KEY, String(len));
}

export interface SessionState {
  token: string | null;
  user: UserSummary | null;
  expiresAt: string | null;
  idleLockSeconds: number;
  locked: boolean;
  /** False until hydrateSession() has run — screens should show a splash, not login. */
  ready: boolean;
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value == null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

function readNum(key: string, fallback: number): number {
  const raw = read(key);
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function initial(): SessionState {
  const token = getToken();
  return {
    token,
    user: getCachedUser(),
    expiresAt: read('kc.expiresAt'),
    idleLockSeconds: 0,
    locked: Boolean(token) && read(LOCKED_KEY) === '1',
    ready: false
  };
}

let state: SessionState = initial();
const listeners = new Set<(s: SessionState) => void>();

function emit(): void {
  for (const fn of listeners) {
    try {
      fn(state);
    } catch {
      /* a bad subscriber must not break auth */
    }
  }
  window.dispatchEvent(new CustomEvent<SessionState>(STATE_EVENT, { detail: state }));
}

export function getSession(): SessionState {
  return state;
}

export function subscribeSession(fn: (s: SessionState) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function onSessionChange(fn: (s: SessionState) => void): () => void {
  const handler = (e: Event) => fn((e as CustomEvent<SessionState>).detail);
  window.addEventListener(STATE_EVENT, handler);
  return () => window.removeEventListener(STATE_EVENT, handler);
}

export function hydrateSession(): SessionState {
  state = { ...initial(), ready: true };
  emit();
  return state;
}

export function setSession(result: LoginResult): SessionState {
  setToken(result.token);
  setCachedUser(result.user);
  write('kc.expiresAt', result.expiresAt);
  write(LOCKED_KEY, '0');
  write(IDLE_KEY, '0');
  write(HIDDEN_KEY, null);
  state = {
    token: result.token,
    user: result.user,
    expiresAt: result.expiresAt,
    idleLockSeconds: 0,
    locked: false,
    ready: true
  };
  emit();
  return state;
}

export function updateSessionUser(user: UserSummary): void {
  setCachedUser(user);
  state = { ...state, user };
  emit();
}

export function clearSession(options: { revoke?: boolean } = {}): void {
  if (options.revoke) void api.logout().catch(() => undefined);
  setToken(null);
  setCachedUser(null);
  write('kc.expiresAt', null);
  write(LOCKED_KEY, null);
  write(HIDDEN_KEY, null);
  write(PIN_LEN_KEY, null);
  state = { token: null, user: null, expiresAt: null, idleLockSeconds: state.idleLockSeconds, locked: false, ready: true };
  emit();
}

/** Explicit "hide my screen" lock: locally at once, and on the server when we can. */
export function lockSession(reason: 'manual' | 'expired' = 'manual'): void {
  if (!state.token || state.locked) return;
  state = { ...state, locked: true };
  write(LOCKED_KEY, '1');
  write(HIDDEN_KEY, null);
  emit();
  if (reason !== 'expired' && navigator.onLine !== false) {
    void api.lock().catch(() => undefined);
  }
}

export async function unlockSession(pin: string): Promise<SessionState> {
  const res = await api.unlock(pin);
  setToken(res.token);
  write('kc.expiresAt', res.expiresAt);
  write(LOCKED_KEY, '0');
  write(HIDDEN_KEY, null);
  state = { ...state, token: res.token, expiresAt: res.expiresAt, locked: false, ready: true };
  emit();
  return state;
}

/** Called by the login screen after a fresh sign-in. */
export function needsPetSetup(user: UserSummary | null = state.user): boolean {
  return Boolean(user) && !read('kc.hasPet');
}

export function markPetSetup(hasPet: boolean): void {
  write('kc.hasPet', hasPet ? '1' : '0');
}

/* ---------------------------------------------------------- session guards */

let guardsInstalled = false;

/**
 * Wire session-wide listeners. There is deliberately NO visibilitychange timer:
 * backgrounding the app never locks it (login-simplification.md T13). We only adopt
 * a server-side 423 (manual lock from another tab) and clear an expired/revoked
 * session so a revoked device falls back to the signed-out screen (T14).
 */
export function installSessionGuards(): () => void {
  if (guardsInstalled) return () => undefined;
  guardsInstalled = true;
  write(HIDDEN_KEY, null);

  const offLocked = onSessionLocked(() => {
    if (!state.locked && state.token) {
      state = { ...state, locked: true };
      write(LOCKED_KEY, '1');
      emit();
    }
  });

  const offExpired = onSessionExpired(() => {
    clearSession();
  });

  return () => {
    guardsInstalled = false;
    offLocked();
    offExpired();
  };
}

/** For tests / "sign out" screens. */
export function resetSessionForTests(): void {
  state = { token: null, user: null, expiresAt: null, idleLockSeconds: DEFAULT_GRACE_SECONDS, locked: false, ready: true };
  emit();
}
