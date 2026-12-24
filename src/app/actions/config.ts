'use server'
import { z } from 'zod'
import { db, must } from '@/server/db'
import { getClinicContext, invalidateClinic } from '@/server/clinic'
import { clinicFacts } from '@/server/ai/agent'
import { searchKb } from '@/server/engine/nlu'
import { act, bool, check, csv, formObject, optUuid } from './lib'
import type { Result } from './lib'

const text = (max: number) => z.string().trim().max(max).default('')
const url = z.union([z.literal(''), z.url({ protocol: /^https$/ })]).default('')
const money = z.union([z.literal(''), z.coerce.number().min(0).max(10_000_000)]).transform((v) => (v === '' ? null : v))

export async function saveClinic(_: Result | null, fd: FormData) {
  return act({ admin: true, input: formObject(fd), schema: z.object({
    name: z.string().trim().min(1).max(120), description: text(1000), address: text(400), maps_url: url, phone: text(40), email: z.union([z.literal(''), z.email()]), payment_methods: csv,
  }), run: async (m, v) => { check(await m.supabase.from('clinics').update(v).eq('id', m.clinicId).select('id').single()) } })
}
export async function savePolicies(_: Result | null, fd: FormData) {
  return act({ admin: true, input: formObject(fd), schema: z.object({
    appointment_policy: text(1000), cancellation_policy: text(1000), pre_appointment_instructions: text(1000), privacy_notice: text(1000), emergency_number: z.string().regex(/^\d{3,12}$/),
    slot_interval_minutes: z.coerce.number().int().min(5).max(120), min_notice_minutes: z.coerce.number().int().min(0).max(10080), max_advance_days: z.coerce.number().int().min(1).max(365),
    cancel_cutoff_minutes: z.coerce.number().int().min(0).max(10080), max_active_bookings_per_number: z.coerce.number().int().min(1).max(50), retention_days: z.coerce.number().int().min(7).max(3650),
  }), run: async (m, v) => { check(await m.supabase.from('clinics').update(v).eq('id', m.clinicId).select('id').single()) } })
}
export async function saveDoctor(_: Result | null, fd: FormData) {
  return act({ admin: true, input: formObject(fd), schema: z.object({ id: optUuid, name: z.string().trim().min(1).max(120), qualifications: text(300), specialization: text(120), bio: text(1000), languages: csv, aliases: csv, active: bool, services: z.array(z.uuid()).default([]) }),
    run: async (m, { id, services, ...v }) => {
      const row = check(await (id ? m.supabase.from('doctors').update(v).eq('id', id).eq('clinic_id', m.clinicId) : m.supabase.from('doctors').insert({ ...v, clinic_id: m.clinicId })).select('id').single())
      const have = (check(await m.supabase.from('doctor_services').select('service_id').eq('doctor_id', row.id)) as { service_id: string }[]).map((x) => x.service_id)
      const add = services.filter((s) => !have.includes(s)); const drop = have.filter((s) => !services.includes(s))
      if (add.length) check(await m.supabase.from('doctor_services').insert(add.map((service_id) => ({ clinic_id: m.clinicId, doctor_id: row.id, service_id }))).select('doctor_id'))
      if (drop.length) check(await m.supabase.from('doctor_services').delete().eq('doctor_id', row.id).in('service_id', drop).select('doctor_id'))
      return { message: id ? 'Doctor saved' : 'Doctor added. Set their working hours next.' }
    } })
}
export async function saveService(_: Result | null, fd: FormData) {
  return act({ admin: true, input: formObject(fd), schema: z.object({ id: optUuid, name: z.string().trim().min(1).max(120), category: text(60), description: text(600), fee_inr: money, fee_note: text(200), duration_minutes: z.coerce.number().int().min(5).max(480), buffer_minutes: z.coerce.number().int().min(0).max(120), aliases: csv, active: bool }),
    run: async (m, { id, ...v }) => { check(await (id ? m.supabase.from('services').update(v).eq('id', id).eq('clinic_id', m.clinicId) : m.supabase.from('services').insert({ ...v, clinic_id: m.clinicId })).select('id').single()) } })
}
export async function saveFaq(_: Result | null, fd: FormData) {
  return act({ admin: true, input: formObject(fd), schema: z.object({ id: optUuid, category: z.enum(['faq', 'policy', 'instruction', 'general']), question: z.string().trim().min(1).max(300), answer: z.string().trim().min(1).max(2000), keywords: csv, active: bool }),
    run: async (m, { id, ...v }) => { check(await (id ? m.supabase.from('knowledge_base').update(v).eq('id', id).eq('clinic_id', m.clinicId) : m.supabase.from('knowledge_base').insert({ ...v, clinic_id: m.clinicId })).select('id').single()) } })
}
export async function deleteItem(input: { table: string; id: string }) {
  return act({ admin: true, schema: z.object({ table: z.enum(['doctors', 'services', 'knowledge_base']), id: z.uuid() }), input, run: async (m, v) => { check(await m.supabase.from(v.table).delete().eq('id', v.id).eq('clinic_id', m.clinicId).select('id')); return { message: 'Deleted' } } })
}
export async function testKnowledge(question: string) {
  return act({ schema: z.string().trim().min(2).max(300), input: question, run: async (m, q) => {
    invalidateClinic(m.clinicId)
    const ctx = await getClinicContext(m.clinicId)
    return { message: '', data: { matches: searchKb(q, ctx.kb, 4).map((e) => ({ id: e.id, question: e.question, answer: e.answer })), facts: clinicFacts(ctx, q) } }
  } })
}

export async function saveAi(_: Result | null, fd: FormData) {
  return act({ admin: true, input: formObject(fd), schema: z.object({
    auto_reply_enabled: bool, receptionist_name: z.string().trim().min(1).max(40), response_tone: z.enum(['warm', 'professional', 'concise']), supported_languages: z.array(z.enum(['en', 'hi', 'kn'])).min(1, 'choose at least one'),
    provider: z.enum(['auto', 'gemini', 'openai', 'builtin']), pause_on_complaint: bool, pause_on_medical_advice: bool, pause_on_unanswered: bool, pause_on_booking_failure: bool,
    notify_confirmation: bool, notify_reschedule: bool, notify_cancellation: bool, reminder_hours: csv,
  }), run: async (m, { reminder_hours, ...v }) => {
    const offsets = z.array(z.coerce.number().min(0.25, 'reminders must be at least 15 minutes before').max(336)).max(5, 'use at most five reminders').safeParse(reminder_hours)
    if (!offsets.success) { const { UserError } = await import('./lib'); throw new UserError(`Reminders: ${offsets.error.issues[0].message}`) }
    check(await m.supabase.from('ai_settings').update({ ...v, reminder_offsets_minutes: offsets.data.map((h) => Math.round(h * 60)) }).eq('clinic_id', m.clinicId).select('clinic_id').single())
    must(await db().rpc('resync_reminders', { p_clinic: m.clinicId }))
  } })
}
