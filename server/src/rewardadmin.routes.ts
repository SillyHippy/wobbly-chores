/**
 * Parent-side dual-reward controls (blue-team §2.8): per-child reward mode, per-prize audience.
 *
 *   GET   /api/v1/admin/users/:id/rewards      what this child sees + money in progress (parent)
 *   PATCH /api/v1/admin/users/:id/rewards      { rewardMode?, cashMonthlyCapCents? } (owner + step-up 'people.rewards')
 *   PUT   /api/v1/admin/prizes/:id/audience    { userId, state: visible|hidden|only } (owner + step-up 'prize.audience')
 *   GET   /api/v1/admin/cash?month=YYYY-MM     cash promised / fulfilled this month, per child, budget, batches (parent)
 *   POST  /api/v1/admin/cash/batches/:id/settle  close a batch once every item in it is paid or declined (owner + step-up 'cash.settle')
 *
 * Turning external ON is announced to the child once (good news); turning it OFF is silent:
 * no notification, no banner, no inbox row (blue-team §2.9 rule 5).
 */
import type { Database } from 'bun:sqlite'
import { requireRole, requireStepUp, requireSuperAdmin } from './auth'
import { audit, getConfig, getConfigInt, notify } from './economy'
import { ApiError, isoNow, jsonResponse, requireString } from './http'
import { route, type Route } from './router'
import { audienceIndex, isExternalPrize, normaliseMode, prizeGate, REWARD_MODES, type RewardMode } from './rewardMode'
import { gateSubject } from './rewards.routes'
import { cashSummary, childCapCents } from './cash'

const PARENT = { parent: true } as const

function child(db: Database, id: string): any {
  const u = db.query('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').get(id) as any | null
  if (!u) throw new ApiError(404, 'NOT_FOUND', 'That person is not in this household.')
  return u
}

export function monthCashCents(db: Database, userId: string | null, monthKey: string, statuses: string[]): number {
  const marks = statuses.map(() => '?').join(',')
  const sql = `SELECT COALESCE(SUM(cash_cents), 0) AS c FROM store_redemptions
               WHERE cash_cents IS NOT NULL AND substr(local_day, 1, 7) = ? AND status IN (${marks})${userId ? ' AND user_id = ?' : ''}`
  const args: unknown[] = [monthKey, ...statuses]
  if (userId) args.push(userId)
  return (db.query(sql).get(...(args as any[])) as { c: number }).c
}

export function effectiveCashCap(db: Database, user: { id: string }): number {
  return childCapCents(db, user.id)
}

function rewardsView(db: Database, u: any, localDay: string) {
  const monthKey = localDay.slice(0, 7)
  const ppd = Number(getConfig(db, 'economy.points_per_dollar', '100')) || 100
  const who = gateSubject(db, u.id, localDay)
  const idx = audienceIndex(db, u.id)
  const audienceRows = db.query('SELECT prize_id, user_id, state FROM prize_audience').all() as Array<{ prize_id: string; user_id: string; state: string }>
  const prizes = db.query('SELECT * FROM store_prizes WHERE is_active = 1 ORDER BY section ASC, sort_order ASC').all() as any[]
  const external = prizes.filter((p) => isExternalPrize(p))
  const inProgress = (db
    .query(
      `SELECT COUNT(*) AS c FROM store_redemptions sr JOIN store_prizes p ON p.id = sr.prize_id
       WHERE sr.user_id = ? AND sr.status IN ('requested','approved')
         AND (p.section <> 'digital' OR p.kind = 'cash' OR p.cash_value_cents IS NOT NULL OR p.audience = 'external')`,
    )
    .get(u.id) as { c: number }).c
  const visible = prizes.filter((p) => {
    const g = prizeGate(p, who, idx)
    return g === 'OK' || g === 'TIER_REQUIRED'
  })
  return {
    userId: u.id,
    displayName: u.display_name,
    role: u.role,
    rewardMode: normaliseMode(u.reward_mode) as RewardMode,
    cashMonthlyCapCents: u.cash_monthly_cap_cents ?? null,
    effectiveCashCapCents: effectiveCashCap(db, u),
    cashThisMonth: {
      promisedCents: monthCashCents(db, u.id, monthKey, ['requested', 'approved']),
      fulfilledCents: monthCashCents(db, u.id, monthKey, ['fulfilled']),
    },
    inProgressExternal: inProgress,
    shelf: { visible: visible.length, external: visible.filter((p) => isExternalPrize(p)).length },
    /** Parent copy only. The app never answers "why can't I get money?" for the child. */
    parentNote:
      normaliseMode(u.reward_mode) === 'internal'
        ? `${u.display_name}'s rewards are set to in-app only. You can change this any time in People → ${u.display_name} → Rewards.`
        : null,
    externalPrizes: external.map((p) => {
      const mine = audienceRows.find((r) => r.prize_id === p.id && r.user_id === u.id)
      const onlyOthers = audienceRows.filter((r) => r.prize_id === p.id && r.state === 'only' && r.user_id !== u.id)
      const expected = p.cash_value_cents ? Math.max(1, Math.round((p.cash_value_cents * ppd) / 100)) : null
      return {
        id: p.id,
        name: p.name,
        emoji: p.emoji,
        priceSc: p.price_sc,
        cashValueCents: p.cash_value_cents,
        minTier: p.min_tier,
        audience: mine ? mine.state : onlyOthers.length > 0 ? 'only_other' : 'visible',
        /** Rate integrity badge: a dollar prize priced off the household rate is an arbitrage. */
        expectedPriceSc: expected,
        rateMismatch: expected !== null && expected !== p.price_sc,
      }
    }),
  }
}

