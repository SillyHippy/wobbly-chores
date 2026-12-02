import { describe, expect, test } from 'bun:test';
import { normalizeChore } from './lib/api';
import { filterJobs, JOB_FILTERS } from './lib/job-filters';

const job = (id: string, overrides = {}) => normalizeChore({ id, title: id, ...overrides });

describe('Jobs v2 type filters', () => {
  test('all keeps the original ordering without mutating input', () => {
    const jobs = [job('b'), job('a')];
    expect(filterJobs(jobs, 'all')).toEqual(jobs);
    expect(filterJobs(jobs, 'all')).not.toBe(jobs);
    expect(jobs.map((j) => j.id)).toEqual(['b', 'a']);
  });
  test('daily only includes recurring jobs', () => {
    expect(filterJobs([job('daily', { isDaily: true }), job('once', { isDaily: false })], 'daily').map((j) => j.id)).toEqual(['daily']);
  });
  test('deep clean uses the explicit capability rather than points or title', () => {
    const jobs = [job('Deep clean', { deepCleanEnabled: false, pointsBase: 100 }), job('desk', { deepCleanEnabled: true })];
    expect(filterJobs(jobs, 'deep').map((j) => j.id)).toEqual(['desk']);
  });
  test('quick means a positive known estimate strictly under ten minutes', () => {
    const jobs = [job('unknown'), ...[-1, 0, 1, 9, 10, 30].map((n) => job(String(n), { estimatedMinutes: n }))];
    expect(filterJobs(jobs, 'quick').map((j) => j.id)).toEqual(['1', '9']);
  });
  test('filtering does not change claim status or ownership', () => {
    const chore = job('pending', { estimatedMinutes: 3, myClaimStatus: 'pending', takenBy: { userId: 'other', displayName: 'Other' } });
    expect(filterJobs([chore], 'quick')[0]).toBe(chore);
  });
  test('empty lists are valid for every filter', () => {
    for (const { value } of JOB_FILTERS) expect(filterJobs([], value)).toEqual([]);
  });
});
