// Session state + background auto-lock.
//
// Rules (SPEC §2): one signed session per user on any device, no device binding,
// and the session auto-locks when the app is backgrounded past a grace window
// (default 90s) so a sibling can't ride someone else's session.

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
export const DEFAULT_GRACE_SECONDS = 90;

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
    idleLockSeconds: readNum(IDLE_KEY, DEFAULT_GRACE_SECONDS),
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
  write(IDLE_KEY, String(result.idleLockSeconds || DEFAULT_GRACE_SECONDS));
  write(HIDDEN_KEY, null);
  state = {
    token: result.token,
    user: result.user,
    expiresAt: result.expiresAt,
    idleLockSeconds: result.idleLockSeconds || DEFAULT_GRACE_SECONDS,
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
  state = { token: null, user: null, expiresAt: null, idleLockSeconds: state.idleLockSeconds, locked: false, ready: true };
  emit();
}

/** Lock locally (immediately) and tell the server when we can. */
export function lockSession(reason: 'idle' | 'manual' | 'expired' = 'idle'): void {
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

/* --------------------------------------------------------- background guards */

let guardsInstalled = false;

/**
 * Wire the auto-lock clock. Returns a cleanup function (mostly for tests).
 * The grace window is deliberately generous: 90s covers "switched to Music".
 */
export function installSessionGuards(): () => void {
  if (guardsInstalled) return () => undefined;
  guardsInstalled = true;

  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      write(HIDDEN_KEY, String(Date.now()));
      return;
    }
    const hiddenAt = Number(read(HIDDEN_KEY) ?? 0);
    write(HIDDEN_KEY, null);
    if (!state.token || state.locked) return;
    const grace = (state.idleLockSeconds || DEFAULT_GRACE_SECONDS) * 1000;
    if (hiddenAt && Date.now() - hiddenAt >= grace) {
      lockSession('idle');
    }
  };

  const onGesture = () => {
    // A gesture means someone is present; it never unlocks, it only stops the
    // "was hidden" clock from firing after a quick app switch.
    const hiddenAt = Number(read(HIDDEN_KEY) ?? 0);
    if (hiddenAt && Date.now() - hiddenAt < (state.idleLockSeconds || DEFAULT_GRACE_SECONDS) * 1000) {
      write(HIDDEN_KEY, null);
    }
  };

  const offLocked = onSessionLocked(() => {
    // Server said 423 — adopt the lock, keep the token for unlock.
    if (!state.locked) {
      state = { ...state, locked: true };
      write(LOCKED_KEY, '1');
      emit();
    }
  });

  const offExpired = onSessionExpired(() => {
    clearSession();
  });

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture);

  return () => {
    guardsInstalled = false;
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pointerdown', onGesture);
    window.removeEventListener('keydown', onGesture);
    offLocked();
    offExpired();
  };
}

/** For tests / "sign out" screens. */
export function resetSessionForTests(): void {
  state = { token: null, user: null, expiresAt: null, idleLockSeconds: DEFAULT_GRACE_SECONDS, locked: false, ready: true };
  emit();
}
