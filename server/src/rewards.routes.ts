/**
 * Treasure codes, the store (cosmetics, prizes, cashouts) and card draws.
 */
import type { Database } from 'bun:sqlite'
import { iconForCode, isCodeIcon } from './codeIcons'
import type { AuthContext } from './auth'
import { requireAuth, requireRole, requireStepUp, requireStepUpAny } from './auth'
import {
  audit,
  computeBalances,
  getConfig,
  getConfigBool,
  getConfigInt,
  grantDrawTicket,
  notify,
  postLedger,
  tierSnapshotForUser,
} from './economy'
import { ApiError, isoNow, jsonResponse, newId, requireString, safeJson, sha256Hex } from './http'
import { activePet, getPet, getSpecies, hydratePet, petDetail } from './pets'
import { petEffectivePrice, petShelfItems } from './petStore'
import { route, type Ctx, type Route } from './router'
import { effectiveTier, tierByKey } from './tz'
import { assertCashLimits, assertSkuLimit, attachToBatch } from './cash'
import { autoEquipHouse } from './houses'
import { eggPayload } from './eggs'
import { audienceIndex, isExternalPrize, prizeGate, shelfVisible, rewardModeFor, type GateSubject } from './rewardMode'

/** Who is looking at the shelf, for the dual-reward gate (audience -> mode -> tier). */
export function gateSubject(db: Database, userId: string, localDay: string): GateSubject {
  const snap = tierSnapshotForUser(db, userId, localDay) as any
  return { userId, mode: rewardModeFor(db, userId), tierKey: String(snap.key), tierAllowsRealStore: snap.tierAllowsRealStore === true }
}

/** Prizes this child may see on a shelf: audience- and mode-hidden prizes are removed entirely (never a locked teaser). */
export function visiblePrizes(db: Database, userId: string, localDay: string, rows: any[]): any[] {
  const who = gateSubject(db, userId, localDay)
  const idx = audienceIndex(db, userId)
  return rows.filter((p) => shelfVisible(prizeGate(p, who, idx)))
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function discountedPrice(tierDiscountPct: number, price: number): number {
  return Math.max(0, Math.floor((price * (100 - tierDiscountPct)) / 100))
}

function outfitByRef(db: Database, ref: string): any | null {
  return (
    (db.query('SELECT * FROM outfits WHERE id = ? OR slug = ?').get(ref, ref) as any | null) ?? null
  )
}

function inventoryFor(db: Database, userId: string, outfitId: string): any | null {
  return (db.query('SELECT * FROM inventory WHERE user_id = ? AND outfit_id = ?').get(userId, outfitId) as any | null) ?? null
}

export function grantOutfitToUser(db: Database, userId: string, outfitId: string, via: string): any {
  const outfit = db.query('SELECT * FROM outfits WHERE id = ?').get(outfitId) as any | null
  if (!outfit) throw new ApiError(404, 'NOT_FOUND', 'That item is not in the catalog.')
  const existing = inventoryFor(db, userId, outfitId)
  if (existing) {
    if (outfit.is_consumable === 1) {
      db.query('UPDATE inventory SET quantity = quantity + 1, updated_at = ? WHERE id = ?').run(isoNow(), existing.id)
      return db.query('SELECT * FROM inventory WHERE id = ?').get(existing.id)
    }
    return existing
  }
  const id = newId('inv')
  db.query(
    `INSERT INTO inventory (id, user_id, outfit_id, quantity, slot, target_kind, target_id, equipped,
                            acquired_via, acquired_at, updated_at)
     VALUES (?, ?, ?, 1, ?, NULL, NULL, 0, ?, ?, ?)`,
  ).run(id, userId, outfitId, outfit.layer_slot, via, isoNow(), isoNow())
  return db.query('SELECT * FROM inventory WHERE id = ?').get(id)
}

const TIER_ORDER = ['bronze', 'silver', 'gold', 'platinum', 'diamond']

function tierAllows(db: Database, userTierKey: string, requiredKey: string | null): boolean {
  if (!requiredKey) return true
  return TIER_ORDER.indexOf(userTierKey) >= TIER_ORDER.indexOf(requiredKey)
}

/**
 * Outfit metadata for a shelf row, so the kid's Shop can draw the REAL item art
 * instead of a per-category emoji (item 3: 14 different hats all rendered 🎩).
 * Rows are cosmetic prizes pointing at `outfits`; `svg_key` is the art key.
 */
export interface OutfitMeta {
  svgKey: string | null
  slot: string | null
  colorHex: string | null
  category: string | null
}

export function outfitMetaMap(db: any): Map<string, OutfitMeta> {
  const rows = db.query('SELECT id, svg_key, layer_slot, color_hex, category FROM outfits').all() as any[]
  return new Map(
    rows.map((o) => [
      o.id,
      { svgKey: o.svg_key ?? null, slot: o.layer_slot ?? null, colorHex: o.color_hex ?? null, category: o.category ?? null },
    ]),
  )
}

function prizeView(prize: any, balances: ReturnType<typeof computeBalances>, meta?: Map<string, OutfitMeta>) {
  const price = discountedPrice(balances.storeDiscountPct, prize.price_sc)
  const tierOk = tierAllows({} as any, balances.tier, prize.min_tier)
  const stockOk = prize.stock === null || prize.stock > 0
  const art = prize.outfit_id ? meta?.get(prize.outfit_id) ?? null : null
  return {
    id: prize.id,
    slug: prize.slug,
    name: prize.name,
    description: prize.description,
    section: prize.section,
    kind: prize.kind,
    emoji: prize.emoji,
    priceSc: prize.price_sc,
    effectivePriceSc: price,
    minTier: prize.min_tier,
    stock: prize.stock,
    perUserLimit: prize.per_user_limit,
    requiresFulfillment: prize.requires_fulfillment === 1,
    outfitId: prize.outfit_id,
    cashValueCents: prize.cash_value_cents,
    seasonTag: prize.season_tag,
    /** Real art for a cosmetic row; null for privileges/cash/pets. */
    svgKey: art?.svgKey ?? null,
    slot: art?.slot ?? null,
    colorHex: art?.colorHex ?? null,
    category: art?.category ?? null,
    locked: !tierOk || !stockOk,
    lockedReason: !tierOk ? 'tier' : !stockOk ? 'stock' : null,
    affordable: balances.scBalance >= price,
  }
}

function serializeInventoryRow(row: any) {
  return {
    id: row.id,
    outfitId: row.outfit_id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    layerSlot: row.layer_slot,
    slot: row.slot,
    rarity: row.rarity,
    priceSc: row.price_sc,
    svgKey: row.svg_key,
    colorHex: row.color_hex,
    quantity: row.quantity,
    equipped: row.equipped === 1,
    targetKind: row.target_kind,
    targetId: row.target_id,
    acquiredVia: row.acquired_via,
    acquiredAt: row.acquired_at,
  }
}

function editsApart(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const next = a[i - 1] === b[j - 1] ? prev : Math.min(prev, row[j]!, row[j - 1]!) + 1
      prev = row[j]!
      row[j] = next
    }
  }
  return row[b.length]!
}

