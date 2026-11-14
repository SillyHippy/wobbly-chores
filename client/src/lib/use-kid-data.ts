// Preact hooks that bind the API + Dexie cache + outbox to the kid screens.

import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { api, errorMessage, isSessionLocked, type Chore } from './api';
import {
  flushOutbox,
  onOutboxChange,
  onOutboxResult,
  outboxStats,
  queuedChoreIds,
  readChores,
  readMe,
  cacheMe,
  cacheChores,
  type OutboxStats
} from './db-offline';
import { getSession, subscribeSession, type SessionState } from './session';
import type { MePayload } from './types';

/* ---------------------------------------------------------------- session */

export function useSession(): SessionState {
  const [session, setSession] = useState<SessionState>(() => getSession());
  useEffect(() => subscribeSession(setSession), []);
  return session;
}

/* ------------------------------------------------------------------ online */

export function useOnline(): boolean {
  const [online, setOnline] = useState<boolean>(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    const net = (e: Event) => setOnline(Boolean((e as CustomEvent).detail));
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    window.addEventListener('kc:network', net);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
      window.removeEventListener('kc:network', net);
    };
  }, []);
  return online;
}

/* ------------------------------------------------------------------ outbox */

export interface UseOutbox extends OutboxStats {
  online: boolean;
  flush: () => Promise<void>;
  queued: Set<string>;
}

export function useOutbox(): UseOutbox {
  const online = useOnline();
  const [stats, setStats] = useState<OutboxStats>({ pending: 0, inflight: 0, oldestAt: null, failed: 0 });
  const [queued, setQueued] = useState<Set<string>>(new Set());

  const refreshQueued = useCallback(() => {
    void queuedChoreIds().then(setQueued).catch(() => undefined);
  }, []);

  useEffect(() => {
    void outboxStats().then(setStats).catch(() => undefined);
    refreshQueued();
    const off = onOutboxChange((next) => {
      setStats(next);
      refreshQueued();
    });
    return off;
  }, [refreshQueued]);

  const flush = useCallback(async () => {
    const report = await flushOutbox();
    setStats(await outboxStats());
    refreshQueued();
    if (report.sent) window.dispatchEvent(new CustomEvent('kc:toast', { detail: { message: `Sent ${report.sent} saved ${report.sent === 1 ? 'thing' : 'things'}!`, tone: 'success' } }));
  }, [refreshQueued]);

  return { ...stats, online, flush, queued };
}

/* --------------------------------------------------------------------- /me */

export interface UseMe {
  me: MePayload | null;
  loading: boolean;
  offline: boolean;
  stale: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  patch: (updater: (prev: MePayload) => MePayload) => void;
  setMe: (me: MePayload) => void;
}

export function useMe(options: { enabled?: boolean } = {}): UseMe {
  const enabled = options.enabled !== false;
  const session = useSession();
  const [me, setMeState] = useState<MePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    const cached = await readMe();
    if (cached && mounted.current) {
      // cachedAt is the truth stamp: the cached payload may be older than a
      // screen's local edit, so it must never win a freshness race (item 13).
      setMeState({ ...cached.me, syncedAt: cached.cachedAt });
      setStale(cached.stale);
      setLoading(false);
    }
    if (!session.token) {
      setLoading(false);
      return;
    }
    try {
      const fresh = await api.me();
      await cacheMe(fresh);
      if (!mounted.current) return;
      setMeState(fresh);
      setStale(false);
      setOffline(false);
      setError(null);
    } catch (err) {
      if (!mounted.current) return;
      if (isSessionLocked(err)) {
        setOffline(false);
        setError(null);
      } else {
        setError(errorMessage(err));
        if (!cached) setOffline(true);
      }
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [enabled, session.token]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onFlush = () => void refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) void refresh();
    };
    window.addEventListener('kc:outbox-flushed', onFlush);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('kc:outbox-flushed', onFlush);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  const patch = useCallback((updater: (prev: MePayload) => MePayload) => {
    setMeState((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      void cacheMe(next);
      return { ...next, syncedAt: Date.now() };
    });
  }, []);

  const setMe = useCallback((next: MePayload) => {
    setMeState({ ...next, syncedAt: Date.now() });
    void cacheMe(next);
  }, []);

  return useMemo(
    () => ({ me, loading, offline, stale, error, refresh, patch, setMe }),
    [me, loading, offline, stale, error, refresh, patch, setMe]
  );
}

/* ------------------------------------------------------------------ chores */

export interface UseChores {
  chores: Chore[];
  loading: boolean;
  stale: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  patchChore: (id: string, updater: (chore: Chore) => Chore) => void;
  localDay: string | null;
}

export function useChores(params: { due?: 'today' | 'all'; room?: string; enabled?: boolean } = {}): UseChores {
  const { due = 'all', room, enabled = true } = params;
  const session = useSession();
  const [chores, setChores] = useState<Chore[]>([]);
  const [loading, setLoading] = useState(true);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [localDay, setLocalDay] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    const cached = await readChores();
    if (cached) {
      setChores(cached.chores);
      setStale(cached.stale);
      setLoading(false);
    }
    if (!session.token) {
      setLoading(false);
      return;
    }
    try {
      const res = await api.chores({ due, room, limit: 100 });
      await cacheChores(res.chores);
      setChores(res.chores);
      setLocalDay(res.localDay);
      setStale(false);
      setError(null);
    } catch (err) {
      if (isSessionLocked(err)) {
        setError(null);
      } else {
        setError(errorMessage(err));
        if (cached) setStale(true);
      }
    } finally {
      setLoading(false);
    }
  }, [enabled, due, room, session.token]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onFlush = () => void refresh();
    window.addEventListener('kc:outbox-flushed', onFlush);
    return () => window.removeEventListener('kc:outbox-flushed', onFlush);
  }, [refresh]);

  const patchChore = useCallback((id: string, updater: (chore: Chore) => Chore) => {
    setChores((prev) => {
      const next = prev.map((c) => (c.id === id ? updater(c) : c));
      void cacheChores(next);
      return next;
    });
  }, []);

  return useMemo(
    () => ({ chores, loading, stale, error, refresh, patchChore, localDay }),
    [chores, loading, stale, error, refresh, patchChore, localDay]
  );
}

/* -------------------------------------------------------------- outbox toasts */

export interface ToastMessage {
  id: string;
  message: string;
  tone: 'success' | 'info' | 'warn';
}

/** App-wide toasts (also fed by outbox replay results). */
export function useToasts(): { toasts: ToastMessage[]; push: (message: string, tone?: ToastMessage['tone']) => void; dismiss: (id: string) => void } {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const push = useCallback((message: string, tone: ToastMessage['tone'] = 'info') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4200);
  }, []);
  const dismiss = useCallback((id: string) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);

  useEffect(() => {
    const onToast = (e: Event) => {
      const detail = (e as CustomEvent).detail as { message?: string; tone?: ToastMessage['tone'] };
      if (detail?.message) push(detail.message, detail.tone ?? 'info');
    };
    const offResult = onOutboxResult((r) => push(r.message ?? r.label, r.ok ? 'success' : 'warn'));
    window.addEventListener('kc:toast', onToast);
    return () => {
      window.removeEventListener('kc:toast', onToast);
      offResult();
    };
  }, [push]);

  return { toasts, push, dismiss };
}
