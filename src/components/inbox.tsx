'use client'
import { ArrowLeft, Search, SendHorizontal } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { erasePatient, markSeen, resolveConversation, sendStaffReply, setTakeover } from '@/app/actions/inbox'
import { REASONS } from '@/lib/labels'
import { fmtDateShort, fmtTime, localDate } from '@/lib/time'
import { options, rich, Ticks, type Msg } from './message'
import { Badge, Button, cx, Dialog, StatusBadge, useRun } from './ui'

export interface Conv { id: string; channel: string; status: string; ai_paused: boolean; ai_paused_reason: string | null; language: string | null; unread_count: number; last_message_at: string; last_message_preview: string; last_inbound_at: string | null; patients: { id: string; wa_id: string; name: string; profile_name: string; reminders_enabled: boolean; opted_out_at: string | null; is_synthetic: boolean } }
interface Props { list: Conv[]; active: Conv | null; messages: Msg[]; appts: { id: string; booking_ref: string; starts_at: string; status: string; services: { name: string } }[]; escalations: { id: string; reason: string; summary: string; priority: string; created_at: string }[]; tz: string; q: string; filter: string; admin: boolean }
const LANG: Record<string, string> = { en: 'English', hi: 'Hindi', kn: 'Kannada' }
const name = (c: Conv) => c.patients.name || c.patients.profile_name || (c.patients.wa_id.startsWith('sim') ? 'Simulator patient' : `+${c.patients.wa_id}`)
const AUTHOR: Record<string, string> = { ai: 'Assistant', staff: 'Staff', system: 'Automatic' }

