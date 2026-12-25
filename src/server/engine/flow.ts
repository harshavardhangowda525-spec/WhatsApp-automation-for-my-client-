import 'server-only'
import { addDays, fmtDate, fmtDateShort, fmtTime, localDate, localTime } from '@/lib/time'
import type { AppointmentInfo, BookingResult, Conversation, Draft, EscalationReason, FlowState, Lang, Patient, PendingAction, Reply, Slot } from '@/lib/types'
import { type ClinicContext, doctorsFor, feeFor, inr } from '../clinic'
import { db, must } from '../db'
import { duration, t, type MsgKey } from './i18n'
import { inPart } from './nlu'

/** Everything known while handling one inbound message. */
export interface Turn {
  ctx: ClinicContext; patient: Patient; conv: Conversation; state: FlowState; lang: Lang
  eventId: string; text: string; source: 'whatsapp_ai' | 'simulator'; pending: PendingAction | null
  /** The model has been asked once to double-check a handover it was not clearly asked for. */ handoverChecked?: boolean
}

const HORIZON_DAYS = 21
const PAGE = 8

// ───────── Escalation ─────────
export async function escalate(turn: Turn, reason: EscalationReason, summary = '', mayPause = true): Promise<void> {
  const ai = turn.ctx.ai
  const pause = mayPause && (reason === 'human_requested' || reason === 'emergency' || reason === 'data_request'
    || (reason === 'complaint' && ai.pause_on_complaint) || (reason === 'medical_advice' && ai.pause_on_medical_advice)
    || (reason === 'unanswered' && ai.pause_on_unanswered) || (reason === 'booking_failure' && ai.pause_on_booking_failure))
  const priority = reason === 'emergency' ? 'urgent' : reason === 'complaint' || reason === 'human_requested' ? 'high' : 'normal'
  const res = await db().from('escalation_requests').insert({ clinic_id: turn.conv.clinic_id, conversation_id: turn.conv.id, reason, priority, summary: summary.slice(0, 300) })
  if (res.error && res.error.code !== '23505') throw new Error(res.error.message) // 23505: already open
  must(await db().from('conversations').update({ status: 'needs_human', ...(pause ? { ai_paused: true, ai_paused_reason: reason } : {}) }).eq('id', turn.conv.id).select('id'))
  turn.conv.status = 'needs_human'
  if (pause) turn.conv.ai_paused = true
}

// ───────── Lookups ─────────
export async function findSlots(turn: Turn, q: { serviceId: string; doctorId?: string; from: string; to: string; ignore?: string }): Promise<Slot[]> {
  // PostgREST caps responses at 1000 rows; ranges here stay well below that per service.
  return must(await db().rpc('get_available_slots', { p_clinic: turn.ctx.clinic.id, p_service: q.serviceId, p_doctor: q.doctorId ?? null, p_from: q.from, p_to: q.to, p_ignore: q.ignore ?? null }))
}

/** Upcoming appointments that belong to the verified WhatsApp sender, and to nobody else. */
export async function myAppointments(turn: Turn): Promise<AppointmentInfo[]> {
  const rows = must(await db().from('appointments').select('*,doctors(name),services(name)').eq('clinic_id', turn.ctx.clinic.id).eq('patient_id', turn.patient.id)
    .eq('status', 'confirmed').gt('starts_at', new Date().toISOString()).order('starts_at')) as any[]
  return rows.map(({ doctors, services, ...a }) => ({ ...a, doctor_name: doctors.name, service_name: services.name }))
}

const today = (turn: Turn) => localDate(new Date(), turn.ctx.clinic.timezone)
const when = (turn: Turn, at: string) => ({ date: fmtDate(at, turn.ctx.clinic.timezone, turn.lang), time: fmtTime(at, turn.ctx.clinic.timezone) })
const svc = (turn: Turn, id?: string) => turn.ctx.services.find((s) => s.id === id)
export const slotId = (s: Pick<Slot, 'doctor_id' | 'starts_at'>) => `slot:${s.doctor_id}:${Math.floor(new Date(s.starts_at).getTime() / 1000)}`

export const menuButtons = (lang: Lang): Reply['buttons'] => [
  { id: 'menu:book', title: t('btn_book', lang) }, { id: 'menu:mine', title: t('btn_my', lang) }, { id: 'menu:human', title: t('btn_human', lang) },
]

