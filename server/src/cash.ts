/**
 * CASH SAFETY (red-team B2). Real money is a liability, so it is capped and it is ledgered:
 *
 *   - per-SKU limit: store_prizes.per_user_limit, counted per calendar month when limit_period = 'month'
 *   - per-child monthly cap: users.cash_monthly_cap_cents, else config cash.monthly_cap_cents_per_child
 *   - household monthly budget: config cash.monthly_budget_cents
 *   - every redemption that carries cash_cents joins an open cashout_batches row (daily or weekly), so
 *     "how much have we promised this month?" is one query (GET /admin/cash).
 *
 * Months are the family-local month of the redemption's local_day (server clock, never the client).
 */
import type { Database } from 'bun:sqlite'
import { getConfigInt } from './economy'
import { ApiError, isoNow, newId } from './http'

const OPEN = ['requested', 'approved', 'fulfilled']

export function monthCash(db: Database, monthKey: string, statuses: string[], userId: string | null = null): number {
  const marks = statuses.map(() => '?').join(',')
  const args: unknown[] = [monthKey, ...statuses]
  if (userId) args.push(userId)
  return (db
    .query(
      `SELECT COALESCE(SUM(cash_cents), 0) AS c FROM store_redemptions
       WHERE cash_cents IS NOT NULL AND substr(local_day, 1, 7) = ? AND status IN (${marks})${userId ? ' AND user_id = ?' : ''}`,
    )
    .get(...(args as any[])) as { c: number }).c
}

export function childCapCents(db: Database, userId: string): number {
  const u = db.query('SELECT cash_monthly_cap_cents FROM users WHERE id = ?').get(userId) as { cash_monthly_cap_cents: number | null } | null
  if (u && u.cash_monthly_cap_cents !== null && u.cash_monthly_cap_cents !== undefined) return u.cash_monthly_cap_cents
  return getConfigInt(db, 'cash.monthly_cap_cents_per_child', 1500)
}

export function householdBudgetCents(db: Database): number {
  return getConfigInt(db, 'cash.monthly_budget_cents', 5000)
}

/** Per-SKU limit, honouring limit_period (lifetime | month). */
export function assertSkuLimit(db: Database, prize: any, userId: string, localDay: string): void {
  if (prize.per_user_limit === null || prize.per_user_limit === undefined) return
  const monthly = prize.limit_period === 'month'
  const used = (db
    .query(
      `SELECT COUNT(*) AS c FROM store_redemptions WHERE user_id = ? AND prize_id = ?
         AND status NOT IN ('denied','cancelled','refunded')${monthly ? ' AND substr(local_day, 1, 7) = ?' : ''}`,
    )
    .get(...((monthly ? [userId, prize.id, localDay.slice(0, 7)] : [userId, prize.id]) as any[])) as { c: number }).c
  if (used >= prize.per_user_limit) {
    throw new ApiError(
      409,
      'PRIZE_LIMIT_REACHED',
      monthly ? 'You already redeemed that as many times as allowed this month. It resets on the 1st.' : 'You already redeemed that as many times as allowed.',
      { limit: prize.per_user_limit, period: monthly ? 'month' : 'lifetime' },
    )
  }
}

/** Child cap + household budget. Kid-facing copy is neutral (no sibling or budget detail leaks). */
export function assertCashLimits(db: Database, userId: string, cents: number, localDay: string): void {
  if (!cents || cents <= 0) return
  const monthKey = localDay.slice(0, 7)
  const cap = childCapCents(db, userId)
  const mine = monthCash(db, monthKey, OPEN, userId)
  if (mine + cents > cap) {
    throw new ApiError(409, 'CASH_CAP_REACHED', "That one is over this month's real-life limit. It resets on the 1st.", { capCents: cap, usedCents: mine })
  }
  const budget = householdBudgetCents(db)
  const all = monthCash(db, monthKey, OPEN)
  if (all + cents > budget) {
    throw new ApiError(409, 'CASH_BUDGET_REACHED', "That one is over this month's real-life limit. It resets on the 1st.")
  }
}

