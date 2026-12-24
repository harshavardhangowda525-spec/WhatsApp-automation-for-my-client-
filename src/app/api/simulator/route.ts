import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { currentMember } from '@/server/auth'
import { db, must, rateLimit } from '@/server/db'
import { drainEvents } from '@/server/engine/pipeline'
import { sendDueNotifications } from '@/server/jobs/notifications'
import { enqueue } from '@/server/whatsapp/webhook'

export const runtime = 'nodejs'
export const maxDuration = 60
const Body = z.union([
  z.strictObject({ who: z.enum(['a', 'b']), text: z.string().trim().min(1).max(1000), interactive_id: z.string().max(256).optional() }),
  z.strictObject({ who: z.enum(['a', 'b']), reset: z.literal(true) }),
])

/** Runs a synthetic patient through the same queue, engine and database as real WhatsApp traffic.
 *  Only the final delivery step differs. */
export async function POST(req: Request) {
  const m = await currentMember()
  if (!m) return Response.json({ error: 'Not signed in' }, { status: 401 })
  if (req.headers.get('sec-fetch-site') && req.headers.get('sec-fetch-site') !== 'same-origin') return Response.json({ error: 'Forbidden' }, { status: 403 })
  const b = Body.safeParse(await req.json().catch(() => null))
  if (!b.success) return Response.json({ error: 'Invalid message' }, { status: 400 })
  if (!(await rateLimit(`sim:${m.userId}`, 60, 60))) return Response.json({ error: 'Too many messages. Wait a minute.' }, { status: 429 })
  const wa = `sim-${m.userId.slice(0, 8)}-${b.data.who}`
  if ('reset' in b.data) {
    const p = (await db().from('patients').select('id').eq('clinic_id', m.clinicId).eq('wa_id', wa).maybeSingle()).data
    if (p) must(await db().rpc('erase_patient', { p_clinic: m.clinicId, p_patient: p.id, p_staff: m.userId }))
  } else {
    const id = `sim.${randomUUID()}`
    await enqueue([{ clinic_id: m.clinicId, event_key: id, kind: 'message', sender_key: `${m.clinicId}:${wa}`, payload: { channel: 'simulator', wa_id: wa, profile_name: `Simulator patient ${b.data.who.toUpperCase()}`, message_id: id, at: new Date().toISOString(), type: b.data.interactive_id ? 'interactive' : 'text', text: b.data.text, interactive_id: b.data.interactive_id } }])
    await drainEvents(30_000)
    await sendDueNotifications()
  }
  return Response.json(await thread(m.clinicId, wa))
}
export async function GET(req: Request) {
  const m = await currentMember()
  if (!m) return Response.json({ error: 'Not signed in' }, { status: 401 })
  const who = new URL(req.url).searchParams.get('who') === 'b' ? 'b' : 'a'
  return Response.json(await thread(m.clinicId, `sim-${m.userId.slice(0, 8)}-${who}`))
}
async function thread(clinicId: string, wa: string) {
  const c = (await db().from('conversations').select('id,ai_paused,patients!inner(wa_id)').eq('clinic_id', clinicId).eq('channel', 'simulator').eq('patients.wa_id', wa).maybeSingle()).data
  if (!c) return { messages: [], paused: false }
  const messages = must(await db().from('messages').select('id,direction,author,body,payload,status,engine,latency_ms,created_at').eq('conversation_id', c.id).order('created_at', { ascending: false }).limit(80))
  return { messages: messages.reverse(), paused: c.ai_paused, conversationId: c.id }
}