// ───────── Slot presentation ─────────
export function slotList(turn: Turn, slots: Slot[], offset = 0): Reply['list'] {
  const tz = turn.ctx.clinic.timezone
  const rows = slots.slice(offset, offset + PAGE).map((s) => ({
    id: slotId(s), title: `${fmtDateShort(s.starts_at, tz, turn.lang)}, ${fmtTime(s.starts_at, tz)}`.slice(0, 24), description: s.doctor_name,
  }))
  if (slots.length > offset + PAGE) rows.push({ id: `more:${offset + PAGE}`, title: t('more_times', turn.lang), description: '' })
  rows.push({ id: 'menu:day', title: t('other_day', turn.lang), description: '' })
  return { button: t('choose', turn.lang), rows }
}

/** Moves the booking forward from whatever is known, asking only for what is missing. */
export async function advance(turn: Turn, offset = 0): Promise<Reply> {
  const { state, lang, ctx } = turn
  const d = (state.draft ??= { intent: 'create' })
  if (turn.pending) await closePending(turn, 'superseded')

  // A doctor who offers exactly one service settles the service question.
  if (!d.service_id && d.doctor_id) {
    const only = ctx.doctorServices.filter((x) => x.doctor_id === d.doctor_id && svc(turn, x.service_id))
    if (only.length === 1) d.service_id = only[0].service_id
  }
  const service = svc(turn, d.service_id)
  if (!service) {
    state.awaiting = 'service'
    const list = (d.doctor_id ? ctx.services.filter((s) => ctx.doctorServices.some((x) => x.doctor_id === d.doctor_id && x.service_id === s.id)) : ctx.services.filter((s) => doctorsFor(ctx, s.id).length))
    return { text: t('ask_service', lang), list: { button: t('choose', lang), rows: list.slice(0, 10).map((s) => ({ id: `service:${s.id}`, title: s.name, description: [inr(feeFor(ctx, s.id, d.doctor_id)), duration(s.duration_minutes, lang)].filter(Boolean).join(', ') })) } }
  }
  if (d.doctor_id && !doctorsFor(ctx, service.id).some((x) => x.id === d.doctor_id)) delete d.doctor_id
  if (d.starts_at && d.doctor_id) return selectSlot(turn, d.doctor_id, d.starts_at)

  const base = { serviceId: service.id, doctorId: d.doctor_id, ignore: d.appointment_id }
  const now = today(turn)
  if (!d.from) {
    const ahead = await findSlots(turn, { ...base, from: now, to: addDays(now, HORIZON_DAYS) })
    if (!ahead.length) return noneAtAll(turn, service.name)
    const days = [...new Set(ahead.map((s) => localDate(s.starts_at, ctx.clinic.timezone)))].slice(0, 9)
    state.awaiting = 'date'
    return { text: t('ask_date', lang, { service: service.name }), list: { button: t('choose', lang), rows: days.map((day) => ({ id: `date:${day}`, title: fmtDateShort(`${day}T06:00:00Z`, 'UTC', lang) })) } }
  }
  if ((d.to ?? d.from) < now) {
    delete d.from; delete d.to; state.awaiting = 'date'
    return { text: t('past_date', lang) }
  }

  const tz = ctx.clinic.timezone
  const all = await findSlots(turn, { ...base, from: d.from, to: d.to ?? d.from })
  const single = !d.to || d.to === d.from
  const dateLabel = fmtDate(`${d.from}T06:00:00Z`, 'UTC', lang)
  state.awaiting = 'slot'
  if (!all.length) {
    const next = await findSlots(turn, { ...base, from: d.from, to: addDays(d.from, HORIZON_DAYS) })
    if (!next.length) return noneAtAll(turn, service.name)
    d.from = localDate(next[0].starts_at, tz); d.to = addDays(d.from, HORIZON_DAYS); delete d.time; delete d.part
    return { text: t('none_on', lang, { service: service.name, date: dateLabel }), list: slotList(turn, next) }
  }
  if (d.time) {
    const exact = all.filter((s) => localTime(s.starts_at, tz) === d.time)
    if (exact.length && single) return selectSlot(turn, exact[0].doctor_id, exact[0].starts_at)
    const mins = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))
    const target = mins(d.time)
    const near = [...all].sort((a, b) => Math.abs(mins(localTime(a.starts_at, tz)) - target) - Math.abs(mins(localTime(b.starts_at, tz)) - target)).slice(0, PAGE).sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    const label = fmtTime(`2026-01-01T${d.time}:00Z`, 'UTC')
    delete d.time
    return { text: t('time_taken', lang, { time: label, service: service.name, date: dateLabel }), list: slotList(turn, near) }
  }
  const inPeriod = all.filter((s) => inPart(localTime(s.starts_at, tz), d.part))
  const shown = inPeriod.length ? inPeriod : all
  return { text: t(single ? 'slots' : 'slots_multi', lang, { service: service.name, date: dateLabel }), list: slotList(turn, shown, offset) }
}

