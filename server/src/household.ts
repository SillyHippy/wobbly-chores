/**
 * Household login model (reports/login-simplification.md, Joe-approved direction).
 *
 * - The owner claims the household with a PRIVATE bootstrap secret that is only ever
 *   written to a 0600 file beside the database (never logged, never served). Knowing
 *   the public URL is not enough to become the owner.
 * - Everyone else joins with a one-use invite minted by a parent, on their own device,
 *   choosing their own name, avatar and PIN.
 * - Migration of an existing install is NON-DESTRUCTIVE: no row in users / pets /
 *   points_ledger / inventory / claims is deleted or re-keyed. Existing people become
 *   `pending` (their seeded PIN stops working) until they claim / accept an invite bound
 *   to their existing users.id, so points and pets stay on the same account.
 */
import type { Database } from 'bun:sqlite'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { ApiError, isoNow, sha256Hex } from './http'

export type LoginState = 'active' | 'pending' | 'invite_only'

export interface HouseholdRow {
  id: number
  login_model: string
  owner_user_id: string | null
  claimed_at: string | null
  bootstrap_hash: string | null
  bootstrap_created_at: string | null
  bootstrap_used_at: string | null
  migrated_at: string
}

/** Idempotent, additive DDL only (CREATE IF NOT EXISTS / ADD COLUMN). */
export function ensureLoginTables(conn: Database): void {
  conn.exec(`
    CREATE TABLE IF NOT EXISTS household (
      id                   INTEGER PRIMARY KEY CHECK (id = 1),
      login_model          TEXT NOT NULL DEFAULT 'invite',
      owner_user_id        TEXT,
      claimed_at           TEXT,
      bootstrap_hash       TEXT,
      bootstrap_created_at TEXT,
      bootstrap_used_at    TEXT,
      migrated_at          TEXT NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS invites (
      id             TEXT PRIMARY KEY,
      code_hash      TEXT NOT NULL UNIQUE,
      role           TEXT NOT NULL CHECK (role IN ('member','coadmin')),
      user_id        TEXT,
      purpose        TEXT NOT NULL DEFAULT 'join' CHECK (purpose IN ('join','replace')),
      suggested_name TEXT,
      created_by     TEXT NOT NULL,
      created_at     TEXT NOT NULL,
      expires_at     TEXT NOT NULL,
      used_at        TEXT,
      used_by        TEXT,
      canceled_at    TEXT
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ix_invites_user ON invites(user_id);

    CREATE TABLE IF NOT EXISTS recovery_codes (
      id         TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL,
      code_hash  TEXT NOT NULL,
      created_at TEXT NOT NULL,
      used_at    TEXT
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ix_recovery_user ON recovery_codes(user_id);
  `)
  const cols = new Set((conn.query('PRAGMA table_info(users)').all() as Array<{ name: string }>).map((c) => c.name))
  if (!cols.has('login_state')) {
    // Constant default keeps every existing INSERT working; migration flips seeded rows to pending.
    conn.exec("ALTER TABLE users ADD COLUMN login_state TEXT NOT NULL DEFAULT 'active'")
  }
}

export function getHousehold(db: Database): HouseholdRow | null {
  return db.query('SELECT * FROM household WHERE id = 1').get() as HouseholdRow | null
}

/** Where the one-time bootstrap secret is written (beside the DB, never under client/dist). */
export function bootstrapFilePath(): string {
  const dbPath = process.env.DB_PATH || 'data/chores.db'
  return join(dirname(dbPath), 'HOUSEHOLD-BOOTSTRAP.txt')
}

/** 25 chars of Crockford-ish base32 in 5 groups: ~125 bits, typeable, no 0/O/1/I. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export function randomCode(groups: number, groupLen = 5): string {
  const out: string[] = []
  for (let g = 0; g < groups; g++) {
    const bytes = randomBytes(groupLen)
    out.push(Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join(''))
  }
  return out.join('-')
}

/** Normalise a typed code: upper-case, strip spaces/dashes, so `abcd e-fg` == `ABCDE-FG`. */
export function normalizeCode(raw: unknown): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 64)
}

export function hashCode(raw: unknown): string {
  return sha256Hex(`wch-code|${normalizeCode(raw)}`)
}

