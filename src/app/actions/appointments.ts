'use server'
import { after } from 'next/server'
import { z } from 'zod'
import type { BookingResult, Slot } from '@/lib/types'
import { db, must } from '@/server/db'
import { syncCalendar } from '@/server/jobs/calendar'
import { sendDueNotifications } from '@/server/jobs/notifications'
import { act, check, UserError } from './lib'
import { zonedToUtc } from '@/lib/time'

const ERRORS: Record<string, string> = {
  slot_unavailable: 'That time is no longer free. Please choose another.', not_found: 'Appointment not found.', not_active: 'This appointment can no longer be changed.',
  invalid_service: 'That service is not available.', name_required: 'Enter the patient name.',
}
const unwrap = (r: BookingResult) => { if (!r.ok) throw new UserError(ERRORS[r.error ?? ''] ?? 'The booking could not be changed.'); return r.appointment! }
const flush = () => after(async () => { await sendDueNotifications(); await syncCalendar() })
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export async function getSlots(input: { service_id: string; doctor_id?: string; date: string; ignore?: string }) {
  return act({ schema: z.object({ service_id: z.uuid(), doctor_id: z.uuid().optional(), date: day, ignore: z.uuid().optional() }), input, run: async (m, v) => ({
    data: must(await db().rpc('get_available_slots', { p_clinic: m.clinicId, p_service: v.service_id, p_doctor: v.doctor_id ?? null, p_from: v.date, p_to: v.date, p_ignore: v.ignore ?? null, p_min_notice: 0 })) as Slot[],
  }) })
}

/** Staff must know when the patient will not hear about a change automatically. */
async function noticeNote(patientId: string) {
  const p = must(await db().from('patients').select('opted_out_at,reminders_enabled,consented_at,is_synthetic').eq('id', patientId).single())
  return !p.is_synthetic && !p.opted_out_at && (p.reminders_enabled || p.consented_at) ? 'A WhatsApp notice is queued.' : 'The patient does not receive WhatsApp notices, so please tell them.'
}
export async function createAppointment(input: Record<string, unknown>) {
  return act({
    schema: z.object({ service_id: z.uuid(), doctor_id: z.uuid(), starts_at: z.iso.datetime({ offset: true }), patient_name: z.string().trim().min(2).max(80), phone: z.string().transform((s) => s.replace(/\D/g, '')).transform((s) => (s.length === 10 ? `91${s}` : s)).pipe(z.string().regex(/^\d{11,15}$/, 'enter a 10-digit mobile number, or include the country code')), notify: z.boolean() }),
    input, run: async (m, v) => {
      const p = must(await db().from('patients').upsert({ clinic_id: m.clinicId, wa_id: v.phone }, { onConflict: 'clinic_id,wa_id' }).select('id,name').single())
      if (!p.name || v.notify) await db().from('patients').update({ ...(p.name ? {} : { name: v.patient_name }), reminders_enabled: v.notify }).eq('id', p.id)
      const a = unwrap(must(await db().rpc('create_appointment', { p_clinic: m.clinicId, p_patient: p.id, p_doctor: v.doctor_id, p_service: v.service_id, p_starts_at: v.starts_at, p_patient_name: v.patient_name, p_source: 'dashboard', p_staff: m.userId, p_notify: v.notify })))
      flush()
      return { message: `Booked: ${a.booking_ref}` }
    },
  })
}
export async function rescheduleAppointment(input: { id: string; starts_at: string; doctor_id: string }) {
  return act({ schema: z.object({ id: z.uuid(), starts_at: z.iso.datetime({ offset: true }), doctor_id: z.uuid() }), input, run: async (m, v) => {
    const a = unwrap(must(await db().rpc('reschedule_appointment', { p_clinic: m.clinicId, p_appointment: v.id, p_starts_at: v.starts_at, p_doctor: v.doctor_id, p_staff: m.userId, p_notify: true })))
    flush(); return { message: `${a.booking_ref} moved. ${await noticeNote(a.patient_id)}` }
  } })
}
export async function cancelAppointment(input: { id: string; reason: string }) {
  return act({ schema: z.object({ id: z.uuid(), reason: z.string().max(300) }), input, run: async (m, v) => {
    const a = unwrap(must(await db().rpc('cancel_appointment', { p_clinic: m.clinicId, p_appointment: v.id, p_reason: v.reason || null, p_staff: m.userId, p_notify: true })))
    flush(); return { message: `${a.booking_ref} cancelled. ${await noticeNote(a.patient_id)}` }
  } })
}
export async function setStatus(input: { id: string; status: string }) {
  return act({ schema: z.object({ id: z.uuid(), status: z.enum(['confirmed', 'arrived', 'completed', 'no_show']) }), input, run: async (m, v) => {
    unwrap(must(await db().rpc('set_appointment_status', { p_clinic: m.clinicId, p_appointment: v.id, p_status: v.status, p_staff: m.userId }))); return { message: 'Status updated' }
  } })
}

