import 'server-only'
import { attachDatabasePool } from '@vercel/functions'
import { Pool } from 'pg'
import { env } from './env'
import { Db, type DbError } from './query'

// On globalThis so that Next.js bundles share one pool, and development reloads do not leak pools.
const shared = globalThis as { __pool?: Pool }
export function pool(): Pool {
  if (shared.__pool) return shared.__pool
  const p = new Pool({ connectionString: env.databaseUrl, max: 8, idleTimeoutMillis: 20_000, connectionTimeoutMillis: 15_000 })
  // Neon closes idle connections when it suspends; the pool simply opens new ones.
  p.on('error', (e) => console.warn(`[db] idle connection closed: ${e.message}`))
  attachDatabasePool(p) // on Vercel, closes idle connections before a function is frozen; elsewhere it does nothing
  return (shared.__pool = p)
}

const server = new Db((fn) => fn(pool()))
/** Full access, bypassing row level security: callers must scope every query by clinic_id. */
export const db = () => server

/** Access as one staff member: Postgres applies the row level security policies. */
export function dbAs(userId: string | null): Db {
  if (userId && !/^[0-9a-f-]{36}$/.test(userId)) throw new Error('Invalid user')
  return new Db(async (fn) => {
    const c = await pool().connect(); let broken = false
    try {
      await c.query(`begin; set local role app_staff; select set_config('app.user_id', '${userId ?? ''}', true)`)
      const r = await fn(c); await c.query('commit'); return r
    } catch (e) { await c.query('rollback').catch(() => { broken = true }); throw e } finally { c.release(broken) }
  })
}

/** Unwraps a result, turning errors into exceptions without echoing row data. */
export function must<T>(res: { data: T; error: DbError | null }): NonNullable<T> {
  if (res.error) throw new Error(`Database error ${res.error.code ?? ''}: ${res.error.message}`)
  return res.data as NonNullable<T>
}

export async function rateLimit(key: string, windowSeconds: number, max: number): Promise<boolean> {
  return must(await db().rpc('hit_rate_limit', { p_key: key, p_window_seconds: windowSeconds, p_max: max })) as boolean
}