async function noneAtAll(turn: Turn, service: string): Promise<Reply> {
  turn.state = {}
  return { text: t('none_at_all', turn.lang, { service }), buttons: [{ id: 'menu:human', title: t('btn_human', turn.lang) }] }
}

export async function selectSlot(turn: Turn, doctorId: string, startsAt: string): Promise<Reply> {
  const d = (turn.state.draft ??= { intent: 'create' })
  if (!d.service_id) return advance(turn)
  const day = localDate(startsAt, turn.ctx.clinic.timezone)
  const at = new Date(startsAt).getTime()
  const free = (await findSlots(turn, { serviceId: d.service_id, doctorId, from: day, to: day, ignore: d.appointment_id })).find((s) => new Date(s.starts_at).getTime() === at)
  if (!free) {
    delete d.starts_at; d.from = day; d.to = day; d.time = localTime(startsAt, turn.ctx.clinic.timezone)
    return advance(turn)
  }
  d.doctor_id = doctorId; d.starts_at = free.starts_at
  if (d.intent === 'create' && !d.patient_name) {
    if (turn.patient.name) d.patient_name = turn.patient.name
    else {
      turn.state.awaiting = 'name'
      return { text: t('ask_name', turn.lang, { ...when(turn, free.starts_at), doctor: free.doctor_name }) }
    }
  }
  return propose(turn)
}

// ───────── Propose, then commit only after an explicit yes ─────────
async function openPending(turn: Turn, type: PendingAction['type'], payload: Record<string, string>): Promise<string> {
  await closePending(turn, 'superseded')
  const row = must(await db().from('pending_actions').insert({ clinic_id: turn.ctx.clinic.id, conversation_id: turn.conv.id, patient_id: turn.patient.id, type, payload, origin_event_id: turn.eventId }).select('*').single())
  turn.pending = row
  return row.id
}
export async function closePending(turn: Turn, status: 'declined' | 'superseded'): Promise<void> {
  must(await db().from('pending_actions').update({ status }).eq('conversation_id', turn.conv.id).eq('status', 'open').select('id'))
  turn.pending = null
}

export async function propose(turn: Turn): Promise<Reply> {
  const d = turn.state.draft as Draft
  const { ctx, lang } = turn
  const service = svc(turn, d.service_id)!
  const doctor = ctx.doctors.find((x) => x.id === d.doctor_id)!
  const at = when(turn, d.starts_at!)
  turn.state.awaiting = undefined
  if (d.intent === 'reschedule') {
    const current = (await myAppointments(turn)).find((a) => a.id === d.appointment_id)
    if (!current) { turn.state = {}; return { text: t('not_found', lang), buttons: menuButtons(lang) } }
    const id = await openPending(turn, 'reschedule', { appointment_id: current.id, doctor_id: doctor.id, starts_at: d.starts_at! })
    const old = when(turn, current.starts_at)
    return {
      text: t('summary_reschedule', lang, { ref: current.booking_ref, service: service.name, doctor: doctor.name, old: `${old.date}, ${old.time}`, ...at }),
      buttons: [{ id: `confirm:${id}`, title: t('btn_confirm', lang) }, { id: `change:${id}`, title: t('btn_change', lang) }, { id: `decline:${id}`, title: t('btn_keep', lang) }],
    }
  }
  const id = await openPending(turn, 'create', { service_id: service.id, doctor_id: doctor.id, starts_at: d.starts_at!, patient_name: d.patient_name! })
  return {
    text: t('summary_create', lang, { name: d.patient_name, service: service.name, doctor: doctor.name, ...at, fee: inr(feeFor(ctx, service.id, doctor.id)) ?? t('fee_unknown', lang) }),
    buttons: [{ id: `confirm:${id}`, title: t('btn_confirm', lang) }, { id: `change:${id}`, title: t('btn_change', lang) }, { id: `decline:${id}`, title: t('btn_decline', lang) }],
  }
}

export function policyText(turn: Turn): string {
  const c = turn.ctx.clinic
  return turn.lang === 'en' && c.cancellation_policy ? c.cancellation_policy : t('cancel_policy', turn.lang, { cutoff: duration(c.cancel_cutoff_minutes, turn.lang) })
}