/** A hint is help for a near miss of one real slip. A random guess gets none, and the hiding spot is never returned. */
function hintForNearMiss(db: Database, normalized: string, now: string): string | null {
  if (normalized.length < 4) return null
  const rows = db.query(
    `SELECT code, hint FROM secret_codes
     WHERE active = 1 AND hint IS NOT NULL AND length(trim(hint)) > 0
       AND (expires_at IS NULL OR expires_at >= ?)`,
  ).all(now) as Array<{ code: string; hint: string }>
  const close = rows.filter((row) => row.code.length >= 4 && editsApart(row.code, normalized) === 1)
  return close.length === 1 ? close[0]!.hint : null
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

export const rewardRoutes: Route[] = [
  // --- secret codes -------------------------------------------------------
  route('POST', '/api/v1/codes/redeem', (ctx) => {
    const auth = requireAuth(ctx)
    const raw = requireString(ctx.body, 'code', { min: 1, max: 40 })
    const normalized = raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (normalized.length < 1) {
      throw new ApiError(404, 'NOT_FOUND', "That code doesn't look right. Check the slip again.")
    }

    // Joe item 7: no 5-try box. The cap is config-driven and set high enough that a kid retyping
    // a long slip never hits it; it exists only to stop a curl loop guessing codes.
    const maxFails = getConfigInt(ctx.db, 'codes.max_failed_attempts', 50)
    const windowMin = getConfigInt(ctx.db, 'codes.attempt_window_minutes', 30)
    const cutoff = new Date(Date.now() - windowMin * 60_000).toISOString()

    const failed = ctx.db
      .query(
        'SELECT COUNT(*) AS c, MIN(attempted_at) AS first FROM secret_code_attempts WHERE user_id = ? AND was_valid = 0 AND attempted_at >= ?',
      )
      .get(auth.user.id, cutoff) as { c: number; first: string | null }
    if (failed.c >= maxFails) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((new Date(failed.first || isoNow()).getTime() + windowMin * 60_000 - Date.now()) / 1000),
      )
      throw new ApiError(429, 'CODE_RATE_LIMITED', 'Too many tries. Take a break and come back soon.', {
        retryAfterSeconds,
      })
    }

    const logAttempt = (valid: boolean, reason: string | null) => {
      ctx.db.query(
        `INSERT INTO secret_code_attempts (id, user_id, code_attempted, was_valid, failure_reason, ip, device_id, attempted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        newId('sca'),
        auth.user.id,
        raw.slice(0, 40),
        valid ? 1 : 0,
        reason,
        ctx.ip,
        ctx.req.headers.get('x-device-id') ?? null,
        isoNow(),
      )
    }

    const code = ctx.db.query('SELECT * FROM secret_codes WHERE code = ? COLLATE NOCASE').get(normalized) as any | null
    if (!code) {
      logAttempt(false, 'not_found')
      const hint = hintForNearMiss(ctx.db, normalized, isoNow())
      throw new ApiError(404, 'NOT_FOUND', "That code doesn't look right. Check the slip again.", hint ? { hint } : {})
    }
    if (code.active !== 1) {
      logAttempt(false, 'inactive')
      throw new ApiError(410, 'CODE_EXPIRED', 'That code is no longer active.')
    }
    if (code.expires_at && code.expires_at < isoNow()) {
      logAttempt(false, 'expired')
      throw new ApiError(410, 'CODE_EXPIRED', 'That code has expired.')
    }

    const used = ctx.db
      .query('SELECT COUNT(*) AS c FROM secret_code_redemptions WHERE code_id = ? AND user_id = ?')
      .get(code.id, auth.user.id) as { c: number }
    if (used.c >= code.per_user_limit) {
      logAttempt(false, 'limit_reached')
      throw new ApiError(409, 'CODE_ALREADY_REDEEMED', 'You already found that one.')
    }
    const total = ctx.db
      .query('SELECT COUNT(*) AS c FROM secret_code_redemptions WHERE code_id = ?')
      .get(code.id) as { c: number }
    if (code.max_redemptions !== null && total.c >= code.max_redemptions) {
      logAttempt(false, 'exhausted')
      throw new ApiError(410, 'CODE_EXHAUSTED', 'That code has already been found by everyone.')
    }

    const redemptionId = newId('scr')
    let celebrationMessage = ''

    const tx = ctx.db.transaction(() => {
      ctx.db.query(
        `INSERT INTO secret_code_redemptions (id, code_id, user_id, local_day, cp_awarded, ep_awarded,
                                              sc_awarded, tickets_awarded, pet_id, device_id, ip, redeemed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        redemptionId,
        code.id,
        auth.user.id,
        ctx.localDay,
        code.cp_reward,
        code.ep_reward,
        code.sc_reward,
        code.draw_tickets_reward,
        activePet(ctx.db, auth.user.id)?.id ?? null,
        ctx.req.headers.get('x-device-id') ?? null,
        ctx.ip,
        isoNow(),
      )

      if (code.cp_reward + code.ep_reward + code.sc_reward > 0) {
        const ledgerId = postLedger(ctx.db, {
          userId: auth.user.id,
          kind: 'code_bonus',
          cp: code.cp_reward,
          ep: code.ep_reward,
          sc: code.sc_reward,
          localDay: ctx.localDay,
          refType: 'code_redemption',
          refId: redemptionId,
          dedupeKey: `code:${redemptionId}`,
          note: `Secret code: ${code.label}`,
        })
        ctx.db.query('UPDATE secret_code_redemptions SET ledger_id = ? WHERE id = ?').run(ledgerId, redemptionId)
      }

      for (let i = 0; i < code.draw_tickets_reward; i++) {
        grantDrawTicket(ctx.db, auth.user.id, 'code', ctx.localDay, `${code.id}:${redemptionId}:${i}`)
      }

      logAttempt(true, null)
      celebrationMessage = `🎁 ${code.label}! +${code.cp_reward} CP, +${code.ep_reward} EP, +${code.sc_reward} SC${
        code.draw_tickets_reward ? `, +${code.draw_tickets_reward} draw ticket` : ''
      }`
      notify(ctx.db, auth.user.id, 'code_bonus', 'Secret code found! 🎁', celebrationMessage, { codeId: code.id })
    })
    tx()

    return jsonResponse(
      {
        redeemed: true,
        redemption: {
          id: redemptionId,
          codeLabel: code.label,
          iconKey: code.icon_key ?? iconForCode(code.code),
          redeemedAt: isoNow(),
        },
        awards: {
          cp: code.cp_reward,
          ep: code.ep_reward,
          sc: code.sc_reward,
          drawTickets: code.draw_tickets_reward,
        },
        balances: computeBalances(ctx.db, auth.user.id, ctx.localDay),
        celebration: { animation: 'confetti_burst', message: celebrationMessage, skippable: true },
      },
      ctx.requestId,
    )
  }),

  route('GET', '/api/v1/admin/codes', (ctx) => {
    requireRole(ctx, ['admin', 'coadmin'])
    const rows = ctx.db.query('SELECT * FROM v_secret_code_status ORDER BY created_at DESC').all() as any[]
    return jsonResponse(
      rows.map((c) => ({
        id: c.id,
        code: c.code,
        label: c.label,
        locationNote: c.location_note,
        hint: c.hint,
        iconKey: c.icon_key ?? iconForCode(c.code),
        roomTag: c.room_tag,
        rewards: { cp: c.cp_reward, ep: c.ep_reward, sc: c.sc_reward, drawTickets: c.draw_tickets_reward },
        // The admin client reads `awards`; `rewards` is kept for API consumers already using it.
        awards: { cp: c.cp_reward, ep: c.ep_reward, sc: c.sc_reward, drawTickets: c.draw_tickets_reward },
        redemptionMode: c.redemption_mode,
        perUserLimit: c.per_user_limit,
        maxRedemptions: c.max_redemptions,
        active: c.active === 1,
        expiresAt: c.expires_at,
        redemptionCount: c.redemption_count,
        distinctUsers: c.distinct_users,
        lastRedeemedAt: c.last_redeemed_at,
        status: c.status,
        createdAt: c.created_at,
      })),
      ctx.requestId,
    )
  }),

  route('POST', '/api/v1/admin/codes', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    requireStepUp(ctx.db, auth, ctx.req, 'code.create')

    // Joe item 7: any length, any letters/numbers. A slip that says "500" is a valid slip.
    const code = requireString(ctx.body, 'code', { min: 1, max: 40 }).toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (!/^[A-Z0-9]{1,24}$/.test(code)) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'Codes are 1–24 letters or numbers.', {
        fields: { code: 'uppercase alnum 1..24' },
      })
    }
    if (ctx.db.query('SELECT id FROM secret_codes WHERE code = ? COLLATE NOCASE').get(code)) {
      throw new ApiError(409, 'CODE_TAKEN', 'That code is already hidden. Pick another word.')
    }
    const iconKey = isCodeIcon(ctx.body.iconKey) ? ctx.body.iconKey : iconForCode(code)
    const label = requireString(ctx.body, 'label', { min: 1, max: 80 })
    // The admin composer (and the create response) call this block `awards`; older callers
    // and the server tests use `rewards` or top-level cp/ep/sc. Accept all three — a parent
    // who filled in a reward must never be told "give the code at least one reward".
    const rewards = ctx.body.rewards ?? ctx.body.awards ?? ctx.body
    const cp = Number(rewards.cp ?? rewards.cpReward ?? 0)
    const ep = Number(rewards.ep ?? rewards.epReward ?? 0)
    const sc = Number(rewards.sc ?? rewards.scReward ?? 0)
    const tickets = Number(rewards.drawTickets ?? rewards.drawTicketsReward ?? 0)
    if (![cp, ep, sc, tickets].every((n) => Number.isInteger(n) && n >= 0 && n <= 5000)) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'Rewards must be whole numbers between 0 and 5000.')
    }
    if (cp + ep + sc + tickets <= 0) throw new ApiError(422, 'VALIDATION_FAILED', 'Give the code at least one reward.')

    const mode = String(ctx.body.redemptionMode ?? 'single_use')
    if (!['single_use', 'per_child', 'multi'].includes(mode)) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'redemptionMode is not valid.')
    }
    const perUserLimit = Number(ctx.body.perUserLimit ?? 1)
    const maxRedemptions = mode === 'single_use' ? 1 : ctx.body.maxRedemptions ?? null
    if (mode === 'single_use' && perUserLimit !== 1) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'single_use codes must have perUserLimit 1.')
    }

    const id = newId('sc')
    ctx.db.query(
      `INSERT INTO secret_codes (id, code, label, location_note, hint, room_tag, icon_key, cp_reward, ep_reward, sc_reward,
                                 draw_tickets_reward, redemption_mode, per_user_limit, max_redemptions, active,
                                 expires_at, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
    ).run(
      id,
      code,
      label,
      ctx.body.locationNote ?? null,
      ctx.body.hint ?? null,
      ctx.body.roomTag ?? null,
      iconKey,
      cp,
      ep,
      sc,
      tickets,
      mode,
      Math.max(1, Math.min(5, perUserLimit)),
      maxRedemptions,
      ctx.body.expiresAt ?? null,
      auth.user.id,
      isoNow(),
      isoNow(),
    )

    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'code.create',
      entityType: 'secret_code',
      entityId: id,
      after: { code, label, cp, ep, sc, tickets, mode },
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })

    const awards = { cp, ep, sc, drawTickets: tickets }
    return jsonResponse(
      {
        id,
        code,
        label,
        iconKey,
        awards,
        rewards: awards,
        redemptionMode: mode,
        perUserLimit: Math.max(1, Math.min(5, perUserLimit)),
        maxRedemptions,
        redemptionCount: 0,
        distinctUsers: 0,
        status: 'active',
      },
      ctx.requestId,
      201,
    )
  }),

  route('POST', '/api/v1/admin/codes/batch', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    requireStepUp(ctx.db, auth, ctx.req, 'code.batch')
    const items = Array.isArray(ctx.body.codes) ? ctx.body.codes : []
    if (items.length < 1 || items.length > 24) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'Print between 1 and 24 slips at a time.')
    }
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    const minted: Array<{ id: string; code: string; iconKey: string; label: string; awards: { cp: number; ep: number; sc: number; drawTickets: number } }> = []
    const tx = ctx.db.transaction(() => {
      for (const item of items) {
        let code = String(item.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
        if (!code) {
          code = Array.from({ length: 8 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('')
        }
        if (!/^[A-Z0-9]{1,24}$/.test(code)) {
          throw new ApiError(422, 'VALIDATION_FAILED', 'Each code is 1–24 letters or numbers.')
        }
        if (ctx.db.query('SELECT id FROM secret_codes WHERE code = ? COLLATE NOCASE').get(code)) {
          throw new ApiError(409, 'CODE_TAKEN', `${code} is already hidden.`)
        }
        const rewards = item.awards ?? item.rewards ?? item
        const sc = Number(rewards.sc ?? 0)
        const cp = Number(rewards.cp ?? 0)
        const ep = Number(rewards.ep ?? 0)
        const tickets = Number(rewards.drawTickets ?? 0)
        if (![cp, ep, sc, tickets].every((n) => Number.isInteger(n) && n >= 0 && n <= 5000) || cp + ep + sc + tickets <= 0) {
          throw new ApiError(422, 'VALIDATION_FAILED', `Give ${code} at least one reward.`)
        }
        const iconKey = isCodeIcon(item.iconKey) ? item.iconKey : iconForCode(code)
        const id = newId('sc')
        const label = String(item.label ?? 'Paper slip').slice(0, 80) || 'Paper slip'
        ctx.db.query(
          `INSERT INTO secret_codes (id, code, label, location_note, hint, room_tag, icon_key, cp_reward, ep_reward, sc_reward,
                                     draw_tickets_reward, redemption_mode, per_user_limit, max_redemptions, active,
                                     expires_at, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'single_use', 1, 1, 1, NULL, ?, ?, ?)`,
        ).run(id, code, label, item.locationNote ?? null, item.hint ?? null, item.roomTag ?? null, iconKey, cp, ep, sc, tickets, auth.user.id, isoNow(), isoNow())
        minted.push({ id, code, iconKey, label, awards: { cp, ep, sc, drawTickets: tickets } })
      }
    })
    tx()
    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'code.batch',
      entityType: 'secret_code',
      entityId: minted[0]?.id ?? null,
      after: { count: minted.length, codes: minted.map((row) => row.code) },
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })
    return jsonResponse({ codes: minted }, ctx.requestId, 201)
  }),

  // --- store --------------------------------------------------------------
  route('GET', '/api/v1/store', (ctx) => {
    const auth = requireAuth(ctx)
    const balances = computeBalances(ctx.db, auth.user.id, ctx.localDay)
    const prizes = visiblePrizes(
      ctx.db,
      auth.user.id,
      ctx.localDay,
      ctx.db.query('SELECT * FROM store_prizes WHERE is_active = 1 ORDER BY section ASC, sort_order ASC').all() as any[],
    )
    const outfits = ctx.db
      .query('SELECT * FROM outfits WHERE is_active = 1 ORDER BY sort_order ASC')
      .all() as any[]
    const inventory = ctx.db
      .query(
        `SELECT i.*, o.slug, o.name, o.category, o.layer_slot, o.rarity, o.price_sc, o.svg_key, o.color_hex
         FROM inventory i JOIN outfits o ON o.id = i.outfit_id WHERE i.user_id = ? ORDER BY i.acquired_at DESC`,
      )
      .all(auth.user.id) as any[]
    const redemptions = ctx.db
      .query(
        `SELECT sr.*, p.name AS prize_name, p.emoji FROM store_redemptions sr
         JOIN store_prizes p ON p.id = sr.prize_id WHERE sr.user_id = ? ORDER BY sr.requested_at DESC LIMIT 50`,
      )
      .all(auth.user.id) as any[]

    const ownedIds = new Set(inventory.map((i) => i.outfit_id))

    return jsonResponse(
      {
        prizes: prizes.map((p) => prizeView(p, balances)),
        // Every active species, buyable outright (see server/src/petStore.ts for the rule).
        pets: petShelfItems(ctx.db, {
          discountPct: balances.storeDiscountPct,
          scBalance: balances.scBalance,
          userId: auth.user.id,
        }),
        outfits: outfits.map((o) => ({
          id: o.id,
          slug: o.slug,
          name: o.name,
          category: o.category,
          /** Both names for the same column: the Closet compares per-slot, the shop reads layerSlot. */
          slot: o.layer_slot,
          layerSlot: o.layer_slot,
          appliesTo: o.applies_to,
          rarity: o.rarity,
          priceSc: o.price_sc,
          minTier: o.min_tier,
          isConsumable: o.is_consumable === 1,
          svgKey: o.svg_key,
          colorHex: o.color_hex,
          storeVisible: o.store_visible === 1,
          owned: ownedIds.has(o.id),
        })),
        inventory: inventory.map(serializeInventoryRow),
        redemptions: redemptions.map((r) => ({
          id: r.id,
          prizeId: r.prize_id,
          prizeName: r.prize_name,
          emoji: r.emoji,
          status: r.status,
          scSpent: r.sc_spent,
          cashCents: r.cash_cents,
          payoutMode: r.payout_mode,
          requestedAt: r.requested_at,
          fulfilledAt: r.fulfilled_at,
        })),
        balances: {
          scBalance: balances.scBalance,
          tier: balances.tier,
          discountPct: balances.storeDiscountPct,
          allowsRealStore: balances.allowsRealStore,
          allowsDailyCashout: balances.allowsDailyCashout,
          rewardMode: balances.rewardMode,
        },
        tier: tierSnapshotForUser(ctx.db, auth.user.id, ctx.localDay),
      },
      ctx.requestId,
    )
  }),

  // --- closet catalog (the client's /outfits + /inventory + equip aliases) ------
  route('GET', '/api/v1/outfits', (ctx) => {
    const auth = requireAuth(ctx)
    const rows = ctx.db.query('SELECT * FROM outfits WHERE is_active = 1 ORDER BY sort_order ASC').all() as any[]
    const owned = new Set(
      (ctx.db.query('SELECT outfit_id FROM inventory WHERE user_id = ?').all(auth.user.id) as any[]).map((r) => r.outfit_id),
    )
    return jsonResponse(
      rows.map((o) => ({
        id: o.id,
        slug: o.slug,
        name: o.name,
        category: o.category,
        layerSlot: o.layer_slot,
        slot: o.layer_slot,
        appliesTo: o.applies_to,
        rarity: o.rarity,
        priceSc: o.store_visible === 1 && o.price_sc > 0 ? o.price_sc : null,
        minTier: o.min_tier,
        isConsumable: o.is_consumable === 1,
        svgKey: o.svg_key,
        colorHex: o.color_hex,
        storeVisible: o.store_visible === 1,
        owned: owned.has(o.id),
      })),
      ctx.requestId,
    )
  }),

  route('GET', '/api/v1/inventory', (ctx) => {
    const auth = requireAuth(ctx)
    const rows = ctx.db
      .query(
        `SELECT i.*, o.slug, o.name, o.category, o.layer_slot, o.rarity, o.price_sc, o.svg_key, o.color_hex
         FROM inventory i JOIN outfits o ON o.id = i.outfit_id WHERE i.user_id = ? ORDER BY i.acquired_at DESC`,
      )
      .all(auth.user.id) as any[]
    return jsonResponse(rows.map(serializeInventoryRow), ctx.requestId)
  }),

  route('POST', '/api/v1/inventory/:id/equip', (ctx) => {
    const base = rewardRoutes.find((r) => r.method === 'POST' && r.path === '/api/v1/store/equip')!
    return base.handler({ ...ctx, body: { ...ctx.body, inventoryId: ctx.params.id, equipped: true } })
  }),

  route('POST', '/api/v1/inventory/:id/unequip', (ctx) => {
    const base = rewardRoutes.find((r) => r.method === 'POST' && r.path === '/api/v1/store/equip')!
    return base.handler({ ...ctx, body: { ...ctx.body, inventoryId: ctx.params.id, action: 'unequip' } })
  }),

  route('GET', '/api/v1/store/prizes', (ctx) => {
    const auth = requireAuth(ctx)
    const balances = computeBalances(ctx.db, auth.user.id, ctx.localDay)
    const section = ctx.url.searchParams.get('section')
    const rows = visiblePrizes(
      ctx.db,
      auth.user.id,
      ctx.localDay,
      ctx.db.query('SELECT * FROM store_prizes WHERE is_active = 1 ORDER BY sort_order ASC').all() as any[],
    )
    // An internal-only child asking for ?section=real_life gets an empty list: the rows are gone server-side.
    const filtered = section ? rows.filter((r) => r.section === section) : rows
    // The kid UI renders its cash-rate line from this, never from a hardcoded number. The "no $" rule (red M1):
    // the rate only ships to a child who can see at least one external prize.
    const seesExternal = rows.some((r) => isExternalPrize(r))
    const pointsPerDollar = seesExternal ? Number(getConfig(ctx.db, 'economy.points_per_dollar', '100')) || 100 : undefined
    // Which cosmetics this kid already owns, so the shelf can say so instead of offering a second purchase.
    const ownedOutfitIds = (
      ctx.db.query('SELECT i.outfit_id FROM inventory i JOIN outfits o ON o.id = i.outfit_id WHERE i.user_id = ? AND o.is_consumable = 0').all(auth.user.id) as any[]
    ).map((r) => r.outfit_id)
    const categories = new Map((ctx.db.query('SELECT id, category FROM outfits').all() as any[]).map((o) => [o.id, o.category]))
    const outfitMeta = outfitMetaMap(ctx.db)
    /**
     * Pets ride the same shelf response so the kid client needs no second call: `kind: 'pet'`
     * rows, one per active species, filed under 'digital' — the client's sectionOf() puts them
     * in "Pets & Eggs". Only the digital shelf has them; the real-life and cash shelves do not.
     */
    const pets =
      !section || section === 'digital'
        ? petShelfItems(ctx.db, {
            discountPct: balances.storeDiscountPct,
            scBalance: balances.scBalance,
            userId: auth.user.id,
          })
        : []
    return jsonResponse([...filtered.map((p) => ({ ...prizeView(p, balances, outfitMeta), owned: !!p.outfit_id && ownedOutfitIds.includes(p.outfit_id), category: p.outfit_id ? categories.get(p.outfit_id) ?? null : null })), ...pets], ctx.requestId, 200, {
      scBalance: balances.scBalance,
      tier: balances.tier,
      discountPct: balances.storeDiscountPct,
      ...(pointsPerDollar !== undefined ? { pointsPerDollar } : {}),
      rewardMode: balances.rewardMode,
      allowsRealStore: balances.allowsRealStore,
    })
  }),

  route('POST', '/api/v1/store/buy-outfit', (ctx) => {
    const auth = requireAuth(ctx)
    const ref = requireString(ctx.body, 'outfitId', { min: 2, max: 64 })
    const outfit = outfitByRef(ctx.db, ref)
    if (!outfit || outfit.is_active !== 1) throw new ApiError(404, 'NOT_FOUND', 'That item is not in the store.')
    if (outfit.store_visible !== 1 || outfit.price_sc <= 0) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'That item is not for sale.')
    }

    const tier = effectiveTier(ctx.db, auth.user.id, ctx.localDay.slice(0, 7))
    if (!tierAllows(ctx.db, tier.key, outfit.min_tier)) {
      throw new ApiError(403, 'TIER_REQUIRED', `That item unlocks at ${outfit.min_tier}.`, { required: outfit.min_tier })
    }

    const owned = inventoryFor(ctx.db, auth.user.id, outfit.id)
    if (owned && outfit.is_consumable !== 1) {
      throw new ApiError(409, 'CONFLICT', 'You already own that one.')
    }

    const price = discountedPrice(tier.store_discount_pct, outfit.price_sc)
    let inventoryRow: any
    let houseEquippedOn: string | null = null

    const tx = ctx.db.transaction(() => {
      postLedger(ctx.db, {
        userId: auth.user.id,
        kind: 'store_purchase',
        sc: -price,
        localDay: ctx.localDay,
        refType: 'store_redemption',
        refId: outfit.id,
        note: `Bought ${outfit.name}`,
        createdBy: auth.user.id,
      })
      inventoryRow = grantOutfitToUser(ctx.db, auth.user.id, outfit.id, 'store')
      // A house you buy and do not stand in looks broken. Put it on the active pet in the same
      // transaction, so the response and the Home hero agree the moment the kid taps Buy.
      houseEquippedOn = autoEquipHouse(ctx.db, auth.user.id, outfit.id, isoNow())?.petId ?? null
      audit(ctx.db, {
        actorId: auth.user.id,
        actorRole: auth.user.role,
        action: 'store.buy_outfit',
        entityType: 'outfit',
        entityId: outfit.id,
        after: { outfitId: outfit.id, name: outfit.name, category: outfit.category, listPrice: outfit.price_sc, pricePaid: price, inventoryId: inventoryRow.id },
        requestId: ctx.requestId,
        localDay: ctx.localDay,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
      })
    })
    tx()

    return jsonResponse(
      {
        inventory: {
          ...serializeInventoryRow({
            ...inventoryRow,
            slug: outfit.slug,
            name: outfit.name,
            category: outfit.category,
            layer_slot: outfit.layer_slot,
            rarity: outfit.rarity,
            price_sc: outfit.price_sc,
            svg_key: outfit.svg_key,
            color_hex: outfit.color_hex,
            id: inventoryRow.id,
          }),
          id: inventoryRow.id,
          outfitId: outfit.id,
        },
        pricePaid: price,
        /** Set when the bought item was a house: the active pet it was auto-worn on. */
        equippedPetId: houseEquippedOn,
        balances: computeBalances(ctx.db, auth.user.id, ctx.localDay),
      },
      ctx.requestId,
      201,
    )
  }),

  /**
   * POST /api/v1/store/buy-pet — buy a specific creature outright (Joe, 2026-11-14).
   *
   * Why this exists: pets could only arrive by starter adoption or an egg draw, and the draw
   * is random. Joe is still testing the household and needs every species reachable on demand.
   *
   * WHO MAY BUY (the one gate this route bends, stated plainly):
   *   - no pets yet -> the species must be `is_starter`. A first pet is a starter, exactly like
   *     /pets/adopt; buying a mythic as pet #1 would skip the adoption ceremony.
   *   - one pet or more -> any active, drawable species, WITHOUT `multi_pet_unlocked`. That
   *     unlock (first pet reaches Adult) still governs adoption and duplicate egg draws; it is
   *     deliberately not required to buy a pet with coins. Owned-pet count is the only bypass
   *     condition, so this can never short-circuit a first pet.
   *
   * Price comes from `RARITY_PET_PRICE` via `petEffectivePrice` — the same function the shelf
   * uses, so the card and the debit cannot disagree. The debit, the pet INSERT and the audit
   * row all happen in ONE transaction (same pattern as the draw route): a failed debit rolls
   * back the pet, and a crash mid-way leaves neither.
   */
  route('POST', '/api/v1/store/buy-pet', (ctx) => {
    const auth = requireAuth(ctx)
    const speciesId = requireString(ctx.body, 'speciesId', { min: 2, max: 64 })
    const species = ctx.db.query('SELECT * FROM species WHERE id = ?').get(speciesId) as any | null
    if (!species || species.is_active !== 1 || species.is_drawable !== 1) {
      throw new ApiError(404, 'NOT_FOUND', 'That creature is not in the store.')
    }

    const owned = ctx.db.query('SELECT COUNT(*) AS c FROM pets WHERE owner_id = ?').get(auth.user.id) as { c: number }
    if (owned.c === 0 && species.is_starter !== 1) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'Your first pet has to be one of the starter creatures.', {
        reason: 'starter_required',
      })
    }

    const name = ctx.body.name === undefined || ctx.body.name === null
      ? String(species.display_name)
      : requireString(ctx.body, 'name', { min: 1, max: 24 })

    const balances = computeBalances(ctx.db, auth.user.id, ctx.localDay)
    const price = petEffectivePrice(species.rarity, balances.storeDiscountPct)
    if (balances.scBalance < price) {
      throw new ApiError(409, 'INSUFFICIENT_SC', `That one costs ${price} 🪙 and you have ${balances.scBalance} 🪙.`, {
        required: price,
        balance: balances.scBalance,
      })
    }

    const petId = newId('pet')
    const now = isoNow()
    const hasActive = !!activePet(ctx.db, auth.user.id)
    let ledgerId = ''

    const tx = ctx.db.transaction(() => {
      ctx.db.query(
        `INSERT INTO pets (id, owner_id, species_id, name, stage, growth_ep, hunger, mood, is_skeleton,
                           last_care_at, last_chore_at, source, card_draw_id, is_active, hatched_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'baby', 0, 80, 'happy', 0, ?, NULL, 'store', NULL, ?, ?, ?, ?)`,
      ).run(petId, auth.user.id, species.id, name, now, hasActive ? 0 : 1, now, now, now)

      ledgerId = postLedger(ctx.db, {
        userId: auth.user.id,
        kind: 'store_purchase',
        sc: -price,
        localDay: ctx.localDay,
        refType: 'pet',
        refId: petId,
        petId,
        note: `Bought ${species.display_name}`,
        createdBy: auth.user.id,
      })

      audit(ctx.db, {
        actorId: auth.user.id,
        actorRole: auth.user.role,
        action: 'pet.buy',
        entityType: 'pet',
        entityId: petId,
        after: {
          petId,
          speciesId: species.id,
          speciesSlug: species.slug,
          rarity: species.rarity,
          listPrice: petEffectivePrice(species.rarity, 0),
          pricePaid: price,
          ledgerId,
          isActive: !hasActive,
        },
        requestId: ctx.requestId,
        localDay: ctx.localDay,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
      })
    })
    tx()

    return jsonResponse(
      {
        pet: petDetail(ctx.db, getPet(ctx.db, petId)!, ctx.localDay),
        species: {
          id: species.id,
          slug: species.slug,
          name: species.display_name,
          rarity: species.rarity,
          family: species.family,
          svgBodyKey: species.svg_body_key,
          paletteKey: species.palette_key,
        },
        pricePaid: price,
        ledgerId,
        isActive: !hasActive,
        balances: computeBalances(ctx.db, auth.user.id, ctx.localDay),
      },
      ctx.requestId,
      201,
    )
  }),

  route('POST', '/api/v1/store/equip', (ctx) => {
    const auth = requireAuth(ctx)
    const inventoryId = ctx.body.inventoryId ? String(ctx.body.inventoryId) : null
    const outfitRef = ctx.body.outfitId ? String(ctx.body.outfitId) : null
    if (!inventoryId && !outfitRef) throw new ApiError(422, 'VALIDATION_FAILED', 'Pick an item to wear.')

    const inv = inventoryId
      ? (ctx.db.query('SELECT * FROM inventory WHERE id = ? AND user_id = ?').get(inventoryId, auth.user.id) as any | null)
      : (() => {
          const outfit = outfitByRef(ctx.db, outfitRef!)
          if (!outfit) return null
          return inventoryFor(ctx.db, auth.user.id, outfit.id)
        })()

    if (!inv) throw new ApiError(404, 'NOT_FOUND', 'You do not own that item yet.')
    const outfit = ctx.db.query('SELECT * FROM outfits WHERE id = ?').get(inv.outfit_id) as any

    const equip = ctx.body.equipped !== false && ctx.body.action !== 'unequip'
    let targetKind: string = String(ctx.body.targetKind ?? (!equip && inv.target_kind ? inv.target_kind : outfit.applies_to === 'avatar' ? 'avatar' : 'pet'))
    if (outfit.applies_to === 'house') targetKind = 'pet'
    if (!['pet', 'avatar'].includes(targetKind)) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'targetKind must be pet or avatar.')
    }
    const targetId = targetKind === 'pet' ? String(ctx.body.targetId ?? inv.target_id ?? '') : null
    if (targetKind === 'pet' && !targetId) throw new ApiError(422, 'VALIDATION_FAILED', 'Pick which pet wears it.')

    if (targetKind === 'pet') {
      const pet = ctx.db.query('SELECT * FROM pets WHERE id = ?').get(targetId) as any | null
      if (!pet || pet.owner_id !== auth.user.id) throw new ApiError(403, 'FORBIDDEN', 'That pet belongs to someone else.')
    }

    if (!equip) {
      ctx.db.query('UPDATE inventory SET equipped = 0, updated_at = ? WHERE id = ?').run(isoNow(), inv.id)
      if (outfit.category === 'house' && targetId) {
        ctx.db.query('UPDATE pets SET house_outfit_id = NULL, updated_at = ? WHERE id = ? AND house_outfit_id = ?').run(
          isoNow(),
          targetId,
          outfit.id,
        )
      }
      return jsonResponse({ equipped: false }, ctx.requestId)
    }

    const replaced = ctx.db
      .query(
        `SELECT id FROM inventory WHERE user_id = ? AND target_kind = ? AND IFNULL(target_id, '') = IFNULL(?, '')
           AND slot = ? AND equipped = 1 AND id <> ?`,
      )
      .get(auth.user.id, targetKind, targetId, outfit.layer_slot, inv.id) as { id: string } | null

    const tx = ctx.db.transaction(() => {
      ctx.db
        .query(
          `UPDATE inventory SET equipped = 0, updated_at = ?
           WHERE user_id = ? AND target_kind = ? AND IFNULL(target_id, '') = IFNULL(?, '') AND slot = ?`,
        )
        .run(isoNow(), auth.user.id, targetKind, targetId, outfit.layer_slot)
      ctx.db
        .query('UPDATE inventory SET equipped = 1, slot = ?, target_kind = ?, target_id = ?, updated_at = ? WHERE id = ?')
        .run(outfit.layer_slot, targetKind, targetId, isoNow(), inv.id)
      if (outfit.category === 'house' && targetId) {
        ctx.db.query('UPDATE pets SET house_outfit_id = ?, updated_at = ? WHERE id = ?').run(outfit.id, isoNow(), targetId)
      }
    })
    tx()

    return jsonResponse(
      {
        equipped: true,
        slot: outfit.layer_slot,
        targetKind,
        targetId,
        replacedInventoryId: replaced?.id ?? null,
        item: { inventoryId: inv.id, outfitId: outfit.id, name: outfit.name, svgKey: outfit.svg_key },
      },
      ctx.requestId,
    )
  }),

  route('POST', '/api/v1/store/redeem', (ctx) => {
    const auth = requireAuth(ctx)
    const prizeId = requireString(ctx.body, 'prizeId', { min: 2, max: 64 })
    const prize = ctx.db.query('SELECT * FROM store_prizes WHERE id = ? OR slug = ?').get(prizeId, prizeId) as any | null
    if (!prize || prize.is_active !== 1) throw new ApiError(404, 'NOT_FOUND', 'That prize is not on the shelf.')

    // Dual-reward gate, server-side (audience -> mode -> tier). A hidden shelf is not enough: the API refuses too.
    const gate = prizeGate(prize, gateSubject(ctx.db, auth.user.id, ctx.localDay), audienceIndex(ctx.db, auth.user.id))
    if (gate === 'NOT_AVAILABLE' || gate === 'MODE_INTERNAL') {
      // Same neutral wording for both: the child is never told a mode exists.
      throw new ApiError(403, gate, 'That prize is not on the shelf.')
    }

    const tier = effectiveTier(ctx.db, auth.user.id, ctx.localDay.slice(0, 7))
    if (!tierAllows(ctx.db, tier.key, prize.min_tier)) {
      throw new ApiError(403, 'TIER_REQUIRED', `That prize unlocks at ${prize.min_tier}.`, { required: prize.min_tier })
    }
    // Never charge twice for a cosmetic the kid already owns (parity with /store/buy-outfit).
    // The Giant Wobbly pack is owned once its avatar skin is.
    if (prize.kind === 'cosmetic' && prize.outfit_id) {
      const outfit = ctx.db.query('SELECT is_consumable FROM outfits WHERE id = ?').get(prize.outfit_id) as any
      if (outfit?.is_consumable !== 1 && inventoryFor(ctx.db, auth.user.id, prize.outfit_id)) {
        throw new ApiError(409, 'CONFLICT', 'You already own that one.', { code: 'ALREADY_OWNED', prizeId: prize.id })
      }
    }
    if (prize.stock !== null && prize.stock <= 0) {
      throw new ApiError(409, 'PRIZE_OUT_OF_STOCK', 'That prize is out of stock right now.')
    }
    // Per-SKU limit (lifetime, or per calendar month for cash SKUs: limit_period = 'month').
    assertSkuLimit(ctx.db, prize, auth.user.id, ctx.localDay)

    const snapshot = tierSnapshotForUser(ctx.db, auth.user.id, ctx.localDay)
    // H6: gate on "external" (section, cash, or a dollar value), not on section === 'cash' alone.
    if (isExternalPrize(prize) && snapshot.allowsRealStore !== true) {
      throw new ApiError(403, 'TIER_REQUIRED', 'Real-life prizes unlock at Silver.', { required: 'silver' })
    }
    // B2: real money is capped per child per month and against the household budget.
    if (prize.cash_value_cents) assertCashLimits(ctx.db, auth.user.id, prize.cash_value_cents, ctx.localDay)

    const price = discountedPrice(tier.store_discount_pct, prize.price_sc)
    const payoutMode = tier.allows_daily_cashout === 1 ? 'daily' : 'weekly'
    const id = newId('sr')
    let granted: any = null
    const grantList: any[] = []
    let houseEquippedOn: string | null = null

    const tx = ctx.db.transaction(() => {
      const debitId = postLedger(ctx.db, {
        userId: auth.user.id,
        kind: 'store_purchase',
        sc: -price,
        localDay: ctx.localDay,
        refType: 'store_redemption',
        refId: id,
        note: `Redeemed ${prize.name}`,
        createdBy: auth.user.id,
      })

      const requiresFulfillment = prize.kind === 'cosmetic' ? 0 : prize.requires_fulfillment
      const status = requiresFulfillment === 1 ? 'requested' : 'approved'
      ctx.db.query(
        `INSERT INTO store_redemptions (id, prize_id, user_id, status, sc_spent, cash_cents, local_day, payout_mode,
                                        debit_ledger_id, note, requested_at, decided_at, decided_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        prize.id,
        auth.user.id,
        status,
        price,
        prize.cash_value_cents ?? null,
        ctx.localDay,
        payoutMode,
        debitId,
        ctx.body.note ?? null,
        isoNow(),
        status === 'approved' ? isoNow() : null,
        status === 'approved' ? auth.user.id : null,
      )
      // Cash liability ledger: every dollar-bearing redemption joins the open daily/weekly batch.
      attachToBatch(ctx.db, id, payoutMode, ctx.localDay, prize.cash_value_cents ?? null)

      if (prize.kind === 'cosmetic' && prize.outfit_id) {
        // Giant Wobbly pack grants the full bundle, not just the avatar layer.
        const ids =
          prize.slug === 'giant-wobbly-starter-pack'
            ? ['of_wobbly_avatar', 'of_jetpack', 'of_moon_boots', 'of_cheese_hat']
            : [prize.outfit_id]
        for (const outfitId of ids) {
          const row = grantOutfitToUser(ctx.db, auth.user.id, outfitId, 'store')
          grantList.push(row)
          // Same rule as /store/buy-outfit: a redeemed house is worn immediately.
          const petId = autoEquipHouse(ctx.db, auth.user.id, outfitId, isoNow())?.petId ?? null
          if (petId) houseEquippedOn = petId
        }
        granted = grantList[0] ?? null
      }

      if (prize.stock !== null) {
        ctx.db.query('UPDATE store_prizes SET stock = stock - 1, updated_at = ? WHERE id = ?').run(isoNow(), prize.id)
      }

      audit(ctx.db, {
        actorId: auth.user.id,
        actorRole: auth.user.role,
        action: prize.kind === 'cash' ? 'store.cashout_request' : 'store.redeem',
        entityType: 'store_redemption',
        entityId: id,
        after: { prizeId: prize.id, prize: prize.name, kind: prize.kind, scSpent: price, status, cashCents: prize.cash_value_cents ?? null, debitLedgerId: debitId },
        requestId: ctx.requestId,
        localDay: ctx.localDay,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
      })

      notify(
        ctx.db,
        auth.user.id,
        'store_fulfilled',
        'Prize requested 🎁',
        `${prize.name} — ${price} SC`,
        { redemptionId: id, prizeId: prize.id, status },
      )
    })
    tx()

    return jsonResponse(
      {
        redemption: {
          id,
          status: prize.kind === 'cosmetic' ? 'approved' : 'requested',
          scSpent: price,
          cashCents: prize.cash_value_cents ?? null,
          payoutMode,
          requestedAt: isoNow(),
        },
        balances: computeBalances(ctx.db, auth.user.id, ctx.localDay),
        fulfillment:
          prize.kind === 'cosmetic'
            ? { required: false, message: 'Added to your collection!' }
            : { required: true, message: 'Dad will approve this — usually same day.' },
        granted: granted
          ? {
              inventoryId: granted.id,
              outfitId: granted.outfit_id,
              equipped: granted.equipped === 1,
              items: grantList.map((g) => ({ inventoryId: g.id, outfitId: g.outfit_id })),
            }
          : null,
        /** House redemptions are worn immediately, same as a purchase. */
        equippedPetId: houseEquippedOn,
      },
      ctx.requestId,
      201,
    )
  }),

  route('POST', '/api/v1/admin/redemptions/:id/fulfill', (ctx) => {
    const auth = requireRole(ctx, ['admin', 'coadmin'])
    const redemption = ctx.db.query('SELECT * FROM store_redemptions WHERE id = ?').get(ctx.params.id) as any | null
    if (!redemption) throw new ApiError(404, 'NOT_FOUND', 'That redemption is not here.')
    if (!['requested', 'approved'].includes(redemption.status)) {
      throw new ApiError(409, 'CONFLICT', 'That redemption is already settled.')
    }
    // B3: handing over a real prize / real money is a step-up act for every parent role.
    requireStepUpAny(ctx.db, auth, ctx.req, ['prize.fulfil', 'redemption.fulfill'], redemption.id)
    ctx.db
      .query("UPDATE store_redemptions SET status = 'fulfilled', fulfilled_at = ?, fulfilled_by = ?, decision_note = COALESCE(?, decision_note) WHERE id = ?")
      .run(isoNow(), auth.user.id, ctx.body.note ?? null, redemption.id)

    const prize = ctx.db.query('SELECT name FROM store_prizes WHERE id = ?').get(redemption.prize_id) as { name: string }
    notify(ctx.db, redemption.user_id, 'store_fulfilled', 'Prize delivered! 🎉', `${prize.name} is yours.`, {
      redemptionId: redemption.id,
    })

    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'redemption.fulfill',
      entityType: 'store_redemption',
      entityId: redemption.id,
      before: { status: redemption.status },
      after: { status: 'fulfilled' },
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })

    return jsonResponse({ status: 'fulfilled', fulfilledAt: isoNow() }, ctx.requestId)
  }),

  // --- draws --------------------------------------------------------------
  route('GET', '/api/v1/draws/state', (ctx) => {
    const auth = requireAuth(ctx)
    const balances = computeBalances(ctx.db, auth.user.id, ctx.localDay)
    const threshold = getConfigInt(ctx.db, 'draw.pity_threshold', 10)
    return jsonResponse(
      {
        localDay: ctx.localDay,
        dailyFree: {
          total: getConfigInt(ctx.db, 'draw.daily_free', 1),
          used: getConfigInt(ctx.db, 'draw.daily_free', 1) - balances.freeDrawsLeftToday,
          remaining: balances.freeDrawsLeftToday,
        },
        purchased: {
          max: getConfigInt(ctx.db, 'draw.daily_purchased_max', 1),
          used: getConfigInt(ctx.db, 'draw.daily_purchased_max', 1) - balances.purchasedDrawsLeftToday,
          remaining: balances.purchasedDrawsLeftToday,
          priceSc: getConfigInt(ctx.db, 'draw.purchase_price_sc', 25),
        },
        tickets: balances.drawTickets,
        pity: {
          drawsSinceRare: balances.pityCount,
          threshold,
          guaranteedRareIn: Math.max(0, threshold - balances.pityCount),
        },
        canDraw: balances.freeDrawsLeftToday > 0 || balances.drawTickets > 0 || balances.purchasedDrawsLeftToday > 0,
        nextDrawSource: balances.freeDrawsLeftToday > 0 ? 'daily' : balances.drawTickets > 0 ? 'ticket' : 'purchased',
      },
      ctx.requestId,
    )
  }),

  route('GET', '/api/v1/draws/odds', (ctx) => {
    requireAuth(ctx)
    return jsonResponse(
      {
        rarities: [
          { key: 'white', label: 'Common', oddsPct: 60 },
          { key: 'blue', label: 'Rare', oddsPct: 27 },
          { key: 'gold', label: 'Epic', oddsPct: 10 },
          { key: 'purple', label: 'Mythic', oddsPct: 3 },
        ],
        pityThreshold: getConfigInt(ctx.db, 'draw.pity_threshold', 10),
        pityRule: 'A Rare or better is guaranteed within 10 draws.',
        disclosure: 'No real money. Odds are fixed and shown before you draw.',
      },
      ctx.requestId,
    )
  }),

  route('POST', '/api/v1/draws/roll', (ctx) => {
    const auth = requireAuth(ctx)
    return rollDraw(ctx, auth)
  }),

  route('POST', '/api/v1/draws', (ctx) => {
    const auth = requireAuth(ctx)
    return rollDraw(ctx, auth)
  }),

  route('GET', '/api/v1/draws/history', (ctx) => {
    const auth = requireAuth(ctx)
    const rows = ctx.db
      .query(
        `SELECT d.*, s.slug AS species_slug, s.display_name AS species_name, o.name AS outfit_name
         FROM card_draws d LEFT JOIN species s ON s.id = d.result_species_id
         LEFT JOIN outfits o ON o.id = d.result_outfit_id
         WHERE d.user_id = ? ORDER BY d.created_at DESC LIMIT 50`,
      )
      .all(auth.user.id) as any[]
    return jsonResponse(
      rows.map((d) => ({
        id: d.id,
        source: d.source,
        rarity: d.rarity_rolled,
        resultKind: d.result_kind,
        resultName: d.species_name ?? d.outfit_name ?? null,
        cp: d.result_cp,
        ep: d.result_ep,
        sc: d.result_sc,
        createdAt: d.created_at,
      })),
      ctx.requestId,
    )
  }),
]

