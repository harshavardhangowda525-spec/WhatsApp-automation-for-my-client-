import { Calendar } from '@/components/calendar'
import { requirePage, isAdmin } from '@/server/auth'
import { must } from '@/server/db'
import { addDays, localDate, weekday, zonedToUtc } from '@/lib/time'

export default async function Appointments({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const m = await requirePage(); const q = await searchParams; const tz = m.timezone; const today = localDate(new Date(), tz)
  const view = q.view === 'day' || q.view === 'month' ? q.view : 'week'
  const date = /^\d{4}-\d{2}-\d{2}$/.test(q.date ?? '') && !Number.isNaN(Date.parse(q.date!)) ? q.date! : today
  const monday = (d: string) => addDays(d, -((weekday(d) + 6) % 7))
  const first = view === 'day' ? date : view === 'week' ? monday(date) : monday(`${date.slice(0, 8)}01`)
  const days = view === 'day' ? 1 : view === 'week' ? 7 : 42
  const from = zonedToUtc(first, '00:00', tz).toISOString(); const to = zonedToUtc(addDays(first, days), '00:00', tz).toISOString()
  const [doctors, services, links, appts, blocks] = await Promise.all([
    m.supabase.from('doctors').select('id,name,active').eq('clinic_id', m.clinicId).order('name'), m.supabase.from('services').select('id,name,duration_minutes,active').eq('clinic_id', m.clinicId).order('name'),
    m.supabase.from('doctor_services').select('doctor_id,service_id').eq('clinic_id', m.clinicId),
    m.supabase.from('appointments').select('id,booking_ref,patient_name,starts_at,ends_at,status,source,fee_inr,doctor_id,service_id,cancel_reason,patients(wa_id,is_synthetic)').eq('clinic_id', m.clinicId).gte('starts_at', from).lt('starts_at', to).order('starts_at').limit(1000),
    m.supabase.from('blocked_slots').select('id,doctor_id,kind,starts_at,ends_at,reason').eq('clinic_id', m.clinicId).lt('starts_at', to).gt('ends_at', from),
  ])
  return <Calendar {...{ view, date, first, days, today, tz }} admin={isAdmin(m)} doctorId={q.doctor ?? ''} doctors={must(doctors)} services={must(services)} links={must(links)} appts={must(appts) as any} blocks={must(blocks)} />
}
