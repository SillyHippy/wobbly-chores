/**
 * Admin parity routes: the endpoints the grown-up screens call that the server used to lack.
 *
 *   - BYO AI provider settings   GET/PUT /admin/ai/config
 *   - pending step-up approvals  GET /admin/approvals, GET /admin/approvals/:id, POST /admin/approvals/:id/decide
 *   - prize fulfilment queue     GET /admin/redemptions, POST /admin/redemptions/:id/decide
 *     (the existing POST /admin/redemptions/:id/fulfill keeps working, see rewards.routes.ts)
 *   - prize shelf CRUD           GET/POST /admin/prizes, PATCH/DELETE /admin/prizes/:id
 *   - owner/admin grants         POST /admin/grants (CP / EP / Store Coins / draw tickets / a prize, to ANY
 *     household member including the caller, for testing and ops). The self-approval block
 *     applies ONLY to kid chore-claim review (claims.routes.ts), never to grants.
 *
 * Every route is flagged `parent` (refused for a child centrally in app.ts, before the handler).
 * Idempotency-Key replay is handled centrally in app.ts for all mutating routes.
 */
import type { Database } from 'bun:sqlite'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { requireRole, requireStepUp, requireSuperAdmin } from './auth'
import { audit, computeBalances, getConfig, grantDrawTicket, notify, postLedger } from './economy'
import { ApiError, intField, isoNow, jsonResponse, newId, requireString, sha256Hex } from './http'
import { route, type Route } from './router'
import { gateSubject, grantOutfitToUser } from './rewards.routes'
import { audienceIndex, isExternalPrize, prizeGate } from './rewardMode'
import { attachToBatch, detachFromBatch } from './cash'

const PARENT = { parent: true } as const

/* ------------------------------------------------------------------ AI config */

let lastAiTestAt = 0
const MASK = '••••'
const ENV_REF = /^env:[A-Z_][A-Z0-9_]{0,63}$/

/** Resolve the stored key (raw secret or `env:NAME` reference). Never log the result. */
export function resolveAiKey(db: Database): string {
  const stored = getConfig(db, 'ai.api_key', '')
  if (ENV_REF.test(stored)) return process.env[stored.slice(4)] ?? ''
  return stored
}

function keyView(stored: string): { keyRef: string; apiKey: string } {
  if (!stored) return { keyRef: '', apiKey: '' }
  if (ENV_REF.test(stored)) return { keyRef: stored, apiKey: stored }
  return { keyRef: `stored:${MASK}${stored.slice(-4)}`, apiKey: `${MASK}${stored.slice(-4)}` }
}

function validBaseUrl(raw: string): string {
  if (raw === '') return ''
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    throw new ApiError(422, 'VALIDATION_FAILED', 'Base URL must be a full http(s) address.', { fields: { baseUrl: 'invalid' } })
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    throw new ApiError(422, 'VALIDATION_FAILED', 'Base URL must start with https://', { fields: { baseUrl: 'scheme' } })
  }
  if (u.username || u.password) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'Base URL must not contain a username or password.', { fields: { baseUrl: 'credentials' } })
  }
  return raw.replace(/\/+$/, '')
}

/** What the provider still needs before chat can work. Names only, never values. */
export function aiMissing(db: Database): string[] {
  const missing: string[] = []
  if (!getConfig(db, 'ai.base_url', '').trim()) missing.push('base_url')
  if (!getConfig(db, 'ai.model', '').trim()) missing.push('model')
  if (!resolveAiKey(db)) missing.push('api_key')
  return missing
}

function aiConfigView(db: Database) {
  const enabled = getConfig(db, 'ai.enabled', '0') === '1'
  const { keyRef, apiKey } = keyView(getConfig(db, 'ai.api_key', ''))
  const missing = aiMissing(db)
  const storedKey = getConfig(db, 'ai.api_key', '')
  const kids = db
    .query("SELECT id, chat_opt_in FROM users WHERE role = 'member' AND is_active = 1")
    .all() as Array<{ id: string; chat_opt_in: number }>
  return {
    enabled,
    baseUrl: getConfig(db, 'ai.base_url', ''),
    apiKey,
    keyRef,
    hasKey: keyRef !== '',
    /* last four characters of a stored key at most (never the key); env references show no tail */
    keyLast4: storedKey && !ENV_REF.test(storedKey) ? storedKey.slice(-4) : '',
    /* SETUP NEEDED: chat cannot work until all three are set. Disabled-but-complete is not setup-needed. */
    setupNeeded: missing.length > 0,
    missing,
    model: getConfig(db, 'ai.model', ''),
    maxReplyChars: Number(getConfig(db, 'ai.max_reply_chars', '600')) || 600,
    logRetentionDays: Number(getConfig(db, 'ai.log_retention_days', '30')) || 30,
    perChildOptIn: Object.fromEntries(kids.map((k) => [k.id, k.chat_opt_in === 1])),
  }
}

function setCfg(db: Database, key: string, value: string, actorId: string): void {
  const res = db
    .query('UPDATE config SET value = ?, updated_at = ?, updated_by = ? WHERE key = ?')
    .run(value, isoNow(), actorId, key)
  if (res.changes === 0) {
    throw new ApiError(500, 'CONFIG_MISSING', `Config key ${key} is not defined.`)
  }
}


/* ------------------------------------------------------------ provider /models */

function isPrivateAddress(ip: string): boolean {
  const v = ip.toLowerCase()
  if (v === '::1' || v === '::' || v.startsWith('fe80:') || v.startsWith('fc') || v.startsWith('fd')) return true
  const m = v.startsWith('::ffff:') ? v.slice(7) : v
  const p = m.split('.').map(Number)
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n))) return v.includes(':') ? false : true
  return (
    p[0] === 10 || p[0] === 127 || p[0] === 0 || (p[0] === 169 && p[1] === 254) ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127)
  )
}

