/**
 * Wobbly Chores API — Bun entrypoint.
 *
 *   HOST=127.0.0.1 PORT=3188 DB_PATH=./data/chores.db bun server/src/index.ts
 */
import { handleRequest } from './app'
import { getDb, resolveDbPath } from './db'
import { withSecurityHeaders } from './http'

const HOST = process.env.HOST || '127.0.0.1'
const PORT = Number(process.env.PORT || 3188)

export { handleRequest }

if (import.meta.main) {
  // Fail fast (and load schema/seed) before accepting traffic.
  getDb()

  const server = Bun.serve({
    hostname: HOST,
    port: PORT,
    fetch: handleRequest,
    error(err) {
      console.error('[server] unhandled', err)
      return withSecurityHeaders(new Response(
        JSON.stringify({
          error: { code: 'INTERNAL', message: 'Something went wrong on our side.', details: null, requestId: null },
          data: null,
        }),
        { status: 500, headers: { 'content-type': 'application/json; charset=utf-8' } },
      ))
    },
  })

  console.log(`[server] Wobbly Chores v1 listening on http://${server.hostname}:${server.port}`)
  console.log(`[server] db: ${resolveDbPath()}`)
}


