import 'server-only'
import { z } from 'zod'
import { addDays, fmtDate, fmtTime, localDate, localTime, zonedToUtc } from '@/lib/time'
import type { Reply, Slot } from '@/lib/types'
import { doctorsFor, feeFor, servicesFor, type ClinicContext } from '../clinic'
import { closePending, commit, escalate, findSlots, listMine, myAppointments, pickAppointment, selectSlot, slotList, type Turn } from '../engine/flow'
import { t } from '../engine/i18n'
import { asksHuman, inPart, searchKb } from '../engine/nlu'
import type { ToolSpec } from './providers'

/** Short codes stand in for database ids, so the model can neither invent nor leak a real one. */
export const serviceCode = (ctx: ClinicContext, id: string) => `S${ctx.services.findIndex((s) => s.id === id) + 1}`
export const doctorCode = (ctx: ClinicContext, id: string) => `D${ctx.doctors.findIndex((d) => d.id === id) + 1}`
const byCode = <T,>(list: T[], code?: string): T | undefined => (code && /^[SD]\d{1,3}$/.test(code) ? list[Number(code.slice(1)) - 1] : undefined)

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD').refine((d) => !Number.isNaN(Date.parse(d)), 'not a real date')
const localStart = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'use YYYY-MM-DDTHH:mm clinic local time').refine((d) => !Number.isNaN(Date.parse(`${d}Z`)), 'not a real date')
const service = z.string().regex(/^S\d{1,3}$/, 'use a service code such as S1')
const doctor = z.string().regex(/^D\d{1,3}$/, 'use a doctor code such as D1')
const ref = z.string().regex(/^[A-Z]{2,5}-[2-9A-HJKMNP-Z]{6}$/i, 'not a booking reference')