export async function proposeCancel(turn: Turn, a: AppointmentInfo): Promise<Reply> {
  const late = await cutoffReply(turn, a)
  if (late) return late
  const id = await openPending(turn, 'cancel', { appointment_id: a.id })
  turn.state = {}
  return {
    text: t('summary_cancel', turn.lang, { ref: a.booking_ref, service: a.service_name, doctor: a.doctor_name, ...when(turn, a.starts_at), policy: policyText(turn) }),
    buttons: [{ id: `confirm:${id}`, title: t('btn_yes_cancel', turn.lang) }, { id: `move:${a.id}`, title: t('btn_move', turn.lang) }, { id: `decline:${id}`, title: t('btn_keep', turn.lang) }],
  }
}
/** Staff are told, but the assistant stays available: the patient did not ask for a person. */
async function lateChange(turn: Turn, summary: string): Promise<Reply> {
  await escalate(turn, 'human_requested', summary, false)
  turn.state = {}
  return { text: `${t('cutoff', turn.lang)}\n\n${t('cutoff_next', turn.lang, { phone: turn.ctx.clinic.phone })}`, buttons: menuButtons(turn.lang) }
}
async function cutoffReply(turn: Turn, a: AppointmentInfo): Promise<Reply | null> {
  if (new Date(a.starts_at).getTime() - Date.now() >= turn.ctx.clinic.cancel_cutoff_minutes * 60_000) return null
  return lateChange(turn, `Late change request for ${a.booking_ref}`)
}

export async function startReschedule(turn: Turn, a: AppointmentInfo, extra: Partial<Draft> = {}): Promise<Reply> {
  const late = await cutoffReply(turn, a)
  if (late) return late
  turn.state = { draft: { intent: 'reschedule', appointment_id: a.id, service_id: a.service_id, doctor_id: a.doctor_id, ...extra } }
  return advance(turn)
}

/** Chooses the appointment to act on: by reference, the only one, or by asking. */
export async function pickAppointment(turn: Turn, action: 'cancel' | 'move', ref?: string, extra: Partial<Draft> = {}): Promise<Reply> {
  const list = await myAppointments(turn)
  if (ref) {
    const hit = list.find((a) => a.booking_ref === ref.toUpperCase())
    if (!hit) return { text: t('not_found', turn.lang), buttons: menuButtons(turn.lang) }
    return action === 'cancel' ? proposeCancel(turn, hit) : startReschedule(turn, hit, extra)
  }
  if (!list.length) return { text: t('no_appointments', turn.lang), buttons: menuButtons(turn.lang) }
  if (list.length === 1) return action === 'cancel' ? proposeCancel(turn, list[0]) : startReschedule(turn, list[0], extra)
  turn.state = { awaiting: action === 'cancel' ? 'cancel_which' : 'move_which' }
  return {
    text: t(action === 'cancel' ? 'which_cancel' : 'which_move', turn.lang),
    list: { button: t('choose', turn.lang), rows: list.slice(0, 10).map((a) => ({ id: `${action}:${a.id}`, title: `${fmtDateShort(a.starts_at, turn.ctx.clinic.timezone, turn.lang)}, ${fmtTime(a.starts_at, turn.ctx.clinic.timezone)}`.slice(0, 24), description: `${a.booking_ref}, ${a.service_name}, ${a.doctor_name}` })) },
  }
}

export async function listMine(turn: Turn): Promise<Reply> {
  const list = await myAppointments(turn)
  if (!list.length) return { text: t('no_appointments', turn.lang), buttons: menuButtons(turn.lang) }
  const lines = list.map((a) => { const w = when(turn, a.starts_at); return `• *${a.booking_ref}*: ${w.date}, ${w.time}\n  ${a.service_name}, ${a.doctor_name} (${a.patient_name})` })
  return {
    text: `${t('your_appointments', turn.lang)}\n\n${lines.join('\n')}`,
    buttons: [{ id: 'menu:move', title: t('btn_move', turn.lang) }, { id: 'menu:cancel', title: t('btn_cancel', turn.lang) }, { id: 'menu:book', title: t('btn_book', turn.lang) }],
  }
}

/** The only path from a conversation to a changed appointment. Success text is built from the
 *  row the transaction returned, so "confirmed" can never be said without a committed booking. */
