/**
 * Validate every generated pet GLB with the existing asset rules.
 * Usage: bun scripts/validate-assets.ts
 */
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const dir = join(import.meta.dir, '../client/public/assets/3d/pets')
const files = readdirSync(dir).filter((name) => name.endsWith('.glb')).sort()
if (files.length !== 8) {
  console.error(`FAIL: expected 8 pet GLBs, found ${files.length}`)
  process.exit(1)
}

let failed = 0
for (const name of files) {
  const result = spawnSync('bun', ['scripts/validate-asset.ts', join(dir, name), '--kind', 'pet'], {
    cwd: join(import.meta.dir, '..'),
    stdio: 'inherit',
  })
  if (result.status !== 0) failed += 1
}
if (failed) {
  console.error(`FAIL: ${failed} pet asset(s) failed validation`)
  process.exit(1)
}
console.log(`PASS: ${files.length} pet GLBs validated`)
