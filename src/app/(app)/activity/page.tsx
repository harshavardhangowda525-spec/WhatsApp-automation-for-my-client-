import { Empty, PageHead } from '@/components/static'
import { fmtDateShort, fmtTime } from '@/lib/time'
import { requirePage } from '@/server/auth'
import { must } from '@/server/db'

const TABLES: Record<string, string> = { clinics: 'Clinic details', ai_settings: 'AI settings', clinic_hours: 'Clinic hours', doctors: 'Doctor', services: 'Service', doctor_schedules: 'Doctor hours', blocked_slots: 'Blocked time', knowledge_base: 'Knowledge entry' }
const label = (a: string) => { const [e, v] = a.split('.'); const verb = { insert: 'added', update: 'changed', delete: 'removed' }[v]; return verb && TABLES[e] ? `${TABLES[e]} ${verb}` : a.replace(/[._]/g, ' ').replace(/^./, (c) => c.toUpperCase()) }
export default async function Activity() {
  const m = await requirePage(true)
  const [logs, users] = await Promise.all([m.supabase.from('audit_logs').select('*').eq('clinic_id', m.clinicId).order('created_at', { ascending: false }).limit(200), m.supabase.from('clinic_users').select('user_id,display_name').eq('clinic_id', m.clinicId)])
  const who = new Map((must(users) as any[]).map((u) => [u.user_id, u.display_name])); const at = (d: string) => `${fmtDateShort(d, m.timezone)}, ${fmtTime(d, m.timezone)}`
  const note = (d: any) => (d.fields ? `Fields: ${d.fields.join(', ').replace(/_/g, ' ')}` : d.from && d.to ? (/\dT/.test(d.from) ? `${at(d.from)} to ${at(d.to)}` : `${d.from} to ${d.to}`) : d.starts_at ? at(d.starts_at) : '')
  const rows = must(logs) as any[]
  return <><PageHead title="Activity log" note="The latest 200 changes. Entries cannot be edited or deleted here." />{rows.length ? <div className="overflow-x-auto border-y border-line"><table className="w-full min-w-[640px]"><thead><tr className="text-left text-[13px] text-soft"><th className="w-44 py-2.5 font-normal">When</th><th className="font-normal">What</th><th className="font-normal">Who</th><th className="font-normal">Details</th></tr></thead><tbody className="divide-y divide-line border-t border-line">{rows.map((r) => <tr key={r.id}><td className="py-2.5 text-soft tabular-nums">{at(r.created_at)}</td><td className="pr-4">{label(r.action)}</td><td className="pr-4">{r.actor_type === 'staff' ? who.get(r.actor_id) ?? 'Staff' : r.actor_type === 'patient' ? 'Patient' : 'System'}</td><td className="text-soft">{note(r.detail)}</td></tr>)}</tbody></table></div> : <Empty title="No activity yet" />}</>
}