export async function commit(turn: Turn, pendingId: string): Promise<Reply> {
  const { lang, ctx } = turn
  const r = must(await db().rpc('commit_pending_action', { p_id: pendingId, p_conversation: turn.conv.id, p_event: turn.eventId, p_source: turn.source })) as BookingResult
  turn.pending = null
  if (r.ok && r.appointment) {
    const a = r.appointment
    if (!turn.patient.name) turn.patient.name = a.patient_name
    turn.state = {}
    const key: MsgKey = r.type === 'create' ? 'done_create' : r.type === 'reschedule' ? 'done_reschedule' : 'done_cancel'
    const prep = [ctx.clinic.appointment_policy, ctx.clinic.pre_appointment_instructions].filter(Boolean).join('\n')
    return { text: t(key, lang, { ref: a.booking_ref, name: a.patient_name, service: a.service_name, doctor: a.doctor_name, ...when(turn, a.starts_at), address: ctx.clinic.address, prep }) }
  }
  switch (r.error) {
    case 'slot_unavailable': {
      const p = r.payload ?? {}
      const old = turn.state.draft
      const day = localDate(p.starts_at, ctx.clinic.timezone)
      let service = p.service_id
      if (r.type === 'reschedule') service = (await myAppointments(turn)).find((a) => a.id === p.appointment_id)?.service_id ?? old?.service_id ?? ''
      turn.state = { draft: { intent: r.type === 'reschedule' ? 'reschedule' : 'create', service_id: service, appointment_id: p.appointment_id, patient_name: p.patient_name, from: day, to: day, time: localTime(p.starts_at, ctx.clinic.timezone) } }
      const alt = await advance(turn)
      return { ...alt, text: `${t('just_taken', lang)}\n\n${alt.text}` }
    }
    case 'expired': case 'not_found':
      return { text: t(r.type ? 'expired' : 'not_found', lang), buttons: menuButtons(lang) }
    case 'needs_confirmation': return { text: t('declined', lang) }
    case 'too_many_bookings':
      await escalate(turn, 'booking_failure', 'Maximum active bookings reached'); turn.state = {}
      return { text: `${t('too_many', lang)}\n\n${t('human', lang)}` }
    case 'cutoff_passed':
      return lateChange(turn, 'Late change request')
    default:
      await escalate(turn, 'booking_failure', `Booking error: ${r.error}`); turn.state = {}
      return { text: t('booking_error', lang) }
  }
}

// ───────── Button and list taps ─────────
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** Handles a tap without involving any AI model. Ids are untrusted input: each is validated
 *  against this clinic's catalogue or this patient's own records. Returns null if unrecognised. */
export async function handleTap(turn: Turn, id: string): Promise<Reply | null> {
  const [kind, a = '', b = ''] = id.split(':')
  const { ctx, lang, state } = turn
  switch (kind) {
    case 'menu':
      if (a === 'book') { turn.state = { draft: { intent: 'create' } }; return advance(turn) }
      if (a === 'mine') return listMine(turn)
      if (a === 'cancel' || a === 'move') return pickAppointment(turn, a)
      if (a === 'human') { await escalate(turn, 'human_requested', 'Asked for a person'); return { text: t('human', lang) } }
      if (a === 'day') { const d = state.draft; if (d) { delete d.from; delete d.to; delete d.time; delete d.part; delete d.starts_at } return advance(turn) }
      return null
    case 'service':
      if (!ctx.services.some((s) => s.id === a)) return null
      turn.state.draft = { ...(state.draft ?? { intent: 'create' as const }), service_id: a, starts_at: undefined }
      if (turn.state.draft.intent === 'reschedule') turn.state.draft = { intent: 'create', service_id: a }
      return advance(turn)
    case 'date':
      if (!/^\d{4}-\d{2}-\d{2}$/.test(a)) return null
      turn.state.draft = { ...(state.draft ?? { intent: 'create' as const }), from: a, to: a, time: undefined, starts_at: undefined }
      return advance(turn)
    case 'more': return advance(turn, Math.min(Math.max(Number(a) || 0, 0), 1000))
    case 'slot':
      if (!UUID.test(a) || !/^\d{9,11}$/.test(b) || !ctx.doctors.some((d) => d.id === a)) return null
      return selectSlot(turn, a, new Date(Number(b) * 1000).toISOString())
    case 'confirm': return UUID.test(a) ? commit(turn, a) : null
    case 'decline': await closePending(turn, 'declined'); turn.state = {}; return { text: t('declined', lang), buttons: menuButtons(lang) }
    case 'change': return changeTime(turn)
    case 'cancel': case 'move': {
      const appt = (await myAppointments(turn)).find((x) => x.id === a)
      if (!appt) return { text: t('not_found', lang), buttons: menuButtons(lang) }
      return kind === 'cancel' ? proposeCancel(turn, appt) : startReschedule(turn, appt)
    }
    default: return null
  }
}

export async function changeTime(turn: Turn): Promise<Reply> {
  const d = turn.state.draft
  if (!d) { turn.state = { draft: { intent: 'create' } }; return advance(turn) }
  delete d.starts_at; delete d.from; delete d.to; delete d.time; delete d.part
  return advance(turn)
}
