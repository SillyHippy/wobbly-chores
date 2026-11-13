/**
 * Claim lifecycle: submit, resubmit, shared review queue, approve, send back,
 * cancel — plus the recheck-penalty ledger math and reward side effects.
 */
import type { Database } from 'bun:sqlite'
import type { AuthContext } from './auth'
import { requireAuth, requireRole, requireStepUp } from './auth'
import {
  audit,
  computeBalances,
  getConfigBool,
  getConfigInt,
  grantDrawTicket,
  notify,
  payPeriodKey,
  postLedger,
  sumLedger,
  type LedgerInput,
} from './economy'
import { ApiError, isoNow, jsonResponse, newId, requireString, safeJson } from './http'
import { activePet, advancePetStage, getPet, hydratePet } from './pets'
import { route, type Ctx, type Route } from './router'
import { effectiveTier, tierByKey } from './tz'

interface ChoreRow {
  id: string
  title: string
  emoji: string
  room_tag: string
  points_base: number
  deep_clean_bonus: number
  repeat_policy: string
  max_claims_per_day: number
  deep_clean_enabled: number
  deep_clean_window_start: string | null
  deep_clean_window_end: string | null
  big_chore: number
  min_tier: string | null
  is_active: number
  archived_at: string | null
  steps_json: string
}

function choreById(db: Database, id: string): ChoreRow | null {
  return (db.query('SELECT * FROM chores WHERE id = ?').get(id) as ChoreRow | null) ?? null
}

function checklistRows(db: Database, choreId: string) {
  return db
    .query('SELECT id, position, text, is_required FROM chore_checklist_items WHERE chore_id = ? ORDER BY position ASC')
    .all(choreId) as Array<{ id: string; position: number; text: string; is_required: number }>
}

interface Ack {
  itemId: string
  acknowledged: boolean
}

function buildChecklistSnapshot(
  db: Database,
  choreId: string,
  submitted: unknown,
): { snapshot: Array<{ id: string; position: number; text: string; acknowledged: boolean }>; requiredOk: boolean } {
  const items = checklistRows(db, choreId)
  const byId = new Map(items.map((i) => [i.id, i]))
  const acks = new Map<string, boolean>()

  if (Array.isArray(submitted)) {
    for (const raw of submitted) {
      const itemId = String((raw as any)?.itemId ?? '')
      if (!byId.has(itemId)) {
        throw new ApiError(422, 'VALIDATION_FAILED', 'One of those checklist lines is not on this chore.', {
          fields: { checklist: itemId },
        })
      }
      acks.set(itemId, (raw as any)?.acknowledged === true)
    }
  }

  const snapshot = items.map((i) => ({
    id: i.id,
    position: i.position,
    text: i.text,
    acknowledged: acks.get(i.id) === true,
  }))

  const requiredOk = items.every((i) => i.is_required !== 1 || acks.get(i.id) === true)
  return { snapshot, requiredOk }
}

function claimOut(row: any) {
  return {
    id: row.id,
    choreId: row.chore_id,
    userId: row.user_id,
    status: row.status,
    localDay: row.local_day,
    payPeriodKey: row.pay_period_key,
    pointsBase: row.points_base,
    pointsDeepClean: row.points_deep_clean,
    pointsTotal: row.points_total,
    deepCleanClaimed: row.deep_clean_claimed === 1,
    checklist: safeJson<any[]>(row.checklist_snapshot_json, []),
    stepsTotal: row.steps_total,
    stepsSeen: row.steps_seen,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at,
    reviewerId: row.reviewer_id,
    reviewNote: row.review_note,
    sendbackCount: row.sendback_count,
    createdAt: row.created_at,
  }
}

function penaltyFor(db: Database, claim: any) {
  const row = db
    .query('SELECT * FROM recheck_penalties WHERE user_id = ? AND chore_id = ? AND local_day = ?')
    .get(claim.user_id, claim.chore_id, claim.local_day) as any | null
  return (
    row ?? {
      sendback_count: 0,
      accrued_cp: 0,
      accrued_ep: 0,
      accrued_sc: 0,
      realized_cp: 0,
      realized_ep: 0,
      realized_sc: 0,
      settled_at: null,
    }
  )
}

/** Penalty still owed on a (user, chore, day) row: accrued minus already realized. */
function outstandingOf(p: { accrued_cp: number; accrued_ep: number; accrued_sc: number; realized_cp: number; realized_ep: number; realized_sc: number }) {
  return {
    cp: Math.max(0, p.accrued_cp - p.realized_cp),
    ep: Math.max(0, p.accrued_ep - p.realized_ep),
    sc: Math.max(0, p.accrued_sc - p.realized_sc),
  }
}

/** The bucket two siblings would both be paid in: the pay period, or the day for 'always' chores. */
function siblingBucketSql(repeatPolicy: string): string {
  return repeatPolicy === 'always' ? 'c.local_day = ?' : 'c.pay_period_key = ?'
}

/** H4: another child's live (pending / sent back / approved) claim on the same chore in the same bucket. */
export function siblingClaim(
  db: Database,
  chore: { id: string; repeat_policy: string },
  userId: string,
  bucket: string,
): { id: string; user_id: string; status: string; display_name: string } | null {
  return db
    .query(
      `SELECT c.id, c.user_id, c.status, u.display_name FROM claims c JOIN users u ON u.id = c.user_id
       WHERE c.chore_id = ? AND c.user_id <> ? AND c.status IN ('pending','sent_back','approved') AND ${siblingBucketSql(chore.repeat_policy)}
       ORDER BY CASE c.status WHEN 'approved' THEN 0 ELSE 1 END, c.created_at LIMIT 1`,
    )
    .get(chore.id, userId, bucket) as any | null
}

