/**
 * DUAL REWARD (blue-team §2, red-team B1/H6): one currency, two shelves, one setting.
 *
 *   users.reward_mode  internal | both | external   (default both = the behaviour before this migration)
 *
 * The mode gates VISIBILITY only. Price, earn rate, tier thresholds and draw odds are mode-blind,
 * so flipping a mode can never re-price work already done.
 *
 * One classifier (`isExternalPrize`) and one gate (`prizeGate`) are used by every route that
 * touches prizes: GET /store, GET /store/prizes, POST /store/redeem and POST /admin/grants.
 * Gate precedence is audience -> mode -> tier, and the error code names the first gate that failed.
 */
import type { Database } from 'bun:sqlite'

export type RewardMode = 'internal' | 'both' | 'external'
export const REWARD_MODES: readonly RewardMode[] = ['internal', 'both', 'external'] as const
export const DUAL_REWARD_MIGRATION = '003-dual-reward'
export const PENALTY_DAY_SCOPE_MIGRATION = '004-penalty-day-scope'

/**
 * Red-team H2: the original trigger blocked re-claiming a chore while ANY unsettled penalty existed,
 * on any day, forever. Replace it with the day-scoped, outstanding-only version (idempotent).
 */
export function ensurePenaltyDayScope(db: Database): { applied: boolean } {
  const trg = db.query("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = 'trg_claim_blocked_by_penalty'").get() as { sql: string } | null
  const hasMigrations = db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'").get()
  if (!hasMigrations) return { applied: false }
  if (trg && /local_day\s*=\s*NEW\.local_day/.test(trg.sql)) {
    db.query("INSERT OR IGNORE INTO schema_migrations (version, applied_at, checksum, note) VALUES (?, ?, NULL, 'penalty block scoped to the day')").run(PENALTY_DAY_SCOPE_MIGRATION, new Date().toISOString())
    return { applied: false }
  }
  db.transaction(() => {
    db.exec('DROP TRIGGER IF EXISTS trg_claim_blocked_by_penalty')
    db.exec(`CREATE TRIGGER trg_claim_blocked_by_penalty
BEFORE INSERT ON claims
BEGIN
  SELECT RAISE(ABORT, 'unsettled_recheck_penalty')
  WHERE EXISTS (
    SELECT 1 FROM recheck_penalties p
    WHERE p.user_id   = NEW.user_id
      AND p.chore_id  = NEW.chore_id
      AND p.local_day = NEW.local_day
      AND p.settled_at IS NULL
      AND p.accrued_cp > p.realized_cp
  );
END;`)
    db.query("INSERT OR IGNORE INTO schema_migrations (version, applied_at, checksum, note) VALUES (?, ?, NULL, 'penalty block scoped to the day')").run(PENALTY_DAY_SCOPE_MIGRATION, new Date().toISOString())
  })()
  return { applied: true }
}

const TIER_ORDER = ['bronze', 'silver', 'gold', 'platinum', 'diamond']

function hasColumn(db: Database, table: string, col: string): boolean {
  return (db.query(`PRAGMA table_info('${table}')`).all() as Array<{ name: string }>).some((c) => c.name === col)
}

/**
 * Migration 003 (additive, idempotent, safe on the live DB). Every default reproduces the
 * pre-migration behaviour, except the two seed price corrections (100 SC = $1 integrity), which
 * only touch the exact legacy value so a price a parent set on purpose is kept.
 */
