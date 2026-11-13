// Economy integrity client checks (P4, red-team H2-H4).
import { beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string) => readFileSync(join(import.meta.dir, p), 'utf8');
let rq: typeof import('./screens/admin/ReviewQueueTab');

beforeAll(async () => {
  (globalThis as any).window = globalThis;
  (globalThis as any).localStorage = { getItem: () => null, setItem: () => {} };
  rq = await import('./screens/admin/ReviewQueueTab');
});

describe('H3: deep clean is opt-in in the review queue', () => {
  const claim = { claimId: 'c1', pointsTotal: 25, pointsDeepClean: 15, deepCleanClaimed: true };
  test('untouched tick pays base only and sends no deepCleanVerified', () => {
    expect(rq.approvePoints(claim, {})).toBe(10);
    expect(rq.deepCleanBody(claim, {})).toEqual({});
  });
  test('ticked pays the bonus and sends deepCleanVerified: true', () => {
    expect(rq.approvePoints(claim, { c1: true })).toBe(25);
    expect(rq.deepCleanBody(claim, { c1: true })).toEqual({ deepCleanVerified: true });
  });
  test('no deep clean claimed: nothing changes', () => {
    const plain = { claimId: 'c2', pointsTotal: 20, pointsDeepClean: 0, deepCleanClaimed: false };
    expect(rq.approvePoints(plain, { c2: true })).toBe(20);
    expect(rq.deepCleanBody(plain, { c2: true })).toEqual({});
  });
  test('the queue no longer auto-verifies from the kid claim', () => {
    expect(read('screens/admin/ReviewQueueTab.tsx')).not.toContain('{ deepCleanVerified: claim.deepCleanClaimed }');
  });
});

describe('H2/H4 surfaces', () => {
  test('open penalties card lists GET /admin/penalties and waives behind penalty.waive step-up', () => {
    const src = read('screens/admin/PenaltiesCard.tsx');
    expect(src).toContain("admin.api.get<OpenPenalty[]>('/admin/penalties')");
    expect(src).toContain("action: 'penalty.waive'");
    expect(read('screens/admin/ReviewQueueTab.tsx')).toContain('<PenaltiesCard />');
  });
  test('kid board shows who already has a chore; chore editor has a shared toggle', () => {
    expect(read('screens/kid/JobBoardScreen.tsx')).toContain('has this one');
    expect(read('screens/admin/ChoreManagerTab.tsx')).toContain('shared: draft.shared === true');
    expect(read('lib/api.ts')).toContain('takenBy:');
  });
});
