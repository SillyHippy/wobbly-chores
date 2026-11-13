import { beforeAll, describe, expect, test } from 'bun:test';

let createAdminApi: typeof import('../screens/admin/api').createAdminApi;
let ApiError: typeof import('../screens/admin/api').ApiError;

beforeAll(async () => {
  (globalThis as any).window = globalThis;
  (globalThis as any).localStorage = { getItem: () => null, setItem: () => {} };
  const mod = await import('../screens/admin/api');
  createAdminApi = mod.createAdminApi;
  ApiError = mod.ApiError;
});

function fakeFetch(status: number, payload: unknown) {
  const calls: Array<{ url: string; method: string; headers: Record<string, string>; body: any }> = [];
  const impl = (async (url: string, init: any) => {
    calls.push({ url, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined });
    return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe('admin client wiring for the parity endpoints', () => {
  test('grant: POST /admin/grants carries Bearer, Idempotency-Key and the single-use X-Step-Up token', async () => {
    const { impl, calls } = fakeFetch(201, { data: { grantId: 'gr_1', self: true } });
    const api = createAdminApi({ fetchImpl: impl, token: () => 'tok_qa' });
    const out = await api.post<{ grantId: string }>('/admin/grants', { userId: 'u_x', sc: 5 }, { stepUp: 'sup_abc' });
    expect(out.grantId).toBe('gr_1');
    expect(calls[0].url).toBe('/api/v1/admin/grants');
    expect(calls[0].headers.Authorization).toBe('Bearer tok_qa');
    expect(calls[0].headers['X-Step-Up']).toBe('sup_abc');
    expect(calls[0].headers['Idempotency-Key'].length).toBeGreaterThanOrEqual(8);
  });

  test('prize remove uses DELETE with the step-up token; AI save uses PUT', async () => {
    const del = fakeFetch(200, { data: { id: 'pz_1', mode: 'deleted' } });
    const a = createAdminApi({ fetchImpl: del.impl, token: () => 't' });
    expect((await a.del<{ mode: string }>('/admin/prizes/pz_1', undefined, { stepUp: 'sup_1' })).mode).toBe('deleted');
    expect(del.calls[0].method).toBe('DELETE');
    expect(del.calls[0].headers['X-Step-Up']).toBe('sup_1');
    const put = fakeFetch(200, { data: { enabled: false } });
    const b = createAdminApi({ fetchImpl: put.impl, token: () => 't' });
    await b.put('/admin/ai/config', { enabled: false, perChildOptIn: { u_x: true } }, { stepUp: 'sup_2' });
    expect(put.calls[0].method).toBe('PUT');
    expect(put.calls[0].body.perChildOptIn).toEqual({ u_x: true });
  });

  test('a 404 "not part of the API" is surfaced as an error, not hidden', async () => {
    const { impl } = fakeFetch(404, { data: null, error: { code: 'NOT_FOUND', message: 'That address is not part of the API.' } });
    const api = createAdminApi({ fetchImpl: impl, token: () => 't' });
    let caught: unknown = null;
    try {
      await api.get('/admin/ai/config');
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as InstanceType<typeof ApiError>).status).toBe(404);
  });
});
