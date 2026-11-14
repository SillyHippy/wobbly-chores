/* ==========================================================================
   ShopLockFeedback.tsx — the sheet a locked Shop tile opens when tapped.

   Joe, 2026-11-14: "I bought the cheese hat and it doesn't show." The sync
   half of that is fixed; the other half was that a tier-locked tile gave a
   Bronze kid NO feedback — the tap hit a guard and vanished. This sheet is
   the answer: which tier, how many points to go, and where to earn them.

   Pure and dumb like PetShopCard: no fetching, no purchase. `pointsToReach`
   is a pure helper so the gap math is unit-testable on its own.
   ========================================================================== */

import { tierLabel } from '../../lib/format';
import type { TierKey } from '../../lib/types';
import { Button, Sheet } from './ui';

/** Month CP minimums per tier (design/SCHEMA.sql §tiers; mirrors lib/format TIER_MIN_CP). */
const LOCK_TIER_MIN_CP: Record<TierKey, number> = {
  bronze: 0,
  silver: 100,
  gold: 250,
  platinum: 500,
  diamond: 900
};

/**
 * Points still needed this month to reach `target` from `cpMonth`.
 * Pure so the shop's lock copy can be tested without a server.
 */
export function pointsToReach(target: TierKey, cpMonth: number): number {
  const need = LOCK_TIER_MIN_CP[target] ?? 0;
  const have = Math.max(0, cpMonth || 0);
  return Math.max(0, need - have);
}

export interface LockedPrizeInfo {
  /** The tier that unlocks this prize, e.g. 'gold'. */
  minTier: TierKey;
  /** Points the kid has earned this month (balances.cpMonth). */
  cpMonth: number;
}

export interface ShopLockFeedbackProps {
  locked: LockedPrizeInfo | null;
  onClose: () => void;
  /** Jump to the Jobs board. Optional so tests can mount the sheet bare. */
  onOpenJobs?: () => void;
}

export function ShopLockFeedback(props: ShopLockFeedbackProps) {
  const { locked, onClose, onOpenJobs } = props;
  return (
    <Sheet
      open={Boolean(locked)}
      onClose={onClose}
      title={locked ? `${tierLabel(locked.minTier)} unlocks this` : undefined}
      subtitle={locked ? 'Not yet — but soon!' : undefined}
      footer={
        <div class="kc-row" style={{ gap: '8px' }}>
          <Button variant="ghost" size="md" onClick={onClose} testId="shop-lock-close">
            Not now
          </Button>
          {onOpenJobs && (
            <Button
              full
              size="md"
              onClick={() => {
                onClose();
                onOpenJobs();
              }}
              testId="shop-lock-jobs"
            >
              See the Jobs board
            </Button>
          )}
        </div>
      }
    >
      <div class="kc-lock-sheet" data-testid="shop-lock-sheet">
        <span class="kc-lock-sheet__emoji" aria-hidden="true">🔒</span>
        <p class="kc-lock-sheet__line" data-testid="shop-lock-message">
          {locked
            ? `This unlocks at ${tierLabel(locked.minTier)} — earn ${pointsToReach(locked.minTier, locked.cpMonth)} more pts this month to reach it!`
            : ''}
        </p>
        <p class="kc-lock-sheet__hint">Jobs pay points the same day you finish them.</p>
      </div>
    </Sheet>
  );
}
