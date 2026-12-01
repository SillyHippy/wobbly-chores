/**
 * Each client test file gets its own process, like separate browser contexts.
 * The existing DOM suites temporarily replace globals and import singleton app
 * modules; sharing those across suites made results depend on filesystem order.
 * No tests are skipped and any assertion, uncaught error or timeout fails.
 */
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const client = fileURLToPath(new URL('../client/', import.meta.url))
const files = [...new Bun.Glob('src/**/*.test.ts').scanSync({ cwd: client })].sort()
if (!files.length) throw new Error('No client test files found')
let passed = 0
const failures: string[] = []
for (const file of files) {
  const result = spawnSync(process.execPath, ['test', file], {
    cwd: client,
    encoding: 'utf8',
    timeout: 60_000,
    maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, NODE_ENV: 'test' }
  })
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`
  const count = Number(output.match(/^\s*(\d+) pass\s*$/m)?.[1] ?? 0)
  passed += count
  if (result.status !== 0 || result.error || !count) {
    failures.push(file)
    console.error(`FAIL ${file}\n${result.error?.message ?? ''}\n${output}`)
  } else {
    console.log(`PASS ${file}: ${count}`)
  }
}
console.log(`Client: ${passed} passed across ${files.length} isolated files; ${failures.length} failed files`)
if (failures.length) process.exit(1)
