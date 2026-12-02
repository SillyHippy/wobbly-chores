import type { Chore } from './api';

export type JobFilter = 'all' | 'daily' | 'deep' | 'quick';

export const JOB_FILTERS: { value: JobFilter; label: string; emoji: string }[] = [
  { value: 'all', label: 'All', emoji: '✨' },
  { value: 'daily', label: 'Daily', emoji: '☀️' },
  { value: 'deep', label: 'Deep clean', emoji: '🧽' },
  { value: 'quick', label: 'Quick < 10 min', emoji: '⏱️' }
];

/** Presentation-only filters. Claim availability and payouts remain server-owned. */
export function filterJobs(chores: readonly Chore[], filter: JobFilter): Chore[] {
  return chores.filter((chore) => {
    switch (filter) {
      case 'daily': return chore.isDaily;
      case 'deep': return chore.deepCleanEnabled;
      case 'quick': return chore.estimatedMinutes != null &&
        chore.estimatedMinutes > 0 && chore.estimatedMinutes < 10;
      default: return true;
    }
  });
}