export const rewardAdminRoutes: Route[] = [
  route(
    'GET',
    '/api/v1/admin/cash',
    (ctx) => {
      requireRole(ctx, ['admin', 'coadmin'])
      const month = ctx.url.searchParams.get('month') || ctx.localDay.slice(0, 7)
      if (!/^\d{4}-\d{2}$/.test(month)) throw new ApiError(422, 'VALIDATION_FAILED', 'month must be YYYY-MM.', { fields: { month: 'YYYY-MM' } })
      return jsonResponse(cashSummary(ctx.db, month), ctx.requestId)
    },
    PARENT,
  ),

  route(
    'POST',
    '/api/v1/admin/cash/batches/:id/settle',
    (ctx) => {
      const auth = requireSuperAdmin(ctx)
      const batch = ctx.db.query('SELECT * FROM cashout_batches WHERE id = ?').get(ctx.params.id) as any | null
      if (!batch) throw new ApiError(404, 'NOT_FOUND', 'That payout batch is not here.')
      requireStepUp(ctx.db, auth, ctx.req, 'cash.settle', batch.id)
      if (batch.status === 'settled') return jsonResponse({ id: batch.id, status: 'settled', replay: true }, ctx.requestId)
      if (batch.status !== 'open') throw new ApiError(409, 'CONFLICT', 'That batch is closed.')
      const open = (ctx.db
        .query("SELECT COUNT(*) AS c FROM store_redemptions WHERE batch_id = ? AND status IN ('requested','approved')")
        .get(batch.id) as { c: number }).c
      if (open > 0) {
        throw new ApiError(409, 'BATCH_HAS_OPEN_ITEMS', `${open} item${open === 1 ? '' : 's'} in this batch still need to be handed over or declined.`, { openItems: open })
      }
      const now = isoNow()
      ctx.db.query("UPDATE cashout_batches SET status = 'settled', settled_at = ?, settled_by = ? WHERE id = ? AND status = 'open'").run(now, auth.user.id, batch.id)
      audit(ctx.db, {
        actorId: auth.user.id,
        actorRole: auth.user.role,
        action: 'cash.settle',
        entityType: 'cashout_batch',
        entityId: batch.id,
        before: { status: batch.status, totalCents: batch.total_cents, itemCount: batch.item_count },
        after: { status: 'settled' },
        requestId: ctx.requestId,
        localDay: ctx.localDay,
      })
      return jsonResponse({ id: batch.id, status: 'settled', settledAt: now, totalCents: batch.total_cents }, ctx.requestId)
    },
    PARENT,
  ),

  route(
    'GET',
    '/api/v1/admin/users/:id/rewards',
    (ctx) => {
      requireRole(ctx, ['admin', 'coadmin'])
      return jsonResponse(rewardsView(ctx.db, child(ctx.db, ctx.params.id), ctx.localDay), ctx.requestId)
    },
    PARENT,
  ),

  route(
    'PATCH',
    '/api/v1/admin/users/:id/rewards',
    (ctx) => {
      const auth = requireSuperAdmin(ctx)
      const u = child(ctx.db, ctx.params.id)
      if (u.role !== 'member') {
        throw new ApiError(422, 'VALIDATION_FAILED', 'Reward settings are for kids.', { fields: { userId: 'member only' } })
      }
      const wantsMode = ctx.body.rewardMode !== undefined
      const wantsCap = ctx.body.cashMonthlyCapCents !== undefined
      if (!wantsMode && !wantsCap) throw new ApiError(422, 'VALIDATION_FAILED', 'Nothing to change.')
      let mode: RewardMode = normaliseMode(u.reward_mode)
      if (wantsMode) {
        if (!(REWARD_MODES as readonly string[]).includes(String(ctx.body.rewardMode))) {
          throw new ApiError(422, 'VALIDATION_FAILED', 'rewardMode must be internal, both or external.', { fields: { rewardMode: REWARD_MODES.join('|') } })
        }
        mode = ctx.body.rewardMode as RewardMode
      }
      let cap: number | null = u.cash_monthly_cap_cents ?? null
      if (wantsCap) {
        if (ctx.body.cashMonthlyCapCents === null) cap = null
        else {
          const n = Number(ctx.body.cashMonthlyCapCents)
          if (!Number.isInteger(n) || n < 0 || n > 1_000_000) {
            throw new ApiError(422, 'VALIDATION_FAILED', 'cashMonthlyCapCents must be a whole number of cents, or null.', { fields: { cashMonthlyCapCents: 'integer 0..1000000|null' } })
          }
          cap = n
        }
      }
      requireStepUp(ctx.db, auth, ctx.req, 'people.rewards', u.id)
      const before = { rewardMode: normaliseMode(u.reward_mode), cashMonthlyCapCents: u.cash_monthly_cap_cents ?? null }
      const tx = ctx.db.transaction(() => {
        ctx.db.query('UPDATE users SET reward_mode = ?, cash_monthly_cap_cents = ?, updated_at = ? WHERE id = ?').run(mode, cap, isoNow(), u.id)
        // Good news is announced once; a removal is silent (no notification of any kind).
        if (before.rewardMode === 'internal' && mode !== 'internal') {
          notify(ctx.db, u.id, 'system', 'New in your Shop: real-life rewards', 'Take a look 👀', { kind: 'reward_mode_upgrade' })
        }
        audit(ctx.db, {
          actorId: auth.user.id,
          actorRole: auth.user.role,
          action: 'people.rewards',
          entityType: 'user',
          entityId: u.id,
          before,
          after: { rewardMode: mode, cashMonthlyCapCents: cap },
          requestId: ctx.requestId,
          localDay: ctx.localDay,
        })
      })
      tx()
      const view = rewardsView(ctx.db, child(ctx.db, u.id), ctx.localDay)
      return jsonResponse(
        {
          ...view,
          // Downgrade guard: promised rewards are honoured, never silently cancelled.
          warning:
            mode === 'internal' && view.inProgressExternal > 0
              ? `${view.inProgressExternal} request${view.inProgressExternal === 1 ? '' : 's'} in progress will still be honoured.`
              : null,
        },
        ctx.requestId,
      )
    },
    PARENT,
  ),

  route(
    'PUT',
    '/api/v1/admin/prizes/:id/audience',
    (ctx) => {
      const auth = requireSuperAdmin(ctx)
      const prize = ctx.db.query('SELECT * FROM store_prizes WHERE id = ?').get(ctx.params.id) as any | null
      if (!prize) throw new ApiError(404, 'NOT_FOUND', 'That prize is not on the shelf.')
      const userId = requireString(ctx.body, 'userId', { min: 2, max: 64 })
      const u = child(ctx.db, userId)
      const state = String(ctx.body.state ?? '')
      if (!['visible', 'hidden', 'only'].includes(state)) {
        throw new ApiError(422, 'VALIDATION_FAILED', 'state must be visible, hidden or only.', { fields: { state: 'visible|hidden|only' } })
      }
      requireStepUp(ctx.db, auth, ctx.req, 'prize.audience', prize.id)
      const prev = ctx.db.query('SELECT state FROM prize_audience WHERE prize_id = ? AND user_id = ?').get(prize.id, u.id) as { state: string } | null
      if (state === 'visible') ctx.db.query('DELETE FROM prize_audience WHERE prize_id = ? AND user_id = ?').run(prize.id, u.id)
      else {
        ctx.db
          .query(
            `INSERT INTO prize_audience (prize_id, user_id, state, reason, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(prize_id, user_id) DO UPDATE SET state = excluded.state, reason = excluded.reason, created_by = excluded.created_by`,
          )
          .run(prize.id, u.id, state, ctx.body.reason ? String(ctx.body.reason).slice(0, 200) : null, auth.user.id, isoNow())
      }
      audit(ctx.db, {
        actorId: auth.user.id,
        actorRole: auth.user.role,
        action: 'prize.audience',
        entityType: 'store_prize',
        entityId: prize.id,
        before: { userId: u.id, state: prev?.state ?? 'visible' },
        after: { userId: u.id, state },
        requestId: ctx.requestId,
        localDay: ctx.localDay,
      })
      return jsonResponse({ prizeId: prize.id, userId: u.id, state }, ctx.requestId)
    },
    PARENT,
  ),
]
