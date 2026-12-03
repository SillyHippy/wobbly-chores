// P5 walk defects: D4 login name shown at claim / invite completion, L1 adopt success panel is
// reachable, L2 deep-clean toggle has its own role.
import { beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string) => readFileSync(join(import.meta.dir, p), 'utf8');
let so: typeof import('./screens/auth/SignedOutScreen');

beforeAll(async () => {
  (globalThis as any).window = globalThis;
  (globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  so = await import('./screens/auth/SignedOutScreen');
});

describe('D4: login name at the end of claim / invite', () => {
  test('the line uses the server-generated username', () => {
    expect(so.loginNameLine({ user: { username: 'tristan2' } })).toBe('Your login name is tristan2');
    expect(so.loginNameLine({ user: { username: '' } })).toBeNull();
    expect(so.loginNameLine(null)).toBeNull();
  });
  test('invite accept stops on a welcome panel (no instant finish) and both panels render the line', () => {
    const src = read('screens/auth/SignedOutScreen.tsx');
    const accept = src.slice(src.indexOf('const acceptInvite'), src.indexOf('const claim ='));
    expect(accept).toContain("setMode('welcome')");
    expect(accept).not.toContain('finish(result');
    expect(src.match(/data-testid="login-name"/g)?.length).toBe(2);
  });
});

describe('L1: adopt success panel', () => {
  test('handleAdopted no longer closes the onboarding modal; the panel button does', () => {
    const app = read('App.tsx');
    const h = app.slice(app.indexOf('const handleAdopted'), app.indexOf('const handleLock'));
    expect(h).not.toContain('setOnboarding(false)');
    expect(app).toContain('onClose={() => setOnboarding(false)}');
    const modal = read('screens/kid/StarterPickerModal.tsx');
    expect(modal).toContain("onClick={() => onClose?.()}>Let's go see {adopted.name}");
  });
});

describe('sent-back claims resubmit the open claim', () => {
  test('the kid screen calls resubmitClaim instead of opening a second claim', () => {
    const src = read('screens/kid/ChoreDetailModal.tsx');
    expect(src).toContain('api.resubmitClaim(chore.myOpenClaimId');
    expect(src).toContain('Send again ·');
    expect(src).toContain("sentBack && chore.myOpenClaimId");
  });
});

describe('L2: deep-clean toggle role', () => {
  test('deep-clean toggle is a switch, distinct from the checklist rows', () => {
    const src = read('screens/kid/ChoreDetailModal.tsx');
    expect(src).toContain('role="switch"');
    expect(src).toContain('data-testid="deep-clean-toggle"');
    expect(src.match(/role="checkbox"/g)?.length).toBe(1);
  });
});