export function Inbox(p: Props) {
  const router = useRouter(); const [q, setQ] = useState(p.q); const { run, busy } = useRun(); const [erase, setErase] = useState(false)
  const href = (o: Record<string, string>) => { const s = new URLSearchParams({ ...(p.q ? { q: p.q } : {}), ...(p.filter ? { f: p.filter } : {}), ...o }); for (const [k, v] of [...s]) if (!v) s.delete(k); return `/inbox?${s}` }
  const c = p.active; const end = useRef<HTMLDivElement>(null); const lastId = p.messages.at(-1)?.id
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [lastId, c?.id])
  useEffect(() => { if (c?.unread_count) void markSeen(c.id) }, [c?.id, c?.unread_count])
  const closed = c?.channel === 'whatsapp' && (!c.last_inbound_at || Date.now() - new Date(c.last_inbound_at).getTime() > 24 * 3600_000)
  const stamp = (d: string) => (localDate(d, p.tz) === localDate(new Date(), p.tz) ? fmtTime(d, p.tz) : fmtDateShort(d, p.tz))

  return <div className="-mx-4 -my-6 grid h-[calc(100dvh-56px)] border-line sm:-mx-7 sm:-my-8 lg:h-dvh lg:grid-cols-[310px_minmax(0,1fr)] xl:grid-cols-[310px_minmax(0,1fr)_270px]" style={{ maxHeight: 'calc(100dvh - 31px)' }}>
    <section aria-label="Conversations" className={cx('flex min-h-0 flex-col border-r border-line', c && 'max-lg:hidden')}>
      <div className="space-y-3 border-b border-line p-4"><h1 className="text-[18px] font-semibold">Inbox</h1>
        <form role="search" className="relative" onSubmit={(e) => { e.preventDefault(); router.push(href({ q })) }}><Search size={15} className="absolute top-2.5 left-2.5 text-soft" /><input className="input h-9 pl-8" aria-label="Search by name or number" placeholder="Name or number" value={q} onChange={(e) => setQ(e.target.value)} /></form>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter">{[['', 'All'], ['attention', 'Attention'], ['unread', 'Unread'], ['paused', 'Taken over']].map(([f, l]) => <Link key={f} href={href({ f })} aria-current={p.filter === f} className={cx('rounded-md px-2 py-1 text-[12.5px]', p.filter === f ? 'bg-teal-50 font-medium text-teal-800' : 'text-soft hover:bg-wash')}>{l}</Link>)}</div></div>
      <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">{p.list.map((x) => <li key={x.id}><Link href={href({ c: x.id })} aria-current={c?.id === x.id} className={cx('block px-4 py-3 transition-colors', c?.id === x.id ? 'bg-teal-50' : 'hover:bg-wash')}><span className="flex items-baseline justify-between gap-2"><span className={cx('truncate', x.unread_count ? 'font-semibold' : 'font-medium')}>{name(x)}</span><time className="shrink-0 text-[12px] text-soft">{stamp(x.last_message_at)}</time></span><span className="mt-0.5 flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-[13px] text-soft">{x.last_message_preview}</span>{x.status === 'needs_human' && <Badge tone="amber">Attention</Badge>}{x.unread_count > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-teal-700 px-1 text-[11px] font-semibold text-white" aria-label={`${x.unread_count} unread`}>{x.unread_count}</span>}</span></Link></li>)}
        {!p.list.length && <li className="px-4 py-12 text-center text-soft">{p.q || p.filter ? 'No conversations match.' : 'No conversations yet. Try the simulator to start one.'}</li>}</ul>
    </section>

    {c ? <section aria-label={`Conversation with ${name(c)}`} className="flex min-h-0 flex-col">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-3"><Link href={href({})} aria-label="Back to conversations" className="-ml-1 rounded p-1 hover:bg-wash lg:hidden"><ArrowLeft size={18} /></Link><div className="min-w-0 flex-1"><h2 className="truncate text-[15px] font-semibold">{name(c)}</h2><p className="text-[12.5px] text-soft">{c.ai_paused ? 'Assistant paused' : 'Assistant is replying'}</p></div>
        {c.status === 'needs_human' && !c.ai_paused && <Button size="sm" disabled={busy} onClick={() => run(() => resolveConversation(c.id))}>Mark resolved</Button>}
        <Button size="sm" variant={c.ai_paused ? 'primary' : 'secondary'} disabled={busy} onClick={() => run(() => setTakeover({ conversation_id: c.id, paused: !c.ai_paused }))}>{c.ai_paused ? 'Resume assistant' : 'Take over'}</Button></header>
      {p.escalations.map((e) => <p key={e.id} className={cx('border-b border-line px-4 py-2 text-[13px]', e.priority === 'urgent' ? 'bg-[#fcebe9] text-[#96241a]' : 'bg-[#fdf3dc] text-[#6b4200]')}><strong className="font-semibold">{REASONS[e.reason]}.</strong> {e.summary}</p>)}
      <div className="min-h-0 flex-1 overflow-y-auto bg-wash px-4 py-5"><ol className="mx-auto max-w-2xl space-y-2">{p.messages.map((m, i) => { const day = localDate(m.created_at, p.tz); const first = !i || localDate(p.messages[i - 1].created_at, p.tz) !== day; const o = options(m); return <li key={m.id}>
        {first && <p className="my-3 text-center text-[12px] text-soft">{fmtDateShort(m.created_at, p.tz)}</p>}
        <div className={cx('flex', m.direction === 'outbound' && 'justify-end')}><div className={cx('max-w-[82%] rounded-lg px-3 py-2', m.direction === 'inbound' ? 'border border-line bg-white' : m.author === 'staff' ? 'bg-[#eaf2fd]' : 'bg-teal-100')}>
          <p className="break-words whitespace-pre-wrap">{rich(m.body)}</p>
          {(o.buttons.length > 0 || o.list) && <p className="mt-1.5 text-[12.5px] text-soft">Options: {(o.list?.rows ?? o.buttons).map((b) => b.title).join(', ')}</p>}
          <p className="mt-1 flex items-center justify-end gap-1.5 text-[11.5px] text-soft">{AUTHOR[m.author]}<time>{fmtTime(m.created_at, p.tz)}</time><Ticks m={m} /></p>
          {m.status === 'failed' && <p className="text-[12px] text-[#96241a]">Not delivered. {m.error_detail}</p>}</div></div></li> })}</ol><div ref={end} /></div>
      <form className="border-t border-line p-3" onSubmit={async (e) => { e.preventDefault(); const f = e.currentTarget; const text = String(new FormData(f).get('text') ?? '').trim(); if (!text) return; const r = await run(() => sendStaffReply({ conversation_id: c.id, text }), true); if (r?.ok) f.reset() }}>
        <div className="flex items-end gap-2"><textarea name="text" rows={1} disabled={closed} aria-label="Reply" placeholder={closed ? 'Replies are closed' : 'Reply as staff'} className="input max-h-40 min-h-[39px] resize-none [field-sizing:content]" onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit() } }} /><Button type="submit" variant="primary" disabled={busy || closed} aria-label="Send" className="h-[39px]"><SendHorizontal size={16} /></Button></div>
        <p className="mt-1.5 text-[12px] text-soft">{closed ? 'WhatsApp allows free replies only within 24 hours of the patient’s last message.' : c.ai_paused ? 'The assistant stays quiet until you resume it.' : 'Sending a reply pauses the assistant for this chat.'}</p></form>
    </section> : <div className="hidden place-items-center bg-wash text-soft lg:grid">Choose a conversation</div>}

    {c && <aside aria-label="Patient" className="hidden min-h-0 overflow-y-auto border-l border-line p-5 xl:block"><h2 className="text-[15px] font-semibold">Patient</h2>
      <dl className="mt-3 space-y-2.5 text-[13.5px]">{[['Name', c.patients.name || 'Not given'], ['WhatsApp', c.patients.wa_id.startsWith('sim') ? 'Simulator' : `+${c.patients.wa_id}`], ['Language', LANG[c.language ?? ''] ?? 'Not detected'], ['Reminders', c.patients.opted_out_at ? 'Opted out' : c.patients.reminders_enabled ? 'On' : 'Off']].map(([k, v]) => <div key={k}><dt className="text-[12.5px] text-soft">{k}</dt><dd className="break-words">{v}</dd></div>)}</dl>
      <h3 className="mt-6 mb-2 font-semibold">Appointments</h3>{p.appts.length ? <ul className="divide-y divide-line border-y border-line">{p.appts.map((a) => <li key={a.id} className="py-2.5"><Link href={`/appointments?view=day&date=${localDate(a.starts_at, p.tz)}`} className="font-medium hover:underline">{fmtDateShort(a.starts_at, p.tz)}, {fmtTime(a.starts_at, p.tz)}</Link><p className="mb-1 text-[12.5px] text-soft">{a.services.name}, {a.booking_ref}</p><StatusBadge status={a.status} /></li>)}</ul> : <p className="text-soft">None yet</p>}
      {p.admin && <Button size="sm" variant="danger" className="mt-7" onClick={() => setErase(true)}>Erase patient data</Button>}
      <Dialog open={erase} onClose={() => setErase(false)} title="Erase this patient's data?"><p className="mb-5 text-soft">This deletes the conversation, removes the name and number, and cancels upcoming appointments without notifying the patient. It cannot be undone.</p><div className="flex justify-end gap-2"><Button onClick={() => setErase(false)}>Keep data</Button><Button variant="danger" disabled={busy} onClick={async () => { const r = await run(() => erasePatient(c.patients.id)); if (r?.ok) { setErase(false); router.push('/inbox') } }}>Erase data</Button></div></Dialog>
    </aside>}
  </div>
}
