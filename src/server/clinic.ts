import 'server-only'
import type { AiSettings, Clinic, ClinicHour, Doctor, DoctorSchedule, DoctorService, KbEntry, Service } from '@/lib/types'
import { db, must } from './db'

export interface ClinicContext {
  clinic: Clinic; ai: AiSettings; hours: ClinicHour[]; doctors: Doctor[]; services: Service[]
  doctorServices: DoctorService[]; schedules: DoctorSchedule[]; kb: KbEntry[]
  closures: { starts_at: string; ends_at: string; reason: string }[]
}

const TTL_MS = 30_000
// On globalThis because Next.js bundles pages, actions and routes separately; a plain module
// variable would leave each with its own copy and edits would not clear the others.
const shared = globalThis as { __clinicCache?: Map<string, { at: number; value: Promise<ClinicContext> }> }
const cache = (shared.__clinicCache ??= new Map())

/** Public clinic knowledge (no patient data), cached briefly so edits go live without a deploy. */
export function getClinicContext(clinicId: string): Promise<ClinicContext> {
  const hit = cache.get(clinicId)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value
  const value = load(clinicId)
  cache.set(clinicId, { at: Date.now(), value })
  value.catch(() => cache.delete(clinicId))
  return value
}
export const invalidateClinic = (clinicId: string) => cache.delete(clinicId)

async function load(id: string): Promise<ClinicContext> {
  const d = db()
  const [clinic, ai, hours, doctors, services, ds, schedules, kb, closures] = await Promise.all([
    d.from('clinics').select('*').eq('id', id).single(),
    d.from('ai_settings').select('*').eq('clinic_id', id).single(),
    d.from('clinic_hours').select('*').eq('clinic_id', id).order('weekday').order('opens'),
    d.from('doctors').select('*').eq('clinic_id', id).eq('active', true).order('name'),
    d.from('services').select('*').eq('clinic_id', id).eq('active', true).order('name'),
    d.from('doctor_services').select('*').eq('clinic_id', id),
    d.from('doctor_schedules').select('*').eq('clinic_id', id).order('weekday').order('start_time'),
    d.from('knowledge_base').select('*').eq('clinic_id', id).eq('active', true).order('created_at'),
    d.from('blocked_slots').select('starts_at,ends_at,reason').eq('clinic_id', id).is('doctor_id', null).gt('ends_at', new Date().toISOString()).order('starts_at').limit(10),
  ])
  return {
    clinic: must(clinic), ai: must(ai), hours: must(hours), doctors: must(doctors), services: must(services),
    doctorServices: must(ds), schedules: must(schedules), kb: must(kb), closures: must(closures),
  }
}

export function feeFor(ctx: ClinicContext, serviceId: string, doctorId?: string): number | null {
  const override = doctorId ? ctx.doctorServices.find((x) => x.service_id === serviceId && x.doctor_id === doctorId)?.fee_inr : null
  return override ?? ctx.services.find((s) => s.id === serviceId)?.fee_inr ?? null
}
export function doctorsFor(ctx: ClinicContext, serviceId: string): Doctor[] {
  const ids = new Set(ctx.doctorServices.filter((x) => x.service_id === serviceId).map((x) => x.doctor_id))
  return ctx.doctors.filter((d) => ids.has(d.id))
}
export function servicesFor(ctx: ClinicContext, doctorId: string): Service[] {
  const ids = new Set(ctx.doctorServices.filter((x) => x.doctor_id === doctorId).map((x) => x.service_id))
  return ctx.services.filter((s) => ids.has(s.id))
}
export const inr = (n: number | null) => (n == null ? null : `₹${Number(n).toLocaleString('en-IN')}`)
