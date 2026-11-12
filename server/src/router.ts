/**
 * Tiny regex router + shared request context.
 */
import type { Database } from 'bun:sqlite'
import type { AuthContext } from './auth'

export interface Ctx {
  db: Database
  req: Request
  url: URL
  requestId: string
  params: Record<string, string>
  body: Record<string, any>
  auth: AuthContext | null
  localDay: string
  monthKey: string
  tz: string
  ip: string | null
  userAgent: string | null
}

export type Handler = (ctx: Ctx) => Response | Promise<Response>

export interface Route {
  method: string
  /** The declared path template, e.g. `/api/v1/claims/:id/approve`. */
  path: string
  pattern: RegExp
  keys: string[]
  public?: boolean
  /**
   * Parent-only (admin / co-admin). Enforced centrally in app.ts BEFORE the handler
   * runs, so a child session is refused even if a handler forgets requireRole.
   */
  parent?: boolean
  handler: Handler
}

export function route(
  method: string,
  path: string,
  handler: Handler,
  opts: { public?: boolean; parent?: boolean } = {},
): Route {
  const keys: string[] = []
  const src = path
    .split('/')
    .map((part) => {
      if (part.startsWith(':')) {
        keys.push(part.slice(1))
        return '([^/]+)'
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    })
    .join('/')
  return { method, path, pattern: new RegExp(`^${src}/?$`), keys, public: opts.public, parent: opts.parent, handler }
}
