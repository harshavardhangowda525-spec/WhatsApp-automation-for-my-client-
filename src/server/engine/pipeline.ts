import 'server-only'
import type { Conversation, FlowState, Lang, Patient, Reply } from '@/lib/types'
import { aiReply } from '../ai/agent'
import { selectProviders, type ChatMessage } from '../ai/providers'
import { getClinicContext } from '../clinic'
import { db, must, rateLimit } from '../db'
import { sendOutbound } from '../outbound'
import { markRead } from '../whatsapp/client'
import { getWhatsAppConfig } from '../whatsapp/config'
import type { MessageEvent, StatusEvent } from '../whatsapp/webhook'
import { builtinReply } from './builtin'
import { closePending, commit, escalate, handleTap, menuButtons, propose, type Turn } from './flow'
import { t } from './i18n'
import { asksHuman, asksMedicalAdvice, detectEmergency, detectLanguage, isComplaint, isDataRequest, normalize, optCommand, parseName, redact, requestedLanguage, yesNo } from './nlu'

const MAX_ATTEMPTS = 5
const STATE_TTL_MS = 6 * 3600_000
const HISTORY = 12

interface EventRow { id: string; clinic_id: string; kind: 'message' | 'status'; payload: MessageEvent | StatusEvent; attempts: number }

/** Processes queued events until none are ready or the time budget runs out. */
export async function drainEvents(budgetMs = 45_000): Promise<number> {
  const end = Date.now() + budgetMs
  let n = 0
  while (Date.now() < end) {
    const batch = must(await db().rpc('claim_webhook_events', { p_limit: 5 })) as EventRow[]
    if (!batch.length) break
    await Promise.all(batch.map(processEvent))
    n += batch.length
  }
  return n
}

export async function processEvent(ev: EventRow): Promise<void> {
  const done = (patch: Record<string, unknown>) => db().from('webhook_events').update(patch).eq('id', ev.id).then((r) => must({ ...r, data: r.data ?? [] }))
  try {
    if (ev.kind === 'status') await applyStatus(ev.payload as StatusEvent, ev.attempts)
    else await handleMessage(ev)
    await done({ status: 'done', payload: null, processed_at: new Date().toISOString(), last_error: null })
  } catch (e) {
    const err = (e as Error).message.slice(0, 300)
    console.error(`[events] ${ev.id} attempt ${ev.attempts} failed: ${err}`)
    if (ev.attempts < MAX_ATTEMPTS) {
      await done({ status: 'pending', last_error: err, next_attempt_at: new Date(Date.now() + 5000 * 2 ** (ev.attempts - 1)).toISOString() })
    } else {
      await done({ status: 'failed', last_error: err, payload: null, processed_at: new Date().toISOString() })
      if (ev.kind === 'message') await giveUp(ev).catch((x) => console.error(`[events] ${ev.id} fallback failed: ${(x as Error).message}`))
    }
  }
}

/** After repeated failure the patient still gets an honest answer and staff are alerted. */
async function giveUp(ev: EventRow): Promise<void> {
  const m = ev.payload as MessageEvent
  const turn = await openTurn(ev, m)
  await escalate(turn, 'booking_failure', 'A message could not be processed automatically')
  await sendOutbound({ clinicId: ev.clinic_id, conversationId: turn.conv.id, author: 'system', idempotencyKey: `evt:${ev.id}`, reply: { text: t('booking_error', turn.lang) }, engine: 'flow' })
}

const RANK = { sent: 1, delivered: 2, read: 3, failed: 4 } as const
async function applyStatus(s: StatusEvent, attempts: number): Promise<void> {
  const m = (await db().from('messages').select('id,status').eq('wa_message_id', s.message_id).maybeSingle()).data
  if (!m) {
    // The status can overtake our own write of the message id; retry shortly, then drop it.
    if (attempts < 3) throw new Error('status arrived before its message')
    return
  }
  const patch: Record<string, unknown> = {}
  if (s.status === 'delivered') patch.delivered_at = s.at
  if (s.status === 'read') patch.read_at = s.at
  if (s.status === 'failed') { patch.error_code = s.error_code ?? 'unknown'; patch.error_detail = s.error_detail ?? '' }
  if (RANK[s.status] > (RANK[m.status as keyof typeof RANK] ?? 0)) patch.status = s.status
  if (Object.keys(patch).length) must(await db().from('messages').update(patch).eq('id', m.id).select('id'))
}

