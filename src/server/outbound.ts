import 'server-only'
import { db, must } from './db'
import { buildMessage, sendMessage, WhatsAppError } from './whatsapp/client'
import { getWhatsAppConfig, isAllowed } from './whatsapp/config'
import type { Channel, Reply } from '@/lib/types'

const MAX_ATTEMPTS = 6
const WINDOW_MS = 24 * 3600_000

export interface OutboundInput {
  clinicId: string; conversationId: string; author: 'ai' | 'staff' | 'system'; idempotencyKey: string
  reply?: Reply; template?: { message: Record<string, unknown>; body: string }
  sentBy?: string; engine?: string; latencyMs?: number
}
export interface OutboundResult { id: string; status: string; error?: string }

/** Persists first, then sends, so a crash can never lose a reply; the unique key stops repeats. */
export async function sendOutbound(input: OutboundInput): Promise<OutboundResult> {
  const message = input.template?.message ?? buildMessage(input.reply!)
  const body = input.template?.body ?? input.reply!.text
  const ins = await db().from('messages').insert({
    clinic_id: input.clinicId, conversation_id: input.conversationId, direction: 'outbound', author: input.author,
    kind: input.template ? 'template' : message.type === 'interactive' ? 'interactive' : 'text', body, payload: message,
    idempotency_key: input.idempotencyKey, status: 'sending', next_attempt_at: new Date(Date.now() + 120_000).toISOString(),
    sent_by: input.sentBy ?? null, engine: input.engine ?? null, latency_ms: input.latencyMs ?? null,
  }).select('id').single()
  if (ins.error?.code === '23505') {
    const prev = must(await db().from('messages').select('id,status').eq('idempotency_key', input.idempotencyKey).single())
    return prev
  }
  const { id } = must(ins)
  await db().from('conversations').update({ last_message_at: new Date().toISOString(), last_message_preview: body.replace(/\s+/g, ' ').slice(0, 120) }).eq('id', input.conversationId)
  return deliver(id)
}

/** One delivery attempt (plus a single immediate retry for blips); schedules backoff for the rest. */
export async function deliver(messageId: string): Promise<OutboundResult> {
  const m = must(await db().from('messages').select('id,clinic_id,payload,attempts,kind,conversations(channel,last_inbound_at,patients(wa_id,is_synthetic))').eq('id', messageId).single()) as any
  const conv = m.conversations as { channel: Channel; last_inbound_at: string | null; patients: { wa_id: string; is_synthetic: boolean } }
  const finish = async (patch: Record<string, unknown>, error?: string) => {
    must(await db().from('messages').update({ next_attempt_at: null, ...patch }).eq('id', m.id).select('id'))
    return { id: m.id, status: patch.status as string, error }
  }
  if (conv.channel === 'simulator') {
    const now = new Date().toISOString()
    return finish({ status: 'delivered', attempts: 1, sent_at: now, delivered_at: now })
  }
  const fail = (code: string, detail: string) => finish({ status: 'failed', attempts: m.attempts + 1, error_code: code, error_detail: detail }, detail)
  if (conv.patients.is_synthetic) return fail('synthetic', 'This is a synthetic demo patient; no real message is sent.')
  const cfg = await getWhatsAppConfig(m.clinic_id)
  if (!isAllowed(cfg, conv.patients.wa_id)) return fail('not_allowlisted', 'This number is not on the demo recipient allowlist.')
  // Free-form messages are only permitted within 24 hours of the patient's last message.
  if (m.kind !== 'template' && !inServiceWindow(conv.last_inbound_at)) return fail('window_closed', 'The 24-hour messaging window has closed; an approved template is required.')

  let attempts = m.attempts as number
  for (let quick = 0; ; quick++) {
    attempts++
    try {
      const waId = await sendMessage(cfg, conv.patients.wa_id, m.payload)
      return await finish({ status: 'sent', attempts, wa_message_id: waId, sent_at: new Date().toISOString(), error_code: null, error_detail: null })
    } catch (e) {
      if (!(e instanceof WhatsAppError)) throw e
      if (e.retryable && attempts < MAX_ATTEMPTS) {
        if (quick === 0 && !e.retryAfterMs) { await new Promise((r) => setTimeout(r, 800)); continue }
        const delay = e.retryAfterMs ?? Math.min(15_000 * 2 ** (attempts - 1), 30 * 60_000) * (0.8 + Math.random() * 0.4)
        return finish({ status: 'queued', attempts, error_code: e.code, error_detail: e.message, next_attempt_at: new Date(Date.now() + delay).toISOString() }, e.message)
      }
      return finish({ status: 'failed', attempts, error_code: e.code, error_detail: e.message }, e.message)
    }
  }
}

export const inServiceWindow = (lastInboundAt: string | null) => Boolean(lastInboundAt && Date.now() - new Date(lastInboundAt).getTime() < WINDOW_MS - 60_000)

export async function retryDueMessages(): Promise<number> {
  const due = must(await db().rpc('claim_outbound_messages', { p_limit: 20 })) as { id: string }[]
  for (const m of due) await deliver(m.id)
  return due.length
}