/** Server-side provider lookup. The key never leaves the server; private/loopback targets are refused (SSRF). */
async function fetchProviderModels(db: Database, rawBase: string): Promise<string[]> {
  const base = validBaseUrl(rawBase.trim())
  if (!base) throw new ApiError(422, 'VALIDATION_FAILED', 'Enter a base URL first.', { fields: { baseUrl: 'required' } })
  await assertPublicProvider(base)
  const key = resolveAiKey(db)
  let res: Response
  try {
    res = await fetch(`${base}/models`, {
      headers: { accept: 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    })
  } catch {
    throw new ApiError(502, 'PROVIDER_UNREACHABLE', 'Could not reach that provider.')
  }
  return parseModels(res)
}

/** SSRF guard shared by Fetch models and Test connection. */
async function assertPublicProvider(base: string): Promise<void> {
  const u = new URL(base)
  const allowPrivate = process.env.AI_MODELS_ALLOW_PRIVATE === '1'
  if (!allowPrivate) {
    if (u.protocol !== 'https:') throw new ApiError(422, 'VALIDATION_FAILED', 'The provider address must start with https://', { fields: { baseUrl: 'https' } })
    const host = u.hostname.replace(/^\[|\]$/g, '')
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'That address is not allowed.', { fields: { baseUrl: 'private' } })
    }
    const addrs = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address)
    if (addrs.length === 0 || addrs.some(isPrivateAddress)) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'That address is not allowed.', { fields: { baseUrl: 'private' } })
    }
  }
}

async function parseModels(res: Response): Promise<string[]> {
  if (!res.ok) throw new ApiError(502, 'PROVIDER_ERROR', `The provider answered ${res.status}.`)
  const text = (await res.text()).slice(0, 2_000_000)
  let json: any = null
  try {
    json = JSON.parse(text)
  } catch {
    throw new ApiError(502, 'PROVIDER_ERROR', 'The provider did not return JSON.')
  }
  const rows: any[] = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : []
  return rows.map((r) => (typeof r === 'string' ? r : r?.id)).filter((id) => typeof id === 'string' && id.length <= 160).slice(0, 500)
}

/* ----------------------------------------------------------------- redemptions */

const CLIENT_STATUS: Record<string, string> = {
  requested: 'requested',
  approved: 'approved',
  fulfilled: 'fulfilled',
  denied: 'declined',
  cancelled: 'declined',
  refunded: 'declined',
}

function prizeType(prize: { kind: string; section: string }): string {
  if (prize.kind === 'cash' || prize.section === 'cash') return 'cash'
  if (prize.section === 'real_life' || prize.kind === 'physical') return 'real_life'
  if (prize.kind === 'privilege') return 'privilege'
  return 'digital'
}

function redemptionView(r: any) {
  return {
    id: r.id,
    userId: r.user_id,
    userName: r.display_name,
    accentColor: r.accent_color,
    prizeId: r.prize_id,
    prizeName: r.prize_name,
    prizeEmoji: r.prize_emoji,
    prizeType: prizeType({ kind: r.prize_kind, section: r.prize_section }),
    scSpent: r.sc_spent,
    cashCents: r.cash_cents,
    payoutMode: r.payout_mode === 'daily' ? 'daily' : 'weekly',
    status: CLIENT_STATUS[r.status] ?? r.status,
    rawStatus: r.status,
    requestedAt: r.requested_at,
    decidedAt: r.decided_at,
    fulfilledAt: r.fulfilled_at,
    note: r.decision_note ?? r.note ?? undefined,
    paidMethod: null,
  }
}

const REDEMPTION_SELECT = `
  SELECT sr.*, u.display_name, u.accent_color, p.name AS prize_name, p.emoji AS prize_emoji,
         p.kind AS prize_kind, p.section AS prize_section
  FROM store_redemptions sr
  JOIN users u ON u.id = sr.user_id
  JOIN store_prizes p ON p.id = sr.prize_id`

/* --------------------------------------------------------------------- prizes */

const SECTIONS = ['digital', 'real_life', 'cash'] as const
const KINDS = ['cosmetic', 'privilege', 'subscription', 'physical', 'cash', 'pet_food', 'title'] as const
const TIERS = ['bronze', 'silver', 'gold', 'platinum', 'diamond']

function clientKind(kind: string): string {
  return kind
}

function prizeAdminView(p: any) {
  const waiting = 0
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    emoji: p.emoji,
    description: p.description,
    section: p.section === 'cash' ? 'real_life' : p.section,
    type: prizeType({ kind: p.kind, section: p.section }),
    kind: clientKind(p.kind),
    priceSc: p.price_sc,
    minTier: p.min_tier,
    stock: p.stock,
    perUserLimit: p.per_user_limit,
    fulfillment: p.kind === 'cash' ? 'cash_payout' : p.requires_fulfillment === 1 ? 'parent' : 'auto',
    cashoutCadence: p.kind === 'cash' ? 'weekly' : null,
    cashValueCents: p.cash_value_cents,
    outfitId: p.outfit_id,
    active: p.is_active === 1,
    waitingCount: waiting,
    audience: p.audience ?? 'auto',
    external: isExternalPrize(p),
    limitPeriod: p.limit_period ?? 'lifetime',
  }
}

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return base || 'prize'
}

interface PrizeFields {
  name: string
  description: string
  emoji: string
  section: string
  kind: string
  priceSc: number
  minTier: string
  stock: number | null
  perUserLimit: number | null
  requiresFulfillment: number
  cashValueCents: number | null
  outfitId: string | null
  isActive: number
}

/** Dual-reward + cash-limit fields, applied after the main insert/update (columns from migration 003). */
function applyPrizeExtras(db: Database, id: string, body: Record<string, any>): void {
  if (body.audience !== undefined) {
    if (!['auto', 'internal', 'external'].includes(String(body.audience))) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'audience must be auto, internal or external.', { fields: { audience: 'auto|internal|external' } })
    }
    db.query('UPDATE store_prizes SET audience = ? WHERE id = ?').run(String(body.audience), id)
  }
  if (body.limitPeriod !== undefined) {
    if (!['lifetime', 'month'].includes(String(body.limitPeriod))) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'limitPeriod must be lifetime or month.', { fields: { limitPeriod: 'lifetime|month' } })
    }
    db.query('UPDATE store_prizes SET limit_period = ? WHERE id = ?').run(String(body.limitPeriod), id)
  }
}

