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
  pattern: RegExp
  keys: string[]
  public?: boolean
  handler: Handler
}

export function route(
  method: string,
  path: string,
  handler: Handler,
  opts: { public?: boolean } = {},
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
  return { method, pattern: new RegExp(`^${src}/?$`), keys, public: opts.public, handler }
}