async function openTurn(ev: EventRow, m: MessageEvent): Promise<Turn> {
  const ctx = await getClinicContext(ev.clinic_id)
  const patient = must(await db().from('patients').upsert(
    { clinic_id: ev.clinic_id, wa_id: m.wa_id, ...(m.profile_name ? { profile_name: m.profile_name } : {}), ...(m.channel === 'simulator' ? { is_synthetic: true } : {}) },
    { onConflict: 'clinic_id,wa_id' }).select('*').single()) as Patient
  const conv = must(await db().from('conversations').upsert({ clinic_id: ev.clinic_id, patient_id: patient.id, channel: m.channel }, { onConflict: 'clinic_id,patient_id,channel' }).select('*').single()) as Conversation
  const state: FlowState = conv.state?.at && Date.now() - conv.state.at < STATE_TTL_MS ? conv.state : {}
  const lang: Lang = m.type === 'text' ? detectLanguage(m.text, conv.language ?? patient.preferred_language, ctx.ai.supported_languages) : conv.language ?? patient.preferred_language ?? ctx.ai.supported_languages[0]
  const pending = (await db().from('pending_actions').select('*').eq('conversation_id', conv.id).eq('status', 'open').gt('expires_at', new Date().toISOString()).maybeSingle()).data
  return { ctx, patient, conv, state, lang, eventId: ev.id, text: m.text, source: m.channel === 'simulator' ? 'simulator' : 'whatsapp_ai', pending }
}

async function handleMessage(ev: EventRow): Promise<void> {
  const started = Date.now()
  const m = ev.payload as MessageEvent
  // Already answered in an earlier attempt that crashed before being marked done.
  if ((await db().from('messages').select('id').eq('idempotency_key', `evt:${ev.id}`).maybeSingle()).data) return

  const turn = await openTurn(ev, m)
  const { conv, patient, ctx } = turn
  const ins = await db().from('messages').insert({ clinic_id: ev.clinic_id, conversation_id: conv.id, direction: 'inbound', author: 'patient', kind: m.type, body: m.text, wa_message_id: m.message_id })
  if (ins.error && ins.error.code !== '23505') throw new Error(ins.error.message)
  must(await db().from('conversations').update({
    last_inbound_at: m.at, last_message_at: new Date().toISOString(), last_message_preview: m.text.slice(0, 120), language: turn.lang,
    ...(ins.error ? {} : { unread_count: conv.unread_count + 1 }), ...(conv.status === 'closed' ? { status: 'open' } : {}),
  }).eq('id', conv.id).select('id'))
  if (patient.preferred_language !== turn.lang) await db().from('patients').update({ preferred_language: turn.lang }).eq('id', patient.id)
  if (m.channel === 'whatsapp') void getWhatsAppConfig(ev.clinic_id).then((c) => markRead(c, m.message_id, ctx.ai.auto_reply_enabled && !heldByStaff(conv))).catch(() => {})

  const out = await respond(turn, m)
  must(await db().from('conversations').update({ state: { ...turn.state, at: Date.now() } }).eq('id', conv.id).select('id'))
  if (!out) return
  let { reply } = out
  if (!patient.notice_sent_at && out.engine !== 'safety') {
    const notice = [ctx.clinic.is_demo ? t('demo_notice', turn.lang) : '', t('privacy', turn.lang)].filter(Boolean).join('\n')
    if (reply.text.length + notice.length < 1000) {
      reply = { ...reply, text: `${reply.text}\n\n_${notice.replace(/\n/g, '_\n_')}_` }
      await db().from('patients').update({ notice_sent_at: new Date().toISOString() }).eq('id', patient.id)
    }
  }
  await sendOutbound({ clinicId: ev.clinic_id, conversationId: conv.id, author: 'ai', idempotencyKey: `evt:${ev.id}`, reply, engine: out.engine, latencyMs: Date.now() - started })
}

/** A staff member took over or has replied, so the assistant must not interrupt. */
const heldByStaff = (c: Conversation) => c.ai_paused && Boolean(c.ai_paused_reason?.startsWith('staff'))

type Out = { reply: Reply; engine: string } | null