function normalisePrize(db: Database, body: Record<string, any>, existing: any | null): PrizeFields {
  const has = (k: string) => body[k] !== undefined
  const pick = <T>(k: string, cur: T): any => (has(k) ? body[k] : cur)

  const name = has('name') ? requireString(body, 'name', { min: 2, max: 80 }) : existing.name
  const description = String(pick('description', existing?.description ?? '')).slice(0, 1000)
  const emoji = String(pick('emoji', existing?.emoji ?? '🎁')).slice(0, 16) || '🎁'
  let kind = String(pick('kind', existing?.kind ?? (has('type') ? body.type : 'privilege')))
  if (kind === 'digital' || kind === 'real_life') kind = kind === 'real_life' ? 'physical' : 'privilege'
  if (!(KINDS as readonly string[]).includes(kind)) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'Unknown prize kind.', { fields: { kind: KINDS.join('|') } })
  }
  let section = String(pick('section', existing?.section ?? 'digital'))
  if (kind === 'cash') section = 'cash'
  else if (section === 'cash') section = 'real_life'
  if (!(SECTIONS as readonly string[]).includes(section)) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'Unknown prize section.', { fields: { section: SECTIONS.join('|') } })
  }
  const priceSc = has('priceSc') ? Number(body.priceSc) : existing.price_sc
  if (!Number.isInteger(priceSc) || priceSc < 0 || priceSc > 100000) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'priceSc must be a whole number from 0 to 100000.', { fields: { priceSc: 'integer 0..100000' } })
  }
  const minTier = String(pick('minTier', existing?.min_tier ?? 'bronze'))
  if (!TIERS.includes(minTier)) throw new ApiError(422, 'VALIDATION_FAILED', 'Unknown tier.', { fields: { minTier: TIERS.join('|') } })

  let stock: number | null = existing ? existing.stock : null
  if (has('stock')) {
    if (body.stock === null) stock = null
    else {
      const n = Number(body.stock)
      if (!Number.isInteger(n) || n < 0 || n > 100000) throw new ApiError(422, 'VALIDATION_FAILED', 'stock must be a whole number or null.', { fields: { stock: 'integer>=0|null' } })
      stock = n
    }
  }
  let perUserLimit: number | null = existing ? existing.per_user_limit : null
  if (has('perUserLimit')) {
    if (body.perUserLimit === null || body.perUserLimit === 0) perUserLimit = null
    else {
      const n = Number(body.perUserLimit)
      if (!Number.isInteger(n) || n < 1 || n > 1000) throw new ApiError(422, 'VALIDATION_FAILED', 'perUserLimit must be 1 or more, or null.', { fields: { perUserLimit: 'integer>=1|null' } })
      perUserLimit = n
    }
  }
  let requiresFulfillment = existing ? existing.requires_fulfillment : 1
  if (has('fulfillment')) {
    if (!['auto', 'parent', 'cash_payout'].includes(body.fulfillment)) {
      throw new ApiError(422, 'VALIDATION_FAILED', 'fulfillment must be auto, parent or cash_payout.', { fields: { fulfillment: 'auto|parent|cash_payout' } })
    }
    requiresFulfillment = body.fulfillment === 'auto' ? 0 : 1
  } else if (has('requiresFulfillment')) requiresFulfillment = body.requiresFulfillment ? 1 : 0
  if (kind === 'cash') requiresFulfillment = 1

  let cashValueCents: number | null = existing ? existing.cash_value_cents : null
  if (has('cashValueCents')) {
    const n = body.cashValueCents === null ? null : Number(body.cashValueCents)
    if (n !== null && (!Number.isInteger(n) || n <= 0)) throw new ApiError(422, 'VALIDATION_FAILED', 'cashValueCents must be a positive whole number.', { fields: { cashValueCents: 'integer>0' } })
    cashValueCents = n
  }
  if (kind === 'cash' && cashValueCents === null) {
    const perDollar = Number(getConfig(db, 'economy.points_per_dollar', '100')) || 100
    cashValueCents = Math.max(1, Math.round((priceSc / perDollar) * 100))
  }
  if (kind !== 'cash') cashValueCents = null

  const outfitId = has('outfitId') ? (body.outfitId ? String(body.outfitId) : null) : existing?.outfit_id ?? null
  if (kind === 'cosmetic' && !outfitId) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'A cosmetic prize needs an outfitId.', { fields: { outfitId: 'required for cosmetic' } })
  }
  if (outfitId && !db.query('SELECT 1 FROM outfits WHERE id = ?').get(outfitId)) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'That outfit does not exist.', { fields: { outfitId: 'unknown' } })
  }
  const isActive = has('active') ? (body.active ? 1 : 0) : existing ? existing.is_active : 1
  return { name, description, emoji, section, kind, priceSc, minTier, stock, perUserLimit, requiresFulfillment, cashValueCents, outfitId, isActive }
}

/* --------------------------------------------------------------------- routes */

