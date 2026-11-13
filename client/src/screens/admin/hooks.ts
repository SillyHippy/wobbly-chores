import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { ApiError, errorMessage, isFallbackError, PREVIEW_MODE, type AdminApi } from './api';
import { demoRooms } from './demo';
import type { RoomOption } from './types';

export interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
  demo: boolean;
  error: string | null;
}

/**
 * Loads once. Fixtures are used ONLY in explicit `?preview=1` mode; on a normal
 * load every failure surfaces in `error`. Keeps the last good data visible while reloading (admin rows should never
 * blink to an empty table).
 */
export function useAsync<T>(loader: () => Promise<T>, deps: unknown[], fallback?: T) {
  const [state, setState] = useState<AsyncState<T>>({
    data: PREVIEW_MODE ? fallback : undefined,
    loading: true,
    demo: false,
    error: null
  });
  const runId = useRef(0);

  const load = useCallback(() => {
    const id = runId.current + 1;
    runId.current = id;
    setState((previous) => ({ ...previous, loading: true, error: null }));
    loader()
      .then((data) => {
        if (id !== runId.current) return;
        setState({ data, loading: false, demo: false, error: null });
      })
      .catch((error: unknown) => {
        if (id !== runId.current) return;
        if (fallback !== undefined && isFallbackError(error)) {
          setState({ data: fallback, loading: false, demo: true, error: null });
        } else {
          setState((previous) => ({ ...previous, loading: false, error: errorMessage(error) }));
        }
      });
  }, deps);

  useEffect(() => {
    load();
    return () => {
      runId.current += 1;
    };
  }, [load]);

  const setData = useCallback((updater: T | ((current: T | undefined) => T | undefined)) => {
    setState((previous) => ({
      ...previous,
      data: typeof updater === 'function' ? (updater as (current: T | undefined) => T | undefined)(previous.data) : updater
    }));
  }, []);

  return { ...state, reload: load, setData };
}

/** Re-renders on an interval so "waiting 12m" stays honest without a refetch. */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** Debounced mirror of a value — used by the global search box. */
export function useDebounced<T>(value: T, delay = 180): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export interface RoomsState {
  rooms: RoomOption[];
  /** True only when the server could not be reached at all and the sample list is shown. */
  fallback: boolean;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

/** Transport failure = the request never got an HTTP answer (offline, DNS, connection reset). */
export function isTransportError(error: unknown): boolean {
  if (error instanceof ApiError) return error.status === 0;
  return error instanceof TypeError;
}

/**
 * The household's real rooms from GET /api/v1/rooms. The sample `demoRooms` list is used
 * ONLY when the server cannot be reached (or in explicit ?preview=1), and callers must
 * label it as such. Any HTTP error (401/403/500) is surfaced as an error, never masked.
 */
export function useRooms(api: AdminApi): RoomsState {
  const [state, setState] = useState<Omit<RoomsState, 'reload'>>({ rooms: [], fallback: false, loading: true, error: null });
  const runId = useRef(0);
  const load = useCallback(() => {
    const id = runId.current + 1;
    runId.current = id;
    setState((prev) => ({ ...prev, loading: true, error: null }));
    api
      .get<RoomOption[]>('/rooms')
      .then((rows) => {
        if (id !== runId.current) return;
        const rooms = (Array.isArray(rows) ? rows : []).map((r) => ({ roomTag: r.roomTag, name: r.name, emoji: r.emoji, choreCount: r.choreCount }));
        setState({ rooms, fallback: false, loading: false, error: null });
      })
      .catch((error: unknown) => {
        if (id !== runId.current) return;
        if (isTransportError(error) || isFallbackError(error)) {
          setState({ rooms: demoRooms, fallback: true, loading: false, error: null });
        } else {
          setState({ rooms: [], fallback: false, loading: false, error: errorMessage(error) });
        }
      });
  }, [api]);
  useEffect(() => {
    load();
    return () => {
      runId.current += 1;
    };
  }, [load]);
  return { ...state, reload: load };
}
