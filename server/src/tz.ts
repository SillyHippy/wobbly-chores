/**
 * Timezone + calendar helpers.
 *
 * DESIGN INVARIANT #5: every day/month boundary is computed server-side from
 * `config['family.timezone']`. Clients never supply dates. `local_day` is always
 * `YYYY-MM-DD` in the family timezone.
 */
import type { Database } from 'bun:sqlite'

export const DEFAULT_TZ = 'America/Chicago'

/** Family IANA timezone from the config table (falls back to America/Chicago). */
export function getFamilyTimezone(db: Database): string {
  try {
    const row = db.query("SELECT value FROM config WHERE key = 'family.timezone'").get() as
      | { value: string }
      | null
    return row?.value || DEFAULT_TZ
  } catch {
    return DEFAULT_TZ
  }
}

/** YYYY-MM-DD in the given IANA timezone. `en-CA` formats exactly that way. */
export function getLocalDay(tz: string, date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

/** YYYY-MM derived from the local day (never from UTC). */
export function getMonthKey(tz: string, date: Date = new Date()): string {
  return getLocalDay(tz, date).slice(0, 7)
}

/** ISO-8601 week key, e.g. `2026-W46`, derived from the local calendar date. */
export function getIsoWeekKey(tz: string, date: Date = new Date()): string {
  const [y, m, d] = getLocalDay(tz, date).split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  const dayNum = dt.getUTCDay() || 7 // Mon=1 .. Sun=7
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum) // Thursday of this ISO week
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
  return `${dt.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

/** Last calendar day of a `YYYY-MM` month key. */
export function endOfMonthDay(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `${monthKey}-${String(last).padStart(2, '0')}`
}

/** Local wall-clock hour/minute, used for quiet-hours checks. */
export function getLocalClock(tz: string, date: Date = new Date()): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0')
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0')
  return { hour: hour === 24 ? 0 : hour, minute }
}

// ---------------------------------------------------------------------------
// Tiers
// ---------------------------------------------------------------------------

export interface TierRow {
  key: string
  label: string
  min_cp_month: number
  sort_order: number
  allows_real_store: number
  allows_daily_cashout: number
  store_discount_pct: number
  color_hex: string
  perks_json: string
}

export function listTiers(db: Database): TierRow[] {
  return db.query('SELECT * FROM tiers ORDER BY sort_order ASC').all() as TierRow[]
}

export function tierForCp(db: Database, cp: number): TierRow {
  const tiers = listTiers(db)
  let match = tiers[0]
  for (const t of tiers) if (t.min_cp_month <= cp) match = t
  return match
}

export function tierByKey(db: Database, key: string): TierRow | null {
  return (db.query('SELECT * FROM tiers WHERE key = ?').get(key) as TierRow | null) ?? null
}

/** Higher of two tiers by ladder position. */
export function maxTier(a: TierRow, b: TierRow | null | undefined): TierRow {
  if (!b) return a
  return a.sort_order >= b.sort_order ? a : b
}

function dropTiers(db: Database, tier: TierRow, steps: number): TierRow {
  const tiers = listTiers(db)
  const idx = Math.max(0, tiers.findIndex((t) => t.key === tier.key) - Math.max(0, steps))
  return tiers[idx]
}

/**
 * Effective tier for the current month.
 *
 * `tier_snapshots.effective_tier` written by the monthly reset is the *floor*
 * for that month (soft reset carries at most `tier.soft_reset_max_drop` tiers).
 * During the month the caller can climb past the floor by earning CP.
 */
export function effectiveTier(db: Database, userId: string, monthKey: string): TierRow {
  const snap = db
    .query('SELECT * FROM tier_snapshots WHERE user_id = ? AND month_key = ?')
    .get(userId, monthKey) as { effective_tier: string } | null
  const month = db
    .query('SELECT cp_month FROM v_user_month_points WHERE user_id = ? AND month_key = ?')
    .get(userId, monthKey) as { cp_month: number } | null
  const earned = tierForCp(db, month?.cp_month ?? 0)
  if (!snap) return earned
  const floor = tierByKey(db, snap.effective_tier)
  return maxTier(earned, floor)
}

// ---------------------------------------------------------------------------
// Monthly reset (soft / hard) + one-month Gold/Silver store grandfathering
// ---------------------------------------------------------------------------

/**
 * Idempotent monthly reset. Runs at boot and lazily on dashboard reads.
 * Writes exactly one `tier_snapshots` row per (user, month); re-running is a no-op.
 */
export function runMonthlyResetIfNeeded(db: Database, date: Date = new Date()): void {
  const tz = getFamilyTimezone(db)
  const today = getLocalDay(tz, date)
  const monthKey = today.slice(0, 7)

  const users = db
    .query('SELECT id, tier_carry_key, tier_carry_until, grandfathered_store_until FROM users WHERE is_active = 1')
    .all() as Array<{
    id: string
    tier_carry_key: string | null
    tier_carry_until: string | null
    grandfathered_store_until: string | null
  }>

  const cfg = (key: string, fallback: string): string => {
    const row = db.query('SELECT value FROM config WHERE key = ?').get(key) as { value: string } | null
    return row?.value ?? fallback
  }
  const resetMode = cfg('tier.reset_mode', 'soft')
  const maxDrop = Number(cfg('tier.soft_reset_max_drop', '1')) || 0

  const monthEnd = endOfMonthDay(monthKey)
  const snapExists = db.query(
    'SELECT 1 AS ok FROM tier_snapshots WHERE user_id = ? AND month_key = ?',
  )

  const tx = db.transaction(() => {
    for (const u of users) {
      if (snapExists.get(u.id, monthKey)) {
        // Already reset this month. Only maintain grandfather expiry.
        if (u.grandfathered_store_until && u.grandfathered_store_until < today) {
          db.query('UPDATE users SET grandfathered_store_until = NULL WHERE id = ?').run(u.id)
        }
        continue
      }

      const monthRow = db
        .query('SELECT cp_month FROM v_user_month_points WHERE user_id = ? AND month_key = ?')
        .get(u.id, monthKey) as { cp_month: number } | null
      const earned = tierForCp(db, monthRow?.cp_month ?? 0)

      const prevSnap = db
        .query(
          `SELECT * FROM tier_snapshots WHERE user_id = ? AND month_key < ?
           ORDER BY month_key DESC LIMIT 1`,
        )
        .get(u.id, monthKey) as
        | { effective_tier: string; month_key: string }
        | null

      let floor = earned
      let carriedFrom: string | null = null

      if (resetMode === 'soft' && prevSnap) {
        carriedFrom = prevSnap.effective_tier
        const prevTier = tierByKey(db, prevSnap.effective_tier)
        if (prevTier) floor = maxTier(earned, dropTiers(db, prevTier, Math.max(1, maxDrop)))
      } else if (resetMode === 'hard') {
        floor = earned // hard reset: month CP only (normally bronze on day 1)
      }

      // Grandfather real-store access for one month after dropping below Silver.
      let grandfathered = u.grandfathered_store_until
      if (carriedFrom) {
        const prevTier = tierByKey(db, carriedFrom)
        if (prevTier?.allows_real_store && !floor.allows_real_store) {
          grandfathered = monthEnd
        } else if (floor.allows_real_store) {
          grandfathered = null
        }
      }

      db.query(
        `INSERT INTO tier_snapshots
           (user_id, month_key, cp_month, earned_tier, effective_tier, carried_from, reset_mode, computed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        u.id,
        monthKey,
        monthRow?.cp_month ?? 0,
        earned.key,
        floor.key,
        carriedFrom,
        resetMode,
        new Date().toISOString(),
      )

      db.query(
        `UPDATE users SET tier_carry_key = ?, tier_carry_until = ?, grandfathered_store_until = ?
         WHERE id = ?`,
      ).run(carriedFrom, carriedFrom ? monthEnd : null, grandfathered ?? null, u.id)
    }
  })
  tx()
}
