import Link from 'next/link'
import { HoursEditor } from '@/components/hours-editor'
import { PageHead, Section } from '@/components/static'
import { isAdmin, requirePage } from '@/server/auth'
import { must } from '@/server/db'

export default async function Hours() {
  const m = await requirePage()
  const [hours, doctors, sched] = await Promise.all([m.supabase.from('clinic_hours').select('*').eq('clinic_id', m.clinicId).order('opens'), m.supabase.from('doctors').select('id,name,specialization').eq('clinic_id', m.clinicId).eq('active', true).order('name'), m.supabase.from('doctor_schedules').select('*').eq('clinic_id', m.clinicId).order('start_time')])
  const all = must(sched) as any[]; const ch = (must(hours) as any[]).map((h) => ({ weekday: h.weekday, start: h.opens.slice(0, 5), end: h.closes.slice(0, 5) })); const ro = !isAdmin(m)
  return <><PageHead title="Working hours" note="Patients are offered times only when the clinic is open and the doctor is working. Add two ranges on a day to leave a break between them."><Link href="/appointments" className="text-[13px] font-medium text-teal-700 hover:underline">Back to calendar</Link></PageHead>
    <Section title="Clinic"><HoursEditor key={JSON.stringify(ch)} doctorId={null} initial={ch} readOnly={ro} /></Section>
    {(must(doctors) as any[]).map((d) => { const r = all.filter((s) => s.doctor_id === d.id).map((s) => ({ weekday: s.weekday, start: s.start_time.slice(0, 5), end: s.end_time.slice(0, 5) })); return <Section key={d.id} title={d.name} note={d.specialization}><HoursEditor key={JSON.stringify(r)} doctorId={d.id} initial={r} readOnly={ro} /></Section> })}</>
}
