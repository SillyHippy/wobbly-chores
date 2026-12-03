/**
 * Kid-facing marks for secret-code slips. Unicode only — the same pictures the
 * rest of the app already uses. No downloaded or paid icon set.
 */
import type { Database } from 'bun:sqlite'

export const CODE_ICONS = [
  { key: 'cushion', emoji: '🛋️', label: 'Cushion' },
  { key: 'plant', emoji: '🪴', label: 'Plant' },
  { key: 'window', emoji: '🪟', label: 'Window' },
  { key: 'book', emoji: '📚', label: 'Book' },
  { key: 'star', emoji: '⭐', label: 'Star' },
  { key: 'key', emoji: '🔑', label: 'Key' },
  { key: 'moon', emoji: '🌙', label: 'Moon' },
  { key: 'sun', emoji: '☀️', label: 'Sun' },
  { key: 'leaf', emoji: '🍃', label: 'Leaf' },
  { key: 'lamp', emoji: '💡', label: 'Lamp' },
  { key: 'sock', emoji: '🧦', label: 'Sock' },
  { key: 'cup', emoji: '🥤', label: 'Cup' },
] as const

export type CodeIconKey = (typeof CODE_ICONS)[number]['key']

const KEYS = new Set<string>(CODE_ICONS.map((icon) => icon.key))

export function isCodeIcon(value: unknown): value is CodeIconKey {
  return typeof value === 'string' && KEYS.has(value)
}

export function codeIcon(key: unknown) {
  return CODE_ICONS.find((icon) => icon.key === key) ?? CODE_ICONS[4]
}

/** Stable pick so two different words usually get two different pictures. */
export function iconForCode(code: string): CodeIconKey {
  let n = 0
  for (const char of code) n = (n + char.charCodeAt(0)) % CODE_ICONS.length
  return CODE_ICONS[n]!.key
}

const VIEW_SQL = `
CREATE VIEW v_secret_code_status AS
SELECT
  c.id, c.code, c.label, c.location_note, c.hint, c.room_tag, c.icon_key,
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
) r ON r.code_id = c.id`

/** Adds icon_key and rebuilds the status view. Safe to run on every boot. */
export function ensureCodeIcons(db: Database): void {
  const table = db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'secret_codes'").get()
  if (!table) return
  const cols = db.query("PRAGMA table_info('secret_codes')").all() as Array<{ name: string }>
  if (!cols.some((col) => col.name === 'icon_key')) {
    db.exec("ALTER TABLE secret_codes ADD COLUMN icon_key TEXT NOT NULL DEFAULT 'star'")
  }
  db.exec('DROP VIEW IF EXISTS v_secret_code_status')
  db.exec(VIEW_SQL)
}
