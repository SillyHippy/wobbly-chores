/**
 * CODE FREEDOM (Joe's 13-point list, items 1 + 7, 2026-11-13).
 *
 * Joe writes the slips; the app does not get to argue about them. `500` and `X` are valid codes.
 * This relaxes the two rules that were blocking real slips:
 *
 *   1. the `length(code) BETWEEN 6 AND 24` CHECK on `secret_codes.code`
 *   2. the 6-character minimum + 5-try cap on redemption (`codes.max_failed_attempts`)
 *
 * SQLite cannot ALTER a CHECK, so the table is rebuilt once (documented 12-step procedure:
 * create new, copy, drop old, rename) with foreign keys suspended for the swap. Row counts are
 * verified before the old table is dropped; if the copy is short the transaction throws and the
 * live table is untouched.
 *
 * The keyboard-focus half of item 1 lives in the client (`SecretCodesTab` focus fix, d31f4b2/590b48b).
 */
import type { Database } from 'bun:sqlite'

export const CODE_FREEDOM_MIGRATION = '005-code-freedom'

const RELAXED_DDL = (name: string) => `
  CREATE TABLE ${name} (
    id               TEXT    PRIMARY KEY,
    code             TEXT    NOT NULL UNIQUE COLLATE NOCASE
                     CHECK (length(code) BETWEEN 1 AND 24
                            AND code GLOB '[A-Z0-9]*'),
    label            TEXT    NOT NULL CHECK (length(label) BETWEEN 1 AND 80),
    location_note    TEXT    CHECK (location_note IS NULL OR length(location_note) <= 160),
    hint             TEXT    CHECK (hint IS NULL OR length(hint) <= 200),
    room_tag         TEXT    REFERENCES room_bundles(room_tag) ON UPDATE CASCADE,
    cp_reward        INTEGER NOT NULL DEFAULT 0 CHECK (cp_reward BETWEEN 0 AND 5000),
    ep_reward        INTEGER NOT NULL DEFAULT 0 CHECK (ep_reward BETWEEN 0 AND 5000),
    sc_reward        INTEGER NOT NULL DEFAULT 0 CHECK (sc_reward BETWEEN 0 AND 5000),
    draw_tickets_reward INTEGER NOT NULL DEFAULT 0 CHECK (draw_tickets_reward BETWEEN 0 AND 5),
    redemption_mode  TEXT    NOT NULL DEFAULT 'single_use'
                     CHECK (redemption_mode IN ('single_use','per_child','multi')),
    per_user_limit   INTEGER NOT NULL DEFAULT 1 CHECK (per_user_limit BETWEEN 1 AND 5),
    max_redemptions  INTEGER CHECK (max_redemptions IS NULL OR max_redemptions BETWEEN 1 AND 100),
    active           INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
    expires_at       TEXT,
    created_by       TEXT    REFERENCES users(id),
    created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    deactivated_at   TEXT,
    CHECK (cp_reward + ep_reward + sc_reward + draw_tickets_reward > 0),
    CHECK (redemption_mode <> 'single_use' OR (per_user_limit = 1 AND max_redemptions = 1))
  ) STRICT;
`

export function ensureCodeFreedom(db: Database): { applied: boolean } {
  const table = db
    .query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'secret_codes'")
    .get() as { sql: string } | null
  if (!table) return { applied: false }
  if (!/BETWEEN\s+6\s+AND\s+24/.test(table.sql)) return { applied: false }

  const before = (db.query('SELECT COUNT(*) AS c FROM secret_codes').get() as { c: number }).c

  db.exec('PRAGMA foreign_keys = OFF')
  // `legacy_alter_table` must be ON for the rename: `trg_code_redeem_guard` (and anything else
  // referencing `secret_codes`) is re-parsed by ALTER TABLE ... RENAME on modern SQLite, and the
  // old table has just been dropped, so the rename dies with "no such table: main.secret_codes".
  // Legacy mode leaves trigger bodies untouched, which is exactly what a table swap needs.
  db.exec('PRAGMA legacy_alter_table = ON')
  try {
    db.transaction(() => {
      db.exec('DROP TABLE IF EXISTS secret_codes_relaxed')
      db.exec(RELAXED_DDL('secret_codes_relaxed'))
      db.exec('INSERT INTO secret_codes_relaxed SELECT * FROM secret_codes')
      const after = (db.query('SELECT COUNT(*) AS c FROM secret_codes_relaxed').get() as { c: number }).c
      if (after !== before) throw new Error(`secret_codes rebuild copied ${after} of ${before} rows`)
      db.exec('DROP TABLE secret_codes')
      db.exec('ALTER TABLE secret_codes_relaxed RENAME TO secret_codes')
      db.exec('CREATE INDEX IF NOT EXISTS ix_codes_active ON secret_codes(active, expires_at)')
      db.query(
        "INSERT OR IGNORE INTO schema_migrations (version, applied_at, checksum, note) VALUES (?, ?, NULL, 'codes: any length 1-24, no 5-try cap')",
      ).run(CODE_FREEDOM_MIGRATION, new Date().toISOString())
    })()
  } finally {
    db.exec('PRAGMA legacy_alter_table = OFF')
    db.exec('PRAGMA foreign_keys = ON')
  }
  return { applied: true }
}
