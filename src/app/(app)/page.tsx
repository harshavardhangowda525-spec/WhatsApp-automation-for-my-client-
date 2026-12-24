import Link from 'next/link'
import { BookingsChart } from '@/components/bookings-chart'
import { Empty, PageHead } from '@/components/static'
import { Badge, StatusBadge } from '@/components/ui'
import { REASONS } from '@/lib/labels'
import { requirePage } from '@/server/auth'
import { db, must } from '@/server/db'
import { fmtDate, fmtTime, localDate, zonedToUtc, addDays } from '@/lib/time'


export default async function Overview() {
  const m = await requirePage(); const tz = m.timezone; const today = localDate(new Date(), tz)
  const [stats, todays, attention] = await Promise.all([
    db().rpc('dashboard_stats', { p_clinic: m.clinicId }),
    m.supabase.from('appointments').select('id,starts_at,patient_name,status,doctors(name),services(name)').eq('clinic_id', m.clinicId).neq('status', 'cancelled').gte('starts_at', zonedToUtc(today, '00:00', tz).toISOString()).lt('starts_at', zonedToUtc(addDays(today, 1), '00:00', tz).toISOString()).order('starts_at'),
    m.supabase.from('escalation_requests').select('id,reason,priority,created_at,conversation_id,conversations(patients(name,profile_name,wa_id))').eq('clinic_id', m.clinicId).eq('status', 'open').order('created_at', { ascending: false }).limit(20),
  ])
  const s = must(stats) as any
  const order = { urgent: 0, high: 1, normal: 2 } as Record<string, number>
  const queue = (must(attention) as any[]).sort((a, b) => order[a.priority] - order[b.priority]).slice(0, 6)
  const rate = s.enquiries ? Math.round((s.booked_conversations / s.enquiries) * 100) : null
  const tiles: [string, number | string, string?][] = [
    ["Today's appointments", s.today], ['Upcoming', s.upcoming], ['Booked by the assistant', s.ai_handled, `of ${s.total} in total`], ['Cancelled', s.cancelled],
    ['Conversations', s.enquiries, 'last 30 days'], ['Needing attention', s.needs_human], ['Booking conversion', rate == null ? 'No data' : `${rate}%`, rate == null ? 'no conversations yet' : `${s.booked_conversations} of ${s.enquiries} conversations`], ['All appointments', s.total],
  ]
  return <>
    <PageHead title="Overview" note={fmtDate(new Date(), tz)} />
    <dl className="grid grid-cols-2 border-t border-l border-line lg:grid-cols-4">{tiles.map(([k, v, note]) => <div key={k} className="border-r border-b border-line px-4 py-4 sm:px-5"><dt className="text-[13px] text-soft">{k}</dt><dd className="mt-1 text-[26px] leading-tight font-semibold">{v}</dd><dd className="min-h-5 text-[12.5px] text-soft">{note}</dd></div>)}</dl>
    <div className="mt-9 grid gap-x-10 gap-y-9 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <section><h2 className="mb-3 text-[15px] font-semibold">Bookings made, last 14 days</h2><BookingsChart data={s.daily.map((d: any) => ({ ...d, label: new Date(`${d.day}T00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }) }))} /></section>
      <section><h2 className="mb-3 text-[15px] font-semibold">Needs attention</h2>
        {queue.length ? <ul className="divide-y divide-line border-y border-line">{queue.map((q) => { const p = q.conversations?.patients; return <li key={q.id}><Link href={`/inbox?c=${q.conversation_id}`} className="flex items-center justify-between gap-3 px-1 py-2.5 hover:bg-wash"><span className="min-w-0"><span className="block truncate font-medium">{p?.name || p?.profile_name || p?.wa_id}</span><span className="text-[13px] text-soft">{REASONS[q.reason]}</span></span>{q.priority !== 'normal' && <Badge tone={q.priority === 'urgent' ? 'red' : 'amber'}>{q.priority === 'urgent' ? 'Urgent' : 'High'}</Badge>}</Link></li> })}</ul>
          : <div className="border-y border-line"><Empty title="Nothing is waiting">Conversations that need a person will appear here.</Empty></div>}
      </section>
    </div>
    <section className="mt-9"><div className="mb-3 flex items-baseline justify-between"><h2 className="text-[15px] font-semibold">Today&apos;s schedule</h2><Link href="/appointments" className="text-[13px] font-medium text-teal-700 hover:underline">Open calendar</Link></div>
      {todays.data?.length ? <div className="overflow-x-auto"><table className="w-full min-w-[560px] border-y border-line"><thead className="sr-only"><tr><th>Time</th><th>Patient</th><th>Service</th><th>Doctor</th><th>Status</th></tr></thead><tbody className="divide-y divide-line">{(todays.data as any[]).map((a) => <tr key={a.id}><td className="w-24 py-2.5 pl-1 font-medium tabular-nums">{fmtTime(a.starts_at, tz)}</td><td className="py-2.5">{a.patient_name}</td><td className="text-soft">{a.services.name}</td><td className="text-soft">{a.doctors.name}</td><td className="pr-1 text-right"><StatusBadge status={a.status} /></td></tr>)}</tbody></table></div>
        : <div className="border-y border-line"><Empty title="No appointments today">New bookings appear here as soon as they are confirmed.</Empty></div>}
    </section>
  </>
}