/** Order matters: safety first, then consent, then exact answers, and only then the AI model. */
export async function respond(turn: Turn, m: MessageEvent): Promise<Out> {
  const { ctx, conv, lang, text } = turn
  const flow = (reply: Reply): Out => ({ reply, engine: 'flow' })
  const number = ctx.clinic.emergency_number

  // Emergencies are answered even while a person has taken over the chat or auto-reply is off.
  if (m.type === 'text') {
    const emergency = detectEmergency(text)
    if (emergency) {
      await closePending(turn, 'superseded')
      await escalate(turn, 'emergency', emergency === 'self_harm' ? 'Possible risk of self-harm. Contact the patient now.' : 'Possible medical emergency. Contact the patient now.')
      return { reply: { text: t(emergency === 'self_harm' ? 'self_harm' : 'emergency', lang, { number }) }, engine: 'safety' }
    }
    const opt = optCommand(text)
    if (opt && !(opt === 'start' && !turn.patient.opted_out_at)) {
      must(await db().from('patients').update(opt === 'stop' ? { opted_out_at: new Date().toISOString() } : { opted_out_at: null, reminders_enabled: true }).eq('id', turn.patient.id).select('id'))
      return flow({ text: t(opt === 'stop' ? 'stopped' : 'started', lang) })
    }
  }
  if (!ctx.ai.auto_reply_enabled || heldByStaff(conv)) return null
  if (conv.ai_paused) {
    // Handed over, but nobody has answered yet: say so rather than leaving the patient in silence.
    if (m.interactive_id === 'menu:resume') {
      must(await db().from('conversations').update({ ai_paused: false, ai_paused_reason: null }).eq('id', conv.id).select('id')) // still marked for staff
      return flow({ text: t('resumed', lang), buttons: menuButtons(lang) })
    }
    if (!(await rateLimit(`wait:${conv.id}`, 60, 3))) return null
    const urgent = conv.ai_paused_reason === 'emergency' ? `${t('waiting_emergency', lang, { number })}\n\n` : ''
    return flow({ text: urgent + t('waiting', lang), buttons: [{ id: 'menu:resume', title: t('btn_resume', lang) }] })
  }

  if (!(await rateLimit(`msg:${conv.id}`, 60, 20))) {
    return (await rateLimit(`slow:${conv.id}`, 300, 1)) ? flow({ text: t('slow_down', lang) }) : null
  }
  if (m.type === 'unsupported') return flow({ text: t('unsupported', lang) })
  if (m.interactive_id) {
    const r = await handleTap(turn, m.interactive_id)
    if (r) return flow(r)
  }

  if (asksHuman(text)) { await escalate(turn, 'human_requested', 'Asked for a person'); return flow({ text: t('human', lang) }) }
  if (isDataRequest(text)) { await escalate(turn, 'data_request', 'Personal data request'); return flow({ text: t('data_request', lang) }) }
  if (isComplaint(text)) { await escalate(turn, 'complaint', 'Patient raised a complaint'); return flow({ text: t('complaint', lang) }) }
  if (asksMedicalAdvice(text)) { await escalate(turn, 'medical_advice', 'Asked for medical advice'); return flow({ text: t('medical', lang), ...(conv.ai_paused ? {} : { buttons: [{ id: 'menu:book', title: t('btn_book', lang) }, { id: 'menu:human', title: t('btn_human', lang) }] }) }) }
  if (requestedLanguage(text) && !turn.pending && !turn.state.draft) return flow({ text: t('lang_set', lang), buttons: menuButtons(lang) })

  if (turn.pending) {
    const answer = turn.pending.type === 'cancel' && /^(cancel|cancel it)$/.test(normalize(text)) ? 'yes' : yesNo(text)
    if (answer === 'yes') return flow(await commit(turn, turn.pending.id))
    if (answer === 'no') { await closePending(turn, 'declined'); turn.state = {}; return flow({ text: t('declined', lang), buttons: menuButtons(lang) }) }
    // A bare name after the summary means "book it for this person".
    const other = turn.pending.type === 'create' && turn.state.draft ? parseName(text) : null
    if (other) { turn.state.draft!.patient_name = other; return flow(await propose(turn)) }
  }
  if (turn.state.awaiting === 'name' && turn.state.draft?.starts_at) {
    const name = parseName(text)
    if (name) { turn.state.draft.patient_name = name; return flow(await propose(turn)) }
  }

  const providers = selectProviders(ctx.ai.provider)
  if (providers.length) {
    const history = await recentHistory(turn, m.message_id)
    for (const p of providers) {
      const snapshot = structuredClone(turn.state)
      try { return { reply: await aiReply(p, turn, history), engine: p.name } } catch (e) {
        console.error(`[ai] ${p.name} failed, falling back: ${(e as Error).message.slice(0, 200)}`)
        turn.state = snapshot
      }
    }
  }
  return { reply: await builtinReply(turn), engine: 'builtin' }
}

const STALE_MS = 3 * 60_000

/** A short window of recent messages: enough context without resending the whole chat. */
async function recentHistory(turn: Turn, currentId: string): Promise<ChatMessage[]> {
  const rows = must(await db().from('messages').select('author,body,wa_message_id,created_at').eq('conversation_id', turn.conv.id).gt('created_at', new Date(Date.now() - 24 * 3600_000).toISOString())
    .order('created_at', { ascending: false }).limit(HISTORY + 1)) as { author: string; body: string; wa_message_id: string | null; created_at: string }[]
  // Messages left unanswered a while ago, such as during a handover, are not requests to act on now.
  while (rows.length && (rows[0].wa_message_id === currentId || (rows[0].author === 'patient' && Date.now() - new Date(rows[0].created_at).getTime() > STALE_MS))) rows.shift()
  const out: ChatMessage[] = []
  for (const r of rows.reverse()) {
    if (r.wa_message_id === currentId) continue
    const role = r.author === 'patient' ? 'user' as const : 'assistant' as const
    // Health details have no use in scheduling, so they never leave for an external provider.
    const text = role === 'user' && (detectEmergency(r.body) || asksMedicalAdvice(r.body)) ? '[health question, already handled by the system]' : redact(r.body).slice(0, 500)
    const last = out.at(-1)
    if (last?.role === role) last.text += `\n${text}`; else out.push({ role, text })
  }
  if (out[0]?.role === 'assistant') out.shift()
  if (out.at(-1)?.role === 'user') out.push({ role: 'assistant', text: '...' })
  return out
}