/**
 * Mint a fresh bootstrap secret: hash in the DB, plaintext ONCE to a 0600 file.
 * Only the file PATH is ever logged. Returns the plaintext for tests/ops callers that
 * must hand it to a human; callers must never print it.
 */
export function issueBootstrap(db: Database, opts: { writeFile?: boolean } = {}): string {
  const secret = randomCode(5)
  const now = isoNow()
  db.query(
    'UPDATE household SET bootstrap_hash = ?, bootstrap_created_at = ?, bootstrap_used_at = NULL WHERE id = 1',
  ).run(hashCode(secret), now)
  if (opts.writeFile !== false) {
    const file = bootstrapFilePath()
    try {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(
        file,
        [
          '# Wobbly Chores household owner setup code (one use).',
          '# Open the app, choose "I\'m the household owner", and type this code.',
          '# It stops working once used. This file is deleted automatically on claim.',
          secret,
          '',
        ].join('\n'),
        { mode: 0o600 },
      )
      console.log(`[household] owner setup code written to ${file} (mode 0600, one use)`)
    } catch (err) {
      console.error('[household] could not write the owner setup file:', (err as Error).message)
    }
  }
  return secret
}

export function deleteBootstrapFile(): void {
  const file = bootstrapFilePath()
  try {
    if (existsSync(file)) rmSync(file, { force: true })
  } catch {
    /* best effort: the secret is already consumed in the DB */
  }
}

/** Test fixture only: the deterministic seeded household is treated as already claimed. */
export function markFixtureHouseholdClaimed(db: Database, ownerId: string): void {
  const now = isoNow()
  db.query(
    `INSERT OR IGNORE INTO household (id, login_model, owner_user_id, claimed_at, migrated_at)
     VALUES (1, 'invite', ?, ?, ?)`,
  ).run(ownerId, now, now)
}

/**
 * One-time, idempotent migration into the invite login model.
 * A DB that already has a household row is left exactly as it is (T21).
 */
export function migrateLoginModel(db: Database, opts: { writeFile?: boolean } = {}): { migrated: boolean } {
  if (getHousehold(db)) return { migrated: false }
  const now = isoNow()
  const owner = db
    .query("SELECT id FROM users WHERE role = 'admin' AND is_active = 1 AND deleted_at IS NULL ORDER BY created_at ASC LIMIT 1")
    .get() as { id: string } | null
  const tx = db.transaction(() => {
    db.query(
      `INSERT INTO household (id, login_model, owner_user_id, claimed_at, migrated_at) VALUES (1, 'invite', ?, NULL, ?)`,
    ).run(owner?.id ?? null, now)
    // Seeded / pre-migration credentials stop working; data rows are untouched.
    db.query("UPDATE users SET login_state = 'pending', updated_at = ? WHERE deleted_at IS NULL").run(now)
    db.query(
      "UPDATE sessions SET revoked_at = ?, revoked_reason = 'admin' WHERE revoked_at IS NULL",
    ).run(now)
  })
  tx()
  issueBootstrap(db, opts)
  console.log('[household] migrated to the invite login model (points, pets and ids preserved)')
  return { migrated: true }
}

/* ----------------------------------------------------------- rate limiting */

const buckets = new Map<string, { start: number; count: number }>()

/**
 * Fixed-window limiter shared by claim, invite check/accept, recovery and login.
 * Per-IP buckets plus a global bucket, so spoofed forwarding headers cannot
 * multiply an attacker's budget on the owner-claim path.
 */
export function rateLimit(key: string, limit: number, windowMs: number): void {
  const now = Date.now()
  const b = buckets.get(key)
  if (!b || now - b.start >= windowMs) {
    buckets.set(key, { start: now, count: 1 })
    return
  }
  b.count += 1
  if (b.count > limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((b.start + windowMs - now) / 1000))
    throw new ApiError(429, 'RATE_LIMITED', 'Too many tries. Take a break and try again in a bit.', { retryAfterSeconds })
  }
}

export function resetRateLimits(): void {
  buckets.clear()
}

export function clientIp(req: Request): string | null {
  return (
    req.headers.get('cf-connecting-ip')?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    null
  )
}