function deepCleanInWindow(chore: ChoreRow, localDay: string): boolean {
  if (chore.deep_clean_enabled !== 1) return false
  if (chore.deep_clean_window_start && chore.deep_clean_window_start > localDay) return false
  if (chore.deep_clean_window_end && chore.deep_clean_window_end < localDay) return false
  return true
}

export const claimRoutes: Route[] = [
  // --- submit ------------------------------------------------------------
  route('POST', '/api/v1/claims', (ctx) => {
    const auth = requireAuth(ctx)
    const choreId = requireString(ctx.body, 'choreId', { min: 2, max: 64 })
    const chore = choreById(ctx.db, choreId)
    if (!chore || chore.is_active !== 1 || chore.archived_at) throw new ApiError(404, 'NOT_FOUND', 'That chore is not here.')

    // Tier gate
    if (chore.min_tier) {
      const tier = effectiveTier(ctx.db, auth.user.id, ctx.localDay.slice(0, 7))
      const min = tierByKey(ctx.db, chore.min_tier)
      if (min && tier.sort_order < min.sort_order) {
        throw new ApiError(403, 'TIER_REQUIRED', `That chore unlocks at ${min.label}.`, { required: min.key })
      }
    }

    const claimId = newId('cl')
    const periodKey = payPeriodKey(chore.repeat_policy, ctx.localDay, ctx.tz, claimId)

    // One open claim per (user, chore).
    const open = ctx.db
      .query("SELECT id, status FROM claims WHERE user_id = ? AND chore_id = ? AND status IN ('pending','sent_back')")
      .get(auth.user.id, chore.id) as { id: string; status: string } | null
    if (open) {
      throw new ApiError(409, 'CLAIM_ALREADY_OPEN', 'You already have a claim waiting for this chore.', {
        claimId: open.id,
        status: open.status,
      })
    }

    // One paying claim per pay-period bucket.
    if (chore.repeat_policy !== 'always') {
      const paid = ctx.db
        .query("SELECT id FROM claims WHERE user_id = ? AND chore_id = ? AND pay_period_key = ? AND status = 'approved'")
        .get(auth.user.id, chore.id, periodKey) as { id: string } | null
      if (paid) {
        throw new ApiError(409, 'CHORE_ALREADY_PAID', 'That chore is already paid for this period.', { claimId: paid.id })
      }
    }

    // Unsettled recheck penalty blocks a re-claim.
    const penalty = ctx.db
      .query(
        // H2: a penalty blocks re-claiming TODAY only (never forever), and only while something is still owed.
        `SELECT id, accrued_cp, accrued_ep, accrued_sc, realized_cp, realized_ep, realized_sc FROM recheck_penalties
         WHERE user_id = ? AND chore_id = ? AND local_day = ? AND settled_at IS NULL AND accrued_cp > realized_cp`,
      )
      .get(auth.user.id, chore.id, ctx.localDay) as any | null
    if (penalty) {
      const owed = outstandingOf(penalty)
      throw new ApiError(409, 'CLAIM_PENALTY_UNSETTLED', 'Finish the recheck penalty before claiming this chore again.', {
        penalty: owed,
        penaltyId: penalty.id,
      })
    }

    // H1: a claim the kid withdrew AFTER a send-back still uses up today's slot (cancel-and-reclaim must
    // not reset the review loop). Withdrawing a fresh claim before any review is free, and a parent
    // cancelling a claim frees the slot (the parent chose to let them redo it).
    // H5: an 'always' chore pays at most once a day whatever maxClaimsPerDay says.
    const todayClaims = ctx.db
      .query(
        "SELECT COUNT(*) AS c FROM claims WHERE user_id = ? AND chore_id = ? AND local_day = ? AND (status <> 'cancelled' OR (sendback_count > 0 AND reviewer_id = user_id))",
      )
      .get(auth.user.id, chore.id, ctx.localDay) as { c: number }
    const dailyCap = chore.repeat_policy === 'always' ? 1 : chore.max_claims_per_day
    if (todayClaims.c >= dailyCap) {
      throw new ApiError(409, 'CONFLICT', 'You already claimed that chore as many times as allowed today.')
    }

    // H4: one physical chore pays one child per bucket unless the parent marked it shared.
    if ((chore as any).shared !== 1) {
      const bucket = chore.repeat_policy === 'always' ? ctx.localDay : periodKey
      const sib = siblingClaim(ctx.db, chore, auth.user.id, bucket)
      if (sib) {
        throw new ApiError(409, 'CHORE_TAKEN', `${sib.display_name} already took that one.`, {
          takenBy: { userId: sib.user_id, displayName: sib.display_name, status: sib.status },
        })
      }
    }

    const wantsDeepClean = ctx.body.deepClean === true
    if (wantsDeepClean && !deepCleanInWindow(chore, ctx.localDay)) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'Deep clean is not open right now.', {
        fields: { deepClean: 'window closed' },
      })
    }

    const { snapshot, requiredOk } = buildChecklistSnapshot(ctx.db, chore.id, ctx.body.checklist)
    if (!requiredOk) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'Tick every checklist line before submitting.', {
        fields: { checklist: 'required items must be acknowledged' },
      })
    }

    const stepsTotal = safeJson<string[]>(chore.steps_json, []).length
    let stepsSeen = Number(ctx.body.stepsSeen ?? stepsTotal)
    if (!Number.isInteger(stepsSeen) || stepsSeen < 0 || stepsSeen > stepsTotal) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'stepsSeen is out of range.', { fields: { stepsSeen: `0..${stepsTotal}` } })
    }
    if (stepsSeen === 0) stepsSeen = stepsTotal

    const pointsBase = chore.points_base
    const pointsDeep = wantsDeepClean ? chore.deep_clean_bonus : 0
    const now = isoNow()

    ctx.db.query(
      `INSERT INTO claims (id, chore_id, user_id, status, local_day, pay_period_key, points_base, points_deep_clean,
                           points_total, deep_clean_claimed, checklist_snapshot_json, steps_total, steps_seen,
                           submitted_at, client_request_id, device_id, created_offline, created_at, updated_at)
       VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      claimId,
      chore.id,
      auth.user.id,
      ctx.localDay,
      periodKey,
      pointsBase,
      pointsDeep,
      pointsBase + pointsDeep,
      wantsDeepClean ? 1 : 0,
      JSON.stringify(snapshot),
      stepsTotal,
      stepsSeen,
      now,
      ctx.body.clientRequestId ?? null,
      ctx.req.headers.get('x-device-id') ?? null,
      ctx.body.createdOffline === true ? 1 : 0,
      now,
      now,
    )

    // Notify every reviewer except the claimant.
    const reviewers = ctx.db
      .query("SELECT id FROM users WHERE is_active = 1 AND role IN ('admin','coadmin') AND id <> ?")
      .all(auth.user.id) as Array<{ id: string }>
    for (const r of reviewers) {
      notify(
        ctx.db,
        r.id,
        'claim_pending',
        `${auth.user.display_name} finished ${chore.title}`,
        `${pointsBase + pointsDeep} pts waiting for your inspection.`,
        { claimId, choreId: chore.id },
      )
    }

    const claim = ctx.db.query('SELECT * FROM claims WHERE id = ?').get(claimId) as any
    return jsonResponse(
      {
        claim: claimOut(claim),
        balances: computeBalances(ctx.db, auth.user.id, ctx.localDay),
        message: `🕐 ${pointsBase + pointsDeep} pts waiting inspection — reviews usually within 2 hours.`,
      },
      ctx.requestId,
      201,
    )
  }),

  // --- reads -------------------------------------------------------------
  route('GET', '/api/v1/claims/queue', (ctx) => {
    requireRole(ctx, ['admin', 'coadmin'])
    const claims = ctx.db.query('SELECT * FROM v_claim_queue ORDER BY submitted_at ASC').all() as any[]
    // H3: the reviewer needs base vs deep-clean split to decide the opt-in tick.
    // H4: flag a second open claim for the same physical chore in the same bucket (unless shared).
    const extraQ = ctx.db.query(
      `SELECT c.points_base, c.points_deep_clean, c.pay_period_key, ch.repeat_policy, ch.shared FROM claims c JOIN chores ch ON ch.id = c.chore_id WHERE c.id = ?`,
    )
    const extra = new Map<string, any>()
    for (const c of claims) extra.set(c.claim_id, extraQ.get(c.claim_id))
    const bucketOf = (c: any) => {
      const e = extra.get(c.claim_id)
      return `${c.chore_id}|${e?.repeat_policy === 'always' ? c.local_day : e?.pay_period_key}`
    }
    const firstInBucket = new Map<string, string>()
    for (const c of claims) if (extra.get(c.claim_id)?.shared !== 1 && !firstInBucket.has(bucketOf(c))) firstInBucket.set(bucketOf(c), c.claim_id)
    const storeRequests = ctx.db
      .query(
        `SELECT sr.id, sr.user_id, u.display_name, p.name AS prize_name, sr.sc_spent, sr.requested_at
         FROM store_redemptions sr JOIN users u ON u.id = sr.user_id JOIN store_prizes p ON p.id = sr.prize_id
         WHERE sr.status IN ('requested','approved') ORDER BY sr.requested_at ASC`,
      )
      .all() as any[]

    return jsonResponse(
      {
        claims: claims.map((c) => ({
          claimId: c.claim_id,
          userId: c.user_id,
          userName: c.user_name,
          avatarKey: c.avatar_key,
          choreId: c.chore_id,
          choreTitle: c.chore_title,
          emoji: c.chore_emoji,
          roomTag: c.room_tag,
          pointsTotal: c.points_total,
          pointsBase: extra.get(c.claim_id)?.points_base ?? c.points_total,
          pointsDeepClean: extra.get(c.claim_id)?.points_deep_clean ?? 0,
          duplicateOf:
            extra.get(c.claim_id)?.shared !== 1 && firstInBucket.get(bucketOf(c)) !== c.claim_id ? firstInBucket.get(bucketOf(c)) ?? null : null,
          deepCleanClaimed: c.deep_clean_claimed === 1,
          sendbackCount: c.sendback_count,
          localDay: c.local_day,
          submittedAt: c.submitted_at,
          waitingMinutes: c.waiting_minutes,
        })),
        storeRequests: storeRequests.map((s) => ({
          redemptionId: s.id,
          userId: s.user_id,
          userName: s.display_name,
          prizeName: s.prize_name,
          scSpent: s.sc_spent,
          requestedAt: s.requested_at,
        })),
        counts: { claims: claims.length, storeRequests: storeRequests.length },
      },
      ctx.requestId,
    )
  }),

  route('GET', '/api/v1/claims', (ctx) => {
    const auth = requireAuth(ctx)
    const status = ctx.url.searchParams.get('status') || 'all'
    const wantsMine = ctx.url.searchParams.get('mine')
    const userIdParam = ctx.url.searchParams.get('userId')
    const isReviewer = auth.user.role === 'admin' || auth.user.role === 'coadmin'
    const scopedUserId = isReviewer && wantsMine !== 'true' && userIdParam ? userIdParam : auth.user.id

    const clauses = ['c.user_id = ?']
    const args: unknown[] = [scopedUserId]
    if (status !== 'all') {
      clauses.push('c.status = ?')
      args.push(status)
    }
    const rows = ctx.db
      .query(`SELECT c.* FROM claims c WHERE ${clauses.join(' AND ')} ORDER BY c.created_at DESC LIMIT 100`)
      .all(...(args as any[])) as any[]
    return jsonResponse(rows.map(claimOut), ctx.requestId)
  }),

  route('GET', '/api/v1/claims/:id', (ctx) => {
    const auth = requireAuth(ctx)
    const claim = ctx.db.query('SELECT * FROM claims WHERE id = ?').get(ctx.params.id) as any | null
    if (!claim) throw new ApiError(404, 'NOT_FOUND', 'That claim is not here.')
    const isReviewer = auth.user.role === 'admin' || auth.user.role === 'coadmin'
    if (claim.user_id !== auth.user.id && !isReviewer) throw new ApiError(404, 'NOT_FOUND', 'That claim is not here.')

    const chore = choreById(ctx.db, claim.chore_id)
    const reviews = ctx.db
      .query(
        `SELECT r.decision, r.note, r.reason_chips_json, r.created_at, u.display_name AS reviewer
         FROM claim_reviews r LEFT JOIN users u ON u.id = r.reviewer_id
         WHERE r.claim_id = ? ORDER BY r.created_at DESC`,
      )
      .all(claim.id) as any[]
    const penalty = penaltyFor(ctx.db, claim)

    return jsonResponse(
      {
        ...claimOut(claim),
        chore: chore ? { id: chore.id, title: chore.title, emoji: chore.emoji } : null,
        reviews: reviews.map((r) => ({
          decision: r.decision,
          note: r.note,
          reasonChips: safeJson<string[]>(r.reason_chips_json, []),
          reviewer: r.reviewer,
          createdAt: r.created_at,
        })),
        penalty: {
          sendbackCount: penalty.sendback_count,
          accruedCp: penalty.accrued_cp,
          accruedEp: penalty.accrued_ep,
          accruedSc: penalty.accrued_sc,
          settled: !!penalty.settled_at,
          blocksReclaim: !penalty.settled_at && penalty.accrued_cp > penalty.realized_cp,
        },
        canResubmit: claim.status === 'sent_back' && claim.user_id === auth.user.id,
        canCancel: ['pending', 'sent_back'].includes(claim.status) && claim.user_id === auth.user.id,
      },
      ctx.requestId,
    )
  }),

  // --- resubmit ----------------------------------------------------------
  route('POST', '/api/v1/claims/:id/resubmit', (ctx) => {
    const auth = requireAuth(ctx)
    const claim = ctx.db.query('SELECT * FROM claims WHERE id = ?').get(ctx.params.id) as any | null
    if (!claim || claim.user_id !== auth.user.id) throw new ApiError(404, 'NOT_FOUND', 'That claim is not here.')
    if (claim.status !== 'sent_back') throw new ApiError(409, 'CLAIM_NOT_PENDING', 'That claim is not waiting on a fix.')

    const chore = choreById(ctx.db, claim.chore_id)
    if (!chore) throw new ApiError(404, 'NOT_FOUND', 'That chore is no longer here.')

    let snapshot = safeJson<any[]>(claim.checklist_snapshot_json, [])
    if (ctx.body.checklist !== undefined) {
      const built = buildChecklistSnapshot(ctx.db, chore.id, ctx.body.checklist)
      if (!built.requiredOk) {
        throw new ApiError(422, 'VALIDATION_FAILED', 'Tick every checklist line before resubmitting.')
      }
      snapshot = built.snapshot
    }

    const stepsTotal = safeJson<string[]>(chore.steps_json, []).length
    const stepsSeen = ctx.body.stepsSeen === undefined ? Math.max(claim.steps_seen, stepsTotal) : Number(ctx.body.stepsSeen)
    if (!Number.isInteger(stepsSeen) || stepsSeen < 0 || stepsSeen > stepsTotal) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'stepsSeen is out of range.')
    }

    ctx.db
      .query(
        "UPDATE claims SET status = 'pending', checklist_snapshot_json = ?, steps_total = ?, steps_seen = ?, submitted_at = ?, updated_at = ? WHERE id = ?",
      )
      .run(JSON.stringify(snapshot), stepsTotal, stepsSeen, isoNow(), isoNow(), claim.id)

    return jsonResponse(
      {
        claim: claimOut(ctx.db.query('SELECT * FROM claims WHERE id = ?').get(claim.id)),
        balances: computeBalances(ctx.db, auth.user.id, ctx.localDay),
      },
      ctx.requestId,
    )
  }),

  // --- approve -----------------------------------------------------------
  route('POST', '/api/v1/claims/:id/approve', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    const claim = ctx.db.query('SELECT * FROM claims WHERE id = ?').get(ctx.params.id) as any | null
    if (!claim) throw new ApiError(404, 'NOT_FOUND', 'That claim is not here.')
    if (claim.status !== 'pending' && claim.status !== 'sent_back') {
      throw new ApiError(409, 'CLAIM_NOT_PENDING', 'That claim has already been settled.')
    }
    if (claim.user_id === auth.user.id && !getConfigBool(ctx.db, 'claims.allow_primary_admin_self_approve', false)) {
      throw new ApiError(403, 'SELF_APPROVAL_BLOCKED', 'A second parent has to approve your own chore.')
    }
    requireStepUp(ctx.db, auth, ctx.req, 'claim.approve', claim.id)
    if (claim.deep_clean_claimed === 1 && ctx.body.deepCleanVerified === false) {
      throw new ApiError(409, 'CONFLICT', 'Deep clean has to be verified before approving.', { field: 'deepCleanVerified' })
    }

    const chore = choreById(ctx.db, claim.chore_id)
    if (!chore) throw new ApiError(404, 'NOT_FOUND', 'That chore is no longer here.')

    // H4: never pay a second child for the same physical chore in the same bucket (unless shared).
    if ((chore as any).shared !== 1) {
      const bucket = chore.repeat_policy === 'always' ? claim.local_day : claim.pay_period_key
      const sib = siblingClaim(ctx.db, chore, claim.user_id, bucket)
      if (sib && sib.status === 'approved') {
        throw new ApiError(409, 'CHORE_ALREADY_PAID', `${sib.display_name} was already paid for this chore. Cancel this one, or mark the chore shared.`, {
          duplicateOf: sib.id,
        })
      }
    }

    // H3: the deep-clean bonus is opt-IN. Unless the parent explicitly ticks it as verified, only the
    // base points are paid (the frozen snapshot is rewritten so the claim row tells the truth).
    let deepCleanPaid = claim.deep_clean_claimed === 1 && claim.points_deep_clean > 0
    if (deepCleanPaid && ctx.body.deepCleanVerified !== true) {
      deepCleanPaid = false
      claim.points_deep_clean = 0
      claim.points_total = claim.points_base
    }

    const beforeBalances = computeBalances(ctx.db, claim.user_id, ctx.localDay)
    const beforeTier = effectiveTier(ctx.db, claim.user_id, ctx.localDay.slice(0, 7))
    const epRate = getConfigInt(ctx.db, 'economy.ep_per_point', 1)
    const scRate = getConfigInt(ctx.db, 'economy.sc_per_point', 1)
    const cp = claim.points_total as number
    const ep = Math.floor(cp * epRate)
    const sc = Math.floor(cp * scRate)
    const now = isoNow()
    const penalty = penaltyFor(ctx.db, claim)
    let penaltyOut = { cp: 0, ep: 0, sc: 0 }
    let ticket: string | null = null
    let bundleBonus: any = null
    let stageBefore: string | null = null

    const tx = ctx.db.transaction(() => {
      ctx.db
        .query(
          `UPDATE claims SET status = 'approved', reviewed_at = ?, reviewer_id = ?, review_note = ?, updated_at = ?,
                             points_deep_clean = ?, points_total = ?
           WHERE id = ?`,
        )
        .run(now, auth.user.id, ctx.body.note ?? null, now, claim.points_deep_clean, claim.points_total, claim.id)

      ctx.db.query(
        `INSERT INTO claim_reviews (id, claim_id, reviewer_id, decision, note, reason_chips_json,
                                    penalty_applied_cp, penalty_applied_ep, penalty_applied_sc, local_day, created_at)
         VALUES (?, ?, ?, 'approved', ?, '[]', 0, 0, 0, ?, ?)`,
      ).run(newId('cr'), claim.id, auth.user.id, ctx.body.note ?? null, ctx.localDay, now)

      const creditId = postLedger(ctx.db, {
        userId: claim.user_id,
        kind: 'claim_approved',
        cp,
        ep,
        sc,
        localDay: claim.local_day,
        refType: 'claim',
        refId: claim.id,
        dedupeKey: `claim:${claim.id}:credit`,
        note: chore.title,
        createdBy: auth.user.id,
      })

      // Realize any accrued recheck penalty against this approval.
      const owedNow = outstandingOf(penalty)
      if (!penalty.settled_at && owedNow.cp > 0) {
        const pcp = Math.min(owedNow.cp, cp)
        const pep = Math.min(owedNow.ep, ep)
        const psc = Math.min(owedNow.sc, sc)
        if (pcp > 0 || pep > 0 || psc > 0) {
          postLedger(ctx.db, {
            userId: claim.user_id,
            kind: 'claim_penalty',
            cp: -pcp,
            ep: -pep,
            sc: -psc,
            localDay: claim.local_day,
            refType: 'claim',
            refId: claim.id,
            dedupeKey: `claim:${claim.id}:penalty:${penalty.sendback_count || 1}`,
            note: 'Recheck penalty',
            createdBy: auth.user.id,
            countsTowardTier: false,
          } as LedgerInput)
          penaltyOut = { cp: pcp, ep: pep, sc: psc }
          ctx.db
            .query(
              `UPDATE recheck_penalties SET realized_cp = realized_cp + ?, realized_ep = realized_ep + ?,
                                           realized_sc = realized_sc + ?, settled_at = ?, settled_by = ?,
                                           settled_via = 'paid', updated_at = ?
               WHERE user_id = ? AND chore_id = ? AND local_day = ?`,
            )
            .run(pcp, pep, psc, now, claim.user_id, now, claim.user_id, claim.chore_id, claim.local_day)
        }
      }

      // Feed the active pet: EP growth, chore clock, revive, celebrate.
      const pet = activePet(ctx.db, claim.user_id)
      if (pet) {
        stageBefore = pet.stage
        ctx.db
          .query(
            `UPDATE pets SET growth_ep = growth_ep + ?, last_chore_at = ?, is_skeleton = 0, skeleton_since = NULL,
                             mood = 'celebrating', updated_at = ? WHERE id = ?`,
          )
          .run(ep, now, now, pet.id)
        advancePetStage(ctx.db, pet.id)
      }

      // Big chore OR five small chores in a day -> bonus draw ticket.
      if (chore.big_chore === 1) {
        ticket = grantDrawTicket(ctx.db, claim.user_id, 'big_chore', claim.local_day, claim.id)
      } else {
        const smallDone = ctx.db
          .query(
            `SELECT COUNT(*) AS c FROM claims c JOIN chores ch ON ch.id = c.chore_id
             WHERE c.user_id = ? AND c.local_day = ? AND c.status = 'approved' AND ch.big_chore = 0`,
          )
          .get(claim.user_id, claim.local_day) as { c: number }
        const threshold = getConfigInt(ctx.db, 'draw.bonus_five_small_threshold', 5)
        if (smallDone.c >= threshold) {
          ticket = grantDrawTicket(ctx.db, claim.user_id, 'five_small', claim.local_day, `${claim.user_id}:${claim.local_day}`)
        }
      }

      // Room bundle: all member chores approved for the same local day.
      const bundle = ctx.db.query('SELECT * FROM room_bundles WHERE room_tag = ? AND is_active = 1').get(chore.room_tag) as any | null
      if (bundle) {
        const progress = ctx.db
          .query(
            `SELECT COUNT(*) AS total,
                    COALESCE(SUM(CASE WHEN EXISTS (
                      SELECT 1 FROM claims c WHERE c.user_id = ? AND c.chore_id = ch.id
                        AND c.status = 'approved' AND c.local_day = ?
                    ) THEN 1 ELSE 0 END), 0) AS done
             FROM chores ch WHERE ch.room_tag = ? AND ch.is_active = 1 AND ch.archived_at IS NULL`,
          )
          .get(claim.user_id, claim.local_day, chore.room_tag) as { total: number; done: number }

        const dedupe = `bundle:${claim.user_id}:${bundle.id}:${claim.local_day}`
        const already = ctx.db.query('SELECT id FROM points_ledger WHERE dedupe_key = ?').get(dedupe)
        // A room created on the fly has a 0/0/0 bundle: completing it must not post an all-zero ledger
        // row (the ledger CHECK refuses it and the whole approval would fail with a 422).
        const hasBonus = (bundle.bonus_cp ?? 0) > 0 || (bundle.bonus_ep ?? 0) > 0 || (bundle.bonus_sc ?? 0) > 0
        if (hasBonus && progress.total > 0 && progress.done >= progress.total && !already) {
          postLedger(ctx.db, {
            userId: claim.user_id,
            kind: 'bundle_bonus',
            cp: bundle.bonus_cp,
            ep: bundle.bonus_ep,
            sc: bundle.bonus_sc,
            localDay: claim.local_day,
            refType: 'bundle',
            refId: bundle.id,
            dedupeKey: dedupe,
            note: `${bundle.name} bundle complete`,
            createdBy: auth.user.id,
          })
          bundleBonus = {
            roomTag: bundle.room_tag,
            name: bundle.name,
            cp: bundle.bonus_cp,
            ep: bundle.bonus_ep,
            sc: bundle.bonus_sc,
            rewardLabel: bundle.reward_label,
          }
        }
      }

      notify(
        ctx.db,
        claim.user_id,
        'claim_approved',
        'Approved! Points landed 🎉',
        `${chore.title}: +${cp} CP`,
        { claimId: claim.id, cp, ep, sc, ledgerId: creditId },
      )
    })
    tx()

    const afterBalances = computeBalances(ctx.db, claim.user_id, ctx.localDay)
    const afterTier = effectiveTier(ctx.db, claim.user_id, ctx.localDay.slice(0, 7))
    const petAfter = activePet(ctx.db, claim.user_id)

    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'claim.approve',
      entityType: 'claim',
      entityId: claim.id,
      before: { status: claim.status },
      after: { status: 'approved', cp, ep, sc, penalty: penaltyOut, deepCleanPaid },
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })

    return jsonResponse(
      {
        claim: claimOut(ctx.db.query('SELECT * FROM claims WHERE id = ?').get(claim.id)),
        effects: {
          cp,
          ep,
          sc,
          penalty: penaltyOut,
          deepCleanPaid,
          balances: afterBalances,
          tier: { before: beforeTier.key, after: afterTier.key, changed: beforeTier.key !== afterTier.key },
          pet: petAfter
            ? {
                id: petAfter.id,
                mood: 'celebrating',
                growthEp: petAfter.growth_ep,
                stage: petAfter.stage,
                evolved: !!stageBefore && stageBefore !== petAfter.stage,
              }
            : null,
          streak: null,
          bundleBonus,
          bonusDrawTicket: ticket ? { id: ticket } : null,
          before: beforeBalances,
        },
      },
      ctx.requestId,
    )
  }),

  // --- send back ---------------------------------------------------------
  route('POST', '/api/v1/claims/:id/sendback', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    const claim = ctx.db.query('SELECT * FROM claims WHERE id = ?').get(ctx.params.id) as any | null
    if (!claim) throw new ApiError(404, 'NOT_FOUND', 'That claim is not here.')
    if (claim.status !== 'pending' && claim.status !== 'sent_back') {
      throw new ApiError(409, 'CLAIM_NOT_PENDING', 'That claim has already been settled.')
    }
    if (claim.user_id === auth.user.id && !getConfigBool(ctx.db, 'claims.allow_primary_admin_self_approve', false)) {
      throw new ApiError(403, 'SELF_APPROVAL_BLOCKED', 'You cannot review your own claim.')
    }
    requireStepUp(ctx.db, auth, ctx.req, 'claim.sendback', claim.id)

    const note = String(ctx.body.note ?? '').trim()
    const chips = Array.isArray(ctx.body.reasonChips) ? ctx.body.reasonChips.map((c: unknown) => String(c)).slice(0, 8) : []
    if (!note && chips.length === 0) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'Add a note or pick a reason chip.', { fields: { note: 'required' } })
    }
    if (note.length > 500) throw new ApiError(422, 'VALIDATION_FAILED', 'That note is too long.')

    const maxSendbacks = getConfigInt(ctx.db, 'penalty.max_sendbacks', 3)
    // H1: the grace already spent today survives cancel-and-reclaim (penalty row is per user/chore/day).
    const priorCount = Math.max(penaltyFor(ctx.db, claim).sendback_count, claim.sendback_count)
    if (claim.sendback_count >= maxSendbacks) {
      throw new ApiError(409, 'CLAIM_MAX_SENDBACKS', 'This claim has hit the send-back limit. Approve or cancel it.', {
        maxSendbacks,
      })
    }

    const freeSendbacks = getConfigInt(ctx.db, 'penalty.free_sendbacks', 2)
    const pct = getConfigInt(ctx.db, 'penalty.recheck_pct', 10)
    const newCount = priorCount + 1
    const amount = newCount > freeSendbacks ? Math.floor((claim.points_total * pct) / 100) : 0
    const now = isoNow()

    const tx = ctx.db.transaction(() => {
      ctx.db
        .query(
          `UPDATE claims SET status = 'sent_back', reviewed_at = ?, reviewer_id = ?, review_note = ?,
                             sendback_count = ?, updated_at = ? WHERE id = ?`,
        )
        .run(now, auth.user.id, note || chips.join(', '), newCount, now, claim.id)

      ctx.db.query(
        `INSERT INTO claim_reviews (id, claim_id, reviewer_id, decision, note, reason_chips_json,
                                    penalty_applied_cp, penalty_applied_ep, penalty_applied_sc, local_day, created_at)
         VALUES (?, ?, ?, 'sent_back', ?, ?, 0, 0, 0, ?, ?)`,
      ).run(newId('cr'), claim.id, auth.user.id, note || null, JSON.stringify(chips), ctx.localDay, now)

      {
        // Keyed to (user, chore, local_day) so claim churn cannot reset it. Written on EVERY send-back
        // (also free ones) so the count persists; a new charge re-opens a row that was settled earlier.
        ctx.db
          .query(
            `INSERT INTO recheck_penalties (id, user_id, chore_id, local_day, sendback_count,
                                            accrued_cp, accrued_ep, accrued_sc, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(user_id, chore_id, local_day) DO UPDATE SET
               sendback_count = MAX(recheck_penalties.sendback_count, excluded.sendback_count),
               accrued_cp = recheck_penalties.accrued_cp + excluded.accrued_cp,
               accrued_ep = recheck_penalties.accrued_ep + excluded.accrued_ep,
               accrued_sc = recheck_penalties.accrued_sc + excluded.accrued_sc,
               settled_at = CASE WHEN excluded.accrued_cp > 0 THEN NULL ELSE recheck_penalties.settled_at END,
               settled_by = CASE WHEN excluded.accrued_cp > 0 THEN NULL ELSE recheck_penalties.settled_by END,
               settled_via = CASE WHEN excluded.accrued_cp > 0 THEN NULL ELSE recheck_penalties.settled_via END,
               updated_at = excluded.updated_at`,
          )
          .run(newId('rp'), claim.user_id, claim.chore_id, claim.local_day, newCount, amount, amount, amount, now, now)
      }

      notify(
        ctx.db,
        claim.user_id,
        'claim_sent_back',
        'One more look needed 🔍',
        note || 'Check the notes and try again — you got this.',
        { claimId: claim.id, sendbackCount: newCount },
      )
    })
    tx()

    const penaltyRow = penaltyFor(ctx.db, claim)
    const message =
      amount > 0
        ? `Send-back ${newCount} — ${pct}% of this claim's points were deducted (${amount} each).`
        : `Send-back ${newCount} — still in the free grace window.`

    return jsonResponse(
      {
        claim: claimOut(ctx.db.query('SELECT * FROM claims WHERE id = ?').get(claim.id)),
        penalty: {
          sendbackCount: newCount,
          graceRemaining: Math.max(0, freeSendbacks - newCount),
          accrued: { cp: amount, ep: amount, sc: amount },
          accruedTotal: penaltyRow.accrued_cp,
          blocksReclaim: !penaltyRow.settled_at && penaltyRow.accrued_cp > penaltyRow.realized_cp,
          pct,
          message,
        },
        canResubmit: true,
        adminMayCancel: newCount >= maxSendbacks,
      },
      ctx.requestId,
    )
  }),

  // --- cancel ------------------------------------------------------------
  route('POST', '/api/v1/claims/:id/cancel', (ctx) => {
    const auth = requireAuth(ctx)
    const claim = ctx.db.query('SELECT * FROM claims WHERE id = ?').get(ctx.params.id) as any | null
    if (!claim) throw new ApiError(404, 'NOT_FOUND', 'That claim is not here.')
    const isReviewer = auth.user.role === 'admin' || auth.user.role === 'coadmin'
    if (claim.user_id !== auth.user.id && !isReviewer) throw new ApiError(404, 'NOT_FOUND', 'That claim is not here.')
    if (claim.status !== 'pending' && claim.status !== 'sent_back') {
      throw new ApiError(409, 'CLAIM_NOT_PENDING', 'Only an open claim can be cancelled.')
    }
    // A parent cancelling someone else's claim needs the PIN approval; a member withdrawing their own does not.
    if (claim.user_id !== auth.user.id) requireStepUp(ctx.db, auth, ctx.req, 'claim.cancel', claim.id)

    const penalty = penaltyFor(ctx.db, claim)
    let realized = { cp: 0, ep: 0, sc: 0 }
    let blocksReclaim = false

    const tx = ctx.db.transaction(() => {
      ctx.db
        .query("UPDATE claims SET status = 'cancelled', reviewed_at = ?, reviewer_id = ?, review_note = ?, updated_at = ? WHERE id = ?")
        .run(isoNow(), auth.user.id, ctx.body.reason ?? null, isoNow(), claim.id)
      ctx.db.query(
        `INSERT INTO claim_reviews (id, claim_id, reviewer_id, decision, note, reason_chips_json,
                                    penalty_applied_cp, penalty_applied_ep, penalty_applied_sc, local_day, created_at)
         VALUES (?, ?, ?, 'cancelled', ?, '[]', 0, 0, 0, ?, ?)`,
      ).run(newId('cr'), claim.id, auth.user.id, ctx.body.reason ?? null, ctx.localDay, isoNow())

      const owed = outstandingOf(penalty)
      if (!penalty.settled_at && owed.cp > 0) {
        const epBal = sumLedger(ctx.db, claim.user_id, 'ep_delta')
        const scBal = sumLedger(ctx.db, claim.user_id, 'sc_delta')
        if (epBal >= owed.ep && scBal >= owed.sc) {
          postLedger(ctx.db, {
            userId: claim.user_id,
            kind: 'claim_penalty',
            cp: -owed.cp,
            ep: -owed.ep,
            sc: -owed.sc,
            localDay: claim.local_day,
            refType: 'claim',
            refId: claim.id,
            dedupeKey: `claim:${claim.id}:penalty:cancel:${penalty.sendback_count}`,
            note: 'Recheck penalty (cancelled claim)',
            countsTowardTier: false,
          })
          ctx.db
            .query(
              `UPDATE recheck_penalties SET realized_cp = accrued_cp, realized_ep = accrued_ep,
                                           realized_sc = accrued_sc, settled_at = ?, settled_by = ?,
                                           settled_via = 'paid', updated_at = ?
               WHERE user_id = ? AND chore_id = ? AND local_day = ?`,
            )
            .run(isoNow(), claim.user_id, isoNow(), claim.user_id, claim.chore_id, claim.local_day)
          realized = owed
        } else {
          blocksReclaim = true
        }
      }
    })
    tx()

    return jsonResponse(
      {
        claim: claimOut(ctx.db.query('SELECT * FROM claims WHERE id = ?').get(claim.id)),
        penaltyRealized: realized,
        blocksReclaim,
      },
      ctx.requestId,
    )
  }),

  // --- recheck penalties: list open ones, waive (H2) ------------------------
  route(
    'GET',
    '/api/v1/admin/penalties',
    (ctx) => {
      requireRole(ctx, ['admin', 'coadmin'])
      const all = ctx.url.searchParams.get('status') === 'all'
      const rows = ctx.db
        .query(
          `SELECT rp.*, u.display_name, ch.title AS chore_title FROM recheck_penalties rp
           JOIN users u ON u.id = rp.user_id JOIN chores ch ON ch.id = rp.chore_id
           ${all ? '' : 'WHERE rp.settled_at IS NULL AND rp.accrued_cp > rp.realized_cp'}
           ORDER BY rp.local_day DESC, rp.updated_at DESC LIMIT 200`,
        )
        .all() as any[]
      return jsonResponse(
        rows.map((r) => ({
          id: r.id,
          userId: r.user_id,
          userName: r.display_name,
          choreId: r.chore_id,
          choreTitle: r.chore_title,
          localDay: r.local_day,
          sendbackCount: r.sendback_count,
          outstanding: outstandingOf(r),
          settledAt: r.settled_at,
          settledVia: r.settled_via,
          blocksReclaimToday: !r.settled_at && r.accrued_cp > r.realized_cp && r.local_day === ctx.localDay,
        })),
        ctx.requestId,
      )
    },
    { parent: true },
  ),

  route(
    'POST',
    '/api/v1/admin/penalties/:id/waive',
    (ctx) => {
      const auth = requireRole(ctx, ['admin', 'coadmin'])
      const row = ctx.db.query('SELECT * FROM recheck_penalties WHERE id = ?').get(ctx.params.id) as any | null
      if (!row) throw new ApiError(404, 'NOT_FOUND', 'That penalty is not here.')
      if (row.user_id === auth.user.id) throw new ApiError(403, 'SELF_APPROVAL_BLOCKED', 'Another parent has to waive your own penalty.')
      if (row.settled_at) {
        return jsonResponse({ id: row.id, settledVia: row.settled_via, replay: true }, ctx.requestId)
      }
      requireStepUp(ctx.db, auth, ctx.req, 'penalty.waive', row.id)
      const reason = String(ctx.body.reason ?? '').trim().slice(0, 300)
      const now = isoNow()
      const owed = outstandingOf(row)
      ctx.db
        .query("UPDATE recheck_penalties SET settled_at = ?, settled_by = ?, settled_via = 'waived', updated_at = ? WHERE id = ? AND settled_at IS NULL")
        .run(now, auth.user.id, now, row.id)
      audit(ctx.db, {
        actorId: auth.user.id,
        actorRole: auth.user.role,
        action: 'penalty.waive',
        entityType: 'recheck_penalty',
        entityId: row.id,
        before: { outstanding: owed, settledAt: null },
        after: { settledVia: 'waived', reason: reason || undefined },
        requestId: ctx.requestId,
        localDay: ctx.localDay,
      })
      notify(ctx.db, row.user_id, 'claim_sent_back', 'Fresh start \u2728', 'A grown-up cleared that recheck. You can try the chore again.', { penaltyId: row.id })
      return jsonResponse({ id: row.id, settledVia: 'waived', waived: owed }, ctx.requestId)
    },
    { parent: true },
  ),
]
