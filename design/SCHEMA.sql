-- =====================================================================================
--  WOBBLY CHORES — SQLite Schema (v1)
--  Kids Chore Chart + Gamified Pet App
--  Target: SQLite >= 3.37 (STRICT tables), tested on 3.40.1
--  Backend: Bun + SQLite (self-hosted, single writer)
-- =====================================================================================
--
--  DESIGN INVARIANTS  (read before changing anything)
--  -----------------------------------------------------------------------------------
--  1. STRICT typing everywhere. No BOOLEAN / DATE / DATETIME types — use INTEGER 0|1,
--     TEXT ISO-8601 (`2026-11-11T14:42:20.686Z`) and TEXT calendar dates (`YYYY-MM-DD`).
--  2. ALL money-like value is INTEGER. Never REAL. (SC, EP, CP, cents.)
--  3. `points_ledger` and `audit_log` are APPEND-ONLY. Enforced by triggers, not convention.
--     Corrections are new compensating rows (`kind='admin_adjust'` / `kind='refund'`),
--     never UPDATEs. `points_ledger.reversal_of` links a correction to its source row.
--  4. Balances are NEVER stored on `users`. They are SUMs over `points_ledger`
--     (see views `v_user_balances`, `v_user_month_points`, `v_user_month_tier`).
--  5. DAY AND MONTH BOUNDARIES ARE NEVER UTC. Every row that participates in a
--     daily/monthly rule stores `local_day` (`YYYY-MM-DD`) computed server-side from
--     `config.family_timezone`. Clients never supply it. `month_key` is a generated
--     column derived from `local_day`, so it can never disagree with it.
--  6. One ledger stream, three explicit deltas:
--        cp_delta — chore points  (tier progress; never spent)
--        ep_delta — Evolution Points (monotonic progression; consumed by pet growth)
--        sc_delta — Store Coins   (the only spendable currency)
--     EP/SC are split at write time from config rates, so changing the rate never
--     rewrites history.
--  7. Pending claims HOLD points; they do not credit them. `cp_available` subtracts
--     `claims.points_total WHERE status='pending'`. Nothing is credited until approval.
--  8. Every derived posting carries a `points_ledger.dedupe_key` UNIQUE. That is the
--     idempotency backstop for offline replay and HTTP retries — a duplicated approval
--     cannot double-pay.
--  9. `recheck_penalties` is keyed to (user_id, chore_id, local_day) — NOT to a claim id.
--     Cancelling and re-claiming the same chore the same day cannot reset the penalty.
-- 10. Exactly one ACTIVE pet per user (partial unique index). Multiple pets are allowed
--     once `multi_pet_unlocked` is set on the user (Adult stage reached).
-- 11. Foreign keys are ON. PRAGMAs are set per-connection by the server, see §0.
-- 12. Soft deletes only (`deleted_at` / `archived_at`) for anything referenced by the
--     ledger or audit log. Hard DELETE is forbidden on ledger-referenced rows.
--
--  JSON COLUMNS: stored as TEXT with `CHECK (json_valid(col))`. Only used for
--  display-shaped, non-queried data (steps, instructions, checklist snapshots,
--  before/after audit payloads, AI config). Anything filtered or joined is a column.
-- =====================================================================================


-- =====================================================================================
-- §0. CONNECTION PRAGMAS  (apply per connection in server/db.ts — NOT stored in file)
-- =====================================================================================
-- PRAGMA journal_mode = WAL;          -- concurrent readers during writes
-- PRAGMA foreign_keys = ON;           -- per connection, default OFF
-- PRAGMA busy_timeout = 5000;
-- PRAGMA synchronous = NORMAL;        -- WAL-safe; FULL only for the nightly backup job
-- PRAGMA temp_store = MEMORY;
-- PRAGMA cell_size_check = ON;
--
-- NOTE ON trusted_schema: do NOT set `PRAGMA trusted_schema = OFF` on SQLite < 3.42.
-- json_valid() is not flagged SQLITE_INNOCUOUS there, so every JSON CHECK constraint
-- fails to parse and the schema will not load (verified on 3.40.1). Revisit only after
-- an upgrade, and re-run the load test before enabling it.


-- =====================================================================================
-- §1. MIGRATIONS LEDGER
-- =====================================================================================
CREATE TABLE schema_migrations (
  version      TEXT    PRIMARY KEY,
  applied_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  checksum     TEXT,
  note         TEXT
) STRICT;


-- =====================================================================================
-- §2. CONFIG — single source of truth for tunables. Admin-editable, audited.
--     Secrets (`ai_api_key`) are stored encrypted-at-rest by the app layer; the DB
--     only ever sees ciphertext, flagged by is_secret.
-- =====================================================================================
CREATE TABLE config (
  key           TEXT    PRIMARY KEY,
  value         TEXT    NOT NULL,
  value_type    TEXT    NOT NULL DEFAULT 'string'
                        CHECK (value_type IN ('string','int','bool','json','secret')),
  is_secret     INTEGER NOT NULL DEFAULT 0 CHECK (is_secret IN (0,1)),
  description   TEXT,
  updated_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by    TEXT    REFERENCES users(id) ON DELETE SET NULL
) STRICT;

-- Seed values live at the bottom of this file (§34).


-- =====================================================================================
-- §3. TIERS — the monthly ladder. Data, not code, so Joseph can retune without a deploy.
-- =====================================================================================
CREATE TABLE tiers (
  key                TEXT    PRIMARY KEY
                     CHECK (key IN ('bronze','silver','gold','platinum','diamond')),
  label              TEXT    NOT NULL,
  min_cp_month       INTEGER NOT NULL UNIQUE CHECK (min_cp_month >= 0),
  sort_order         INTEGER NOT NULL UNIQUE,
  allows_real_store  INTEGER NOT NULL DEFAULT 0 CHECK (allows_real_store IN (0,1)),
  allows_daily_cashout INTEGER NOT NULL DEFAULT 0 CHECK (allows_daily_cashout IN (0,1)),
  store_discount_pct INTEGER NOT NULL DEFAULT 0
                     CHECK (store_discount_pct BETWEEN 0 AND 90),
  color_hex          TEXT    NOT NULL DEFAULT '#B08D57',
  perks_json         TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(perks_json))
) STRICT;


