// Cash safety client checks (P2): the admin can see promised vs fulfilled money this month and set a
// per-child cap; only the owner sees the settle control.
import { beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string) => readFileSync(join(import.meta.dir, p), 'utf8');
let cash: typeof import('./screens/admin/CashMonthCard');
let people: typeof import('./screens/admin/PeopleTab');

beforeAll(async () => {
  (globalThis as any).window = globalThis;
  (globalThis as any).localStorage = { getItem: () => null, setItem: () => {} };
  cash = await import('./screens/admin/CashMonthCard');
  people = await import('./screens/admin/PeopleTab');
});

describe('cash this month card', () => {
  test('budget percentage is promised + fulfilled over budget, clamped', () => {
    expect(cash.budgetUsedPct({ budgetCents: 5000, totalCommittedCents: 1250 })).toBe(25);
    expect(cash.budgetUsedPct({ budgetCents: 5000, totalCommittedCents: 9000 })).toBe(100);
    expect(cash.budgetUsedPct({ budgetCents: 0, totalCommittedCents: 0 })).toBe(0);
    expect(cash.budgetUsedPct({ budgetCents: 0, totalCommittedCents: 1 })).toBe(100);
  });

  test('reads GET /admin/cash, shows promised + fulfilled, settle is owner-only behind step-up', () => {
    const src = read('screens/admin/CashMonthCard.tsx');
    expect(src).toContain("admin.api.get<CashSummary>('/admin/cash')");
    expect(src).toContain('data-testid="cash-promised"');
    expect(src).toContain('data-testid="cash-fulfilled"');
    expect(src).toContain("action: 'cash.settle'");
    expect(src).toContain("admin.role === 'admin' && b.openItems === 0");
    const tab = read('screens/admin/PrizesAndNudgesTab.tsx');
    expect(tab).toContain('{!isDemo ? <CashMonthCard /> : null}');
  });
});

describe('per-child money cap', () => {
  test('dollar parsing', () => {
    expect(people.parseCapDollars('15')).toBe(1500);
    expect(people.parseCapDollars('$7.50')).toBe(750);
    expect(people.parseCapDollars(' ')).toBeNull();
    expect(people.parseCapDollars('abc')).toBe('invalid');
    expect(people.parseCapDollars('1.234')).toBe('invalid');
  });

  test('cap control PATCHes cashMonthlyCapCents behind people.rewards step-up and is hidden for in-app-only kids', () => {
    const src = read('screens/admin/PeopleTab.tsx');
    expect(src).toContain('{ cashMonthlyCapCents: cents }');
    expect(src).toContain("(u.rewardMode ?? 'both') !== 'internal' ? <CashCap");
  });
});
