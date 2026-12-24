import 'server-only'
import { fmtClock, fmtDate, fmtWeekday, localDate } from '@/lib/time'
import type { Draft, Reply } from '@/lib/types'
import { feeFor, inr, servicesFor, type ClinicContext } from '../clinic'
import { advance, escalate, listMine, menuButtons, pickAppointment, policyText, type Turn } from './flow'
import { duration, t } from './i18n'
import { detectIntents, matchDoctor, matchService, parseName, parseWhen, searchKb } from './nlu'
import type { Lang } from '@/lib/types'

export function hoursText(ctx: ClinicContext, lang: Lang): string {
  const lines = [1, 2, 3, 4, 5, 6, 0].map((d) => {
    const h = ctx.hours.filter((x) => x.weekday === d)
    return `${fmtWeekday(d, lang)}: ${h.length ? h.map((x) => `${fmtClock(x.opens)} - ${fmtClock(x.closes)}`).join(', ') : t('closed', lang)}`
  })
  let out = t('hours', lang, { hours: lines.join('\n') })
  if (ctx.closures.length) out += `\n\n${t('closures', lang)}\n${ctx.closures.map((c) => `${fmtDate(c.starts_at, ctx.clinic.timezone, lang)}${c.reason ? ` (${c.reason})` : ''}`).join('\n')}`
  return out
}

/** The deterministic engine: used when no AI provider is configured, or when the provider fails.
 *  It drives exactly the same validated booking functions as the AI model. */
export async function builtinReply(turn: Turn): Promise<Reply> {
  const { ctx, lang, text, state } = turn
  const intents = detectIntents(text)
  const has = (i: (typeof intents)[number]) => intents.includes(i)
  const w = parseWhen(text, localDate(new Date(), ctx.clinic.timezone))
  const service = matchService(text, ctx.services)
  const doctor = matchDoctor(text, ctx.doctors)
  const ref = text.toUpperCase().match(/\b[A-Z]{2,5}-[2-9A-HJKMNP-Z]{6}\b/)?.[0]
  const active = Boolean(state.awaiting || state.draft)
  const hasWhen = Boolean(w.from || w.time || w.part)
  const answered = <T extends Reply>(r: T): T => { state.misses = 0; return r }

  if (has('cancel_policy')) return answered({ text: policyText(turn) })
  const move: Partial<Draft> = { ...(w.from ? { from: w.from, to: w.to } : {}), ...(w.time ? { time: w.time } : {}), ...(w.part ? { part: w.part } : {}) }
  if (has('reschedule')) return pickAppointment(turn, 'move', ref, move)
  if (has('cancel')) return pickAppointment(turn, 'cancel', ref)
  if (has('my_appointments') && !has('book')) return listMine(turn)

  // Questions are answered even in the middle of a booking; the draft is kept.
  const kb = searchKb(text, ctx.kb, 1)[0]
  if (has('fees')) return answered(feeReply(turn, service?.id ?? (doctor ? servicesFor(ctx, doctor.id)[0]?.id : active ? state.draft?.service_id : undefined), doctor?.id))
  if (kb && !has('book') && !hasWhen) return answered({ text: kb.answer })
  if (has('location')) return answered({ text: t('location', lang, { address: ctx.clinic.address, map: ctx.clinic.maps_url }) })
  if (has('payment')) return answered({ text: t('payment', lang, { methods: ctx.clinic.payment_methods.join(', ') }) })
  if (has('hours') && !has('book') && !has('availability') && !doctor && !service && !active) return answered({ text: hoursText(ctx, lang) })
  if (has('contact')) return answered({ text: t('contact', lang, { phone: ctx.clinic.phone, email: ctx.clinic.email }) })
  if (has('bot')) return answered({ text: t('bot', lang, { name: ctx.ai.receptionist_name, clinic: ctx.clinic.name }), buttons: menuButtons(lang) })

  // Booking, or an answer to a booking question.
  if (has('book') || has('availability') || ((active || hasWhen) && (hasWhen || service || doctor)) || (service && !has('services'))) {
    const fresh = has('book') && state.draft?.starts_at
    const d: Draft = fresh || !state.draft ? { intent: 'create' } : { ...state.draft }
    if (service && d.intent === 'create') { if (d.service_id !== service.id) delete d.doctor_id; d.service_id = service.id }
    if (doctor) d.doctor_id = doctor.id
    if (hasWhen || service || doctor) delete d.starts_at
    if (w.from) { d.from = w.from; d.to = w.to; d.time = w.time; d.part = w.part }
    else { if (w.time) d.time = w.time; if (w.part) { d.part = w.part; if (!w.time) delete d.time } }
    turn.state = { draft: d }
    return advance(turn)
  }
  if (has('doctors')) return answered({ text: `${t('doctors', lang)}\n\n${ctx.doctors.map((d) => `• *${d.name}*, ${d.specialization}\n  ${d.qualifications}`).join('\n')}`, buttons: [{ id: 'menu:book', title: t('btn_book', lang) }] })
  if (has('services')) return answered(feeReply(turn))
  if (has('thanks')) return answered({ text: t('thanks', lang) })
  if (has('greeting') || !/\p{L}/u.test(text)) return answered({ text: t('greeting', lang, { name: ctx.ai.receptionist_name, clinic: ctx.clinic.name }), buttons: menuButtons(lang) })
  if (state.draft && !state.draft.starts_at && state.awaiting && state.awaiting !== 'name' && (state.misses ?? 0) < 1) {
    state.misses = (state.misses ?? 0) + 1
    return advance(turn) // ask the same question again once
  }

  await escalate(turn, 'unanswered', 'Question outside the knowledge base')
  return { text: t('unknown', lang), buttons: menuButtons(lang) }
}

function feeReply(turn: Turn, serviceId?: string, doctorId?: string): Reply {
  const { ctx, lang } = turn
  const s = ctx.services.find((x) => x.id === serviceId)
  const book = [{ id: s ? `service:${s.id}` : 'menu:book', title: t('btn_book', lang) }]
  if (s) return { text: t('fee_one', lang, { service: s.name, fee: inr(feeFor(ctx, s.id, doctorId)) ?? t('fee_unknown', lang), mins: s.duration_minutes, note: s.fee_note }), buttons: book }
  return { text: `${t('fee_list', lang)}\n\n${ctx.services.map((x) => `• ${x.name}: *${inr(x.fee_inr) ?? t('fee_unknown', lang)}* (${duration(x.duration_minutes, lang)})`).join('\n')}`, buttons: book }
}
export { parseName }