export const adminParityRoutes: Route[] = [
  /* ---------------- AI config ---------------- */
  route(
    'GET',
    '/api/v1/admin/ai/config',
    (ctx) => {
      requireRole(ctx, ['admin', 'coadmin'])
      return jsonResponse(aiConfigView(ctx.db), ctx.requestId)
    },
    PARENT,
  ),

  route(
    'PUT',
    '/api/v1/admin/ai/config',
    (ctx) => {
      const auth = requireSuperAdmin(ctx) // B3: household config is owner-only
      requireStepUp(ctx.db, auth, ctx.req, 'ai.config', 'ai')
      const b = ctx.body
      const before = aiConfigView(ctx.db)

      const enabled = b.enabled === undefined ? before.enabled : Boolean(b.enabled)
      const baseUrl = b.baseUrl === undefined ? before.baseUrl : validBaseUrl(String(b.baseUrl).trim())
      const model = b.model === undefined ? before.model : String(b.model).trim().slice(0, 120)
      const maxReplyChars = intField(b, 'maxReplyChars', before.maxReplyChars, 40, 2000)
      const logRetentionDays = intField(b, 'logRetentionDays', before.logRetentionDays, 1, 3650)

      // Key handling: empty / masked read-back = keep what is stored; `env:NAME` = a reference;
      // anything else is a new raw key, stored as a secret and never returned.
      let newKey: string | null = null
      const rawKey = typeof b.apiKey === 'string' ? b.apiKey.trim() : typeof b.keyRef === 'string' ? b.keyRef.trim() : ''
      if (b.clearKey === true) newKey = ''
      else if (rawKey && !rawKey.startsWith(MASK) && !rawKey.startsWith(`stored:${MASK}`)) {
        if (rawKey.startsWith('env:') && !ENV_REF.test(rawKey)) {
          throw new ApiError(422, 'VALIDATION_FAILED', 'Key reference must look like env:NAME.', { fields: { apiKey: 'env:NAME' } })
        }
        if (!ENV_REF.test(rawKey) && rawKey.length < 8) {
          throw new ApiError(422, 'VALIDATION_FAILED', 'That key looks too short.', { fields: { apiKey: 'min 8' } })
        }
        newKey = rawKey
      }
      if (enabled && (!baseUrl || !model)) {
        throw new ApiError(422, 'VALIDATION_FAILED', 'Enabling AI chat needs a base URL and a model.', { fields: { baseUrl: 'required', model: 'required' } })
      }

      let optInChanged: Record<string, boolean> = {}
      const optIn = b.perChildOptIn
      if (optIn !== undefined && (optIn === null || typeof optIn !== 'object' || Array.isArray(optIn))) {
        throw new ApiError(422, 'VALIDATION_FAILED', 'perChildOptIn must be an object of childId: boolean.', { fields: { perChildOptIn: 'object' } })
      }
      const tx = ctx.db.transaction(() => {
        setCfg(ctx.db, 'ai.enabled', enabled ? '1' : '0', auth.user.id)
        setCfg(ctx.db, 'ai.base_url', baseUrl, auth.user.id)
        setCfg(ctx.db, 'ai.model', model, auth.user.id)
        setCfg(ctx.db, 'ai.max_reply_chars', String(maxReplyChars), auth.user.id)
        setCfg(ctx.db, 'ai.log_retention_days', String(logRetentionDays), auth.user.id)
        if (newKey !== null) setCfg(ctx.db, 'ai.api_key', newKey, auth.user.id)
        if (optIn) {
          for (const [childId, flag] of Object.entries(optIn as Record<string, unknown>)) {
            const kid = ctx.db.query('SELECT id, role, chat_opt_in FROM users WHERE id = ?').get(childId) as any | null
            if (!kid || kid.role !== 'member') {
              throw new ApiError(422, 'VALIDATION_FAILED', 'Opt-ins can only be set for kids in this household.', { fields: { perChildOptIn: childId } })
            }
            const v = flag ? 1 : 0
            if (kid.chat_opt_in !== v) {
              ctx.db.query('UPDATE users SET chat_opt_in = ?, updated_at = ? WHERE id = ?').run(v, isoNow(), childId)
              optInChanged[childId] = v === 1
            }
          }
        }
      })
      tx()

      const after = aiConfigView(ctx.db)
      // Audit stores key *refs* only (masked tail or env ref), never the raw key.
      audit(ctx.db, {
        actorId: auth.user.id,
        actorRole: auth.user.role,
        action: 'ai.config.update',
        entityType: 'config',
        entityId: 'ai',
        before: { ...before, apiKey: undefined },
        after: { ...after, apiKey: undefined, keyChanged: newKey !== null, optInChanged },
        requestId: ctx.requestId,
        localDay: ctx.localDay,
      })
      return jsonResponse(after, ctx.requestId)
    },
    PARENT,
  ),

  /* One-tap connection test against the SAVED settings. Reports exactly what is missing, or the provider's own error.
     Reads only: never returns or logs the key. Parents (owner + co-admin) may run it; it changes nothing. */
  route(
    'POST',
    '/api/v1/admin/ai/test',
    async (ctx) => {
      requireRole(ctx, ['admin', 'coadmin'])
      const now = Date.now()
      if (now - lastAiTestAt < Number(process.env.AI_TEST_MIN_GAP_MS ?? 3000)) throw new ApiError(429, 'RATE_LIMITED', 'One test at a time. Try again in a few seconds.')
      lastAiTestAt = now
      const missing = aiMissing(ctx.db)
      const labels: Record<string, string> = { base_url: 'base URL', model: 'model', api_key: 'API key' }
      if (missing.length) {
        return jsonResponse(
          { ok: false, stage: 'setup', missing, message: `Setup needed: add the ${missing.map((m) => labels[m]).join(', ')}.` },
          ctx.requestId,
        )
      }
      let base: string
      try {
        base = validBaseUrl(getConfig(ctx.db, 'ai.base_url', '').trim())
        await assertPublicProvider(base)
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'That address is not allowed.'
        return jsonResponse({ ok: false, stage: 'address', missing: [], message: msg }, ctx.requestId)
      }
      const key = resolveAiKey(ctx.db)
      const model = getConfig(ctx.db, 'ai.model', '')
      const started = Date.now()
      const scrub = (t: string) => (key ? t.split(key).join('[key]') : t).replace(/\s+/g, ' ').slice(0, 240)
      let res: Response
      try {
        res = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
          body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Say OK.' }], max_tokens: 5 }),
          redirect: 'error',
          signal: AbortSignal.timeout(12_000),
        })
      } catch (err) {
        const timeout = err instanceof Error && /timeout|abort/i.test(err.name + err.message)
        return jsonResponse(
          { ok: false, stage: 'network', missing: [], message: timeout ? 'The provider did not answer in 12 seconds.' : 'Could not reach the provider. Check the base URL.' },
          ctx.requestId,
        )
      }
      const text = (await res.text().catch(() => '')).slice(0, 4000)
      let json: any = null
      try { json = JSON.parse(text) } catch { /* not json */ }
      if (!res.ok) {
        const detail = scrub(String(json?.error?.message ?? json?.message ?? json?.error ?? text ?? ''))
        return jsonResponse(
          { ok: false, stage: 'provider', status: res.status, missing: [], message: `Provider error ${res.status}${detail ? `: ${detail}` : ''}` },
          ctx.requestId,
        )
      }
      const reply = String(json?.choices?.[0]?.message?.content ?? '').trim()
      if (!json?.choices) {
        return jsonResponse({ ok: false, stage: 'provider', status: res.status, missing: [], message: 'The provider answered, but not in the expected chat format.' }, ctx.requestId)
      }
      return jsonResponse(
        { ok: true, stage: 'ok', missing: [], latencyMs: Date.now() - started, model, message: reply ? 'Connected. The provider answered.' : 'Connected. The provider answered (empty reply).' },
        ctx.requestId,
      )
    },
    PARENT,
  ),

  route(
    'GET',
    '/api/v1/admin/ai/models',
    async (ctx) => {
      requireRole(ctx, ['admin', 'coadmin'])
      const baseUrl = ctx.url.searchParams.get('baseUrl') || getConfig(ctx.db, 'ai.base_url', '')
      const models = await fetchProviderModels(ctx.db, baseUrl)
      return jsonResponse({ models }, ctx.requestId)
    },
    PARENT,
  ),

  /* ---------------- approvals ---------------- */
  route(
    'GET',
    '/api/v1/admin/approvals',
    (ctx) => {
      requireRole(ctx, ['admin', 'coadmin'])
      const status = ctx.url.searchParams.get('status') || 'pending'
      if (!['pending', 'approved', 'denied', 'expired', 'all'].includes(status)) {
        throw new ApiError(422, 'VALIDATION_FAILED', 'Unknown status filter.', { fields: { status: 'pending|approved|denied|expired|all' } })
      }
      const limit = intField(Object.fromEntries(ctx.url.searchParams), 'limit', 50, 1, 200)
      const now = isoNow()
      ctx.db.query("UPDATE admin_approvals SET status = 'expired' WHERE status = 'pending' AND expires_at <= ?").run(now)
      const rows = ctx.db
        .query(
          `SELECT a.*, u.display_name AS initiator_name FROM admin_approvals a
           JOIN users u ON u.id = a.initiator_id
           WHERE (? = 'all' OR a.status = ?) ORDER BY a.requested_at DESC LIMIT ?`,
        )
        .all(status, status, limit) as any[]
      return jsonResponse(rows.map(approvalView), ctx.requestId)
    },
    PARENT,
  ),

  route(
    'GET',
    '/api/v1/admin/approvals/:id',
    (ctx) => {
      const auth = requireRole(ctx, ['admin', 'coadmin'])
      const row = ctx.db
        .query('SELECT a.*, u.display_name AS initiator_name FROM admin_approvals a JOIN users u ON u.id = a.initiator_id WHERE a.id = ?')
        .get(ctx.params.id) as any | null
      if (!row) throw new ApiError(404, 'NOT_FOUND', 'That approval is not here.')
      if (auth.user.role !== 'admin' && row.initiator_id !== auth.user.id) {
        throw new ApiError(404, 'NOT_FOUND', 'That approval is not here.')
      }
      const v = approvalView(row)
      return jsonResponse({ ...v, status: row.status === 'approved' ? 'approved' : 'pending', decision: row.status }, ctx.requestId)
    },
    PARENT,
  ),

  route(
    'POST',
    '/api/v1/admin/approvals/:id/decide',
    (ctx) => {
      const auth = requireRole(ctx, ['admin', 'coadmin'])
      const decision = String(ctx.body.decision ?? '')
      if (decision !== 'approve' && decision !== 'deny') {
        throw new ApiError(422, 'VALIDATION_FAILED', 'decision must be approve or deny.', { fields: { decision: 'approve|deny' } })
      }
      const note = ctx.body.note === undefined || ctx.body.note === null ? null : String(ctx.body.note).slice(0, 500)
      const row = ctx.db.query('SELECT * FROM admin_approvals WHERE id = ?').get(ctx.params.id) as any | null
      if (!row) throw new ApiError(404, 'NOT_FOUND', 'That approval is not here.')
      const target = decision === 'approve' ? 'approved' : 'denied'
      if (row.status === target && row.decided_by === auth.user.id) {
        return jsonResponse({ id: row.id, status: row.status, decidedAt: row.decided_at, replay: true }, ctx.requestId)
      }
      // Only the primary admin approves; nobody approves their own request (denying/cancelling your own is fine).
      if (decision === 'approve') {
        if (auth.user.role !== 'admin') throw new ApiError(403, 'INSUFFICIENT_ROLE', 'Only the primary admin can approve.')
        if (row.initiator_id === auth.user.id) throw new ApiError(403, 'SELF_APPROVAL_BLOCKED', 'Someone else has to approve your own request.')
      } else if (auth.user.role !== 'admin' && row.initiator_id !== auth.user.id) {
        throw new ApiError(403, 'INSUFFICIENT_ROLE', 'Only the primary admin can deny that.')
      }
      if (row.status !== 'pending') throw new ApiError(409, 'CONFLICT', 'That approval is already settled.')
      if (row.expires_at <= isoNow()) {
        ctx.db.query("UPDATE admin_approvals SET status = 'expired' WHERE id = ?").run(row.id)
        throw new ApiError(410, 'APPROVAL_EXPIRED', 'That approval expired.')
      }
      const decidedAt = isoNow()
      const res = ctx.db
        .query("UPDATE admin_approvals SET status = ?, decided_at = ?, decided_by = ?, decision_note = ? WHERE id = ? AND status = 'pending'")
        .run(target, decidedAt, auth.user.id, note, row.id)
      if (res.changes === 0) throw new ApiError(409, 'CONFLICT', 'That approval is already settled.')
      audit(ctx.db, {
        actorId: auth.user.id,
        actorRole: auth.user.role,
        action: decision === 'approve' ? 'approval.approve' : 'approval.deny',
        entityType: 'admin_approval',
        entityId: row.id,
        before: { status: 'pending' },
        after: { status: target, action: row.action, initiatorId: row.initiator_id },
        approvalId: row.id,
        requestId: ctx.requestId,
        localDay: ctx.localDay,
      } as any)
      return jsonResponse({ id: row.id, status: target, decidedAt }, ctx.requestId)
    },
    PARENT,
  ),

  /* ---------------- redemptions ---------------- */
  route(
    'GET',
    '/api/v1/admin/redemptions',
    (ctx) => {
      requireRole(ctx, ['admin', 'coadmin'])
      const raw = ctx.url.searchParams.get('status') || 'requested,approved'
      const wanted = raw === 'all' ? null : raw.split(',').map((s) => s.trim()).filter(Boolean)
      const valid = ['requested', 'approved', 'fulfilled', 'denied', 'cancelled', 'refunded']
      if (wanted && wanted.some((s) => !valid.includes(s))) {
        throw new ApiError(422, 'VALIDATION_FAILED', 'Unknown status filter.', { fields: { status: valid.join('|') } })
      }
      const limit = intField(Object.fromEntries(ctx.url.searchParams), 'limit', 50, 1, 200)
      const where = wanted ? `WHERE sr.status IN (${wanted.map(() => '?').join(',')})` : ''
      const rows = ctx.db
        .query(`${REDEMPTION_SELECT} ${where} ORDER BY sr.requested_at DESC LIMIT ?`)
        .all(...(wanted ?? []), limit) as any[]
      return jsonResponse(rows.map(redemptionView), ctx.requestId)
    },
    PARENT,
  ),

  route(
    'POST',
    '/api/v1/admin/redemptions/:id/decide',
    (ctx) => {
      const auth = requireRole(ctx, ['admin', 'coadmin'])
      const decision = String(ctx.body.decision ?? '')
      if (decision !== 'approve' && decision !== 'deny') {
        throw new ApiError(422, 'VALIDATION_FAILED', 'decision must be approve or deny.', { fields: { decision: 'approve|deny' } })
      }
      const redemption = ctx.db.query('SELECT * FROM store_redemptions WHERE id = ?').get(ctx.params.id) as any | null
      if (!redemption) throw new ApiError(404, 'NOT_FOUND', 'That redemption is not here.')
      const reasonRaw = ctx.body.note ?? ctx.body.reason
      const reason = typeof reasonRaw === 'string' ? reasonRaw.trim().slice(0, 500) : ''
      if (decision === 'deny' && reason === '') {
        throw new ApiError(422, 'VALIDATION_FAILED', 'Please give a reason for declining.', { fields: { note: 'required' } })
      }
      requireStepUp(ctx.db, auth, ctx.req, decision === 'approve' ? 'prize.decide' : 'prize.decline', redemption.id)

      // Idempotent: repeating the same decision returns the settled state.
      if (decision === 'approve' && redemption.status === 'approved') {
        return jsonResponse({ id: redemption.id, status: 'approved', replay: true }, ctx.requestId)
      }
      if (decision === 'deny' && redemption.status === 'denied') {
        return jsonResponse({ id: redemption.id, status: 'declined', replay: true }, ctx.requestId)
      }
      if (redemption.status !== 'requested') {
        throw new ApiError(409, 'CONFLICT', 'That redemption is already settled.', { status: redemption.status })
      }

      const now = isoNow()
      let refundLedgerId: string | null = null
      const prize = ctx.db.query('SELECT * FROM store_prizes WHERE id = ?').get(redemption.prize_id) as any
      const tx = ctx.db.transaction(() => {
        if (decision === 'approve') {
          const res = ctx.db
            .query("UPDATE store_redemptions SET status = 'approved', decided_at = ?, decided_by = ?, decision_note = COALESCE(?, decision_note) WHERE id = ? AND status = 'requested'")
            .run(now, auth.user.id, reason || null, redemption.id)
          if (res.changes === 0) throw new ApiError(409, 'CONFLICT', 'That redemption is already settled.')
        } else {
          const res = ctx.db
            .query("UPDATE store_redemptions SET status = 'denied', decided_at = ?, decided_by = ?, decision_note = ? WHERE id = ? AND status = 'requested'")
            .run(now, auth.user.id, reason, redemption.id)
          if (res.changes === 0) throw new ApiError(409, 'CONFLICT', 'That redemption is already settled.')
          // A declined cash request is no longer owed: it leaves its open batch.
          detachFromBatch(ctx.db, redemption)
          if (redemption.sc_spent > 0) {
            refundLedgerId = postLedger(ctx.db, {
              userId: redemption.user_id,
              kind: 'refund',
              sc: redemption.sc_spent,
              localDay: ctx.localDay,
              refType: 'store_redemption',
              refId: redemption.id,
              dedupeKey: `redemption:${redemption.id}:refund`,
              note: `Declined: ${prize.name}`,
              createdBy: auth.user.id,
              countsTowardTier: false,
            })
            ctx.db.query('UPDATE store_redemptions SET refund_ledger_id = ? WHERE id = ?').run(refundLedgerId, redemption.id)
          }
          if (prize.stock !== null) {
            ctx.db.query('UPDATE store_prizes SET stock = stock + 1, updated_at = ? WHERE id = ?').run(now, prize.id)
          }
        }
        notify(
          ctx.db,
          redemption.user_id,
          'store_fulfilled',
          decision === 'approve' ? 'Prize approved ✅' : 'Prize declined',
          decision === 'approve' ? `${prize.name} is approved — a grown-up will hand it over.` : `${prize.name}: ${reason}. Your ${redemption.sc_spent} SC are back.`,
          { redemptionId: redemption.id, decision },
        )
        audit(ctx.db, {
          actorId: auth.user.id,
          actorRole: auth.user.role,
          action: decision === 'approve' ? 'redemption.approve' : 'redemption.deny',
          entityType: 'store_redemption',
          entityId: redemption.id,
          before: { status: 'requested' },
          after: { status: decision === 'approve' ? 'approved' : 'denied', reason: reason || undefined, refundLedgerId, scRefunded: decision === 'deny' ? redemption.sc_spent : 0 },
          requestId: ctx.requestId,
          localDay: ctx.localDay,
        })
      })
      tx()
      return jsonResponse(
        { id: redemption.id, status: decision === 'approve' ? 'approved' : 'declined', refundLedgerId, decidedAt: now },
        ctx.requestId,
      )
    },
    PARENT,
  ),

  /* ---------------- prize shelf ---------------- */
  route(
    'GET',
    '/api/v1/admin/prizes',
    (ctx) => {
      requireRole(ctx, ['admin', 'coadmin'])
      const rows = ctx.db.query('SELECT * FROM store_prizes ORDER BY is_active DESC, sort_order ASC, name ASC').all() as any[]
      const waiting = ctx.db
        .query("SELECT prize_id, COUNT(*) AS c FROM store_redemptions WHERE status IN ('requested','approved') GROUP BY prize_id")
        .all() as Array<{ prize_id: string; c: number }>
      const w = new Map(waiting.map((r) => [r.prize_id, r.c]))
      return jsonResponse(rows.map((p) => ({ ...prizeAdminView(p), waitingCount: w.get(p.id) ?? 0 })), ctx.requestId)
    },
    PARENT,
  ),

  route(
    'POST',
    '/api/v1/admin/prizes',
    (ctx) => {
      const auth = requireSuperAdmin(ctx) // B3: prize catalogue is owner-only
      requireStepUp(ctx.db, auth, ctx.req, 'prize.create')
      const f = normalisePrize(ctx.db, ctx.body, null)
      if (ctx.body.name === undefined) requireString(ctx.body, 'name', { min: 2, max: 80 })
      const id = newId('pz')
      let slug = slugify(f.name)
      if (ctx.db.query('SELECT 1 FROM store_prizes WHERE slug = ?').get(slug)) slug = `${slug}-${id.slice(-6)}`
      const sort = (ctx.db.query('SELECT COALESCE(MAX(sort_order), 0) + 10 AS s FROM store_prizes').get() as { s: number }).s
      const now = isoNow()
      ctx.db
        .query(
          `INSERT INTO store_prizes (id, slug, name, description, section, kind, outfit_id, price_sc, min_tier, cash_value_cents,
                                    stock, per_user_limit, requires_fulfillment, emoji, sort_order, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(id, slug, f.name, f.description, f.section, f.kind, f.outfitId, f.priceSc, f.minTier, f.cashValueCents, f.stock, f.perUserLimit, f.requiresFulfillment, f.emoji, sort, f.isActive, now, now)
      applyPrizeExtras(ctx.db, id, ctx.body)
      const row = ctx.db.query('SELECT * FROM store_prizes WHERE id = ?').get(id)
      audit(ctx.db, {
        actorId: auth.user.id,
        actorRole: auth.user.role,
        action: 'prize.create',
        entityType: 'store_prize',
        entityId: id,
        after: prizeAdminView(row),
        requestId: ctx.requestId,
        localDay: ctx.localDay,
      })
      return jsonResponse(prizeAdminView(row), ctx.requestId, 201)
    },
    PARENT,
  ),

  route(
    'PATCH',
    '/api/v1/admin/prizes/:id',
    (ctx) => {
      const auth = requireSuperAdmin(ctx) // B3: prize catalogue is owner-only
      const existing = ctx.db.query('SELECT * FROM store_prizes WHERE id = ?').get(ctx.params.id) as any | null
      if (!existing) throw new ApiError(404, 'NOT_FOUND', 'That prize is not on the shelf.')
      requireStepUp(ctx.db, auth, ctx.req, 'prize.update', existing.id)
      const f = normalisePrize(ctx.db, ctx.body, existing)
      ctx.db
        .query(
          `UPDATE store_prizes SET name = ?, description = ?, section = ?, kind = ?, outfit_id = ?, price_sc = ?, min_tier = ?,
             cash_value_cents = ?, stock = ?, per_user_limit = ?, requires_fulfillment = ?, emoji = ?, is_active = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(f.name, f.description, f.section, f.kind, f.outfitId, f.priceSc, f.minTier, f.cashValueCents, f.stock, f.perUserLimit, f.requiresFulfillment, f.emoji, f.isActive, isoNow(), existing.id)
      applyPrizeExtras(ctx.db, existing.id, ctx.body)
      const row = ctx.db.query('SELECT * FROM store_prizes WHERE id = ?').get(existing.id)
      audit(ctx.db, {
        actorId: auth.user.id,
        actorRole: auth.user.role,
        action: 'prize.update',
        entityType: 'store_prize',
        entityId: existing.id,
        before: prizeAdminView(existing),
        after: prizeAdminView(row),
        requestId: ctx.requestId,
        localDay: ctx.localDay,
      })
      return jsonResponse(prizeAdminView(row), ctx.requestId)
    },
    PARENT,
  ),

  route(
    'DELETE',
    '/api/v1/admin/prizes/:id',
    (ctx) => {
      const auth = requireSuperAdmin(ctx) // B3: prize catalogue is owner-only
      const existing = ctx.db.query('SELECT * FROM store_prizes WHERE id = ?').get(ctx.params.id) as any | null
      if (!existing) throw new ApiError(404, 'NOT_FOUND', 'That prize is not on the shelf.')
      requireStepUp(ctx.db, auth, ctx.req, 'prize.delete', existing.id)
      const used = (ctx.db.query('SELECT COUNT(*) AS c FROM store_redemptions WHERE prize_id = ?').get(existing.id) as { c: number }).c
      // Redemption history keeps its prize row (FK RESTRICT): a used prize is retired, an unused one is removed.
      const mode = used > 0 ? 'retired' : 'deleted'
      if (used > 0) ctx.db.query('UPDATE store_prizes SET is_active = 0, updated_at = ? WHERE id = ?').run(isoNow(), existing.id)
      else ctx.db.query('DELETE FROM store_prizes WHERE id = ?').run(existing.id)
      audit(ctx.db, {
        actorId: auth.user.id,
        actorRole: auth.user.role,
        action: 'prize.delete',
        entityType: 'store_prize',
        entityId: existing.id,
        before: prizeAdminView(existing),
        after: { mode },
        requestId: ctx.requestId,
        localDay: ctx.localDay,
      })
      return jsonResponse({ id: existing.id, mode }, ctx.requestId)
    },
    PARENT,
  ),

  /* ---------------- grants ---------------- */
  route(
    'POST',
    '/api/v1/admin/grants',
    (ctx) => {
      // B3: grants mint currency, so only the household owner may make them (including to
      // themself, which is audited with self: true). A co-admin cannot grant, not even to a kid.
      const auth = requireSuperAdmin(ctx)
      const userId = requireString(ctx.body, 'userId', { min: 2, max: 64 })
      requireStepUp(ctx.db, auth, ctx.req, 'grant.create', userId)
      const target = ctx.db.query('SELECT * FROM users WHERE id = ?').get(userId) as any | null
      if (!target || target.is_active !== 1) throw new ApiError(404, 'NOT_FOUND', 'That person is not in this household.')
      // NOTE: no self-approval check here on purpose. The owner/admin may grant to themselves.

      const cp = intField(ctx.body, 'cp', 0, 0, 100000)
      const ep = intField(ctx.body, 'ep', 0, 0, 100000)
      const sc = intField(ctx.body, 'sc', 0, 0, 100000)
      const tickets = intField(ctx.body, 'drawTickets', 0, 0, 50)
      const prizeRef = ctx.body.prizeId ? String(ctx.body.prizeId) : null
      if (cp === 0 && ep === 0 && sc === 0 && tickets === 0 && !prizeRef) {
        throw new ApiError(422, 'VALIDATION_FAILED', 'Grant at least one of cp, ep, sc, drawTickets or a prize.')
      }
      const prize = prizeRef
        ? (ctx.db.query('SELECT * FROM store_prizes WHERE id = ? OR slug = ?').get(prizeRef, prizeRef) as any | null)
        : null
      if (prizeRef && !prize) throw new ApiError(404, 'NOT_FOUND', 'That prize does not exist.')
      // Grants must not bypass the child's reward mode or a prize's audience (blue-team §2.4 last row).
      const forced = ctx.body.force === true
      if (prize) {
        const gate = prizeGate(prize, gateSubject(ctx.db, userId, ctx.localDay), audienceIndex(ctx.db, userId))
        if ((gate === 'MODE_INTERNAL' || gate === 'NOT_AVAILABLE') && !forced) {
          throw new ApiError(403, gate, "That prize is outside this child's reward settings. Send force: true to grant it anyway.", { gate })
        }
      }
      const note = String(ctx.body.note ?? 'Admin grant').trim().slice(0, 440) || 'Admin grant'

      const crid = ctx.body.clientRequestId ? String(ctx.body.clientRequestId).slice(0, 80) : null
      const grantId = crid ? `gr_${sha256Hex(`${auth.user.id}:${userId}:${crid}`).slice(0, 20)}` : newId('gr')
      const prior = ctx.db.query("SELECT id FROM audit_log WHERE action = 'grant.create' AND entity_id = ? AND request_id IS NOT NULL AND json_extract(after_json, '$.grantId') = ?").get(userId, grantId) as any | null
      if (prior) {
        return jsonResponse({ grantId, replay: true, balances: computeBalances(ctx.db, userId, ctx.localDay) }, ctx.requestId)
      }

      const before = computeBalances(ctx.db, userId, ctx.localDay)
      const ticketsBefore = (ctx.db.query('SELECT COUNT(*) AS c FROM draw_tickets WHERE user_id = ? AND consumed_at IS NULL').get(userId) as { c: number }).c
      let ledgerId: string | null = null
      let redemptionId: string | null = null
      let prizeResult: Record<string, unknown> | null = null

      const tx = ctx.db.transaction(() => {
        if (cp || ep || sc) {
          ledgerId = postLedger(ctx.db, {
            userId,
            kind: 'admin_adjust',
            cp,
            ep,
            sc,
            localDay: ctx.localDay,
            refType: 'admin',
            refId: grantId,
            dedupeKey: `grant:${grantId}`,
            note: `[grant] ${note}`,
            createdBy: auth.user.id,
          })
        }
        for (let i = 0; i < tickets; i++) grantDrawTicket(ctx.db, userId, 'admin', ctx.localDay, `${grantId}:${i}`)
        if (prize) {
          redemptionId = newId('sr')
          const cosmetic = prize.kind === 'cosmetic' && prize.outfit_id
          const now = isoNow()
          ctx.db
            .query(
              `INSERT INTO store_redemptions (id, prize_id, user_id, status, sc_spent, cash_cents, local_day, payout_mode,
                                              note, requested_at, decided_at, decided_by, decision_note, fulfilled_at, fulfilled_by)
               VALUES (?, ?, ?, ?, 0, ?, ?, 'weekly', ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              redemptionId,
              prize.id,
              userId,
              cosmetic ? 'fulfilled' : 'approved',
              prize.cash_value_cents ?? null,
              ctx.localDay,
              `[grant] ${note}`,
              now,
              now,
              auth.user.id,
              `Granted by ${auth.user.id}`,
              cosmetic ? now : null,
              cosmetic ? auth.user.id : null,
            )
          // A granted dollar prize is still money owed: it joins the weekly batch like any other.
          if (!cosmetic) attachToBatch(ctx.db, redemptionId, 'weekly', ctx.localDay, prize.cash_value_cents ?? null)
          if (cosmetic) {
            const slugPack = prize.slug === 'giant-wobbly-starter-pack'
            const ids = slugPack ? ['of_wobbly_avatar', 'of_jetpack', 'of_moon_boots', 'of_cheese_hat'] : [prize.outfit_id]
            for (const oid of ids) grantOutfitToUser(ctx.db, userId, oid, 'admin')
          }
          prizeResult = { prizeId: prize.id, name: prize.name, redemptionId, status: cosmetic ? 'fulfilled' : 'approved' }
        }
        if (userId !== auth.user.id) {
          const bits = [cp && `${cp} CP`, ep && `${ep} EP`, sc && `${sc} SC`, tickets && `${tickets} draw ticket${tickets === 1 ? '' : 's'}`, prize && prize.name].filter(Boolean)
          notify(ctx.db, userId, 'system', 'A grown-up sent you a gift 🎁', bits.join(' · '), { grantId }, 'normal', auth.user.id)
        }
        const after = computeBalances(ctx.db, userId, ctx.localDay)
        audit(ctx.db, {
          actorId: auth.user.id,
          actorRole: auth.user.role,
          action: 'grant.create',
          entityType: 'user',
          entityId: userId,
          before: { cp: before.cpEarned, ep: before.epEarned, sc: before.scBalance, drawTickets: ticketsBefore },
          after: {
            grantId,
            self: userId === auth.user.id,
            granted: { cp, ep, sc, drawTickets: tickets, prize: prizeResult },
            note,
            forced: forced || undefined,
            ledgerId,
            cp: after.cpEarned,
            ep: after.epEarned,
            sc: after.scBalance,
          },
          requestId: ctx.requestId,
          localDay: ctx.localDay,
          ip: ctx.ip,
          userAgent: ctx.userAgent,
        })
      })
      tx()

      const ticketsAfter = (ctx.db.query('SELECT COUNT(*) AS c FROM draw_tickets WHERE user_id = ? AND consumed_at IS NULL').get(userId) as { c: number }).c
      return jsonResponse(
        {
          grantId,
          userId,
          self: userId === auth.user.id,
          granted: { cp, ep, sc, drawTickets: tickets, prize: prizeResult },
          ledgerId,
          balances: computeBalances(ctx.db, userId, ctx.localDay),
          drawTickets: ticketsAfter,
        },
        ctx.requestId,
        201,
      )
    },
    PARENT,
  ),
]

function approvalView(r: any) {
  let summary = ''
  try {
    const p = JSON.parse(r.payload_json || '{}')
    summary = typeof p.summary === 'string' ? p.summary : ''
  } catch {
    summary = ''
  }
  return {
    id: r.id,
    initiatorId: r.initiator_id,
    initiatorName: r.initiator_name,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    summary: summary || r.action,
    requestedAt: r.requested_at,
    expiresAt: r.expires_at,
    status: r.status,
  }
}
