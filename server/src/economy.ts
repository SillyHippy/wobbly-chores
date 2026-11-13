/**
 * Economy primitives: config access, the single append-only ledger stream,
 * derived balances, tier state, draw counters, notifications and audit rows.
 */
import type { Database } from 'bun:sqlite'
import type { Balances, TierKey } from '../../client/src/lib/types'
import { isoNow, newId } from './http'
import { effectiveTier, getIsoWeekKey, listTiers, tierByKey, type TierRow } from './tz'
import { rewardModeFor } from './rewardMode'

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export function getConfig(db: Database, key: string, fallback = ''): string {
  const row = db.query('SELECT value FROM config WHERE key = ?').get(key) as { value: string } | null
  return row?.value ?? fallback
}

export function getConfigInt(db: Database, key: string, fallback: number): number {
  const raw = getConfig(db, key, String(fallback))
  const n = Number(raw)
  return Number.isFinite(n) ? Math.trunc(n) : fallback
}

export function getConfigBool(db: Database, key: string, fallback = false): boolean {
  const raw = getConfig(db, key, fallback ? '1' : '0').toLowerCase()
  return raw === '1' || raw === 'true' || raw === 'yes'
}

export function setConfigValue(db: Database, key: string, value: string, actorId: string | null): void {
  const existing = db.query('SELECT key FROM config WHERE key = ?').get(key) as { key: string } | null
  if (!existing) return
  db.query('UPDATE config SET value = ?, updated_at = ?, updated_by = ? WHERE key = ?').run(
    value,
    isoNow(),
    actorId,
    key,
  )
}

// ---------------------------------------------------------------------------
// Ledger
// ---------------------------------------------------------------------------

export interface LedgerInput {
  userId: string
  kind: string
  cp?: number
  ep?: number
  sc?: number
  localDay: string
  refType?: string | null
  refId?: string | null
  petId?: string | null
  dedupeKey?: string | null
  note?: string | null
  createdBy?: string | null
  countsTowardTier?: boolean
}

