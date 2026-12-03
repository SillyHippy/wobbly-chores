/**
 * Single SQLite connection for the process.
 *
 * PRAGMAs are applied per connection (DESIGN INVARIANT #11). `trusted_schema`
 * is deliberately NOT disabled: `json_valid()` is not SQLITE_INNOCUOUS on older
 * SQLite builds and the schema's JSON CHECK constraints would fail to load.
 */
import { Database } from 'bun:sqlite'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { ensureLoginTables, migrateLoginModel } from './household'
import { seedDatabase } from './seed'
import { ensureMarketplaceFull } from './marketplace'
import { ensureDualReward, ensurePenaltyDayScope } from './rewardMode'
import { ensureCodeFreedom } from './codeFreedom'
import { ensureCodeIcons } from './codeIcons'
import { ensureHousesUsable } from './houses'
import { ensurePetSourceStore } from './petStore'
import { ensureContentTopup } from './contentTopup'
import { ensureWorldRooms } from './rooms'
import { ensureFeatureFlags } from './flags'
import { runMonthlyResetIfNeeded } from './tz'

const SRC_DIR = import.meta.dir
export const PROJECT_ROOT = resolve(SRC_DIR, '..', '..')

export function resolveDbPath(): string {
  return process.env.DB_PATH || join(PROJECT_ROOT, 'data', 'chores.db')
}

let db: Database | null = null

export function getDb(): Database {
  if (db) return db

  const path = resolveDbPath()
  mkdirSync(dirname(path), { recursive: true })

  const fresh = !existsSync(path)
  const conn = new Database(path, { create: true })

  conn.exec('PRAGMA journal_mode = WAL;')
  conn.exec('PRAGMA foreign_keys = ON;')
  conn.exec('PRAGMA busy_timeout = 5000;')
  conn.exec('PRAGMA synchronous = NORMAL;')
  conn.exec('PRAGMA temp_store = MEMORY;')
  conn.exec('PRAGMA cell_size_check = ON;')

  loadSchemaIfNeeded(conn)
  ensureRuntimeTables(conn)
  ensureLoginTables(conn)
  seedIfEmpty(conn)
  ensureMarketplaceFull(conn)
  // 003: per-child reward mode, prize audience, cash caps (additive; default both = old behaviour).
  ensureDualReward(conn)
  ensurePenaltyDayScope(conn)
  ensureReminderTables(conn)
  // 006: secret codes of ANY length (1-24), no 5-try cap (Joe item 7). Rebuilds once.
  ensureCodeFreedom(conn)
  ensureCodeIcons(conn)
  // 007: houses are wearable rooms — layer_slot house -> room (idempotent table rebuild).
  ensureHousesUsable(conn)
  // 008: pets.source accepts 'store' (direct pet purchase); idempotent table rebuild.
  ensurePetSourceStore(conn)
  // 009: audit 2026-11-14 content top-up (wave-2 species, yard chores, secret codes) for EXISTING installs.
  ensureContentTopup(conn)
  // 010: immersive world — kid_rooms, furniture catalog, placements, ownership (room-box, spec §6 Phase 1).
  ensureWorldRooms(conn)
  ensureFeatureFlags(conn)
  // Non-destructive, once: existing installs move to the invite login model (see household.ts).
  migrateLoginModel(conn)
  applyConfigFixes(conn)
  runMonthlyResetIfNeeded(conn)

  db = conn
  if (fresh) {
    console.log(`[db] created ${path}`)
  }
  return db
}

function loadSchemaIfNeeded(conn: Database): void {
  const hasUsers = conn
    .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get() as { name: string } | null
  if (hasUsers) return

  const schemaPath = join(PROJECT_ROOT, 'design', 'SCHEMA.sql')
  if (!existsSync(schemaPath)) {
    throw new Error(`SCHEMA.sql not found at ${schemaPath}`)
  }
  const sql = readFileSync(schemaPath, 'utf8')
  conn.exec(sql)
  console.log('[db] applied design/SCHEMA.sql')
}

/**
 * App-owned tables that live outside SCHEMA.sql (same pattern the spec uses for
 * the parent-visible chat log). Idempotent, created on every boot.
 */