// ---------------------------------------------------------------------------
// Draw engine
// ---------------------------------------------------------------------------

export function rollDraw(ctx: Ctx, auth: AuthContext) {
  const use = String(ctx.body.use ?? ctx.body.source ?? 'daily')
  const source = use === 'bonus_ticket' ? 'ticket' : use
  if (!['daily', 'purchased', 'ticket'].includes(source)) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'use must be daily, purchased, or ticket.')
  }

  const dailyFree = getConfigInt(ctx.db, 'draw.daily_free', 1)
  const purchasedMax = getConfigInt(ctx.db, 'draw.daily_purchased_max', 1)
  const price = getConfigInt(ctx.db, 'draw.purchase_price_sc', 25)
  const threshold = Math.max(1, getConfigInt(ctx.db, 'draw.pity_threshold', 10))

  const used = ctx.db
    .query(
      `SELECT
         SUM(CASE WHEN source = 'daily' THEN 1 ELSE 0 END) AS daily,
         SUM(CASE WHEN source = 'purchased' THEN 1 ELSE 0 END) AS purchased
       FROM card_draws WHERE user_id = ? AND local_day = ?`,
    )
    .get(auth.user.id, ctx.localDay) as { daily: number | null; purchased: number | null }

  let ticketRow: any = null
  if (source === 'daily' && (used.daily ?? 0) >= dailyFree) {
    throw new ApiError(409, 'DRAW_DAILY_CAP', 'You already used today\'s free draw. Come back tomorrow!')
  }
  if (source === 'purchased' && (used.purchased ?? 0) >= purchasedMax) {
    throw new ApiError(409, 'DRAW_DAILY_CAP', 'You already bought today\'s extra draw.')
  }
  if (source === 'ticket') {
    ticketRow = ctx.db
      .query('SELECT * FROM draw_tickets WHERE user_id = ? AND consumed_at IS NULL ORDER BY granted_at ASC LIMIT 1')
      .get(auth.user.id) as any | null
    if (!ticketRow) throw new ApiError(409, 'DRAW_NO_TICKETS', 'No bonus tickets yet — finish a big chore to earn one!')
  }

  const pityRow = ctx.db.query('SELECT draws_since_rare FROM v_draw_pity WHERE user_id = ?').get(auth.user.id) as
    | { draws_since_rare: number }
    | null
  const pityBefore = pityRow?.draws_since_rare ?? 0
  const forcedRare = pityBefore + 1 >= threshold

  const roll = Math.random() * 100
  let rarity: 'white' | 'blue' | 'gold' | 'purple' =
    roll < 60 ? 'white' : roll < 87 ? 'blue' : roll < 97 ? 'gold' : 'purple'
  if (forcedRare && rarity === 'white') rarity = 'blue'

  const pool = ctx.db
    .query("SELECT * FROM species WHERE is_drawable = 1 AND is_active = 1 AND rarity = ? ORDER BY sort_order ASC")
    .all(rarity) as any[]
  const fallback = ctx.db.query('SELECT * FROM species WHERE is_drawable = 1 AND is_active = 1').all() as any[]
  const candidates = pool.length ? pool : fallback
  const picked = candidates[Math.floor(Math.random() * candidates.length)]

  const drawId = newId('cd')
  const now = isoNow()
  const costSc = source === 'purchased' ? price : 0
  const dbSource = source === 'ticket' ? 'bonus_ticket' : source
  /**
   * Stored on the row as rng_commitment. The egg's crack pattern is derived from
   * this exact value, so the same draw id reproduces the same egg (§2.1) — an
   * idempotent replay is not a visibly different hatch.
   */
  const rngCommitment = sha256Hex(`${drawId}:${pityBefore}:${rarity}:${picked.id}`)

  const ownedSpecies = ctx.db
    .query('SELECT id FROM pets WHERE owner_id = ? AND species_id = ?')
    .get(auth.user.id, picked.id) as { id: string } | null
  const multiUnlocked = auth.user.multi_pet_unlocked === 1

  let resultKind: 'species' | 'duplicate_ep' | 'duplicate_sc'
  let petCreated: any = null
  let resultEp = 0
  let resultSc = 0
  let ledgerId: string | null = null
  /** Pet rows are inserted inside the SAME transaction as the coin debit below. */
  let petInsert: { id: string; source: 'draw' | 'duplicate'; active: 0 | 1 } | null = null

  if (!ownedSpecies) {
    resultKind = 'species'
    const hasActive = !!activePet(ctx.db, auth.user.id)
    petInsert = { id: newId('pet'), source: 'draw', active: hasActive ? 0 : 1 }
  } else if (multiUnlocked) {
    resultKind = 'species'
    petInsert = { id: newId('pet'), source: 'duplicate', active: 0 }
  } else if (Math.random() < 0.5) {
    resultKind = 'duplicate_ep'
    resultEp = 20
  } else {
    resultKind = 'duplicate_sc'
    resultSc = 15
  }

  /**
   * One transaction for the whole draw: debit first, then the pet, the duplicate
   * credit, the card_draws row and the ticket consume. Previously the pet insert
   * committed on its own before the SC debit, so a purchased draw with no coins
   * returned INSUFFICIENT_SC *after* minting a free pet and never advancing the
   * daily cap.
   */
  const tx = ctx.db.transaction(() => {
    if (source === 'purchased') {
      ledgerId = postLedger(ctx.db, {
        userId: auth.user.id,
        kind: 'draw_purchase',
        sc: -costSc,
        localDay: ctx.localDay,
        refType: 'card_draw',
        refId: drawId,
        note: 'Purchased card draw',
        createdBy: auth.user.id,
      })
    }

    if (petInsert) {
      ctx.db.query(
        `INSERT INTO pets (id, owner_id, species_id, name, stage, growth_ep, hunger, mood, is_skeleton,
                           last_care_at, last_chore_at, source, card_draw_id, is_active, hatched_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'baby', 0, 80, 'happy', 0, ?, NULL, ?, ?, ?, ?, ?, ?)`,
      ).run(
        petInsert.id,
        auth.user.id,
        picked.id,
        picked.display_name,
        now,
        petInsert.source,
        drawId,
        petInsert.active,
        now,
        now,
        now,
      )
      petCreated = ctx.db.query('SELECT * FROM pets WHERE id = ?').get(petInsert.id)
    }

    if (resultEp > 0 || resultSc > 0) {
      ledgerId = postLedger(ctx.db, {
        userId: auth.user.id,
        kind: 'admin_adjust',
        ep: resultEp,
        sc: resultSc,
        localDay: ctx.localDay,
        refType: 'card_draw',
        refId: drawId,
        dedupeKey: `draw:${drawId}:reward`,
        note: 'Duplicate card converted',
        countsTowardTier: false,
      })
    }

    ctx.db.query(
      `INSERT INTO card_draws (id, user_id, source, cost_sc, rarity_rolled, result_kind, result_species_id,
                               result_cp, result_ep, result_sc, pet_created_id, pity_before, pity_after, ticket_id,
                               ledger_id, local_day, rng_commitment, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      drawId,
      auth.user.id,
      dbSource,
      costSc,
      rarity,
      resultKind,
      picked.id,
      resultEp,
      resultSc,
      petCreated?.id ?? null,
      pityBefore,
      rarity === 'white' ? pityBefore + 1 : 0,
      ticketRow?.id ?? null,
      ledgerId,
      ctx.localDay,
      rngCommitment,
      now,
    )

    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'draw.create',
      entityType: 'card_draw',
      entityId: drawId,
      after: { source: dbSource, costSc, rarity, resultKind, speciesId: picked.id, ledgerId, scReward: resultSc, epReward: resultEp },
      requestId: ctx.requestId,
      localDay: ctx.localDay,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    })

    if (ticketRow) {
      ctx.db
        .query('UPDATE draw_tickets SET consumed_at = ?, consumed_by_draw_id = ? WHERE id = ?')
        .run(now, drawId, ticketRow.id)
    }
  })
  tx()

  return jsonResponse(
    {
      draw: {
        id: drawId,
        source: dbSource,
        rarity,
        resultKind,
        costSc,
        pityBefore,
        pityAfter: rarity === 'white' ? pityBefore + 1 : 0,
        /**
         * Blueprint §2.1 — the same roll, re-skinned as an egg. `shell` is the
         * rolled rarity (never chosen client-side) and `seed` comes from the
         * stored rng_commitment, so a replay of this draw hatches identically.
         */
        egg: eggPayload(rarity, rngCommitment, resultKind === 'species' && !ownedSpecies),
      },
      result: {
        kind: resultKind,
        species:
          resultKind === 'species'
            ? {
                id: picked.id,
                slug: picked.slug,
                name: picked.display_name,
                rarity: picked.rarity,
                svgBodyKey: picked.svg_body_key,
                power: picked.power_key ? { key: picked.power_key, description: picked.power_description } : null,
              }
            : null,
        petCreated: petCreated ? { id: petCreated.id, name: petCreated.name, isActive: petCreated.is_active === 1 } : null,
        cp: 0,
        ep: resultEp,
        sc: resultSc,
      },
      balances: computeBalances(ctx.db, auth.user.id, ctx.localDay),
      reveal: { animation: 'card_flip', durationMs: 2600, skippable: true },
    },
    ctx.requestId,
  )
}
