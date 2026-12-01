/**
 * Rollout flags shared by the signed-in client and the owner Settings screen.
 *
 * Defaults are inserted on every boot with INSERT OR IGNORE so existing
 * households gain the flags without a table migration and retain any value
 * they have already set.
 */
import type { Database } from 'bun:sqlite'
import { requireAuth } from './auth'
import { getConfig } from './economy'
import { jsonResponse } from './http'
import { route, type Route } from './router'

export const FEATURE_FLAG_DEFAULTS = [
  ['ui.v2', '0', 'bool', 'Use the refreshed family UI.'],
  ['ui.gallery', '0', 'bool', 'Allow grown-ups to inspect the component gallery.'],
  ['engine3d.enabled', '0', 'bool', 'Enable the Three.js pet and house renderer.'],
  ['engine3d.species', '', 'string', 'Comma-separated species IDs enabled for 3D.'],
  ['house.v2', '0', 'bool', 'Enable the multi-room house experience.'],
  ['chores.steps_v2', '0', 'bool', 'Enable the step-by-step chore experience.'],
  ['push.enabled', '0', 'bool', 'Enable web push delivery.'],
  ['pets.social', '0', 'bool', 'Enable pet-to-pet interactions.'],
  ['avatar.ragdoll', '0', 'bool', 'Enable the 3D ragdoll avatar.'],
] as const

export function ensureFeatureFlags(db: Database): void {
  const insert = db.query(
    `INSERT OR IGNORE INTO config (key, value, value_type, is_secret, description, updated_at)
     VALUES (?, ?, ?, 0, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))`,
  )
  const tx = db.transaction(() => {
    for (const [key, value, valueType, description] of FEATURE_FLAG_DEFAULTS) {
      insert.run(key, value, valueType, description)
    }
  })
  tx()
}

function publicFlags(db: Database): Record<string, boolean | string> {
  const flags: Record<string, boolean | string> = {}
  for (const [key, defaultValue] of FEATURE_FLAG_DEFAULTS) {
    const value = getConfig(db, key, defaultValue)
    flags[key] = key === 'engine3d.species' ? value : value === '1'
  }
  return flags
}

export const flagRoutes: Route[] = [
  route('GET', '/api/v1/config/flags', (ctx) => {
    requireAuth(ctx)
    return jsonResponse(publicFlags(ctx.db), ctx.requestId)
  }),
]