export function ensureDualReward(db: Database): { applied: boolean } {
  const has = db
    .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('users','store_prizes','schema_migrations','chores','config')")
    .all() as Array<{ name: string }>
  if (has.length < 5) return { applied: false }
  const marker = db.query('SELECT version FROM schema_migrations WHERE version = ?').get(DUAL_REWARD_MIGRATION)
  const ts = new Date().toISOString()
  const tx = db.transaction(() => {
    if (!hasColumn(db, 'users', 'reward_mode')) {
      db.exec("ALTER TABLE users ADD COLUMN reward_mode TEXT NOT NULL DEFAULT 'both' CHECK (reward_mode IN ('internal','both','external'))")
    }
    if (!hasColumn(db, 'users', 'cash_monthly_cap_cents')) {
      // Per-child money cap override (NULL = use config cash.monthly_cap_cents_per_child).
      db.exec('ALTER TABLE users ADD COLUMN cash_monthly_cap_cents INTEGER CHECK (cash_monthly_cap_cents IS NULL OR cash_monthly_cap_cents >= 0)')
    }
    if (!hasColumn(db, 'store_prizes', 'audience')) {
      // auto = classify from section / cash value; internal / external = parent override.
      // A prize that carries a dollar value (or is cash) is ALWAYS external, whatever this says.
      db.exec("ALTER TABLE store_prizes ADD COLUMN audience TEXT NOT NULL DEFAULT 'auto' CHECK (audience IN ('auto','internal','external'))")
    }
    if (!hasColumn(db, 'store_prizes', 'limit_period')) {
      db.exec("ALTER TABLE store_prizes ADD COLUMN limit_period TEXT NOT NULL DEFAULT 'lifetime' CHECK (limit_period IN ('lifetime','month'))")
    }
    if (!hasColumn(db, 'chores', 'shared')) {
      // shared = 1: a genuinely shared chore (yard) may pay more than one child for the same day.
      db.exec('ALTER TABLE chores ADD COLUMN shared INTEGER NOT NULL DEFAULT 0 CHECK (shared IN (0,1))')
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS prize_audience (
        prize_id   TEXT NOT NULL REFERENCES store_prizes(id) ON DELETE CASCADE,
        user_id    TEXT NOT NULL REFERENCES users(id)        ON DELETE CASCADE,
        state      TEXT NOT NULL CHECK (state IN ('hidden','only')),
        reason     TEXT CHECK (reason IS NULL OR length(reason) <= 200),
        created_by TEXT REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        PRIMARY KEY (prize_id, user_id)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS idx_prize_audience_user ON prize_audience(user_id, state);
    `)
    const cfg = db.query(
      'INSERT OR IGNORE INTO config (key, value, value_type, is_secret, description, updated_at) VALUES (?, ?, ?, 0, ?, ?)',
    )
    cfg.run('reward.default_mode_for_new_member', 'both', 'string', 'Reward mode a newly invited child starts with (internal|both|external).', ts)
    cfg.run('cash.monthly_cap_cents_per_child', '1500', 'int', 'Most real money (cents) one child can have promised per month. 0 = no cash.', ts)
    cfg.run('cash.monthly_budget_cents', '5000', 'int', 'Household real-money budget (cents) per month across all children.', ts)

    if (!marker) {
      // Seed arbitrage fix (red/blue team): 100 SC = $1. Only the exact legacy seeded value moves.
      db.query("UPDATE store_prizes SET price_sc = 1000, updated_at = ? WHERE id = 'pr_ice_cream' AND price_sc = 250 AND cash_value_cents = 1000").run(ts)
      db.query("UPDATE store_prizes SET price_sc = 1500, updated_at = ? WHERE id = 'pr_bookstore_15' AND price_sc = 400 AND cash_value_cents = 1500").run(ts)
      // Cash SKUs with no limit get a per-child MONTHLY limit (a lifetime limit someone set is kept).
      const lim = db.query("UPDATE store_prizes SET per_user_limit = ?, limit_period = 'month', updated_at = ? WHERE id = ? AND kind = 'cash' AND per_user_limit IS NULL")
      lim.run(10, ts, 'pr_cash_1')
      lim.run(3, ts, 'pr_cash_5')
      lim.run(2, ts, 'pr_cash_10')
      db.query(
        "INSERT OR IGNORE INTO schema_migrations (version, applied_at, checksum, note) VALUES (?, ?, NULL, 'per-child reward mode, prize audience, cash caps, shared chores')",
      ).run(DUAL_REWARD_MIGRATION, ts)
    }
  })
  tx()
  return { applied: !marker }
}

export function normaliseMode(v: unknown): RewardMode {
  return v === 'internal' || v === 'external' ? v : 'both'
}

export function rewardModeFor(db: Database, userId: string): RewardMode {
  const row = db.query('SELECT reward_mode FROM users WHERE id = ?').get(userId) as { reward_mode?: string } | null
  return normaliseMode(row?.reward_mode)
}

/** External = anything that leaves the app: real-life, cash, or carries a dollar value. */
export function isExternalPrize(p: { section: string; kind?: string; cash_value_cents: number | null; audience?: string | null }): boolean {
  if (p.kind === 'cash' || p.section === 'cash' || p.cash_value_cents != null) return true
  if (p.audience === 'external') return true
  if (p.audience === 'internal') return false
  return p.section !== 'digital'
}

export function modeAllowsExternal(mode: RewardMode): boolean {
  return mode !== 'internal'
}

export function tierAllowsKey(userTierKey: string, requiredKey: string | null): boolean {
  if (!requiredKey) return true
  return TIER_ORDER.indexOf(userTierKey) >= TIER_ORDER.indexOf(requiredKey)
}

export type GateCode = 'OK' | 'NOT_AVAILABLE' | 'MODE_INTERNAL' | 'TIER_REQUIRED'

export interface GateSubject {
  userId: string
  mode: RewardMode
  tierKey: string
  /** Tier/grandfather real-store access BEFORE the mode is applied. */
  tierAllowsRealStore: boolean
}

/** Audience overrides for one child, loaded once per request. */
export function audienceIndex(db: Database, userId: string): { hiddenForMe: Set<string>; onlyMe: Set<string>; privatePrizes: Set<string> } {
  const rows = db.query('SELECT prize_id, user_id, state FROM prize_audience').all() as Array<{ prize_id: string; user_id: string; state: string }>
  const hiddenForMe = new Set<string>()
  const onlyMe = new Set<string>()
  const privatePrizes = new Set<string>()
  for (const r of rows) {
    if (r.state === 'only') {
      privatePrizes.add(r.prize_id)
      if (r.user_id === userId) onlyMe.add(r.prize_id)
    } else if (r.state === 'hidden' && r.user_id === userId) hiddenForMe.add(r.prize_id)
  }
  return { hiddenForMe, onlyMe, privatePrizes }
}

export function audienceAllows(idx: ReturnType<typeof audienceIndex>, prizeId: string): boolean {
  if (idx.hiddenForMe.has(prizeId)) return false
  if (idx.privatePrizes.has(prizeId) && !idx.onlyMe.has(prizeId)) return false
  return true
}

/**
 * The single gate. Deliberately an AND: audience AND mode AND tier. A Diamond-tier internal-only
 * child gets MODE_INTERNAL on every external prize: the parent's intent outranks the child's level.
 */
export function prizeGate(prize: any, who: GateSubject, idx: ReturnType<typeof audienceIndex>): GateCode {
  if (!audienceAllows(idx, prize.id)) return 'NOT_AVAILABLE'
  const external = isExternalPrize(prize)
  if (external && !modeAllowsExternal(who.mode)) return 'MODE_INTERNAL'
  if (external && !who.tierAllowsRealStore) return 'TIER_REQUIRED'
  if (!tierAllowsKey(who.tierKey, prize.min_tier)) return 'TIER_REQUIRED'
  return 'OK'
}

/** Visible on the child's shelf? Tier-locked prizes still render (locked) in both/external mode; audience and mode never do. */
export function shelfVisible(code: GateCode): boolean {
  return code === 'OK' || code === 'TIER_REQUIRED'
}

/** Kid-facing tier perk copy, one table so the tier strip and the store header cannot disagree (blue-team §2.7b). */
export const REWARD_PERK_COPY: Record<'internal' | 'external', Record<string, string>> = {
  external: {
    silver: 'Real-life rewards + daily cashout',
    gold: '+5% off, daily cashout',
    platinum: '+10% off, exclusive cosmetics',
    diamond: '+15% off, mythic draw boost',
  },
  internal: {
    silver: 'Exclusive outfits + daily bonus draw',
    gold: '+5% off the Shop, exclusive pet house',
    platinum: '+10% off, Platinum-only aura',
    diamond: '+15% off, Diamond nameplate + mythic aura',
  },
}

export function perkLine(mode: RewardMode, tierKey: string | null | undefined): string | null {
  if (!tierKey) return null
  const table = mode === 'internal' ? REWARD_PERK_COPY.internal : REWARD_PERK_COPY.external
  return table[tierKey] ?? null
}
