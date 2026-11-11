/**
 * Admin API client.
 *
 * Wired for the real server (`/api/v1`, Bearer token from localStorage) and
 * honest about its absence: every call throws `ApiError`, and tab loaders fall
 * back to `demo.ts` fixtures only for transport/404 failures, never for 401/403.
 * That keeps a real "you are not an admin" answer visible instead of
 * papering over it with sample data.
 */
import type { QueuePayload, StepUpRequest, StepUpResult } from './types';
import { uid } from './utils';

export interface RequestOptions {
  stepUp?: string | null;
  idempotencyKey?: string;
  /** Set false for non-mutating POSTs (step-up itself is idempotent enough). */
  idempotent?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Extra headers (e.g. `If-Match` for optimistic concurrency). */
  headers?: Record<string, string>;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * Demo fixtures are an explicit opt-in (`?preview=1`) for design review only.
 * On a normal load a failing API call is an ERROR the admin can see, never a
 * silent swap to sample data (which hid dead endpoints and made mutations no-ops).
 */
export const PREVIEW_MODE: boolean = (() => {
  try {
    return new URLSearchParams(window.location.search).get('preview') === '1';
  } catch {
    return false;
  }
})();

/** Preview-only: network failure or an endpoint the preview build does not have yet. */
export function isFallbackError(error: unknown): boolean {
  if (!PREVIEW_MODE) return false;
  if (error instanceof ApiError) return error.status === 0 || error.status === 404 || error.status === 501;
  return true;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong.';
}

function readToken(): string | null {
  try {
    return localStorage.getItem('wc_token');
  } catch {
    return null;
  }
}

function readDeviceId(): string {
  try {
    const existing = localStorage.getItem('wc_device_id');
    if (existing) return existing;
    const created = uid();
    localStorage.setItem('wc_device_id', created);
    return created;
  } catch {
    return 'device_unknown';
  }
}

export interface AdminApiOptions {
  baseUrl?: string;
  /** Override for tests / App.tsx wiring. Defaults to the `wc_token` in localStorage. */
  token?: () => string | null;
  fetchImpl?: typeof fetch;
}

export class AdminApi {
  baseUrl: string;
  demo = false;
  private tokenGetter: () => string | null;
  private fetchImpl: typeof fetch;

  constructor(options: AdminApiOptions = {}) {
    this.baseUrl = (options.baseUrl ?? '/api/v1').replace(/\/$/, '');
    this.tokenGetter = options.token ?? readToken;
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
  }

  private async request<T>(method: string, path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
    const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Device-Id': readDeviceId()
    };
    const token = this.tokenGetter();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json; charset=utf-8';
    if (options.stepUp) headers['X-Step-Up'] = options.stepUp;
    if (options.headers) Object.assign(headers, options.headers);
    const isMutation = method !== 'GET';
    if (isMutation && options.idempotent !== false) headers['Idempotency-Key'] = options.idempotencyKey ?? uid();

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
    const externalAbort = options.signal;
    if (externalAbort) externalAbort.addEventListener('abort', () => controller.abort(), { once: true });

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal
      });
    } catch (error) {
      this.demo = true;
      throw new ApiError(0, 'NETWORK', error instanceof Error && error.name === 'AbortError' ? 'The server took too long to answer.' : 'No connection to the server.');
    } finally {
      window.clearTimeout(timeout);
    }

    if (response.status === 204) return undefined as T;

    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const envelope = payload as { error?: { code?: string; message?: string; details?: Record<string, unknown> } } | null;
      throw new ApiError(
        response.status,
        envelope?.error?.code ?? `HTTP_${response.status}`,
        envelope?.error?.message ?? `Request failed (${response.status}).`,
        envelope?.error?.details
      );
    }

    if (payload && typeof payload === 'object' && 'data' in payload) {
      return (payload as { data: T }).data;
    }
    return payload as T;
  }

  get<T>(path: string, query?: Record<string, string | number | boolean | undefined>): Promise<T> {
    let suffix = '';
    if (query) {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([key, value]) => {
        if (value !== undefined && value !== '') params.set(key, String(value));
      });
      const serialized = params.toString();
      if (serialized) suffix = `?${serialized}`;
    }
    return this.request<T>('GET', `${path}${suffix}`);
  }

  post<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>('POST', path, body ?? {}, options);
  }

  patch<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>('PATCH', path, body ?? {}, options);
  }

  put<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>('PUT', path, body ?? {}, options);
  }

  del<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>('DELETE', path, body, options);
  }

  async probe(): Promise<boolean> {
    try {
      await this.request<{ status: string }>('GET', '/health', undefined, { timeoutMs: 4000 });
      this.demo = false;
      return true;
    } catch {
      this.demo = true;
      return false;
    }
  }

  queue(): Promise<QueuePayload> {
    return this.get<QueuePayload>('/admin/queue');
  }

  stepUp(request: StepUpRequest, pin: string): Promise<StepUpResult> {
    return this.post<StepUpResult>(
      '/admin/step-up',
      {
        pin,
        action: request.action,
        entityType: request.entityType,
        entityId: request.entityId ?? null
      },
      { idempotent: false }
    );
  }

  approvalStatus(approvalId: string): Promise<StepUpResult> {
    return this.get<StepUpResult>(`/admin/approvals/${approvalId}`);
  }

  /**
   * Server-proxied `/v1/models` lookup. The provider key never leaves the
   * server, so this is deliberately not a browser → provider call.
   */
  listModels(baseUrl: string): Promise<string[]> {
    return this.get<string[]>('/admin/ai/models', { baseUrl }).then((payload) => {
      if (Array.isArray(payload)) return payload;
      const typed = payload as unknown as { models?: string[] };
      return typed.models ?? [];
    });
  }
}

export function createAdminApi(options?: AdminApiOptions): AdminApi {
  return new AdminApi(options);
}

/** The default instance — `App.tsx` can pass its own into `<AdminDashboard api={...} />`. */
export const adminApi = createAdminApi();
