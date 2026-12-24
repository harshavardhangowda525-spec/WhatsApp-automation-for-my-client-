import 'server-only'
import { createSign } from 'node:crypto'
import { db, must } from '../db'
import { env } from '../env'

/** Optional one-way sync to Google Calendar through a service account. Our database stays the
 *  source of truth; events carry the reference, service and doctor but no patient identity. */
export const calendarConfigured = () => Boolean(env.google.email && env.google.privateKey && env.google.calendarId)

let token: { value: string; exp: number } | undefined
async function accessToken(): Promise<string> {
  if (token && token.exp > Date.now() + 60_000) return token.value
  const now = Math.floor(Date.now() / 1000)
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({ iss: env.google.email, scope: 'https://www.googleapis.com/auth/calendar.events', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`
  const signature = createSign('RSA-SHA256').update(unsigned).sign(env.google.privateKey!).toString('base64url')
  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }), signal: AbortSignal.timeout(10_000) })
  const j: any = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`Google sign-in failed: ${j.error_description ?? j.error ?? res.status}`)
  token = { value: j.access_token, exp: Date.now() + j.expires_in * 1000 }
  return token.value
}
async function api(method: string, path: string, body?: unknown): Promise<{ status: number; body: any }> {
  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(env.google.calendarId!)}/${path}`, {
    method, headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10_000),
  })
  return { status: res.status, body: await res.json().catch(() => ({})) }
}
export async function checkCalendar(): Promise<void> {
  const r = await api('GET', 'events?maxResults=1')
  if (r.status !== 200) throw new Error(r.body.error?.message ?? `Google returned ${r.status}`)
}

/** Environment credentials belong to the default clinic only. */
export async function syncCalendar(): Promise<number> {
  if (!calendarConfigured()) return 0
  const clinic = (await db().from('clinics').select('id,name,timezone').eq('slug', process.env.DEFAULT_CLINIC_SLUG?.trim() || 'infinity-demo-clinic').maybeSingle()).data
  if (!clinic) return 0
  const rows = must(await db().from('appointments').select('id,booking_ref,starts_at,ends_at,status,updated_at,doctors(name),services(name)').eq('clinic_id', clinic.id).eq('calendar_sync_status', 'pending').limit(20)) as any[]
  for (const a of rows) {
    const id = a.id.replace(/-/g, '')
    let status = 'synced'
    try {
      if (a.status === 'cancelled') {
        const r = await api('DELETE', `events/${id}`)
        if (![204, 404, 410].includes(r.status)) throw new Error(r.body.error?.message ?? String(r.status))
      } else {
        const event = { id, status: 'confirmed', summary: `${a.booking_ref}: ${a.services.name}, ${a.doctors.name}`, start: { dateTime: a.starts_at, timeZone: clinic.timezone }, end: { dateTime: a.ends_at, timeZone: clinic.timezone } }
        let r = await api('PUT', `events/${id}`, event)
        if (r.status === 404) r = await api('POST', 'events', event)
        if (r.status >= 300) throw new Error(r.body.error?.message ?? String(r.status))
      }
    } catch (e) { status = 'error'; console.error(`[calendar] ${a.booking_ref}: ${(e as Error).message}`) }
    // Only clear the flag if nothing changed while we were syncing.
    await db().from('appointments').update({ calendar_sync_status: status, calendar_event_id: id }).eq('id', a.id).eq('updated_at', a.updated_at)
  }
  return rows.length
}