export async function blockTime(input: Record<string, unknown>) {
  const hm = z.string().regex(/^\d{2}:\d{2}$/)
  return act({ schema: z.object({ doctor_id: z.union([z.uuid(), z.literal('')]), kind: z.enum(['holiday', 'leave', 'break', 'block']), from: day, to: day, all_day: z.boolean(), start: hm, end: hm, reason: z.string().max(200) }), input, run: async (m, v) => {
    const starts = zonedToUtc(v.from, v.all_day ? '00:00' : v.start, m.timezone); const ends = zonedToUtc(v.to, v.all_day ? '23:59' : v.end, m.timezone)
    if (ends <= starts) throw new UserError('The end must be after the start.')
    check(await m.supabase.from('blocked_slots').insert({ clinic_id: m.clinicId, doctor_id: v.doctor_id || null, kind: v.kind, starts_at: starts.toISOString(), ends_at: ends.toISOString(), reason: v.reason, created_by: m.userId }).select('id'))
    let q = m.supabase.from('appointments').select('id', { count: 'exact', head: true }).eq('clinic_id', m.clinicId).eq('status', 'confirmed').lt('starts_at', ends.toISOString()).gt('ends_at', starts.toISOString())
    if (v.doctor_id) q = q.eq('doctor_id', v.doctor_id)
    const { count } = await q
    return { message: count ? `Blocked. ${count} existing appointment${count > 1 ? 's' : ''} in this period still need${count > 1 ? '' : 's'} to be moved or cancelled.` : 'Time blocked' }
  } })
}
export async function unblockTime(id: string) {
  return act({ schema: z.uuid(), input: id, run: async (m, v) => { check(await m.supabase.from('blocked_slots').delete().eq('id', v).eq('clinic_id', m.clinicId).select('id')); return { message: 'Block removed' } } })
}

const ranges = z.array(z.object({ weekday: z.number().int().min(0).max(6), start: z.string().regex(/^\d{2}:\d{2}$/), end: z.string().regex(/^\d{2}:\d{2}$/) })).max(40)
  .refine((r) => r.every((x) => x.end > x.start), 'each end time must be after its start time')
  .refine((r) => !r.some((x, i) => r.some((y, j) => j > i && x.weekday === y.weekday && x.start < y.end && y.start < x.end)), 'time ranges on the same day overlap')
export async function saveHours(input: { doctor_id: string | null; ranges: { weekday: number; start: string; end: string }[] }) {
  return act({ admin: true, schema: z.object({ doctor_id: z.uuid().nullable(), ranges }), input, run: async (m, v) => {
    // Insert the new set before removing the old one, so a failure never leaves the week empty.
    const table = v.doctor_id ? 'doctor_schedules' : 'clinic_hours'
    const [s, e] = v.doctor_id ? ['start_time', 'end_time'] : ['opens', 'closes']
    let old = m.supabase.from(table).select(`id,weekday,${s},${e}`).eq('clinic_id', m.clinicId); if (v.doctor_id) old = old.eq('doctor_id', v.doctor_id)
    const before = check(await old) as unknown as Record<string, string | number>[]
    const key = (w: unknown, x: unknown) => `${w}-${String(x).slice(0, 5)}`
    const want = new Map(v.ranges.map((r) => [key(r.weekday, r.start), r]))
    if (v.ranges.length) check(await m.supabase.from(table).upsert(v.ranges.map((r) => ({ clinic_id: m.clinicId, ...(v.doctor_id ? { doctor_id: v.doctor_id } : {}), weekday: r.weekday, [s]: r.start, [e]: r.end })), { onConflict: v.doctor_id ? `doctor_id,weekday,${s}` : `clinic_id,weekday,${s}` }).select('id'))
    const gone = before.filter((b) => !want.has(key(b.weekday, b[s]))).map((b) => b.id as string)
    if (gone.length) check(await m.supabase.from(table).delete().in('id', gone).select('id'))
    return { message: 'Hours saved. New bookings use them immediately.' }
  } })
}