function weekBounds(localDay: string): { start: string; end: string } {
  const [y, m, d] = localDay.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  const dow = dt.getUTCDay() || 7 // Mon=1..Sun=7
  const start = new Date(dt.getTime() - (dow - 1) * 86_400_000)
  const end = new Date(start.getTime() + 6 * 86_400_000)
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) }
}

/** Attach a cash-bearing redemption to the open batch for its period (created on demand). */
export function attachToBatch(db: Database, redemptionId: string, payoutMode: string, localDay: string, cents: number | null): string | null {
  if (!cents || cents <= 0) return null
  const mode = payoutMode === 'daily' ? 'daily' : 'weekly'
  const { start, end } = mode === 'daily' ? { start: localDay, end: localDay } : weekBounds(localDay)
  let batch = db
    .query("SELECT id FROM cashout_batches WHERE mode = ? AND period_start = ? AND status = 'open' LIMIT 1")
    .get(mode, start) as { id: string } | null
  if (!batch) {
    const id = newId('cb')
    db.query(
      "INSERT INTO cashout_batches (id, mode, period_start, period_end, status, total_cents, item_count, created_at) VALUES (?, ?, ?, ?, 'open', 0, 0, ?)",
    ).run(id, mode, start, end, isoNow())
    batch = { id }
  }
  db.query('UPDATE cashout_batches SET total_cents = total_cents + ?, item_count = item_count + 1 WHERE id = ?').run(cents, batch.id)
  db.query('UPDATE store_redemptions SET batch_id = ? WHERE id = ?').run(batch.id, redemptionId)
  return batch.id
}

/** A denied / refunded redemption leaves its (open) batch so the batch total stays the money owed. */
export function detachFromBatch(db: Database, redemption: { id: string; batch_id: string | null; cash_cents: number | null }): void {
  if (!redemption.batch_id || !redemption.cash_cents) return
  db.query(
    "UPDATE cashout_batches SET total_cents = MAX(0, total_cents - ?), item_count = MAX(0, item_count - 1) WHERE id = ? AND status = 'open'",
  ).run(redemption.cash_cents, redemption.batch_id)
  db.query('UPDATE store_redemptions SET batch_id = NULL WHERE id = ?').run(redemption.id)
}

export function cashSummary(db: Database, monthKey: string) {
  const budget = householdBudgetCents(db)
  const promised = monthCash(db, monthKey, ['requested', 'approved'])
  const fulfilled = monthCash(db, monthKey, ['fulfilled'])
  const kids = db
    .query("SELECT id, display_name, reward_mode, cash_monthly_cap_cents FROM users WHERE role = 'member' AND deleted_at IS NULL ORDER BY created_at ASC")
    .all() as any[]
  const batches = db
    .query(
      `SELECT b.*, (SELECT COUNT(*) FROM store_redemptions sr WHERE sr.batch_id = b.id AND sr.status IN ('requested','approved')) AS open_items
       FROM cashout_batches b WHERE substr(b.period_start, 1, 7) = ? OR substr(b.period_end, 1, 7) = ? OR b.status = 'open'
       ORDER BY b.period_start DESC LIMIT 40`,
    )
    .all(monthKey, monthKey) as any[]
  return {
    month: monthKey,
    budgetCents: budget,
    promisedCents: promised,
    fulfilledCents: fulfilled,
    totalCommittedCents: promised + fulfilled,
    remainingBudgetCents: Math.max(0, budget - promised - fulfilled),
    perChildDefaultCapCents: getConfigInt(db, 'cash.monthly_cap_cents_per_child', 1500),
    children: kids.map((k) => ({
      userId: k.id,
      displayName: k.display_name,
      rewardMode: k.reward_mode ?? 'both',
      capCents: childCapCents(db, k.id),
      promisedCents: monthCash(db, monthKey, ['requested', 'approved'], k.id),
      fulfilledCents: monthCash(db, monthKey, ['fulfilled'], k.id),
    })),
    batches: batches.map((b) => ({
      id: b.id,
      mode: b.mode,
      periodStart: b.period_start,
      periodEnd: b.period_end,
      status: b.status,
      totalCents: b.total_cents,
      itemCount: b.item_count,
      openItems: b.open_items,
      settledAt: b.settled_at,
      settledBy: b.settled_by,
    })),
  }
}