const NAME = /^[\p{L}\p{M}][\p{L}\p{M} .']*$/u

const SCHEMAS = {
  get_clinic_information: z.strictObject({ question: z.string().max(300).describe('What the patient wants to know, in English') }),
  get_available_services: z.strictObject({}),
  get_doctors: z.strictObject({ service: service.optional() }),
  get_available_slots: z.strictObject({ service, doctor: doctor.optional(), date_from: date, date_to: date.optional(), part_of_day: z.enum(['morning', 'afternoon', 'evening']).optional(), preferred_time: z.string().regex(/^\d{2}:\d{2}$/).optional().describe('24-hour HH:mm'), patient_name: z.string().min(2).max(80).optional().describe('Include it if the patient has already given their name in this chat; never guess.') }),
  create_appointment: z.strictObject({ service, doctor, starts_at: localStart.describe('Clinic local time, YYYY-MM-DDTHH:mm, exactly as returned by get_available_slots'), patient_name: z.string().min(2).max(80).optional().describe('Full name given by the patient. Omit if not stated; never guess.') }),
  get_patient_appointments: z.strictObject({}),
  reschedule_appointment: z.strictObject({ booking_ref: ref, starts_at: localStart, doctor: doctor.optional() }),
  cancel_appointment: z.strictObject({ booking_ref: ref }),
  confirm_pending_action: z.strictObject({}),
  discard_pending_action: z.strictObject({}),
  escalate_to_human: z.strictObject({ reason: z.enum(['human_requested', 'unanswered', 'complaint', 'medical_advice', 'emergency', 'data_request']), summary: z.string().max(200).describe('Neutral one-line summary without medical details') }),
} as const
type ToolName = keyof typeof SCHEMAS

const DESCRIPTIONS: Record<ToolName, string> = {
  get_clinic_information: 'Look up verified clinic information and FAQs. Use before answering anything not already in the clinic facts.',
  get_available_services: 'List services with fees and durations.',
  get_doctors: 'List doctors, optionally only those offering a service.',
  get_available_slots: 'Get real free appointment times. Always call this before mentioning any time. The patient also receives the times as a tappable list.',
  create_appointment: 'Propose a new appointment. This does NOT book it: the system shows the patient a summary and books only after they confirm.',
  get_patient_appointments: "List this patient's own upcoming appointments.",
  reschedule_appointment: "Propose moving one of this patient's appointments to a free time. The patient must then confirm.",
  cancel_appointment: "Propose cancelling one of this patient's appointments. The patient must then confirm.",
  confirm_pending_action: 'Carry out the pending request, only when the latest patient message clearly agrees to the summary already shown.',
  discard_pending_action: 'Drop the pending request when the patient does not want it.',
  escalate_to_human: 'Hand over to clinic staff: the patient asks for a person, complains, asks for medical advice, describes an emergency, or needs clinic information you do not have. Not for greetings, small talk or questions about you.',
}

export const TOOL_SPECS: ToolSpec[] = (Object.keys(SCHEMAS) as ToolName[]).map((name) => {
  const { $schema: _s, additionalProperties: _a, ...parameters } = z.toJSONSchema(SCHEMAS[name]) as Record<string, unknown>
  return { name, description: DESCRIPTIONS[name], parameters }
})

export interface ToolOutcome {
  /** What the model sees. */ result: unknown
  /** Set when the server itself answers the patient and the model's turn ends. */ reply?: Reply
  /** Free times to attach to the model's reply as a tappable list. */ list?: Reply['list']
}

/** Lets the model recover when it picks up a past or unknown booking, instead of answering the patient with an error. */
async function notUpcoming(turn: Turn, bookingRef: string): Promise<ToolOutcome | null> {
  const list = await myAppointments(turn)
  if (list.some((x) => x.booking_ref === bookingRef.toUpperCase())) return null
  return { result: { error: `This patient has no upcoming appointment with that reference. Upcoming: ${list.map((x) => x.booking_ref).join(', ') || 'none'}. If the latest message asked for this, say so; otherwise just answer the latest message.` } }
}

export async function runTool(turn: Turn, name: string, rawArgs: unknown): Promise<ToolOutcome> {
  const schema = SCHEMAS[name as ToolName]
  if (!schema) return { result: { error: 'Unknown tool' } }
  const parsed = schema.safeParse(rawArgs)
  if (!parsed.success) return { result: { error: 'Invalid arguments', details: parsed.error.issues.slice(0, 4).map((i) => `${i.path.join('.')}: ${i.message}`) } }
  const { ctx } = turn
  const tz = ctx.clinic.timezone

  switch (name as ToolName) {
    case 'get_clinic_information': {
      const a = parsed.data as z.infer<typeof SCHEMAS.get_clinic_information>
      const hits = searchKb(`${a.question} ${turn.text}`, ctx.kb, 4)
      return { result: { faqs: hits.map((h) => ({ q: h.question, a: h.answer })), note: hits.length ? undefined : 'No matching verified information. If the clinic facts do not answer it, say so and call escalate_to_human with reason unanswered.' } }
    }
    case 'get_available_services': return { result: ctx.services.map((s) => ({ code: serviceCode(ctx, s.id), name: s.name, description: s.description, fee_inr: s.fee_inr, note: s.fee_note, minutes: s.duration_minutes })) }
    case 'get_doctors': {
      const a = parsed.data as z.infer<typeof SCHEMAS.get_doctors>
      const s = byCode(ctx.services, a.service)
      if (a.service && !s) return { result: { error: 'Unknown service code' } }
      return { result: (s ? doctorsFor(ctx, s.id) : ctx.doctors).map((d) => ({ code: doctorCode(ctx, d.id), name: d.name, qualifications: d.qualifications, specialization: d.specialization, languages: d.languages, services: servicesFor(ctx, d.id).map((x) => serviceCode(ctx, x.id)) })) }
    }
    case 'get_available_slots': {
      const a = parsed.data as z.infer<typeof SCHEMAS.get_available_slots>
      const s = byCode(ctx.services, a.service); const d = byCode(ctx.doctors, a.doctor)
      if (!s || (a.doctor && !d)) return { result: { error: 'Unknown service or doctor code' } }
      if (d && !doctorsFor(ctx, s.id).some((x) => x.id === d.id)) return { result: { error: `${d.name} does not offer ${s.name}` } }
      const to = !a.date_to || a.date_to < a.date_from ? a.date_from : a.date_to > addDays(a.date_from, 14) ? addDays(a.date_from, 14) : a.date_to
      const moving = turn.state.draft?.intent === 'reschedule' && turn.state.draft.service_id === s.id ? turn.state.draft.appointment_id : undefined
      const all = await findSlots(turn, { serviceId: s.id, doctorId: d?.id, from: a.date_from, to, ignore: moving })
      let pick = all.filter((x) => inPart(localTime(x.starts_at, tz), a.part_of_day))
      let note: string | undefined
      if (!pick.length && all.length) { pick = all; note = 'Nothing at that time of day; these are the other free times.' }
      if (!pick.length) { pick = await findSlots(turn, { serviceId: s.id, doctorId: d?.id, from: a.date_from, to: addDays(a.date_from, 21), ignore: moving }); note = pick.length ? 'Nothing free on the requested dates; these are the next free times.' : 'No free times in the next three weeks.' }
      if (a.preferred_time) {
        const m = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3))
        const near = [...pick].sort((x, y) => Math.abs(m(localTime(x.starts_at, tz)) - m(a.preferred_time!)) - Math.abs(m(localTime(y.starts_at, tz)) - m(a.preferred_time!)))
        const exact = near.filter((x) => localTime(x.starts_at, tz) === a.preferred_time)
        pick = exact.length ? exact.slice(0, 8) : near.slice(0, 8).sort((x, y) => x.starts_at.localeCompare(y.starts_at))
        if (!exact.length) note ??= 'The exact time is not free; these are the closest.'
      }
      const keep = turn.state.draft?.intent === 'reschedule' && moving ? turn.state.draft : { intent: 'create' as const, patient_name: (NAME.test(a.patient_name?.trim() ?? '') ? a.patient_name!.trim() : undefined) ?? turn.state.draft?.patient_name }
      turn.state = { draft: { ...keep, service_id: s.id, doctor_id: d?.id, from: a.date_from, to, part: a.part_of_day, starts_at: undefined }, awaiting: 'slot' }
      return { result: { note, slots: pick.slice(0, 8).map((x: Slot) => ({ starts_at: `${localDate(x.starts_at, tz)}T${localTime(x.starts_at, tz)}`, label: `${fmtDate(x.starts_at, tz)}, ${fmtTime(x.starts_at, tz)}`, doctor: doctorCode(ctx, x.doctor_id), doctor_name: x.doctor_name })), more_available: pick.length > 8 }, list: pick.length ? slotList(turn, pick) : undefined }
    }
    case 'create_appointment': {
      const a = parsed.data as z.infer<typeof SCHEMAS.create_appointment>
      const s = byCode(ctx.services, a.service); const d = byCode(ctx.doctors, a.doctor)
      if (!s || !d || !doctorsFor(ctx, s.id).some((x) => x.id === d.id)) return { result: { error: 'That doctor and service combination does not exist' } }
      const [day, hm] = a.starts_at.split('T')
      const name = a.patient_name?.trim() || turn.state.draft?.patient_name
      if (name && !NAME.test(name)) return { result: { error: 'patient_name must be a personal name' } }
      turn.state.draft = { intent: 'create', service_id: s.id, patient_name: name || undefined }
      return { result: 'shown', reply: await selectSlot(turn, d.id, zonedToUtc(day, hm, tz).toISOString()) }
    }
    case 'get_patient_appointments': {
      const list = await myAppointments(turn)
      return { result: list.map((x) => ({ booking_ref: x.booking_ref, patient_name: x.patient_name, service: x.service_name, doctor: x.doctor_name, when: `${fmtDate(x.starts_at, tz)}, ${fmtTime(x.starts_at, tz)}` })), reply: await listMine(turn) }
    }
    case 'reschedule_appointment': {
      const a = parsed.data as z.infer<typeof SCHEMAS.reschedule_appointment>
      const missing = await notUpcoming(turn, a.booking_ref); if (missing) return missing
      const [day, hm] = a.starts_at.split('T')
      const d = byCode(ctx.doctors, a.doctor)
      return { result: 'shown', reply: await pickAppointment(turn, 'move', a.booking_ref, { from: day, to: day, time: hm, ...(d ? { doctor_id: d.id } : {}) }) }
    }
    case 'cancel_appointment': {
      const a = parsed.data as z.infer<typeof SCHEMAS.cancel_appointment>
      const missing = await notUpcoming(turn, a.booking_ref); if (missing) return missing
      return { result: 'shown', reply: await pickAppointment(turn, 'cancel', a.booking_ref) }
    }
    case 'confirm_pending_action': {
      if (!turn.pending) return { result: { error: 'There is nothing waiting for confirmation.' } }
      if (turn.pending.origin_event_id === turn.eventId) return { result: { error: 'The patient has not seen the summary yet.' } }
      return { result: 'done', reply: await commit(turn, turn.pending.id) }
    }
    case 'discard_pending_action': await closePending(turn, 'declined'); turn.state = {}; return { result: 'Discarded. Nothing was booked or changed.' }
    case 'escalate_to_human': {
      const a = parsed.data as z.infer<typeof SCHEMAS.escalate_to_human>
      // This pauses the assistant, so a model that misread small talk is asked to look again once.
      if (a.reason === 'human_requested' && !asksHuman(turn.text) && !turn.handoverChecked) {
        turn.handoverChecked = true
        return { result: { error: 'Not handed over. The latest message does not clearly ask for a person. If it does, call this again; otherwise answer the patient yourself.' } }
      }
      await escalate(turn, a.reason, a.summary)
      const key = ({ human_requested: 'human', unanswered: 'unknown', complaint: 'complaint', medical_advice: 'medical', emergency: 'emergency', data_request: 'data_request' } as const)[a.reason]
      return { result: 'handed over', reply: { text: t(key, turn.lang, { number: ctx.clinic.emergency_number }) } }
    }
  }
}