/** Append one ledger row. Returns the row id (or the existing row for a dedupe hit). */
export function postLedger(db: Database, input: LedgerInput): string {
  if (input.dedupeKey) {
    const existing = db
      .query('SELECT id FROM points_ledger WHERE dedupe_key = ?')
      .get(input.dedupeKey) as { id: string } | null
    if (existing) return existing.id
  }

  const id = newId('pl')
  db.query(
    `INSERT INTO points_ledger
       (id, user_id, kind, cp_delta, ep_delta, sc_delta, counts_toward_tier, local_day,
        ref_type, ref_id, pet_id, dedupe_key, note, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.userId,
    input.kind,
    input.cp ?? 0,
    input.ep ?? 0,
    input.sc ?? 0,
    input.countsTowardTier === false ? 0 : 1,
    input.localDay,
    input.refType ?? null,
    input.refId ?? null,
    input.petId ?? null,
    input.dedupeKey ?? null,
    input.note ?? null,
    input.createdBy ?? null,
    isoNow(),
  )
  return id
}

export function sumLedger(db: Database, userId: string, column: 'cp_delta' | 'ep_delta' | 'sc_delta'): number {
  const row = db
    .query(`SELECT COALESCE(SUM(${column}), 0) AS total FROM points_ledger WHERE user_id = ?`)
    .get(userId) as { total: number }
  return row.total
}

// ---------------------------------------------------------------------------
// Balances / tier
// ---------------------------------------------------------------------------

export function monthCp(db: Database, userId: string, monthKey: string): number {
  const row = db
    .query('SELECT cp_month FROM v_user_month_points WHERE user_id = ? AND month_key = ?')
    .get(userId, monthKey) as { cp_month: number } | null
  return row?.cp_month ?? 0
}

export function nextTierRow(db: Database, tier: TierRow): TierRow | null {
  return (db
    .query('SELECT * FROM tiers WHERE sort_order > ? ORDER BY sort_order ASC LIMIT 1')
    .get(tier.sort_order) as TierRow | null) ?? null
}

export function computeBalances(db: Database, userId: string, localDay: string): Balances {
  const monthKey = localDay.slice(0, 7)
  const row = db.query('SELECT * FROM v_user_balances WHERE user_id = ?').get(userId) as
    | { cp_earned: number; cp_held: number; cp_projected: number; ep_earned: number; sc_balance: number }
    | null

  const tier = effectiveTier(db, userId, monthKey)
  const next = nextTierRow(db, tier)
  const cpMonth = monthCp(db, userId, monthKey)
  const user = db
    .query('SELECT grandfathered_store_until FROM users WHERE id = ?')
    .get(userId) as { grandfathered_store_until: string | null } | null

  // AND gate (dual reward): tier/grandfather access AND the child's reward mode. Internal-only => never.
  const rewardMode = rewardModeFor(db, userId)
  const allowsRealStore =
    rewardMode !== 'internal' &&
    (tier.allows_real_store === 1 ||
      (!!user?.grandfathered_store_until && user.grandfathered_store_until >= localDay))

  const tickets = db
    .query('SELECT COUNT(*) AS c FROM draw_tickets WHERE user_id = ? AND consumed_at IS NULL')
    .get(userId) as { c: number }

  const drawsToday = db
    .query(
      `SELECT
         SUM(CASE WHEN source = 'daily' THEN 1 ELSE 0 END) AS daily,
         SUM(CASE WHEN source = 'purchased' THEN 1 ELSE 0 END) AS purchased
       FROM card_draws WHERE user_id = ? AND local_day = ?`,
    )
    .get(userId, localDay) as { daily: number | null; purchased: number | null }

  const pity = db.query('SELECT draws_since_rare FROM v_draw_pity WHERE user_id = ?').get(userId) as
    | { draws_since_rare: number }
    | null

  const dailyFree = getConfigInt(db, 'draw.daily_free', 1)
  const purchasedMax = getConfigInt(db, 'draw.daily_purchased_max', 1)

  return {
    cpEarned: row?.cp_earned ?? 0,
    cpHeld: row?.cp_held ?? 0,
    cpProjected: row?.cp_projected ?? 0,
    epEarned: row?.ep_earned ?? 0,
    scBalance: row?.sc_balance ?? 0,
    cpMonth,
    tier: tier.key as TierKey,
    tierLabel: tier.label,
    nextTier: (next?.key as TierKey) ?? null,
    cpToNextTier: next ? Math.max(0, next.min_cp_month - cpMonth) : 0,
    allowsRealStore,
    allowsDailyCashout: rewardMode !== 'internal' && tier.allows_daily_cashout === 1,
    rewardMode,
    storeDiscountPct: tier.store_discount_pct,
    drawTickets: tickets.c,
    freeDrawsLeftToday: Math.max(0, dailyFree - (drawsToday.daily ?? 0)),
    purchasedDrawsLeftToday: Math.max(0, purchasedMax - (drawsToday.purchased ?? 0)),
    pityCount: pity?.draws_since_rare ?? 0,
  }
}

export function tierSnapshotForUser(db: Database, userId: string, localDay: string): Record<string, unknown> {
  const monthKey = localDay.slice(0, 7)
  const tier = effectiveTier(db, userId, monthKey)
  const next = nextTierRow(db, tier)
  const cpMonth = monthCp(db, userId, monthKey)
  const user = db
    .query('SELECT tier_carry_key, tier_carry_until, grandfathered_store_until FROM users WHERE id = ?')
    .get(userId) as {
    tier_carry_key: string | null
    tier_carry_until: string | null
    grandfathered_store_until: string | null
  } | null
  const rewardMode = rewardModeFor(db, userId)
  const tierAllowsRealStore =
    tier.allows_real_store === 1 || (!!user?.grandfathered_store_until && user.grandfathered_store_until >= localDay)

  return {
    key: tier.key,
    label: tier.label,
    cpMonth,
    nextTier: next
      ? { key: next.key, label: next.label, minCp: next.min_cp_month, cpToGo: Math.max(0, next.min_cp_month - cpMonth) }
      : null,
    allowsRealStore: rewardMode !== 'internal' && tierAllowsRealStore,
    tierAllowsRealStore,
    rewardMode,
    allowsDailyCashout: rewardMode !== 'internal' && tier.allows_daily_cashout === 1,
    storeDiscountPct: tier.store_discount_pct,
    carriedFrom: user?.tier_carry_key ?? null,
    grandfatheredUntil: user?.grandfathered_store_until ?? null,
  }
}

export function ladder(db: Database, cpMonth: number): Array<Record<string, unknown>> {
  return listTiers(db).map((t) => ({ key: t.key, minCp: t.min_cp_month, label: t.label, reached: cpMonth >= t.min_cp_month }))
}

// ---------------------------------------------------------------------------
// Draw tickets
// ---------------------------------------------------------------------------

export function grantDrawTicket(
  db: Database,
  userId: string,
  source: string,
  localDay: string,
  sourceRefId: string | null = null,
): string | null {
  if (sourceRefId) {
    const dupe = db
      .query('SELECT id FROM draw_tickets WHERE user_id = ? AND source = ? AND source_ref_id = ?')
      .get(userId, source, sourceRefId) as { id: string } | null
    if (dupe) return null
  }
  const id = newId('dt')
  db.query(
    `INSERT INTO draw_tickets (id, user_id, source, source_ref_id, local_day, granted_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, userId, source, sourceRefId, localDay, isoNow())
  return id
}

// ---------------------------------------------------------------------------
// Notifications + audit
// ---------------------------------------------------------------------------

export function notify(
  db: Database,
  userId: string,
  kind: string,
  title: string,
  body: string,
  payload: Record<string, unknown> = {},
  priority: 'low' | 'normal' | 'high' = 'normal',
  createdBy: string | null = null,
): string {
  const id = newId('nt')
  db.query(
    `INSERT INTO notifications (id, user_id, kind, title, body, payload_json, priority, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, userId, kind, title.slice(0, 120), body.slice(0, 500), JSON.stringify(payload), priority, createdBy, isoNow())
  return id
}

export function unreadCount(db: Database, userId: string): number {
  const row = db
    .query('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL AND dismissed_at IS NULL')
    .get(userId) as { c: number }
  return row.c
}

export function audit(
  db: Database,
  opts: {
    actorId: string | null
    actorRole: string | null
    action: string
    entityType: string
    entityId?: string | null
    before?: unknown
    after?: unknown
    requestId?: string | null
    localDay: string
    ip?: string | null
    userAgent?: string | null
  },
): string {
  const id = newId('al')
  db.query(
    `INSERT INTO audit_log (id, actor_id, actor_role, action, entity_type, entity_id, before_json,
                            after_json, request_id, ip, user_agent, local_day, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    opts.actorId,
    opts.actorRole,
    opts.action,
    opts.entityType,
    opts.entityId ?? null,
    opts.before === undefined ? null : JSON.stringify(opts.before),
    opts.after === undefined ? null : JSON.stringify(opts.after),
    opts.requestId ?? null,
    opts.ip ?? null,
    opts.userAgent ?? null,
    opts.localDay,
    isoNow(),
  )
  return id
}

// ---------------------------------------------------------------------------
// Claim pay-period buckets
// ---------------------------------------------------------------------------

export function payPeriodKey(
  repeatPolicy: string,
  localDay: string,
  tz: string,
  claimId: string,
): string {
  switch (repeatPolicy) {
    case 'daily':
      return `day:${localDay}`
    case 'weekly':
      return `week:${getIsoWeekKey(tz, new Date(`${localDay}T12:00:00Z`))}`
    case 'once':
      return 'once'
    default:
      return `claim:${claimId}`
  }
}

export function tierFromKey(db: Database, key: string): TierRow | null {
  return tierByKey(db, key)
}
