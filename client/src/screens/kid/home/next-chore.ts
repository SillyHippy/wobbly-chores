import type { Chore } from '../../../lib/api';

/** Suggest one actionable job without claiming, paying, or mutating anything. */
export function nextChore(chores: Chore[], userId: string, queued: ReadonlySet<string>): Chore | null {
  return chores
    .filter((chore) =>
      chore.available !== false &&
      !chore.lockedReason &&
      !chore.hasUnsettledPenalty &&
      !queued.has(chore.id) &&
      chore.myClaimStatus !== 'pending' &&
      chore.myClaimStatus !== 'approved' &&
      (!chore.takenBy || chore.takenBy.userId === userId || chore.shared === true)
    )
    .sort((a, b) => {
      // A small fix first, then the smallest known time commitment. Never rank by payout.
      const fix = Number(b.myClaimStatus === 'sent_back') - Number(a.myClaimStatus === 'sent_back');
      return fix || (a.estimatedMinutes ?? Infinity) - (b.estimatedMinutes ?? Infinity) ||
        a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
    })[0] ?? null;
}