function ensureRuntimeTables(conn: Database): void {
  conn.exec(`
    CREATE TABLE IF NOT EXISTS pet_chat_logs (
      id          TEXT PRIMARY KEY,
      user_id     TEXT NOT NULL,
      pet_id      TEXT,
      role        TEXT NOT NULL CHECK (role IN ('child','pet','system')),
      text        TEXT NOT NULL,
      flagged     INTEGER NOT NULL DEFAULT 0 CHECK (flagged IN (0,1)),
      canned      INTEGER NOT NULL DEFAULT 0 CHECK (canned IN (0,1)),
      local_day   TEXT NOT NULL,
      created_at  TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ix_chat_logs_user ON pet_chat_logs(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS step_up_tokens (
      token_hash  TEXT PRIMARY KEY,
      user_id     TEXT NOT NULL,
      session_id  TEXT,
      action      TEXT NOT NULL,
      entity_id   TEXT,
      expires_at  TEXT NOT NULL,
      used_at     TEXT,
      created_at  TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ix_step_up_expiry ON step_up_tokens(expires_at);

  `)
}

/**
 * Reminders: FKs, soft delete, updated_by, plus the per-day done table. Rebuilds the old FK-less table once
 * (copying only rows whose people still exist), then is a no-op.
 */
export function ensureReminderTables(conn: Database): void {
  const DDL = (name: string) => `
    CREATE TABLE ${name} (
      id          TEXT PRIMARY KEY,
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_by  TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      title       TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
      time_of_day TEXT NOT NULL CHECK (time_of_day GLOB '[0-2][0-9]:[0-5][0-9]' AND time_of_day < '24:00'),
      chore_id    TEXT REFERENCES chores(id) ON DELETE SET NULL,
      created_at  TEXT NOT NULL,
      updated_at  TEXT NOT NULL,
      updated_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
      deleted_at  TEXT,
      deleted_by  TEXT REFERENCES users(id) ON DELETE SET NULL
    ) STRICT;`
  const hasUsers = conn.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'").get()
  if (!hasUsers) return
  const cols = conn.query("PRAGMA table_info('reminders')").all() as Array<{ name: string }>
  if (cols.length === 0) {
    conn.exec(DDL('reminders'))
  } else if (!cols.some((c) => c.name === 'deleted_at')) {
    conn.exec('BEGIN')
    try {
      conn.exec(DDL('reminders_new'))
      conn.exec(`INSERT INTO reminders_new (id, user_id, created_by, title, time_of_day, chore_id, created_at, updated_at, updated_by)
        SELECT r.id, r.user_id, r.created_by, r.title, r.time_of_day,
               CASE WHEN r.chore_id IN (SELECT id FROM chores) THEN r.chore_id ELSE NULL END,
               r.created_at, r.updated_at, r.created_by
        FROM reminders r
        WHERE r.user_id IN (SELECT id FROM users) AND r.created_by IN (SELECT id FROM users) AND r.time_of_day < '24:00'`)
      conn.exec('DROP TABLE reminders')
      conn.exec('ALTER TABLE reminders_new RENAME TO reminders')
      conn.exec('COMMIT')
    } catch (e) {
      conn.exec('ROLLBACK')
      throw e
    }
  }
  conn.exec(`
    CREATE INDEX IF NOT EXISTS ix_reminders_user ON reminders(user_id, time_of_day) WHERE deleted_at IS NULL;
    CREATE TABLE IF NOT EXISTS reminder_done (
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reminder_id TEXT NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
      local_day   TEXT NOT NULL CHECK (local_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
      done_at     TEXT NOT NULL,
      PRIMARY KEY (user_id, reminder_id, local_day)
    ) STRICT, WITHOUT ROWID;
  `)
}

function seedIfEmpty(conn: Database): void {
  const row = conn.query('SELECT COUNT(*) AS c FROM users').get() as { c: number }
  if (row.c > 0) return
  seedDatabase(conn)
  console.log('[db] seeded household, chores, store, and treasure codes')
}

/**
 * Idempotent corrections to seeded config values.
 *
 * These fix installs that were seeded before a rule changed. They only touch the
 * exact legacy value, so an admin who deliberately set a different number keeps it.
 */
function applyConfigFixes(conn: Database): void {
  // Never rewrite an existing install's config implicitly on boot: the operator opts in.
  if (process.env.APPLY_CONFIG_FIXES !== '1') return
  const get = conn.query('SELECT value FROM config WHERE key = ?')
  const set = conn.query('UPDATE config SET value = ?, updated_at = ? WHERE key = ?')
  const now = new Date().toISOString()

  // Joseph's 2026-11-11 ruling: skeleton mode after 3 days (72h), not 96h.
  const skeleton = get.get('pet.skeleton_after_hours') as { value: string } | null
  if (skeleton && skeleton.value === '96') {
    set.run('72', now, 'pet.skeleton_after_hours')
    console.log('[db] config fix: pet.skeleton_after_hours 96 -> 72')
  }
}

/** Test helper: drop the cached connection (the file is left on disk). */
export function closeDb(): void {
  if (db) {
    try {
      db.close()
    } catch {
      /* already closed */
    }
    db = null
  }
}
