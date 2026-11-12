#!/usr/bin/env bun
/**
 * VPS operator invite (same power as the setup code: only someone on the VPS can run it).
 * Used for QA on the live app without touching the owner's account, or when a parent
 * cannot open the People screen.
 *
 *   DB_PATH=.../data/chores.db bun scripts/household-invite.ts --role member|coadmin [--user u_id] [--name "Suggested"] [--out /path/file]
 *
 * The one-use code is written to a 0600 file (default: INVITE-<id>.txt beside the DB);
 * only the path and invite id are printed. Never the code.
 */
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { closeDb, getDb, resolveDbPath } from '../server/src/db'
import { getHousehold, hashCode, randomCode } from '../server/src/household'
import { audit } from '../server/src/economy'

function arg(name: string): string | null {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : null
}

const role = arg('role') === 'coadmin' ? 'coadmin' : 'member'
const userId = arg('user')
const name = arg('name')
const db = getDb()
if (!getHousehold(db)) {
  console.error('No household row; start the server once so the migration runs.')
  process.exit(1)
}
if (userId) {
  const u = db.query('SELECT role FROM users WHERE id = ? AND deleted_at IS NULL').get(userId) as { role: string } | null
  if (!u || u.role === 'admin' || u.role !== role) {
    console.error('That user does not exist, is the owner, or has a different role.')
    process.exit(1)
  }
}
const code = randomCode(3)
const id = `inv_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
const now = new Date().toISOString()
const expires = new Date(Date.now() + 24 * 3_600_000).toISOString()
if (userId) db.query('UPDATE invites SET canceled_at = ? WHERE user_id = ? AND used_at IS NULL AND canceled_at IS NULL').run(now, userId)
db.query(
  `INSERT INTO invites (id, code_hash, role, user_id, purpose, suggested_name, created_by, created_at, expires_at)
   VALUES (?, ?, ?, ?, 'join', ?, 'system:ops', ?, ?)`,
).run(id, hashCode(code), role, userId, name, now, expires)
audit(db, { actorId: null, actorRole: 'system', action: 'people.invite_created', entityType: 'invite', entityId: id, after: { role, userId, via: 'ops-script' }, localDay: now.slice(0, 10) })
const out = arg('out') || join(dirname(resolveDbPath()), `INVITE-${id}.txt`)
writeFileSync(out, `${code}\n`, { mode: 0o600 })
console.log(`Invite ${id} (${role}, 24h, one use) written to ${out} (0600).`)
closeDb()
