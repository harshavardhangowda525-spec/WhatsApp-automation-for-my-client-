import 'server-only'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { env } from './env'

let client: SupabaseClient | undefined

/** Service-role client. Bypasses RLS: callers must scope every query by clinic_id. */
export function db(): SupabaseClient {
  return (client ??= createClient(env.supabaseUrl, env.supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  }))
}

/** Unwraps a Supabase result, turning errors into exceptions without echoing row data. */
export function must<T>(res: { data: T; error: { message: string; code?: string } | null }): NonNullable<T> {
  if (res.error) throw new Error(`Database error ${res.error.code ?? ''}: ${res.error.message}`)
  return res.data as NonNullable<T>
}

export async function rateLimit(key: string, windowSeconds: number, max: number): Promise<boolean> {
  return must(await db().rpc('hit_rate_limit', { p_key: key, p_window_seconds: windowSeconds, p_max: max })) as boolean
}