-- =====================================================================================
-- §4. USERS
-- =====================================================================================
CREATE TABLE users (
  id                  TEXT    PRIMARY KEY,
  username            TEXT    NOT NULL UNIQUE COLLATE NOCASE
                      CHECK (length(username) BETWEEN 2 AND 32),
  display_name        TEXT    NOT NULL CHECK (length(display_name) BETWEEN 1 AND 48),
  role                TEXT    NOT NULL DEFAULT 'member'
                      CHECK (role IN ('admin','coadmin','member')),
  -- PIN auth. Argon2id/bcrypt string from the server; never a raw PIN.
  pin_hash            TEXT    NOT NULL,
  pin_algo            TEXT    NOT NULL DEFAULT 'argon2id'
                      CHECK (pin_algo IN ('argon2id','bcrypt','scrypt')),
  pin_updated_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  pin_failed_count    INTEGER NOT NULL DEFAULT 0 CHECK (pin_failed_count >= 0),
  pin_locked_until    TEXT,                       -- brute-force lockout
  must_change_pin     INTEGER NOT NULL DEFAULT 0 CHECK (must_change_pin IN (0,1)),
  -- Presentation (kid picks their icon). Age is for UI copy only; NEVER sent to the
  -- AI provider (PII minimization, SPEC §7 / red #13).
  avatar_key          TEXT,
  accent_color        TEXT    NOT NULL DEFAULT '#6C5CE7',
  birth_year          INTEGER CHECK (birth_year IS NULL OR birth_year BETWEEN 1990 AND 2025),
  -- Preferences
  chat_opt_in         INTEGER NOT NULL DEFAULT 0 CHECK (chat_opt_in IN (0,1)),
  quiet_hours_start   TEXT    CHECK (quiet_hours_start IS NULL OR quiet_hours_start GLOB '[0-2][0-9]:[0-5][0-9]'),
  quiet_hours_end     TEXT    CHECK (quiet_hours_end   IS NULL OR quiet_hours_end   GLOB '[0-2][0-9]:[0-5][0-9]'),
  push_enabled        INTEGER NOT NULL DEFAULT 1 CHECK (push_enabled IN (0,1)),
  -- Lifecycle
  is_active           INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  multi_pet_unlocked  INTEGER NOT NULL DEFAULT 0 CHECK (multi_pet_unlocked IN (0,1)),
  -- Materialized tier carry-over, written by the monthly reset job (SPEC §5 soft reset)
  tier_carry_key      TEXT    REFERENCES tiers(key),
  tier_carry_until    TEXT,                       -- last local_day the carry applies
  grandfathered_store_until TEXT,                 -- real-store access survives one month
  last_login_at       TEXT,
  created_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at          TEXT,
  CHECK (role <> 'admin' OR is_active = 1)
) STRICT;


-- =====================================================================================
-- §5. SESSIONS — signed tokens, one session per user per device, auto-lock support.
--     The token itself is never stored; only its SHA-256.
-- =====================================================================================
CREATE TABLE sessions (
  id                 TEXT    PRIMARY KEY,
  user_id            TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash         TEXT    NOT NULL UNIQUE,
  device_id          TEXT,
  device_label       TEXT,
  user_agent         TEXT,
  ip                 TEXT,
  issued_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at         TEXT    NOT NULL,            -- absolute (default 30d)
  idle_lock_at       TEXT,                        -- set on background; PIN unlocks
  admin_step_up_until TEXT,                       -- short window after PIN+hold-to-confirm
  revoked_at         TEXT,
  revoked_reason     TEXT    CHECK (revoked_reason IS NULL OR revoked_reason IN
                        ('logout','expired','admin','pin_reset','replaced','lockout'))
) STRICT;


-- =====================================================================================
-- §6. ADMIN_APPROVALS — step-up auth for admin mutations (SPEC red #1).
--     A co-admin (or admin) mutation lands here as `pending`; the primary admin's phone
--     gets a push with approve/deny. Nothing mutates until `approved`.
--     Self-initiated actions by the primary admin record self_approved=1 with a fresh
--     PIN + hold-to-confirm gate (there is nobody above them to approve).
-- =====================================================================================
CREATE TABLE admin_approvals (
  id              TEXT    PRIMARY KEY,
  session_id      TEXT    REFERENCES sessions(id) ON DELETE SET NULL,
  initiator_id    TEXT    NOT NULL REFERENCES users(id),
  action          TEXT    NOT NULL CHECK (length(action) BETWEEN 3 AND 64),
  entity_type     TEXT,
  entity_id       TEXT,
  payload_json    TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(payload_json)),
  status          TEXT    NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','approved','denied','expired','superseded')),
  self_approved   INTEGER NOT NULL DEFAULT 0 CHECK (self_approved IN (0,1)),
  requested_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at      TEXT    NOT NULL,               -- default now + 15 min
  decided_at      TEXT,
  decided_by      TEXT    REFERENCES users(id),
  decision_note   TEXT,
  push_sent_at    TEXT,
  CHECK (status <> 'approved' OR decided_by IS NOT NULL)
) STRICT;


-- =====================================================================================
-- §7. SPECIES — the creature roster. Original designs only (no branded characters).
--     Stage thresholds are per-species so mythics can be tuned slower than starters.
-- =====================================================================================
CREATE TABLE species (
  id              TEXT    PRIMARY KEY,
  slug            TEXT    NOT NULL UNIQUE,
  display_name    TEXT    NOT NULL,
  family          TEXT    NOT NULL CHECK (family IN
                    ('squishy','brainrot','funny_ugly','dino','draw_pool','mythic')),
  rarity          TEXT    NOT NULL DEFAULT 'white'
                  CHECK (rarity IN ('white','blue','gold','purple')),
  is_starter      INTEGER NOT NULL DEFAULT 0 CHECK (is_starter IN (0,1)),
  is_drawable     INTEGER NOT NULL DEFAULT 1 CHECK (is_drawable IN (0,1)),
  variant_of      TEXT    REFERENCES species(id),  -- e.g. Shadow/Frost/Gold Dragon
  svg_body_key    TEXT    NOT NULL,
  palette_key     TEXT    NOT NULL,
  power_key       TEXT,                            -- DESIGN-ANNEX §A; null = no power
  power_description TEXT,
  -- Cumulative EP thresholds for each evolution stage
  stage_teen_ep   INTEGER NOT NULL DEFAULT 100 CHECK (stage_teen_ep  > 0),
  stage_adult_ep  INTEGER NOT NULL DEFAULT 300 CHECK (stage_adult_ep > stage_teen_ep),
  stage_elite_ep  INTEGER NOT NULL DEFAULT 800 CHECK (stage_elite_ep > stage_adult_ep),
  is_active       INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  sort_order      INTEGER NOT NULL DEFAULT 0
) STRICT;


-- =====================================================================================
-- §8. PETS — one ACTIVE pet per user (partial unique index in §32).
--     `growth_ep` is lifetime EP invested in THIS pet (the progression counter).
--     `stage` is stored truth advanced by the evolve transaction; `v_pet_state`
--     re-derives it as a consistency check.
-- =====================================================================================
CREATE TABLE pets (
  id                TEXT    PRIMARY KEY,
  owner_id          TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  species_id        TEXT    NOT NULL REFERENCES species(id),
  name              TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 24),
  stage             TEXT    NOT NULL DEFAULT 'baby'
                    CHECK (stage IN ('baby','teen','adult','elite')),
  growth_ep         INTEGER NOT NULL DEFAULT 0 CHECK (growth_ep >= 0),
  -- Life-sim state (SPEC §6)
  hunger            INTEGER NOT NULL DEFAULT 80 CHECK (hunger BETWEEN 0 AND 100),
  mood              TEXT    NOT NULL DEFAULT 'idle'
                    CHECK (mood IN ('idle','happy','hungry','sleeping','celebrating','skeleton')),
  is_skeleton       INTEGER NOT NULL DEFAULT 0 CHECK (is_skeleton IN (0,1)),
  skeleton_since    TEXT,
  -- Activity clock drives skeleton mode: max(last_care_at, last_chore_at).
  -- Skeleton = chore AND pet inactivity >= config.skeleton_after_hours (default 72h / 3 days).
  last_care_at      TEXT,
  last_chore_at     TEXT,
  last_fed_at       TEXT,
  -- Acquisition
  source            TEXT    NOT NULL DEFAULT 'starter'
                    CHECK (source IN ('starter','draw','duplicate','code','admin','bundle','store')),
  card_draw_id      TEXT,                          -- soft ref to card_draws
  -- Housing / decor (Store Coins only)
  house_outfit_id   TEXT    REFERENCES outfits(id) ON DELETE SET NULL,
  is_active         INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  hatched_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  adult_at          TEXT,
  retired_at        TEXT,
  created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;


-- =====================================================================================
-- §9. PET_EVOLUTIONS — append-only-ish history of stage transitions (audit trail).
-- =====================================================================================
CREATE TABLE pet_evolutions (
  id            TEXT    PRIMARY KEY,
  pet_id        TEXT    NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  from_stage    TEXT    NOT NULL CHECK (from_stage IN ('baby','teen','adult','elite')),
  to_stage      TEXT    NOT NULL CHECK (to_stage   IN ('baby','teen','adult','elite')),
  growth_ep_at  INTEGER NOT NULL CHECK (growth_ep_at >= 0),
  triggered_by  TEXT    NOT NULL DEFAULT 'ep_threshold'
                CHECK (triggered_by IN ('ep_threshold','admin','item','code','revive')),
  ledger_id     TEXT,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (from_stage <> to_stage)
) STRICT;


-- =====================================================================================
-- §10. PET_CARE_EVENTS — tap-to-pet, feed, play, revive. Drives hunger + skeletons.
-- =====================================================================================
CREATE TABLE pet_care_events (
  id             TEXT    PRIMARY KEY,
  pet_id         TEXT    NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  user_id        TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind           TEXT    NOT NULL CHECK (kind IN
                   ('pet','feed','play','snack','revive','evolve','visit','gift')),
  item_id        TEXT    REFERENCES outfits(id) ON DELETE SET NULL,
  sc_cost        INTEGER NOT NULL DEFAULT 0 CHECK (sc_cost >= 0),
  growth_ep_gain INTEGER NOT NULL DEFAULT 0 CHECK (growth_ep_gain >= 0),
  hunger_delta   INTEGER NOT NULL DEFAULT 0 CHECK (hunger_delta BETWEEN -100 AND 100),
  local_day      TEXT    NOT NULL CHECK (local_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;


-- =====================================================================================
-- §11. ROOM_BUNDLES — P2 engine, but room_tag exists from P1 (SPEC §3).
--      Bonus fires when ALL member chores for the room are approved the same local_day.
-- =====================================================================================
CREATE TABLE room_bundles (
  id                TEXT    PRIMARY KEY,
  room_tag          TEXT    NOT NULL UNIQUE CHECK (length(room_tag) BETWEEN 2 AND 32),
  name              TEXT    NOT NULL,
  emoji             TEXT    NOT NULL DEFAULT '🏠',
  bonus_cp          INTEGER NOT NULL DEFAULT 0 CHECK (bonus_cp >= 0),
  bonus_ep          INTEGER NOT NULL DEFAULT 0 CHECK (bonus_ep >= 0),
  bonus_sc          INTEGER NOT NULL DEFAULT 0 CHECK (bonus_sc >= 0),
  reward_outfit_id  TEXT    REFERENCES outfits(id) ON DELETE SET NULL,
  reward_label      TEXT,
  is_active         INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;


-- =====================================================================================
-- §12. CHORES — the job board inventory.
--      `points_base` + `deep_clean_bonus` are snapshotted onto the claim at claim time,
--      so editing a chore never retroactively changes what a pending claim pays.
-- =====================================================================================
CREATE TABLE chores (
  id                     TEXT    PRIMARY KEY,
  title                  TEXT    NOT NULL CHECK (length(title) BETWEEN 2 AND 80),
  emoji                  TEXT    NOT NULL DEFAULT '🧹',
  room_tag               TEXT    NOT NULL REFERENCES room_bundles(room_tag) ON UPDATE CASCADE,
  bundle_id              TEXT    REFERENCES room_bundles(id) ON DELETE SET NULL,
  points_base            INTEGER NOT NULL DEFAULT 10 CHECK (points_base BETWEEN 0 AND 10000),
  deep_clean_bonus       INTEGER NOT NULL DEFAULT 0  CHECK (deep_clean_bonus BETWEEN 0 AND 10000),
  -- Display payload (JSON; never filtered on)
  detailed_instructions  TEXT    NOT NULL DEFAULT '' CHECK (length(detailed_instructions) <= 8000),
  steps_json             TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(steps_json)),
  deep_clean_tasks_json  TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(deep_clean_tasks_json)),
  -- Rules
  is_daily               INTEGER NOT NULL DEFAULT 0 CHECK (is_daily IN (0,1)),
  big_chore              INTEGER NOT NULL DEFAULT 0 CHECK (big_chore IN (0,1)),
  repeat_policy          TEXT    NOT NULL DEFAULT 'daily'
                         CHECK (repeat_policy IN ('daily','weekly','once','always')),
  max_claims_per_day     INTEGER NOT NULL DEFAULT 1 CHECK (max_claims_per_day BETWEEN 1 AND 20),
  -- Deep clean is an admin-scheduled SPECIAL, not an always-on checkbox (red #8)
  deep_clean_enabled     INTEGER NOT NULL DEFAULT 0 CHECK (deep_clean_enabled IN (0,1)),
  deep_clean_window_start TEXT,                   -- local_day, inclusive
  deep_clean_window_end   TEXT,                   -- local_day, inclusive
  -- Availability window (seasonal / event chores)
  available_from         TEXT,
  available_to           TEXT,
  min_tier               TEXT    REFERENCES tiers(key),
  estimated_minutes      INTEGER CHECK (estimated_minutes IS NULL OR estimated_minutes BETWEEN 1 AND 480),
  focus_hint             TEXT,                    -- calm one-liner for Focus Mode
  icon_color             TEXT    NOT NULL DEFAULT '#6C5CE7',
  sort_order             INTEGER NOT NULL DEFAULT 0,
  is_active              INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_by             TEXT    REFERENCES users(id),
  created_at             TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at             TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  archived_at            TEXT,
  version                INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  CHECK (deep_clean_bonus = 0 OR json_array_length(deep_clean_tasks_json) > 0),
  CHECK (deep_clean_window_start IS NULL OR deep_clean_window_end IS NULL
         OR deep_clean_window_end >= deep_clean_window_start)
) STRICT;


-- =====================================================================================
-- §13. CHORE_CHECKLIST_ITEMS — the observable, chore-specific confirmation lines
--      (SPEC §4 red #7). Each line must name something a reviewer can see at a glance.
--      Claims snapshot these as JSON so later edits don't rewrite history.
-- =====================================================================================
CREATE TABLE chore_checklist_items (
  id          TEXT    PRIMARY KEY,
  chore_id    TEXT    NOT NULL REFERENCES chores(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL CHECK (position >= 1),
  text        TEXT    NOT NULL CHECK (length(text) BETWEEN 3 AND 160),
  is_required INTEGER NOT NULL DEFAULT 1 CHECK (is_required IN (0,1)),
  UNIQUE (chore_id, position)
) STRICT;


-- =====================================================================================
-- §14. CHORE_SCHEDULES — recurrence beyond the simple `is_daily` flag.
--      Day-of-week uses ISO numbering 1=Mon .. 7=Sun. All evaluation is against the
--      family timezone, server-side.
-- =====================================================================================
CREATE TABLE chore_schedules (
  id            TEXT    PRIMARY KEY,
  chore_id      TEXT    NOT NULL REFERENCES chores(id) ON DELETE CASCADE,
  frequency     TEXT    NOT NULL CHECK (frequency IN ('daily','weekly','monthly','once')),
  days_of_week  TEXT    CHECK (days_of_week IS NULL OR
                   (length(days_of_week) BETWEEN 1 AND 13
                    AND days_of_week NOT GLOB '*[^1-7,]*')),
  day_of_month  INTEGER CHECK (day_of_month IS NULL OR day_of_month BETWEEN 1 AND 28),
  interval_n    INTEGER NOT NULL DEFAULT 1 CHECK (interval_n BETWEEN 1 AND 12),
  starts_on     TEXT    NOT NULL CHECK (starts_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  ends_on       TEXT    CHECK (ends_on IS NULL OR ends_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (ends_on IS NULL OR ends_on >= starts_on),
  CHECK (frequency <> 'weekly' OR days_of_week IS NOT NULL),
  CHECK (frequency <> 'monthly' OR day_of_month IS NOT NULL)
) STRICT;


-- =====================================================================================
-- §15. CLAIMS — the core loop. One row = one kid's submission of one chore.
--
--      Status machine:
--        (create) --> pending --approve--> approved      (terminal, points credited)
--                    |  ^
--              sendback|  |resubmit
--                    v  |
--                 sent_back --cancel--> cancelled        (terminal)
--        pending --cancel--> cancelled
--
--      `pay_period_key` is the anti-double-pay bucket computed at creation from
--      chores.repeat_policy + family local date:
--         daily   -> day:2026-11-11
--         weekly  -> week:2026-W46
--         once    -> once
--         always  -> claim:<claim id>   (always unique, so always payable)
--      A partial unique index (§32) allows at most ONE approved claim per bucket.
-- =====================================================================================
CREATE TABLE claims (
  id                   TEXT    PRIMARY KEY,
  chore_id             TEXT    NOT NULL REFERENCES chores(id),
  user_id              TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status               TEXT    NOT NULL DEFAULT 'pending'
                       CHECK (status IN ('pending','approved','sent_back','cancelled','expired')),
  -- Time buckets (server-computed, family TZ)
  local_day            TEXT    NOT NULL CHECK (local_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  pay_period_key       TEXT    NOT NULL CHECK (length(pay_period_key) BETWEEN 4 AND 48),
  -- Frozen payout snapshot (never re-read from chores after this point)
  points_base          INTEGER NOT NULL CHECK (points_base >= 0),
  points_deep_clean    INTEGER NOT NULL DEFAULT 0 CHECK (points_deep_clean >= 0),
  points_total         INTEGER NOT NULL CHECK (points_total >= 0),
  deep_clean_claimed   INTEGER NOT NULL DEFAULT 0 CHECK (deep_clean_claimed IN (0,1)),
  checklist_snapshot_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(checklist_snapshot_json)),
  steps_total          INTEGER NOT NULL DEFAULT 0 CHECK (steps_total >= 0),
  steps_seen           INTEGER NOT NULL DEFAULT 0 CHECK (steps_seen >= 0),
  -- Review state
  submitted_at         TEXT,
  reviewed_at          TEXT,
  reviewer_id          TEXT    REFERENCES users(id),
  review_note          TEXT,
  sendback_count       INTEGER NOT NULL DEFAULT 0 CHECK (sendback_count >= 0),
  -- Client / offline replay
  client_request_id    TEXT,
  device_id            TEXT,
  created_offline      INTEGER NOT NULL DEFAULT 0 CHECK (created_offline IN (0,1)),
  created_at           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (points_total = points_base + points_deep_clean),
  CHECK (steps_seen <= steps_total),
  CHECK (status <> 'approved' OR reviewed_at IS NOT NULL)
) STRICT;


-- =====================================================================================
-- §16. CLAIM_PHOTOS — DORMANT IN P1 (no photo proof; adult inspection).
--      Schema kept so the deep-clean evidence path (P2) needs no migration. Gated by
--      config `claims.photo_proof_enabled`.
-- =====================================================================================
CREATE TABLE claim_photos (
  id            TEXT    PRIMARY KEY,
  claim_id      TEXT    NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  storage_path  TEXT    NOT NULL,
  mime          TEXT    NOT NULL DEFAULT 'image/jpeg'
                CHECK (mime IN ('image/jpeg','image/png','image/webp','image/heic')),
  bytes         INTEGER NOT NULL CHECK (bytes > 0 AND bytes <= 15728640),  -- 15 MB cap
  sha256        TEXT    NOT NULL CHECK (length(sha256) = 64),
  width         INTEGER CHECK (width  IS NULL OR width  > 0),
  height        INTEGER CHECK (height IS NULL OR height > 0),
  captured_at   TEXT,
  uploaded_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  uploaded_by   TEXT    REFERENCES users(id),
  deleted_at    TEXT
) STRICT;


-- =====================================================================================
-- §17. CLAIM_REVIEWS — every review decision, immutable. Drives the "3 send-backs"
--      rule and gives the kid a history of notes.
-- =====================================================================================
CREATE TABLE claim_reviews (
  id                  TEXT    PRIMARY KEY,
  claim_id            TEXT    NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  reviewer_id         TEXT    NOT NULL REFERENCES users(id),
  decision            TEXT    NOT NULL CHECK (decision IN ('approved','sent_back','cancelled')),
  note                TEXT    CHECK (note IS NULL OR length(note) <= 500),
  reason_chips_json   TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(reason_chips_json)),
  penalty_applied_cp  INTEGER NOT NULL DEFAULT 0 CHECK (penalty_applied_cp >= 0),
  penalty_applied_ep  INTEGER NOT NULL DEFAULT 0 CHECK (penalty_applied_ep >= 0),
  penalty_applied_sc  INTEGER NOT NULL DEFAULT 0 CHECK (penalty_applied_sc >= 0),
  local_day           TEXT    NOT NULL CHECK (local_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  created_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;


-- =====================================================================================
-- §18. RECHECK_PENALTIES — keyed to (user, chore, local_day), NOT to a claim.
--      This is what makes claim-churn unable to reset the penalty (SPEC red #4).
--
--      Rules: send-back #1 and #2 are free. Every send-back after the 2nd accrues
--      `config.penalty.pct` (default 10%) of the claim's held points.
--      Accrual is recorded here; realization happens at approval/cancellation as a
--      `points_ledger` row of kind 'claim_penalty' so balances stay truthful.
--      `*_realized_*` columns make realization idempotent.
-- =====================================================================================
CREATE TABLE recheck_penalties (
  id                TEXT    PRIMARY KEY,
  user_id           TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chore_id          TEXT    NOT NULL REFERENCES chores(id) ON DELETE CASCADE,
  local_day         TEXT    NOT NULL CHECK (local_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  sendback_count    INTEGER NOT NULL DEFAULT 0 CHECK (sendback_count >= 0),
  accrued_cp        INTEGER NOT NULL DEFAULT 0 CHECK (accrued_cp  >= 0),
  accrued_ep        INTEGER NOT NULL DEFAULT 0 CHECK (accrued_ep  >= 0),
  accrued_sc        INTEGER NOT NULL DEFAULT 0 CHECK (accrued_sc  >= 0),
  realized_cp       INTEGER NOT NULL DEFAULT 0 CHECK (realized_cp >= 0),
  realized_ep       INTEGER NOT NULL DEFAULT 0 CHECK (realized_ep >= 0),
  realized_sc       INTEGER NOT NULL DEFAULT 0 CHECK (realized_sc >= 0),
  settled_at        TEXT,                          -- paid by kid OR absorbed by admin
  settled_by        TEXT    REFERENCES users(id),
  settled_via       TEXT    CHECK (settled_via IS NULL OR settled_via IN ('paid','absorbed','waived')),
  created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (realized_cp <= accrued_cp AND realized_ep <= accrued_ep AND realized_sc <= accrued_sc),
  UNIQUE (user_id, chore_id, local_day)
) STRICT;

-- =====================================================================================
-- §19. POINTS_LEDGER — THE single append-only stream. Balances are SUMs over this table.
--
--      kinds and allowed signs (enforced by CHECK below):
--        claim_approved      cp+ ep+ sc+   points land on approval
--        claim_penalty       cp- ep- sc-   recheck penalty realization
--        penalty_absorbed    cp+ ep+ sc+   admin wipes a penalty
--        code_bonus          cp+ ep+ sc+   secret cleaning code (instant, no review)
--        checkin_bonus       cp+ ep+       daily check-in
--        streak_bonus        cp+ ep+
--        daily_chores_bonus  cp+ ep+ sc+   all dailies done
--        bundle_bonus        cp+ ep+ sc+   room bundle complete
--        store_purchase      sc-
--        draw_purchase       sc-
--        pet_feed            sc-
--        cashout             sc-           SC converted to real money
--        refund              cp+ ep+ sc+   reversal of a purchase
--        admin_adjust        any sign
--        system_note         zero-delta    marker row (monthly reset, migration)
--
--      `dedupe_key` is UNIQUE and is the last line of defence against double-pay.
--      Convention: `claim:<id>:credit`, `claim:<id>:penalty:<n>`,
--                  `code:<redemption id>`, `checkin:<user>:<local_day>`,
--                  `bundle:<user>:<bundle>:<local_day>`.
-- =====================================================================================
CREATE TABLE points_ledger (
  id            TEXT    PRIMARY KEY,
  user_id       TEXT    NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  kind          TEXT    NOT NULL CHECK (kind IN (
                   'claim_approved','claim_penalty','penalty_absorbed','code_bonus',
                   'checkin_bonus','streak_bonus','daily_chores_bonus','bundle_bonus',
                   'store_purchase','draw_purchase','pet_feed','cashout','refund',
                   'admin_adjust','system_note')),
  cp_delta      INTEGER NOT NULL DEFAULT 0 CHECK (cp_delta BETWEEN -100000 AND 100000),
  ep_delta      INTEGER NOT NULL DEFAULT 0 CHECK (ep_delta BETWEEN -100000 AND 100000),
  sc_delta      INTEGER NOT NULL DEFAULT 0 CHECK (sc_delta BETWEEN -100000 AND 100000),
  counts_toward_tier INTEGER NOT NULL DEFAULT 1 CHECK (counts_toward_tier IN (0,1)),
  -- Family-timezone calendar bucket. Never UTC, never client-supplied.
  local_day     TEXT    NOT NULL CHECK (local_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  month_key     TEXT    GENERATED ALWAYS AS (substr(local_day, 1, 7)) STORED,
  ref_type      TEXT    CHECK (ref_type IS NULL OR ref_type IN
                   ('claim','chore','code_redemption','checkin','bundle','store_redemption',
                    'card_draw','pet','admin','system')),
  ref_id        TEXT,
  pet_id        TEXT    REFERENCES pets(id) ON DELETE SET NULL,
  dedupe_key    TEXT    UNIQUE,
  reversal_of   TEXT    REFERENCES points_ledger(id),
  note          TEXT    CHECK (note IS NULL OR length(note) <= 500),
  created_by    TEXT    REFERENCES users(id),     -- NULL = system
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  -- A ledger row must move something, unless it is an explicit marker.
  CHECK (cp_delta <> 0 OR ep_delta <> 0 OR sc_delta <> 0
         OR kind IN ('admin_adjust','system_note')),
  -- Per-kind sign discipline
  CHECK (CASE kind
    WHEN 'store_purchase' THEN sc_delta <= 0 AND cp_delta = 0 AND ep_delta = 0
    WHEN 'draw_purchase'  THEN sc_delta <= 0 AND cp_delta = 0 AND ep_delta = 0
    WHEN 'pet_feed'       THEN sc_delta <= 0 AND cp_delta = 0 AND ep_delta = 0
    WHEN 'cashout'        THEN sc_delta <= 0 AND cp_delta = 0 AND ep_delta = 0
    WHEN 'claim_penalty'  THEN cp_delta <= 0 AND ep_delta <= 0 AND sc_delta <= 0
    WHEN 'penalty_absorbed' THEN cp_delta >= 0 AND ep_delta >= 0 AND sc_delta >= 0
    WHEN 'claim_approved' THEN cp_delta >= 0 AND ep_delta >= 0 AND sc_delta >= 0
    WHEN 'code_bonus'     THEN cp_delta >= 0 AND ep_delta >= 0 AND sc_delta >= 0
    WHEN 'checkin_bonus'  THEN cp_delta >= 0 AND ep_delta >= 0 AND sc_delta = 0
    WHEN 'streak_bonus'   THEN cp_delta >= 0 AND ep_delta >= 0 AND sc_delta = 0
    WHEN 'daily_chores_bonus' THEN cp_delta >= 0 AND ep_delta >= 0 AND sc_delta >= 0
    WHEN 'bundle_bonus'   THEN cp_delta >= 0 AND ep_delta >= 0 AND sc_delta >= 0
    ELSE 1 END),
  -- EP is progression, not currency: it only ever goes down by correction.
  CHECK (ep_delta >= 0 OR kind IN ('claim_penalty','admin_adjust','refund')),
  CHECK (kind <> 'claim_penalty' OR dedupe_key IS NOT NULL),
  CHECK (reversal_of IS NULL OR kind IN ('admin_adjust','refund','penalty_absorbed'))
) STRICT;


-- =====================================================================================
-- §20. CHECK_INS + STREAKS — one check-in event per local day, feeds the pet, +bonus.
--      Streak rule: repair-friendly (Finch style). Never punishes a missed day with
--      permanent loss — see config `streak.freeze_tokens_per_month`.
-- =====================================================================================
CREATE TABLE check_ins (
  id             TEXT    PRIMARY KEY,
  user_id        TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  local_day      TEXT    NOT NULL CHECK (local_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  streak_before  INTEGER NOT NULL DEFAULT 0 CHECK (streak_before >= 0),
  streak_after   INTEGER NOT NULL DEFAULT 0 CHECK (streak_after >= 0),
  cp_awarded     INTEGER NOT NULL DEFAULT 0 CHECK (cp_awarded >= 0),
  ep_awarded     INTEGER NOT NULL DEFAULT 0 CHECK (ep_awarded >= 0),
  pet_id         TEXT    REFERENCES pets(id) ON DELETE SET NULL,
  pet_fed        INTEGER NOT NULL DEFAULT 0 CHECK (pet_fed IN (0,1)),
  ledger_id      TEXT    REFERENCES points_ledger(id),
  created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (user_id, local_day)
) STRICT;

CREATE TABLE streaks (
  user_id                TEXT    PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  current_len            INTEGER NOT NULL DEFAULT 0 CHECK (current_len >= 0),
  longest_len            INTEGER NOT NULL DEFAULT 0 CHECK (longest_len >= 0),
  last_check_in_day      TEXT,
  freeze_tokens          INTEGER NOT NULL DEFAULT 2 CHECK (freeze_tokens >= 0),
  freezes_used_this_month INTEGER NOT NULL DEFAULT 0 CHECK (freezes_used_this_month >= 0),
  repairs_used_this_month INTEGER NOT NULL DEFAULT 0 CHECK (repairs_used_this_month >= 0),
  updated_at             TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;


-- =====================================================================================
-- §21. SECRET_CODES — the "Treasure Hunt" mechanic.
--
--      SECURITY NOTE (deliberate tradeoff): the code is stored in plaintext because a
--      parent must be able to re-open the admin screen and re-print a lost slip. These
--      are physical household secrets, not account credentials. Compensating controls:
--        * 1–24 chars, letters or numbers (Joe 2026-11-13: no length rule; '500' is valid)
--        * UNIQUE + single-use / per-child limits (enforced by trigger)
--        * guessing backstop: config `codes.max_failed_attempts` (50) per
--          `codes.attempt_window_minutes` (30) per child -> 429 with retry_after
--        * every attempt logged in secret_code_attempts for parent review
--      If Joseph later wants hashing, add `code_hash` and keep `code` for reprint.
-- =====================================================================================
CREATE TABLE secret_codes (
  id               TEXT    PRIMARY KEY,
  code             TEXT    NOT NULL UNIQUE COLLATE NOCASE
                   -- Joe 2026-11-13 (item 7): NO length rule. '500' or 'X' is a perfectly good slip.
                   -- Only the character set is constrained, so every typed character survives a print.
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


-- =====================================================================================
-- §22. SECRET_CODE_REDEMPTIONS — one row per successful redemption. Instant credit.
-- =====================================================================================
CREATE TABLE secret_code_redemptions (
  id            TEXT    PRIMARY KEY,
  code_id       TEXT    NOT NULL REFERENCES secret_codes(id) ON DELETE RESTRICT,
  user_id       TEXT    NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  local_day     TEXT    NOT NULL CHECK (local_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  cp_awarded    INTEGER NOT NULL DEFAULT 0 CHECK (cp_awarded >= 0),
  ep_awarded    INTEGER NOT NULL DEFAULT 0 CHECK (ep_awarded >= 0),
  sc_awarded    INTEGER NOT NULL DEFAULT 0 CHECK (sc_awarded >= 0),
  tickets_awarded INTEGER NOT NULL DEFAULT 0 CHECK (tickets_awarded >= 0),
  ledger_id     TEXT    REFERENCES points_ledger(id),
  pet_id        TEXT    REFERENCES pets(id) ON DELETE SET NULL,
  device_id     TEXT,
  ip            TEXT,
  redeemed_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;


-- =====================================================================================
-- §23. SECRET_CODE_ATTEMPTS — rate-limit + parent-visibility log. Never pruned before
--      config `codes.attempt_retention_days` (default 90).
-- =====================================================================================
CREATE TABLE secret_code_attempts (
  id            TEXT    PRIMARY KEY,
  user_id       TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_attempted TEXT   NOT NULL CHECK (length(code_attempted) BETWEEN 1 AND 40),
  was_valid     INTEGER NOT NULL DEFAULT 0 CHECK (was_valid IN (0,1)),
  failure_reason TEXT   CHECK (failure_reason IS NULL OR failure_reason IN
                   ('not_found','inactive','expired','limit_reached','exhausted')),
  ip            TEXT,
  device_id     TEXT,
  attempted_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;


-- =====================================================================================
-- §24. OUTFITS — one cosmetic catalog for pets AND avatar (same SVG layer system).
-- =====================================================================================
CREATE TABLE outfits (
  id            TEXT    PRIMARY KEY,
  slug          TEXT    NOT NULL UNIQUE,
  name          TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
  category      TEXT    NOT NULL CHECK (category IN
                   ('hat','face','outfit','back','skin','aura','sticker','house','consumable','title')),
  layer_slot    TEXT    NOT NULL CHECK (layer_slot IN
                   ('head','face','body','back','skin','aura','sticker','house','room','none')),
  applies_to    TEXT    NOT NULL DEFAULT 'both'
                CHECK (applies_to IN ('pet','avatar','both','house')),
  rarity        TEXT    NOT NULL DEFAULT 'white'
                CHECK (rarity IN ('white','blue','gold','purple')),
  price_sc      INTEGER NOT NULL DEFAULT 0 CHECK (price_sc BETWEEN 0 AND 100000),
  min_tier      TEXT    REFERENCES tiers(key),
  is_consumable INTEGER NOT NULL DEFAULT 0 CHECK (is_consumable IN (0,1)),
  effect_json   TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(effect_json)),
  svg_key       TEXT    NOT NULL,
  color_hex     TEXT,
  store_visible INTEGER NOT NULL DEFAULT 1 CHECK (store_visible IN (0,1)),
  drawable      INTEGER NOT NULL DEFAULT 1 CHECK (drawable IN (0,1)),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  sort_order    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;


-- =====================================================================================
-- §25. INVENTORY — what a user owns. `slot` is denormalized from outfits so the
--      "one item per slot per target" rule is a partial unique index, not app code.
-- =====================================================================================
CREATE TABLE inventory (
  id            TEXT    PRIMARY KEY,
  user_id       TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  outfit_id     TEXT    NOT NULL REFERENCES outfits(id) ON DELETE RESTRICT,
  quantity      INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 0),
  slot          TEXT    CHECK (slot IS NULL OR slot IN
                   ('head','face','body','back','skin','aura','sticker','house','room','none')),
  target_kind   TEXT    CHECK (target_kind IS NULL OR target_kind IN ('avatar','pet')),
  target_id     TEXT,
  equipped      INTEGER NOT NULL DEFAULT 0 CHECK (equipped IN (0,1)),
  acquired_via  TEXT    NOT NULL DEFAULT 'store'
                CHECK (acquired_via IN ('store','draw','bundle','code','admin','starter','tier')),
  acquired_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (user_id, outfit_id),
  CHECK (equipped = 0 OR (slot IS NOT NULL AND target_kind IS NOT NULL)),
  CHECK (target_kind <> 'pet' OR target_id IS NOT NULL)
) STRICT;


-- =====================================================================================
-- §26. STORE_PRIZES — one store, two sections. Real-life money unlocks at Silver+.
--      `cash_value_cents` is set only for `kind='cash'`; the points->dollars rate is
--      computed from config at redemption time and snapshotted onto the redemption.
-- =====================================================================================
CREATE TABLE store_prizes (
  id               TEXT    PRIMARY KEY,
  slug             TEXT    NOT NULL UNIQUE,
  name             TEXT    NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  description      TEXT    NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
  section          TEXT    NOT NULL CHECK (section IN ('digital','real_life','cash')),
  kind             TEXT    NOT NULL CHECK (kind IN
                    ('cosmetic','privilege','subscription','physical','cash','pet_food','title')),
  outfit_id        TEXT    REFERENCES outfits(id) ON DELETE SET NULL,
  price_sc         INTEGER NOT NULL CHECK (price_sc BETWEEN 0 AND 100000),
  min_tier         TEXT    NOT NULL DEFAULT 'bronze' REFERENCES tiers(key),
  cash_value_cents INTEGER CHECK (cash_value_cents IS NULL OR cash_value_cents > 0),
  stock            INTEGER CHECK (stock IS NULL OR stock >= 0),   -- NULL = unlimited
  per_user_limit   INTEGER CHECK (per_user_limit IS NULL OR per_user_limit >= 1),
  requires_fulfillment INTEGER NOT NULL DEFAULT 1 CHECK (requires_fulfillment IN (0,1)),
  emoji            TEXT    NOT NULL DEFAULT '🎁',
  season_tag       TEXT,                            -- monthly theme rotation
  sort_order       INTEGER NOT NULL DEFAULT 0,
  is_active        INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (kind <> 'cosmetic' OR outfit_id IS NOT NULL),
  CHECK (kind <> 'cash'     OR cash_value_cents IS NOT NULL),
  CHECK (section <> 'cash'  OR kind = 'cash')
) STRICT;


-- =====================================================================================
-- §27. STORE_REDEMPTIONS — request -> (approve) -> fulfill. SC is debited immediately
--      on request; denial or cancellation refunds via a ledger 'refund' row.
-- =====================================================================================
CREATE TABLE store_redemptions (
  id              TEXT    PRIMARY KEY,
  prize_id        TEXT    NOT NULL REFERENCES store_prizes(id) ON DELETE RESTRICT,
  user_id         TEXT    NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status          TEXT    NOT NULL DEFAULT 'requested'
                  CHECK (status IN ('requested','approved','fulfilled','denied','cancelled','refunded')),
  sc_spent        INTEGER NOT NULL CHECK (sc_spent >= 0),
  cash_cents      INTEGER CHECK (cash_cents IS NULL OR cash_cents > 0),
  local_day       TEXT    NOT NULL CHECK (local_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  -- Payout scheduling: weekly batch by default, daily for Silver+ (config + tier)
  payout_mode     TEXT    NOT NULL DEFAULT 'weekly'
                  CHECK (payout_mode IN ('weekly','daily','instant')),
  batch_id        TEXT    REFERENCES cashout_batches(id) ON DELETE SET NULL,
  debit_ledger_id TEXT    REFERENCES points_ledger(id),
  refund_ledger_id TEXT   REFERENCES points_ledger(id),
  note            TEXT    CHECK (note IS NULL OR length(note) <= 500),
  requested_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  decided_at      TEXT,
  decided_by      TEXT    REFERENCES users(id),
  decision_note   TEXT,
  fulfilled_at    TEXT,
  fulfilled_by    TEXT    REFERENCES users(id),
  client_request_id TEXT,
  CHECK (status <> 'fulfilled' OR fulfilled_at IS NOT NULL)
) STRICT;


-- =====================================================================================
-- §28. CASHOUT_BATCHES — weekly settlement batches; daily requests settle in the
--      next daily batch. One row per settlement run.
-- =====================================================================================
CREATE TABLE cashout_batches (
  id            TEXT    PRIMARY KEY,
  mode          TEXT    NOT NULL CHECK (mode IN ('weekly','daily')),
  period_start  TEXT    NOT NULL CHECK (period_start GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  period_end    TEXT    NOT NULL CHECK (period_end   GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  status        TEXT    NOT NULL DEFAULT 'open'
                CHECK (status IN ('open','settled','cancelled')),
  total_cents   INTEGER NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  item_count    INTEGER NOT NULL DEFAULT 0 CHECK (item_count >= 0),
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  settled_at    TEXT,
  settled_by    TEXT    REFERENCES users(id),
  CHECK (period_end >= period_start)
) STRICT;


-- =====================================================================================
-- §29. CARD_DRAWS — server-side RNG, odds published, pity counter.
--      Pity is derived from history (consecutive draws since last blue+), so it can
--      never drift: see v_draw_pity.
-- =====================================================================================
CREATE TABLE card_draws (
  id                TEXT    PRIMARY KEY,
  user_id           TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source            TEXT    NOT NULL CHECK (source IN
                     ('daily','purchased','bonus_ticket','code','admin','bundle')),
  cost_sc           INTEGER NOT NULL DEFAULT 0 CHECK (cost_sc >= 0),
  rarity_rolled     TEXT    NOT NULL CHECK (rarity_rolled IN ('white','blue','gold','purple')),
  result_kind       TEXT    NOT NULL CHECK (result_kind IN
                     ('species','outfit','duplicate_ep','duplicate_sc','currency')),
  result_species_id TEXT    REFERENCES species(id) ON DELETE SET NULL,
  result_outfit_id  TEXT    REFERENCES outfits(id) ON DELETE SET NULL,
  result_cp         INTEGER NOT NULL DEFAULT 0 CHECK (result_cp >= 0),
  result_ep         INTEGER NOT NULL DEFAULT 0 CHECK (result_ep >= 0),
  result_sc         INTEGER NOT NULL DEFAULT 0 CHECK (result_sc >= 0),
  pet_created_id    TEXT    REFERENCES pets(id) ON DELETE SET NULL,
  pity_before       INTEGER NOT NULL DEFAULT 0 CHECK (pity_before >= 0),
  pity_after        INTEGER NOT NULL DEFAULT 0 CHECK (pity_after >= 0),
  ticket_id         TEXT,
  ledger_id         TEXT    REFERENCES points_ledger(id),
  local_day         TEXT    NOT NULL CHECK (local_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  rng_commitment    TEXT,             -- sha256 of seed+nonce, for dispute audit
  client_request_id TEXT,
  created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (source <> 'purchased' OR cost_sc > 0)
) STRICT;


-- =====================================================================================
-- §30. DRAW_TICKETS — chore-earned bonus draws. Stack, never expire by default.
-- =====================================================================================
CREATE TABLE draw_tickets (
  id            TEXT    PRIMARY KEY,
  user_id       TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source        TEXT    NOT NULL CHECK (source IN
                 ('big_chore','five_small','code','bundle','admin','tier_up','streak')),
  source_ref_id TEXT,
  local_day     TEXT    NOT NULL CHECK (local_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  granted_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at    TEXT,
  consumed_at   TEXT,
  consumed_by_draw_id TEXT REFERENCES card_draws(id) ON DELETE SET NULL,
  CHECK (consumed_at IS NULL OR consumed_by_draw_id IS NOT NULL)
) STRICT;


-- =====================================================================================
-- §31. NOTIFICATIONS — in-app inbox (P1) + push delivery state (P2).
--      Quiet hours 8pm–8am enforced by the sender, not the schema.
-- =====================================================================================
CREATE TABLE notifications (
  id            TEXT    PRIMARY KEY,
  user_id       TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind          TEXT    NOT NULL CHECK (kind IN
                 ('nudge','claim_pending','claim_approved','claim_sent_back','tier_up',
                  'pet_hungry','pet_skeleton','code_bonus','store_fulfilled','streak_risk',
                  'draw_ready','bundle_complete','system')),
  title         TEXT    NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  body          TEXT    NOT NULL DEFAULT '' CHECK (length(body) <= 500),
  payload_json  TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(payload_json)),
  priority      TEXT    NOT NULL DEFAULT 'normal'
                CHECK (priority IN ('low','normal','high')),
  created_by    TEXT    REFERENCES users(id),
  scheduled_for TEXT,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  read_at       TEXT,
  dismissed_at  TEXT,
  push_sent_at  TEXT,
  push_error    TEXT
) STRICT;


-- =====================================================================================
-- §32. IDEMPOTENCY_KEYS — offline replay / HTTP retry backstop.
--      Every mutating POST accepts `Idempotency-Key`. The server stores the first
--      response and replays it verbatim for repeats, so a Dexie queue that flushes
--      twice cannot double-claim or double-spend.
-- =====================================================================================
CREATE TABLE idempotency_keys (
  user_id       TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key           TEXT    NOT NULL CHECK (length(key) BETWEEN 8 AND 128),
  endpoint      TEXT    NOT NULL,
  request_hash  TEXT    NOT NULL,
  status_code   INTEGER NOT NULL,
  response_json TEXT    NOT NULL CHECK (json_valid(response_json)),
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at    TEXT    NOT NULL,
  PRIMARY KEY (user_id, key)
) STRICT, WITHOUT ROWID;


-- =====================================================================================
-- §33. AUDIT_LOG — append-only. Every admin mutation, every step-up decision,
--      every points adjustment. `before_json`/`after_json` are full row images of the
--      changed columns only (not the whole row) to keep the log readable.
-- =====================================================================================
CREATE TABLE audit_log (
  id            TEXT    PRIMARY KEY,
  actor_id      TEXT    REFERENCES users(id) ON DELETE RESTRICT,
  actor_role    TEXT    CHECK (actor_role IS NULL OR actor_role IN ('admin','coadmin','member','system')),
  action        TEXT    NOT NULL CHECK (length(action) BETWEEN 3 AND 64),
  entity_type   TEXT    NOT NULL,
  entity_id     TEXT,
  before_json   TEXT    CHECK (before_json IS NULL OR json_valid(before_json)),
  after_json    TEXT    CHECK (after_json  IS NULL OR json_valid(after_json)),
  approval_id   TEXT    REFERENCES admin_approvals(id) ON DELETE SET NULL,
  request_id    TEXT,
  ip            TEXT,
  user_agent    TEXT,
  local_day     TEXT    NOT NULL CHECK (local_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;


-- =====================================================================================
-- §34. TIER_SNAPSHOTS — written by the monthly reset job (1st of month, family TZ).
--      Records the soft-reset decision so the ladder is auditable and the reset is
--      idempotent (PK on user_id + month_key).
-- =====================================================================================
CREATE TABLE tier_snapshots (
  user_id          TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month_key        TEXT    NOT NULL CHECK (month_key GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  cp_month         INTEGER NOT NULL DEFAULT 0 CHECK (cp_month >= 0),
  earned_tier      TEXT    REFERENCES tiers(key),
  effective_tier   TEXT    NOT NULL REFERENCES tiers(key),
  carried_from     TEXT    REFERENCES tiers(key),
  reset_mode       TEXT    NOT NULL DEFAULT 'soft' CHECK (reset_mode IN ('soft','hard')),
  computed_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, month_key)
) STRICT, WITHOUT ROWID;

-- =====================================================================================
-- §35. INDEXES
--      Rule: every query the API serves in API-ROUTES.md has a supporting index.
--      Partial indexes carry the business invariants that app code must not be trusted
--      with alone.
-- =====================================================================================

-- Sessions / auth -------------------------------------------------------------------
CREATE INDEX ix_sessions_user_active   ON sessions(user_id, revoked_at);
CREATE INDEX ix_sessions_expiry        ON sessions(expires_at) WHERE revoked_at IS NULL;
CREATE INDEX ix_admin_approvals_status ON admin_approvals(status, requested_at DESC);
CREATE INDEX ix_admin_approvals_user   ON admin_approvals(initiator_id, requested_at DESC);

-- Chores ----------------------------------------------------------------------------
CREATE INDEX ix_chores_room           ON chores(room_tag, is_active, sort_order);
CREATE INDEX ix_chores_board          ON chores(is_active, archived_at, sort_order);
CREATE INDEX ix_chores_bundle         ON chores(bundle_id) WHERE bundle_id IS NOT NULL;
CREATE UNIQUE INDEX ux_chore_schedule_active ON chore_schedules(chore_id) WHERE is_active = 1;
CREATE INDEX ix_schedules_active      ON chore_schedules(is_active, starts_on, ends_on);

-- Claims ----------------------------------------------------------------------------
-- One non-terminal claim per (user, chore): "one open claim per chore per user" (red #10)
CREATE UNIQUE INDEX ux_claims_one_open
  ON claims(user_id, chore_id) WHERE status IN ('pending','sent_back');
-- One PAYING claim per (user, chore, bucket): no double-pay for the same chore (red #10)
CREATE UNIQUE INDEX ux_claims_one_paid
  ON claims(user_id, chore_id, pay_period_key) WHERE status = 'approved';
CREATE INDEX ix_claims_queue          ON claims(status, submitted_at) WHERE status = 'pending';
CREATE INDEX ix_claims_user_day       ON claims(user_id, local_day DESC);
CREATE INDEX ix_claims_chore_day      ON claims(chore_id, local_day);
CREATE INDEX ix_claims_user_status    ON claims(user_id, status);
CREATE UNIQUE INDEX ux_claims_client_req
  ON claims(user_id, client_request_id) WHERE client_request_id IS NOT NULL;
CREATE INDEX ix_claim_photos_claim    ON claim_photos(claim_id);
CREATE INDEX ix_claim_reviews_claim   ON claim_reviews(claim_id, created_at DESC);
CREATE INDEX ix_recheck_user_day      ON recheck_penalties(user_id, local_day);
CREATE INDEX ix_recheck_unsettled     ON recheck_penalties(user_id, chore_id)
  WHERE settled_at IS NULL AND accrued_cp > 0;

-- Ledger ----------------------------------------------------------------------------
CREATE INDEX ix_ledger_user_time      ON points_ledger(user_id, created_at DESC);
CREATE INDEX ix_ledger_user_month     ON points_ledger(user_id, month_key);
CREATE INDEX ix_ledger_ref            ON points_ledger(ref_type, ref_id);
CREATE INDEX ix_ledger_kind_day       ON points_ledger(kind, local_day);
CREATE INDEX ix_ledger_pet            ON points_ledger(pet_id) WHERE pet_id IS NOT NULL;

-- Check-ins / streaks ---------------------------------------------------------------
CREATE INDEX ix_checkins_day          ON check_ins(local_day);

-- Secret codes ----------------------------------------------------------------------
CREATE INDEX ix_codes_active          ON secret_codes(active, expires_at);
CREATE INDEX ix_code_redemptions_code ON secret_code_redemptions(code_id);
CREATE INDEX ix_code_redemptions_user ON secret_code_redemptions(user_id, local_day DESC);
CREATE INDEX ix_code_attempts_window  ON secret_code_attempts(user_id, attempted_at DESC);

-- Pets ------------------------------------------------------------------------------
-- ONE active pet per user (SPEC red #9: powers never stack)
CREATE UNIQUE INDEX ux_pets_one_active ON pets(owner_id) WHERE is_active = 1;
CREATE INDEX ix_pets_owner            ON pets(owner_id);
CREATE INDEX ix_pet_care_pet          ON pet_care_events(pet_id, created_at DESC);
CREATE INDEX ix_pet_care_user_day     ON pet_care_events(user_id, local_day);
CREATE INDEX ix_pet_evolutions_pet    ON pet_evolutions(pet_id, created_at DESC);
CREATE INDEX ix_species_draw          ON species(is_drawable, rarity, is_active);

-- Inventory -------------------------------------------------------------------------
-- One item per slot per target (a hat on the avatar, a hat on each pet)
CREATE UNIQUE INDEX ux_inventory_equipped
  ON inventory(user_id, target_kind, IFNULL(target_id,''), slot) WHERE equipped = 1;
CREATE INDEX ix_inventory_user        ON inventory(user_id, equipped);
CREATE INDEX ix_inventory_outfit      ON inventory(outfit_id);

-- Store -----------------------------------------------------------------------------
CREATE INDEX ix_prizes_shelf          ON store_prizes(section, is_active, sort_order);
CREATE INDEX ix_prizes_tier           ON store_prizes(min_tier);
CREATE INDEX ix_redemptions_user      ON store_redemptions(user_id, status, requested_at DESC);
CREATE INDEX ix_redemptions_queue     ON store_redemptions(status, requested_at) WHERE status IN ('requested','approved');
CREATE INDEX ix_redemptions_batch     ON store_redemptions(batch_id) WHERE batch_id IS NOT NULL;
CREATE INDEX ix_cashout_status        ON cashout_batches(status, period_end);

-- Draws -----------------------------------------------------------------------------
CREATE INDEX ix_draws_user_day        ON card_draws(user_id, local_day);
CREATE INDEX ix_draws_user_time       ON card_draws(user_id, created_at DESC);
CREATE INDEX ix_tickets_available     ON draw_tickets(user_id, consumed_at) WHERE consumed_at IS NULL;

-- Notifications ---------------------------------------------------------------------
CREATE INDEX ix_notifications_inbox   ON notifications(user_id, read_at, created_at DESC);
CREATE INDEX ix_notifications_due     ON notifications(scheduled_for)
  WHERE scheduled_for IS NOT NULL AND push_sent_at IS NULL;

-- Audit -----------------------------------------------------------------------------
CREATE INDEX ix_audit_entity          ON audit_log(entity_type, entity_id, created_at DESC);
CREATE INDEX ix_audit_actor           ON audit_log(actor_id, created_at DESC);
CREATE INDEX ix_audit_time            ON audit_log(created_at DESC);
CREATE INDEX ix_audit_action          ON audit_log(action, local_day);

-- Idempotency cleanup ---------------------------------------------------------------
CREATE INDEX ix_idem_expiry           ON idempotency_keys(expires_at);


-- =====================================================================================
-- §36. TRIGGERS — the invariants that application code must not be able to break.
-- =====================================================================================

-- --- Append-only enforcement -------------------------------------------------------
CREATE TRIGGER trg_ledger_no_update
BEFORE UPDATE ON points_ledger
BEGIN
  SELECT RAISE(ABORT, 'points_ledger_append_only: post a compensating row instead');
END;

CREATE TRIGGER trg_ledger_no_delete
BEFORE DELETE ON points_ledger
BEGIN
  SELECT RAISE(ABORT, 'points_ledger_append_only: rows are never deleted');
END;

CREATE TRIGGER trg_audit_no_update
BEFORE UPDATE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log_append_only');
END;

CREATE TRIGGER trg_audit_no_delete
BEFORE DELETE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log_append_only');
END;

-- Users are soft-deleted; hard delete would cascade away ledger history.
CREATE TRIGGER trg_users_no_hard_delete
BEFORE DELETE ON users
BEGIN
  SELECT RAISE(ABORT, 'users_are_soft_deleted: set deleted_at + is_active=0');
END;

-- --- Ledger solvency ---------------------------------------------------------------
-- Store Coins can never go negative. This is the overdraft backstop behind
-- POST /store/redeem and every other SC spend.
CREATE TRIGGER trg_ledger_sc_no_overdraft
BEFORE INSERT ON points_ledger
WHEN NEW.sc_delta < 0
BEGIN
  SELECT RAISE(ABORT, 'insufficient_store_coins')
  WHERE (SELECT COALESCE(SUM(sc_delta), 0) FROM points_ledger WHERE user_id = NEW.user_id)
        + NEW.sc_delta < 0;
END;

-- Evolution Points are progression, not currency: never below zero.
CREATE TRIGGER trg_ledger_ep_no_negative
BEFORE INSERT ON points_ledger
WHEN NEW.ep_delta < 0
BEGIN
  SELECT RAISE(ABORT, 'insufficient_evolution_points')
  WHERE (SELECT COALESCE(SUM(ep_delta), 0) FROM points_ledger WHERE user_id = NEW.user_id)
        + NEW.ep_delta < 0;
END;

-- --- Claim state machine -----------------------------------------------------------
CREATE TRIGGER trg_claims_legal_transition
BEFORE UPDATE OF status ON claims
WHEN NEW.status <> OLD.status
 AND NOT (
      (OLD.status = 'pending'   AND NEW.status IN ('approved','sent_back','cancelled','expired'))
   OR (OLD.status = 'sent_back' AND NEW.status IN ('pending','cancelled','approved'))
 )
BEGIN
  SELECT RAISE(ABORT, 'illegal_claim_transition');
END;

-- A settled claim's money fields are frozen forever.
CREATE TRIGGER trg_claims_payout_frozen
BEFORE UPDATE OF points_base, points_deep_clean, points_total, chore_id, user_id, local_day, pay_period_key
ON claims
WHEN OLD.status IN ('approved','cancelled','expired')
BEGIN
  SELECT RAISE(ABORT, 'claim_payout_immutable');
END;

-- No new claim for a chore that is already paid for the same period bucket.
-- This is the "don't pay twice for the same chore" rule at INSERT time; the partial
-- unique index ux_claims_one_paid is the same rule at UPDATE time.
CREATE TRIGGER trg_claim_no_double_pay
BEFORE INSERT ON claims
BEGIN
  SELECT RAISE(ABORT, 'chore_already_paid_for_period')
  WHERE EXISTS (
    SELECT 1 FROM claims c
    WHERE c.user_id        = NEW.user_id
      AND c.chore_id       = NEW.chore_id
      AND c.pay_period_key = NEW.pay_period_key
      AND c.status         = 'approved'
  );
END;

-- Re-claim is blocked while a recheck penalty for the same (user, chore) is unsettled TODAY.
-- Cancelling and re-claiming therefore cannot wash away the penalty (SPEC red #4), and a
-- penalty can never brick a chore forever (red-team H2; migration 004 replaces older copies).
CREATE TRIGGER trg_claim_blocked_by_penalty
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
END;

-- --- Secret codes ------------------------------------------------------------------
-- Enforced server-side in SQL so a bug in the redeem handler cannot leak rewards.
CREATE TRIGGER trg_code_redeem_guard
BEFORE INSERT ON secret_code_redemptions
BEGIN
  SELECT RAISE(ABORT, 'secret_code_inactive')
  WHERE (SELECT active FROM secret_codes WHERE id = NEW.code_id) = 0;

  SELECT RAISE(ABORT, 'secret_code_expired')
  WHERE (SELECT expires_at FROM secret_codes WHERE id = NEW.code_id) IS NOT NULL
    AND (SELECT expires_at FROM secret_codes WHERE id = NEW.code_id) < NEW.redeemed_at;

  SELECT RAISE(ABORT, 'secret_code_per_user_limit')
  WHERE (SELECT COUNT(*) FROM secret_code_redemptions
          WHERE code_id = NEW.code_id AND user_id = NEW.user_id)
        >= (SELECT per_user_limit FROM secret_codes WHERE id = NEW.code_id);

  SELECT RAISE(ABORT, 'secret_code_exhausted')
  WHERE (SELECT max_redemptions FROM secret_codes WHERE id = NEW.code_id) IS NOT NULL
    AND (SELECT COUNT(*) FROM secret_code_redemptions WHERE code_id = NEW.code_id)
        >= (SELECT max_redemptions FROM secret_codes WHERE id = NEW.code_id);
END;

-- --- Draw tickets ------------------------------------------------------------------
CREATE TRIGGER trg_ticket_single_use
BEFORE UPDATE OF consumed_at ON draw_tickets
WHEN OLD.consumed_at IS NOT NULL AND NEW.consumed_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'draw_ticket_already_consumed');
END;

-- --- Pets --------------------------------------------------------------------------
-- Skeleton mode is reversible and never a death state; guard against a "dead" flag
-- being introduced by accident.
CREATE TRIGGER trg_pet_stage_monotonic
BEFORE UPDATE OF stage ON pets
WHEN (OLD.stage = 'baby'  AND NEW.stage = 'elite')
  OR (OLD.stage = 'teen'  AND NEW.stage IN ('baby','elite'))
  OR (OLD.stage = 'adult' AND NEW.stage IN ('baby','teen'))
  OR (OLD.stage = 'elite' AND NEW.stage <> 'elite')
BEGIN
  SELECT RAISE(ABORT, 'pet_stage_cannot_regress');
END;


-- =====================================================================================
-- §37. VIEWS — every balance and derived state the API returns.
--      Nothing here is cached; SQLite is fast enough for 5 users and this guarantees
--      the API can never disagree with the ledger.
-- =====================================================================================

-- Current balances. Balance is a SUM over the ledger, never a stored column.
-- CP is progression, not currency: it is never spent, so `cp_earned` is the tier input.
-- Pending claims are NOT yet credited — they are `cp_held` and are excluded from
-- `cp_earned` so a kid cannot reach a tier on unreviewed work.
CREATE VIEW v_user_balances AS
SELECT
  u.id                                                        AS user_id,
  COALESCE(l.cp_total, 0)                                     AS cp_earned,
  COALESCE(h.held_cp, 0)                                      AS cp_held,
  COALESCE(l.cp_total, 0) + COALESCE(h.held_cp, 0)            AS cp_projected,
  COALESCE(l.ep_total, 0)                                     AS ep_earned,
  COALESCE(l.sc_total, 0)                                     AS sc_balance
FROM users u
LEFT JOIN (
  SELECT user_id,
         SUM(cp_delta) AS cp_total,
         SUM(ep_delta) AS ep_total,
         SUM(sc_delta) AS sc_total
  FROM points_ledger
  GROUP BY user_id
) l ON l.user_id = u.id
LEFT JOIN (
  SELECT user_id, SUM(points_total) AS held_cp
  FROM claims
  WHERE status = 'pending'
  GROUP BY user_id
) h ON h.user_id = u.id;

-- Per-month totals — the tier ladder's input.
CREATE VIEW v_user_month_points AS
SELECT
  user_id,
  month_key,
  SUM(cp_delta) AS cp_month,
  SUM(ep_delta) AS ep_month,
  SUM(sc_delta) AS sc_month,
  COUNT(*)      AS entry_count
FROM points_ledger
WHERE counts_toward_tier = 1
GROUP BY user_id, month_key;

-- Month + resolved tier (data-driven from the tiers table).
CREATE VIEW v_user_month_tier AS
SELECT
  m.user_id,
  m.month_key,
  m.cp_month,
  m.ep_month,
  m.sc_month,
  (SELECT t.key FROM tiers t
    WHERE t.min_cp_month <= m.cp_month
    ORDER BY t.min_cp_month DESC LIMIT 1) AS tier_key
FROM v_user_month_points m;

-- Pet + species thresholds + a re-derived stage for consistency checks.
CREATE VIEW v_pet_state AS
SELECT
  p.id, p.owner_id, p.species_id, p.name, p.stage, p.growth_ep,
  p.hunger, p.mood, p.is_skeleton, p.skeleton_since,
  p.last_care_at, p.last_chore_at, p.last_fed_at,
  p.is_active, p.hatched_at, p.house_outfit_id,
  s.slug AS species_slug, s.display_name AS species_name,
  s.rarity, s.power_key, s.power_description,
  s.stage_teen_ep, s.stage_adult_ep, s.stage_elite_ep,
  CASE
    WHEN p.growth_ep >= s.stage_elite_ep THEN 'elite'
    WHEN p.growth_ep >= s.stage_adult_ep THEN 'adult'
    WHEN p.growth_ep >= s.stage_teen_ep  THEN 'teen'
    ELSE 'baby'
  END AS derived_stage,
  CASE
    WHEN p.growth_ep >= s.stage_elite_ep THEN NULL
    WHEN p.growth_ep >= s.stage_adult_ep THEN s.stage_elite_ep - p.growth_ep
    WHEN p.growth_ep >= s.stage_teen_ep  THEN s.stage_adult_ep - p.growth_ep
    ELSE s.stage_teen_ep - p.growth_ep
  END AS ep_to_next_stage
FROM pets p
JOIN species s ON s.id = p.species_id;

-- The admin review queue, with the kid and chore joined and a wait-time estimate.
CREATE VIEW v_claim_queue AS
SELECT
  c.id            AS claim_id,
  c.user_id,
  u.display_name  AS user_name,
  u.avatar_key,
  c.chore_id,
  ch.title        AS chore_title,
  ch.emoji        AS chore_emoji,
  ch.room_tag,
  c.points_total,
  c.deep_clean_claimed,
  c.sendback_count,
  c.local_day,
  c.submitted_at,
  c.status,
  CAST((julianday('now') - julianday(c.submitted_at)) * 24 * 60 AS INTEGER) AS waiting_minutes
FROM claims c
JOIN users u  ON u.id  = c.user_id
JOIN chores ch ON ch.id = c.chore_id
WHERE c.status = 'pending';

-- Secret code administration: redemption counts and a resolved status.
CREATE VIEW v_secret_code_status AS
SELECT
  c.id, c.code, c.label, c.location_note, c.hint, c.room_tag,
  c.cp_reward, c.ep_reward, c.sc_reward, c.draw_tickets_reward,
  c.redemption_mode, c.per_user_limit, c.max_redemptions,
  c.active, c.expires_at, c.created_at,
  COALESCE(r.redemption_count, 0) AS redemption_count,
  COALESCE(r.distinct_users, 0)   AS distinct_users,
  r.last_redeemed_at,
  CASE
    WHEN c.active = 0 THEN 'inactive'
    WHEN c.expires_at IS NOT NULL
         AND c.expires_at < strftime('%Y-%m-%dT%H:%M:%fZ','now') THEN 'expired'
    WHEN c.max_redemptions IS NOT NULL
         AND COALESCE(r.redemption_count, 0) >= c.max_redemptions THEN 'exhausted'
    ELSE 'redeemable'
  END AS status
FROM secret_codes c
LEFT JOIN (
  SELECT code_id,
         COUNT(*)                     AS redemption_count,
         COUNT(DISTINCT user_id)      AS distinct_users,
         MAX(redeemed_at)             AS last_redeemed_at
  FROM secret_code_redemptions
  GROUP BY code_id
) r ON r.code_id = c.id;

-- Pity counter: draws since the last blue-or-better. Drives the guaranteed-rare rule.
CREATE VIEW v_draw_pity AS
SELECT
  d.user_id,
  COUNT(*) AS draws_since_rare
FROM card_draws d
WHERE d.created_at > COALESCE((
        SELECT MAX(c2.created_at) FROM card_draws c2
        WHERE c2.user_id = d.user_id
          AND c2.rarity_rolled IN ('blue','gold','purple')
      ), '')
GROUP BY d.user_id;

-- Per-user, per-day claim roll-up. Callers filter on local_day (computed server-side
-- from the family timezone) rather than relying on this view to know what "today" is.
CREATE VIEW v_user_daily_summary AS
SELECT
  c.user_id,
  c.local_day,
  COUNT(*)                                                   AS claims_total,
  SUM(CASE WHEN c.status = 'approved' THEN 1 ELSE 0 END)     AS claims_approved,
  SUM(CASE WHEN c.status = 'pending'  THEN 1 ELSE 0 END)     AS claims_pending,
  SUM(CASE WHEN c.status = 'approved' THEN c.points_total ELSE 0 END) AS cp_earned_today,
  SUM(CASE WHEN c.status = 'sent_back' THEN 1 ELSE 0 END)    AS claims_sent_back
FROM claims c
GROUP BY c.user_id, c.local_day;


-- =====================================================================================
-- §38. SEED DATA
-- =====================================================================================

-- --- Tiers (retune with the points budget; thresholds are CP earned this month) -----
INSERT INTO tiers (key, label, min_cp_month, sort_order, allows_real_store, allows_daily_cashout, store_discount_pct, color_hex, perks_json) VALUES
  ('bronze',   'Bronze',   0,   1, 0, 0,  0, '#B08D57', '["digital store only","1 daily card draw"]'),
  ('silver',   'Silver',   100, 2, 1, 1,  0, '#A7B0BA', '["real-life store","daily cashout option","digital cosmetics"]'),
  ('gold',     'Gold',     250, 3, 1, 1,  5, '#E0B84C', '["real-life store","daily cashout","5% store discount"]'),
  ('platinum', 'Platinum', 500, 4, 1, 1, 10, '#7FD1DE', '["real-life store","daily cashout","10% store discount","exclusive cosmetics"]'),
  ('diamond',  'Diamond',  900, 5, 1, 1, 15, '#B39DFF', '["real-life store","daily cashout","15% store discount","mythic draw boost"]');

-- --- Config ------------------------------------------------------------------------
INSERT INTO config (key, value, value_type, is_secret, description) VALUES
  ('family.timezone',                  'America/Chicago', 'string', 0, 'IANA tz. ALL day/month boundaries derive from this — never UTC, never the client.'),
  ('family.name',                      'Wobbly Chores',   'string', 0, 'Display name in the app shell'),
  ('economy.ep_per_point',             '1',               'int',    0, 'Evolution Points granted per chore point'),
  ('economy.sc_per_point',             '1',               'int',    0, 'Store Coins granted per chore point'),
  ('economy.points_per_dollar',        '100',             'int',    0, 'Cash conversion: 100 CP = $1 (admin-configurable)'),
  ('tier.reset_mode',                  'soft',            'string', 0, 'soft = drop at most one tier/month; hard = reset to bronze'),
  ('tier.soft_reset_max_drop',         '1',               'int',    0, 'Max tiers lost in one monthly reset'),
  ('tier.grandfather_store_months',    '1',               'int',    0, 'Months of grandfathered real-store access after dropping below Silver'),
  ('penalty.recheck_pct',              '10',              'int',    0, 'Percent of held points deducted per send-back after the grace window'),
  ('penalty.free_sendbacks',           '2',               'int',    0, 'Send-backs allowed before penalties start'),
  ('penalty.max_sendbacks',            '3',               'int',    0, 'Send-backs before admin may cancel the claim'),
  ('claims.photo_proof_enabled',       '0',               'bool',   0, 'P1 = 0 (adult inspection only). Enables claim_photos in P2.'),
  ('claims.max_open_per_user',         '3',               'int',    0, 'Soft cap used by the UI; Kraken power raises it'),
  ('claims.deep_clean_requires_window','1',               'bool',   0, 'Deep clean is only claimable inside an admin-scheduled window'),
  ('codes.max_failed_attempts',        '50',               'int',    0, 'Failed secret-code entries allowed per window'),
  ('codes.attempt_window_minutes',     '30',              'int',    0, 'Window for the failed-attempt rate limit'),
  ('codes.attempt_retention_days',     '90',              'int',    0, 'How long attempt logs are kept for parent review'),
  ('draw.daily_free',                  '1',               'int',    0, 'Free draws per local day'),
  ('draw.daily_purchased_max',         '1',               'int',    0, 'Purchased draws allowed per local day'),
  ('draw.purchase_price_sc',           '25',              'int',    0, 'SC cost of one purchased draw'),
  ('draw.pity_threshold',              '10',              'int',    0, 'Guarantee blue-or-better within this many draws'),
  ('draw.bonus_five_small_threshold',  '5',               'int',    0, 'Small chores in one day that earn a bonus ticket'),
  ('pet.skeleton_after_hours',         '72',              'int',    0, 'Chore AND pet inactivity hours before skeleton mode (goofy, reversible)'),
  ('pet.hunger_decay_per_hour',        '1',               'int',    0, 'Hunger points lost per hour since last care'),
  ('pet.free_snack_per_day',           '1',               'int',    0, 'Free pet snacks per local day'),
  ('checkin.base_cp',                  '5',               'int',    0, 'Check-in chore points'),
  ('checkin.base_ep',                  '5',               'int',    0, 'Check-in Evolution Points'),
  ('checkin.streak_bonus_every',       '7',               'int',    0, 'Every Nth consecutive day grants a streak bonus'),
  ('checkin.streak_bonus_cp',          '15',              'int',    0, 'Streak bonus chore points'),
  ('streak.freeze_tokens_per_month',   '2',               'int',    0, 'Streak freezes granted each month (repair-friendly, never punitive)'),
  ('session.ttl_days',                 '30',              'int',    0, 'Absolute session lifetime'),
  ('session.idle_lock_seconds',        '90',              'int',    0, 'Grace window before the app re-locks on background'),
  ('admin.step_up_ttl_minutes',        '15',              'int',    0, 'How long an admin step-up approval stays valid'),
  ('auth.pin_min_length',              '6',               'int',    0, 'Minimum PIN length'),
  ('auth.pin_max_failures',            '5',               'int',    0, 'PIN failures before lockout'),
  ('auth.pin_lockout_minutes',         '15',              'int',    0, 'PIN lockout duration'),
  ('quiet_hours.start',                '20:00',           'string', 0, 'No pushes after this local time'),
  ('quiet_hours.end',                  '08:00',           'string', 0, 'No pushes before this local time'),
  ('store.cashout_mode_default',       'weekly',          'string', 0, 'Default payout schedule; Silver+ may request daily'),
  ('ai.enabled',                       '0',               'bool',   0, 'AI pet chat dormant until a provider is configured'),
  ('ai.base_url',                      '',                'string', 0, 'OpenAI-compatible base URL (e.g. Dialagram router)'),
  ('ai.model',                         '',                'string', 0, 'Model id selected from /v1/models'),
  ('ai.api_key',                       '',                'secret', 1, 'Encrypted at rest by the app layer'),
  ('ai.max_reply_chars',               '600',             'int',    0, 'Hard cap on pet reply length'),
  ('ai.log_retention_days',            '30',              'int',    0, 'Chat log retention window'),
  ('ai.disclosure_required',           '1',               'bool',   0, 'Server injects the "I am an AI" disclosure into every reply');

-- --- Rooms -------------------------------------------------------------------------
INSERT INTO room_bundles (id, room_tag, name, emoji, bonus_cp, bonus_ep, bonus_sc, reward_label) VALUES
  ('rb_living',   'living_room', 'Living Room', '🛋️', 25, 25, 25, 'Living Room Champion sticker'),
  ('rb_kitchen',  'kitchen',     'Kitchen',     '🍳', 25, 25, 25, 'Kitchen Champion sticker'),
  ('rb_bathroom', 'bathroom',    'Bathroom',    '🛁', 20, 20, 20, 'Sparkle Badge'),
  ('rb_bedroom',  'bedroom',     'Bedroom',     '🛏️', 20, 20, 20, 'Tidy Cave Badge'),
  ('rb_yard',     'yard',        'Yard',        '🌳', 30, 30, 30, 'Yard Boss sticker'),
  ('rb_laundry',  'laundry',     'Laundry',     '🧺', 15, 15, 15, 'Sock Master sticker');

-- --- Species roster (ORIGINAL creatures; style-alike only, never branded) ----------
INSERT INTO species (id, slug, display_name, family, rarity, is_starter, is_drawable, variant_of, svg_body_key, palette_key, power_key, power_description, stage_teen_ep, stage_adult_ep, stage_elite_ep, sort_order) VALUES
  -- Squishy-plush starters (white)
  ('sp_capybara',      'capybara',      'Capybara',       'squishy',    'white',  1, 1, NULL, 'body_round_large', 'pastel_brown', 'chill_boss',     '+5% Store Coins on room-bundle chores',            80,  240, 600, 10),
  ('sp_axolotl',       'axolotl',       'Axolotl',        'squishy',    'white',  1, 1, NULL, 'body_round_small', 'pastel_pink',  'regenerate',     'Once a month: restores points lost to a recheck penalty', 80, 240, 600, 11),
  ('sp_frog',          'frog',          'Frog',           'squishy',    'white',  1, 1, NULL, 'body_round_wide',  'pastel_green', 'lucky_leap',     'One card draw per week gets boosted rarity odds',  80,  240, 600, 12),
  ('sp_cat',           'cat',           'Cat',            'squishy',    'white',  1, 1, NULL, 'body_round_small', 'pastel_grey',  'nine_lives',     'One free streak repair per week',                  80,  240, 600, 13),
  ('sp_corgi',         'corgi',         'Corgi',          'squishy',    'white',  1, 1, NULL, 'body_round_long',  'pastel_tan',   'herder',         'Room-bundle bonus +5%',                            80,  240, 600, 14),
  ('sp_penguin',       'penguin',       'Penguin',        'squishy',    'white',  1, 1, NULL, 'body_round_small', 'ink_white',    'slippery',       'One missed check-in per week does not break the streak', 80, 240, 600, 15),
  ('sp_bunny',         'bunny',         'Bunny',          'squishy',    'white',  1, 1, NULL, 'body_round_tall',  'pastel_cream', NULL,              NULL,                                               80,  240, 600, 16),
  -- Brainrot-style originals (animal + object, original names)
  ('sp_sneaker_shark', 'sneaker-shark', 'Sneaker Shark',  'brainrot',   'white',  1, 1, NULL, 'body_shark',       'sneaker_blue', 'feeding_frenzy', 'Complete 3+ chores in one day for a frenzy bonus chest', 90, 260, 640, 17),
  ('sp_ballerina_mocha','ballerina-mocha','Ballerina Mocha','brainrot',  'white',  1, 1, NULL, 'body_humanoid',    'mocha_brown',  NULL,             NULL,                                               90,  260, 640, 18),
  ('sp_bananzi_chimp', 'bananzi-chimp', 'Bananzi Chimp',  'brainrot',   'white',  1, 1, NULL, 'body_chimp',       'banana_yellow', NULL,            NULL,                                               90,  260, 640, 19),
  -- Funny-ugly + dino starters
  ('sp_ugly_pug',      'ugly-pug',      'Ugly Pug',       'funny_ugly', 'white',  1, 1, NULL, 'body_pug',         'mottled_grey', NULL,             NULL,                                               80,  240, 600, 20),
  ('sp_t_rex',         't-rex',         'T-Rex',          'dino',       'white',  1, 1, NULL, 'body_dino',        'forest_green', 'stomp',          '+10% Evolution Points on deep-clean chores',       90,  260, 640, 21),
  -- Draw pool (blue / rare)
  ('sp_sloth',         'sloth',         'Sloth',          'draw_pool',  'blue',   0, 1, NULL, 'body_round_long',  'warm_grey',    'slow_steady',    'Freezes the streak for 2 days per month',          120, 320, 720, 30),
  ('sp_hamster',       'hamster',       'Hamster',        'draw_pool',  'blue',   0, 1, NULL, 'body_round_small', 'golden_brown', 'hoarder',        'Weekly Store Coin interest (+2% of balance)',      120, 320, 720, 31),
  ('sp_starfish',      'starfish',      'Starfish',       'draw_pool',  'blue',   0, 1, NULL, 'body_star',        'coral_pink',   NULL,             NULL,                                               120, 320, 720, 32),
  ('sp_snail',         'snail',         'Snail',          'draw_pool',  'blue',   0, 1, NULL, 'body_spiral',      'shell_violet', NULL,             NULL,                                               120, 320, 720, 33),
  ('sp_snake',         'snake',         'Snake',          'draw_pool',  'blue',   0, 1, NULL, 'body_coil',        'emerald',      NULL,             NULL,                                               120, 320, 720, 34),
  ('sp_blobfish',      'blobfish',      'Blobfish',       'draw_pool',  'blue',   0, 1, NULL, 'body_blob',        'pale_pink',    'deep_sea',       'Chores claimed on the last day of the month earn +15%', 120, 320, 720, 35),
  ('sp_googly_ghost',  'googly-ghost',  'Googly Ghost',   'draw_pool',  'blue',   0, 1, NULL, 'body_ghost',       'ghost_white',  NULL,             NULL,                                               120, 320, 720, 36),
  ('sp_slime_monster', 'slime-monster', 'Slime Monster',  'draw_pool',  'blue',   0, 1, NULL, 'body_slime',       'toxic_green',  NULL,             NULL,                                               120, 320, 720, 37),
  ('sp_top_hat_legs',  'top-hat-legs',  'Top Hat With Legs','draw_pool','blue',   0, 1, NULL, 'body_hat_legs',    'ink_black',    NULL,             NULL,                                               120, 320, 720, 38),
  ('sp_triceratops',   'triceratops',   'Triceratops',    'draw_pool',  'blue',   0, 1, NULL, 'body_trike',       'sand_green',   'shield',         'Absorbs one recheck penalty',                      120, 320, 720, 39),
  ('sp_stegosaurus',   'stegosaurus',   'Stegosaurus',    'draw_pool',  'blue',   0, 1, NULL, 'body_stego',       'moss_green',   'thorns',         'Deep-clean bonus applies to one normal chore per week', 120, 320, 720, 40),
  ('sp_wolf',          'wolf',          'Wolf',           'draw_pool',  'gold',   0, 1, NULL, 'body_wolf',        'slate_grey',   'pack_leader',    'Household bonus when every user completes their dailies', 150, 380, 820, 41),
  ('sp_fox',           'fox',           'Fox',            'draw_pool',  'gold',   0, 1, NULL, 'body_fox',         'rust_orange',  'sly_saver',      'Shop items cost 10% less on Sundays',              150, 380, 820, 42),
  -- Mythics (gold / purple)
  ('sp_dragon',        'dragon',        'Dragon',         'mythic',     'gold',   0, 1, NULL, 'body_dragon',      'royal_purple', 'hoard_fire',     'Bonus coins on the highest-point chore of the day', 200, 500, 1000, 50),
  ('sp_shadow_dragon', 'shadow-dragon', 'Shadow Dragon',  'mythic',     'purple', 0, 1, 'sp_dragon', 'body_dragon_shadow', 'shadow_black', 'hoard_fire', 'Bonus coins on the highest-point chore of the day', 220, 540, 1100, 51),
  ('sp_frost_dragon',  'frost-dragon',  'Frost Dragon',   'mythic',     'purple', 0, 1, 'sp_dragon', 'body_dragon_frost',  'ice_blue',     'hoard_fire', 'Bonus coins on the highest-point chore of the day', 220, 540, 1100, 52),
  ('sp_gold_dragon',   'gold-dragon',   'Gold Dragon',    'mythic',     'purple', 0, 1, 'sp_dragon', 'body_dragon_gold',   'gold_leaf',    'hoard_fire', 'Bonus coins on the highest-point chore of the day', 220, 540, 1100, 53),
  ('sp_phoenix',       'phoenix',       'Phoenix',        'mythic',     'purple', 0, 1, NULL, 'body_phoenix',     'flame_orange', 'rebirth',        'Instantly revives a skeleton pet, streak intact',  200, 500, 1000, 54),
  ('sp_kraken',        'kraken',        'Kraken',         'mythic',     'gold',   0, 1, NULL, 'body_kraken',      'deep_teal',    'eight_arms',     'Hold up to 2 extra claims in review',              200, 500, 1000, 55),
  ('sp_dire_wolf',     'dire-wolf',     'Dire Wolf',      'mythic',     'gold',   0, 1, NULL, 'body_dire_wolf',   'moon_grey',    'pack_of_two',    'Pack Leader effect doubled, works solo',           200, 500, 1000, 56),
  ('sp_void_axolotl',  'void-axolotl',  'Void Axolotl',   'mythic',     'purple', 0, 1, 'sp_axolotl', 'body_axolotl_void', 'void_black', 'between_worlds', 'Mystery chests can appear on check-in',           220, 540, 1100, 57),
  ('sp_golden_capybara','golden-capybara','Golden Capybara','mythic',    'purple', 0, 1, 'sp_capybara', 'body_round_large', 'gold_leaf',  'pure_aura',      '+5% on ALL Store Coins earned',                    220, 540, 1100, 58),
  ('sp_kitsune_fox',   'kitsune-fox',   'Kitsune Fox',    'mythic',     'gold',   0, 1, 'sp_fox',    'body_fox_multi',     'spirit_white', 'sly_saver',     'Shop items cost 10% less on Sundays',              200, 500, 1000, 59),
  ('sp_skele_t_rex',   'skele-t-rex',   'Skele-T-Rex',    'mythic',     'purple', 0, 1, 'sp_t_rex',  'body_dino_skeleton','bone_white',   'stomp',          '+10% Evolution Points on deep-clean chores',       220, 540, 1100, 60),
  -- Wave 2 draw pool (farm, arctic, jungle, desert, fantasy-light — art = roster-wave2.ts)
  ('sp_duck',          'duck',          'Duck',           'draw_pool',  'white',  0, 1, NULL, 'body_round_wide',  'sunny_yellow', 'waddle',         'Quack-boosts one chore per day',                 80,  240, 600,  61),
  ('sp_goat',          'goat',          'Goat',           'draw_pool',  'white',  0, 1, NULL, 'body_round_tall',  'cream_wool',   'headbutt',      'Cleats clutter into order: +10% on big chores',  80,  240, 600,  62),
  ('sp_puffin',        'puffin',        'Puffin',         'draw_pool',  'blue',   0, 1, NULL, 'body_round_small', 'arctic_splash', 'ice_breaker',   'One extra deep-clean window per month',          250, 750, 2000, 63),
  ('sp_toucan',        'toucan',        'Toucan',         'draw_pool',  'blue',   0, 1, NULL, 'body_round_long',  'tropic_pop',    'big_bill',      'Carries a very big to-do list',                  250, 750, 2000, 64),
  ('sp_fennec',        'fennec',        'Fennec Fox',     'draw_pool',  'blue',   0, 1, NULL, 'body_round_small', 'desert_sand',   'satellite_ears','Hears the snack drawer: +1 free snack on 5-day streaks', 250, 750, 2000, 65),
  ('sp_scorpion',      'scorpion',      'Scorpion',       'draw_pool',  'blue',   0, 1, NULL, 'body_round_large', 'amber_glow',    'pinch_proof',   'Blocks one send-back per week',                  250, 750, 2000, 66),
  ('sp_narwhal',       'narwhal',       'Narwhal',        'draw_pool',  'gold',   0, 1, NULL, 'body_blob',        'deep_sea',      'tusk_sweep',    'Spears dust bunnies: +25% deep-clean bonus',     500, 1500, 4000, 67),
  ('sp_unicorn',       'unicorn',       'Unicorn Foal',   'draw_pool',  'gold',   0, 1, NULL, 'body_round_large', 'candy_mane',    'sparkle_trail', 'One boosted draw per week',                      500, 1500, 4000, 68);

-- --- Starter cosmetics (free, so the dress-up screen is never empty) ---------------
INSERT INTO outfits (id, slug, name, category, layer_slot, applies_to, rarity, price_sc, is_consumable, svg_key, color_hex, store_visible, drawable, sort_order) VALUES
  ('of_hat_cap',      'cap',        'Backwards Cap', 'hat',   'head', 'both',  'white', 0,  0, 'acc_cap',       '#4C6EF5', 0, 1, 10),
  ('of_face_blush',   'blush',      'Blush',         'face',  'face', 'both',  'white', 0,  0, 'acc_blush',     '#FF9AA2', 0, 1, 11),
  ('of_aura_sparkle', 'sparkles',   'Sparkles',      'aura',  'aura', 'both',  'blue',  0,  0, 'fx_sparkle',    '#FFD43B', 0, 1, 12),
  ('of_house_castle', 'castle',     'Castle House',  'house', 'room', 'house', 'gold',  150,0, 'house_castle',  '#C8A2FF', 1, 0, 13),
  ('of_food_kibble',  'kibble',     'Pet Kibble',    'consumable','none','pet','white',5, 1, 'item_kibble',  '#B08968', 1, 0, 14);

PRAGMA user_version = 1;
