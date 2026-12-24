import { Integrations } from '@/components/integrations'
import { Empty, PageHead, Section } from '@/components/static'
import { Badge } from '@/components/ui'
import { fmtDateShort, fmtTime } from '@/lib/time'
import { requirePage } from '@/server/auth'
import { must } from '@/server/db'
import { integrationStatus } from '@/server/integrations'

export default async function Page() {
  const m = await requirePage(true)
  const [s, logs, jobs] = await Promise.all([integrationStatus(m.clinicId),
    m.supabase.from('messages').select('id,created_at,kind,status,attempts,error_code,error_detail,conversations!inner(channel)').eq('clinic_id', m.clinicId).eq('direction', 'outbound').eq('conversations.channel', 'whatsapp').order('created_at', { ascending: false }).limit(25),
    m.supabase.from('notification_jobs').select('id,kind,offset_minutes,scheduled_for,status,last_error').eq('clinic_id', m.clinicId).order('scheduled_for', { ascending: false }).limit(25)])
  const at = (d: string) => `${fmtDateShort(d, m.timezone)}, ${fmtTime(d, m.timezone)}`; const tone = (x: string) => (x === 'failed' ? 'red' : ['read', 'delivered', 'sent'].includes(x) ? 'teal' : x === 'pending' || x === 'queued' ? 'amber' : 'gray') as 'red'
  const Log = ({ rows }: { rows: { id: string; when: string; what: string; status: string; note: string }[] }) => <div className="overflow-x-auto border-y border-line"><table className="w-full min-w-[520px] text-[13.5px]"><tbody className="divide-y divide-line">{rows.map((r) => <tr key={r.id}><td className="w-44 py-2 text-soft tabular-nums">{r.when}</td><td className="pr-3">{r.what}</td><td className="pr-3"><Badge tone={tone(r.status)}>{r.status}</Badge></td><td className="text-soft">{r.note}</td></tr>)}</tbody></table></div>
  const l = must(logs) as any[]; const j = must(jobs) as any[]
  return <><PageHead title="Integrations" /><Integrations s={s} tz={m.timezone}>
    <Section title="WhatsApp delivery log" note="Message text is not shown here.">{l.length ? <Log rows={l.map((x) => ({ id: x.id, when: at(x.created_at), what: x.kind, status: x.status, note: x.error_detail ? `${x.error_detail} (${x.error_code})` : x.attempts > 1 ? `${x.attempts} attempts` : '' }))} /> : <Empty title="No WhatsApp messages sent yet" />}</Section>
    <Section title="Reminders and notices">{j.length ? <Log rows={j.map((x) => ({ id: x.id, when: at(x.scheduled_for), what: x.kind === 'reminder' ? `Reminder, ${x.offset_minutes / 60} h before` : x.kind.replace(/_/g, ' '), status: x.status, note: x.last_error ?? '' }))} /> : <Empty title="Nothing scheduled" />}</Section></Integrations></>
}
