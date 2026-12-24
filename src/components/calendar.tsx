'use client'
import { ChevronLeft, ChevronRight, Clock, Plus } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { blockTime, cancelAppointment, createAppointment, getSlots, rescheduleAppointment, setStatus, unblockTime } from '@/app/actions/appointments'
import { addDays, fmtDate, fmtDateShort, fmtTime, fmtWeekday, localDate, localTime } from '@/lib/time'
import type { Slot } from '@/lib/types'
import { PageHead } from './static'
import { APPT, Badge, Button, Check, cx, Dialog, SelectField, StatusBadge, TextField, useRun } from './ui'

interface Appt { id: string; booking_ref: string; patient_name: string; starts_at: string; ends_at: string; status: string; source: string; fee_inr: number | null; doctor_id: string; service_id: string; cancel_reason: string | null; patients: { wa_id: string; is_synthetic: boolean } }
interface Block { id: string; doctor_id: string | null; kind: string; starts_at: string; ends_at: string; reason: string }
interface Props { view: string; date: string; first: string; days: number; today: string; tz: string; admin: boolean; doctorId: string; doctors: { id: string; name: string; active: boolean }[]; services: { id: string; name: string; duration_minutes: number; active: boolean }[]; links: { doctor_id: string; service_id: string }[]; appts: Appt[]; blocks: Block[] }

const PX = 60 // pixels per hour
const EDGE: Record<string, string> = { confirmed: 'border-l-teal-600 bg-teal-50', arrived: 'border-l-[#257de0] bg-[#eaf2fd]', completed: 'border-l-[#8a9793] bg-[#eef2f1]', no_show: 'border-l-[#c98500] bg-[#fdf3dc]' }

export function Calendar(p: Props) {
  const router = useRouter(); const path = usePathname()
  const [detail, setDetail] = useState<string | null>(null); const [creating, setCreating] = useState<string | null>(null); const [blocking, setBlocking] = useState(false); const [block, setBlock] = useState<Block | null>(null); const [showCancelled, setShowCancelled] = useState(false)
  const go = (o: Partial<{ view: string; date: string; doctor: string }>) => { const s = new URLSearchParams({ view: p.view, date: p.date, ...(p.doctorId ? { doctor: p.doctorId } : {}), ...o }); if (!s.get('doctor')) s.delete('doctor'); router.push(`${path}?${s}`, { scroll: false }) }
  const appts = p.appts.filter((a) => (!p.doctorId || a.doctor_id === p.doctorId) && (showCancelled || a.status !== 'cancelled'))
  const blocks = p.blocks.filter((b) => !p.doctorId || !b.doctor_id || b.doctor_id === p.doctorId)
  const shift = (n: number) => { if (p.view === 'month') { const [y, m] = p.date.split('-').map(Number); go({ date: new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10) }) } else go({ date: addDays(p.date, n * p.days) }) }
  const title = p.view === 'day' ? fmtDate(`${p.date}T06:00Z`, 'UTC') : p.view === 'month' ? new Date(`${p.date}T06:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : `${fmtDateShort(`${p.first}T06:00Z`, 'UTC')} to ${fmtDateShort(`${addDays(p.first, 6)}T06:00Z`, 'UTC')}`
  const days = Array.from({ length: p.days }, (_, i) => addDays(p.first, i))
  const current = p.appts.find((a) => a.id === detail) ?? null
  const docName = (id: string | null) => p.doctors.find((d) => d.id === id)?.name ?? 'Whole clinic'; const svcName = (id: string) => p.services.find((s) => s.id === id)?.name ?? ''

  return <>
    <PageHead title="Appointments">
      <Link href="/appointments/hours" className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 font-medium text-soft hover:bg-wash hover:text-ink"><Clock size={15} />Working hours</Link>
      <Button onClick={() => setBlocking(true)}>Block time</Button><Button variant="primary" onClick={() => setCreating(p.date < p.today ? p.today : p.date)}><Plus size={16} />New appointment</Button>
    </PageHead>
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="flex items-center"><button type="button" aria-label="Previous" onClick={() => shift(-1)} className="rounded-md p-1.5 hover:bg-wash"><ChevronLeft size={19} /></button><button type="button" aria-label="Next" onClick={() => shift(1)} className="rounded-md p-1.5 hover:bg-wash"><ChevronRight size={19} /></button></div>
      <h2 className="min-w-44 text-[16px] font-semibold" aria-live="polite">{title}</h2><Button size="sm" onClick={() => go({ date: p.today })}>Today</Button>
      <div className="ml-auto flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5 text-[13px] text-soft"><input type="checkbox" className="accent-teal-700" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} />Cancelled</label>
        <select aria-label="Filter by doctor" value={p.doctorId} onChange={(e) => go({ doctor: e.target.value })} className="input h-8 w-auto py-0 text-[13px]"><option value="">All doctors</option>{p.doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <div role="group" aria-label="View" className="flex rounded-md border border-line p-0.5">{['day', 'week', 'month'].map((v) => <button type="button" key={v} aria-pressed={p.view === v} onClick={() => go({ view: v })} className={cx('h-7 rounded px-2.5 text-[13px] capitalize', p.view === v ? 'bg-teal-50 font-medium text-teal-800' : 'text-soft hover:text-ink')}>{v}</button>)}</div>
      </div>
    </div>

    {p.view === 'month' ? <div className="overflow-x-auto"><div className="grid min-w-[700px] grid-cols-7 border-t border-l border-line">
      {[1, 2, 3, 4, 5, 6, 0].map((d) => <div key={d} className="border-r border-b border-line px-2 py-1.5 text-[12.5px] text-soft">{fmtWeekday(d, 'en', 'short')}</div>)}
      {days.map((d) => { const list = appts.filter((a) => localDate(a.starts_at, p.tz) === d); const off = blocks.find((b) => !b.doctor_id && localDate(b.starts_at, p.tz) <= d && localDate(b.ends_at, p.tz) >= d)
        return <div key={d} className={cx('min-h-26 border-r border-b border-line p-1.5', d.slice(0, 7) !== p.date.slice(0, 7) && 'bg-wash')}>
          <button type="button" onClick={() => go({ view: 'day', date: d })} aria-label={fmtDate(`${d}T06:00Z`, 'UTC')} className={cx('mb-1 grid size-6 place-items-center rounded-full text-[12.5px] tabular-nums hover:bg-teal-50', d === p.today && 'bg-teal-700 font-semibold text-white hover:bg-teal-800')}>{Number(d.slice(8))}</button>
          {off && <p className="truncate rounded bg-[#eef2f1] px-1 text-[11.5px] text-soft">{off.reason || 'Closed'}</p>}
          {list.slice(0, 3).map((a) => <button type="button" key={a.id} onClick={() => setDetail(a.id)} className={cx('mb-0.5 block w-full truncate rounded-sm border-l-2 px-1 text-left text-[11.5px]', a.status === 'cancelled' ? 'border-l-line text-soft line-through' : EDGE[a.status])}>{fmtTime(a.starts_at, p.tz)} {a.patient_name}</button>)}
          {list.length > 3 && <button type="button" onClick={() => go({ view: 'day', date: d })} className="text-[11.5px] font-medium text-teal-700 hover:underline">{list.length - 3} more</button>}
        </div> })}
    </div></div> : <TimeGrid {...{ days, appts, blocks, docName, svcName }} tz={p.tz} today={p.today} onAppt={setDetail} onBlock={setBlock} onDay={(d) => go({ view: 'day', date: d })} />}

    <Dialog open={Boolean(current)} onClose={() => setDetail(null)} title={current ? `${current.patient_name}` : ''}>{current && <Detail a={current} p={p} doctor={docName(current.doctor_id)} service={svcName(current.service_id)} />}</Dialog>
    <Dialog open={Boolean(creating)} onClose={() => setCreating(null)} title="New appointment">{creating && <NewForm p={p} date={creating} done={() => setCreating(null)} />}</Dialog>
    <Dialog open={blocking} onClose={() => setBlocking(false)} title="Block time"><BlockForm p={p} done={() => setBlocking(false)} /></Dialog>
    <Dialog open={Boolean(block)} onClose={() => setBlock(null)} title={block?.reason || 'Blocked time'}>{block && <BlockDetail b={block} tz={p.tz} doctor={docName(block.doctor_id)} done={() => setBlock(null)} />}</Dialog>
  </>
}

function TimeGrid({ days, appts, blocks, tz, today, onAppt, onBlock, onDay, docName, svcName }: { days: string[]; appts: Appt[]; blocks: Block[]; tz: string; today: string; onAppt: (id: string) => void; onBlock: (b: Block) => void; onDay: (d: string) => void; docName: (id: string | null) => string; svcName: (id: string) => string }) {
  const hrs = (iso: string) => { const [h, m] = localTime(iso, tz).split(':').map(Number); return h + m / 60 }
  const lo = Math.min(8, ...appts.map((a) => Math.floor(hrs(a.starts_at)))); const hi = Math.max(20, ...appts.map((a) => Math.ceil(hrs(a.ends_at)) || 24)); const hours = Array.from({ length: hi - lo }, (_, i) => lo + i)
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => { setNow(new Date()); const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t) }, [])
  return <div className="overflow-x-auto border-y border-line"><div className="grid" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(${days.length > 1 ? 118 : 240}px, 1fr))`, minWidth: days.length > 1 ? 880 : undefined }}>
    <div className="border-b border-line" />{days.map((d) => <button type="button" key={d} onClick={() => onDay(d)} className={cx('border-b border-l border-line py-2 text-center text-[13px] hover:bg-wash', d === today ? 'font-semibold text-teal-800' : 'text-soft')}>{fmtDateShort(`${d}T06:00Z`, 'UTC')}</button>)}
    <div className="relative" style={{ height: hours.length * PX }}>{hours.map((h, i) => <span key={h} className="absolute right-2 -translate-y-1/2 text-[11.5px] text-soft tabular-nums" style={{ top: i * PX || 9 }}>{h % 12 || 12} {h < 12 ? 'AM' : 'PM'}</span>)}</div>
    {days.map((d) => {
      const list = appts.filter((a) => localDate(a.starts_at, tz) === d); const placed = lanes(list)
      return <div key={d} className="relative border-l border-line" style={{ height: hours.length * PX, backgroundImage: 'linear-gradient(#e3e9e7 1px, transparent 1px)', backgroundSize: `100% ${PX}px` }}>
        {blocks.filter((b) => localDate(b.starts_at, tz) <= d && localDate(new Date(new Date(b.ends_at).getTime() - 1000), tz) >= d).map((b) => { const s = localDate(b.starts_at, tz) < d ? lo : Math.max(lo, hrs(b.starts_at)); const e = localDate(b.ends_at, tz) > d ? hi : Math.min(hi, hrs(b.ends_at)); return e > s ? <button type="button" key={b.id} onClick={() => onBlock(b)} className="absolute inset-x-0.5 overflow-hidden rounded bg-[#e9eeec]/85 px-1.5 py-1 text-left text-[11.5px] text-soft hover:bg-[#dfe6e4]" style={{ top: (s - lo) * PX, height: (e - s) * PX - 1 }}>{b.reason || 'Blocked'}<br />{docName(b.doctor_id)}</button> : null })}
        {placed.map(({ a, lane, of }) => { const h = Math.max((hrs(a.ends_at) - hrs(a.starts_at)) * PX - 2, 15); return <button type="button" key={a.id} onClick={() => onAppt(a.id)} title={`${fmtTime(a.starts_at, tz)} ${a.patient_name}, ${svcName(a.service_id)}, ${docName(a.doctor_id)} (${APPT[a.status].label})`} className={cx('absolute overflow-hidden rounded border-l-[3px] px-1.5 text-left text-[11.5px] leading-[14px] transition-shadow hover:z-10 hover:shadow-md', a.status === 'cancelled' ? 'border-l-line bg-white text-soft line-through' : EDGE[a.status])} style={{ top: (hrs(a.starts_at) - lo) * PX, height: h, left: `calc(${(lane / of) * 100}% + 2px)`, width: `calc(${100 / of}% - 4px)` }}><span className="block truncate font-medium">{a.patient_name}</span>{h > 28 && <span className="block truncate text-soft">{fmtTime(a.starts_at, tz)}{days.length === 1 && `, ${svcName(a.service_id)}, ${docName(a.doctor_id)}`}</span>}</button> })}
        {now && d === today && hrs(now.toISOString()) > lo && hrs(now.toISOString()) < hi && <div className="pointer-events-none absolute inset-x-0 h-px bg-[#c0362b]" style={{ top: (hrs(now.toISOString()) - lo) * PX }} />}
      </div> })}
  </div></div>
}
/** Side-by-side columns for appointments of different doctors at the same time. */
function lanes(list: Appt[]) {
  const out: { a: Appt; lane: number; of: number }[] = []; let group: { a: Appt; lane: number }[] = []; let end = ''
  const flush = () => { const of = Math.max(1, ...group.map((g) => g.lane + 1)); out.push(...group.map((g) => ({ ...g, of }))); group = [] }
  for (const a of list) { if (a.starts_at >= end) { flush(); end = '' } let lane = 0; while (group.some((g) => g.lane === lane && g.a.ends_at > a.starts_at)) lane++; group.push({ a, lane }); if (a.ends_at > end) end = a.ends_at }
  flush(); return out
}

export function SlotPicker({ p, serviceId, doctorId, date, setDate, ignore, value, onPick }: { p: Pick<Props, 'tz' | 'today'>; serviceId: string; doctorId?: string; date: string; setDate: (d: string) => void; ignore?: string; value: Slot | null; onPick: (s: Slot | null) => void }) {
  const [slots, setSlots] = useState<Slot[] | null>(null)
  useEffect(() => { let on = true; setSlots(null); onPick(null); if (!serviceId || !date) return; void getSlots({ service_id: serviceId, doctor_id: doctorId || undefined, date, ignore }).then((r) => on && setSlots(r.data ?? []), () => on && setSlots([])); return () => { on = false } }, [serviceId, doctorId, date, ignore]) // eslint-disable-line react-hooks/exhaustive-deps
  const multi = new Set(slots?.map((s) => s.doctor_id)).size > 1
  return <div className="space-y-3"><TextField label="Date" type="date" min={p.today} value={date} onChange={(e) => setDate(e.target.value)} required />
    <fieldset><legend className="mb-1.5 text-[13px] font-medium">Time</legend>
      {!serviceId ? <p className="text-soft">Choose a service first.</p> : !slots ? <div className="grid grid-cols-4 gap-2">{Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton h-9" />)}</div> : !slots.length ? <p className="rounded-md bg-wash px-3 py-2.5 text-soft">No free times on this day.</p>
        : <div className="grid max-h-52 grid-cols-3 gap-2 overflow-y-auto p-0.5 sm:grid-cols-4">{slots.map((s) => { const on = value?.starts_at === s.starts_at && value.doctor_id === s.doctor_id; return <button type="button" key={s.doctor_id + s.starts_at} aria-pressed={on} onClick={() => onPick(s)} className={cx('rounded-md border px-1 py-1.5 text-[13px] tabular-nums transition-colors', on ? 'border-teal-700 bg-teal-700 text-white' : 'border-line hover:border-teal-600')}>{fmtTime(s.starts_at, p.tz)}{multi && <span className="block truncate text-[11px] opacity-80">{s.doctor_name}</span>}</button> })}</div>}
    </fieldset></div>
}

function NewForm({ p, date: initial, done }: { p: Props; date: string; done: () => void }) {
  const [service, setService] = useState(''); const [doctor, setDoctor] = useState(p.doctorId); const [date, setDate] = useState(initial); const [slot, setSlot] = useState<Slot | null>(null); const { run, busy } = useRun()
  const docs = p.doctors.filter((d) => d.active && (!service || p.links.some((l) => l.doctor_id === d.id && l.service_id === service)))
  return <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (!slot) return; const fd = new FormData(e.currentTarget); const r = await run(() => createAppointment({ service_id: service, doctor_id: slot.doctor_id, starts_at: slot.starts_at, patient_name: fd.get('name'), phone: fd.get('phone'), notify: fd.get('notify') === 'on' })); if (r?.ok) done() }}>
    <div className="grid gap-4 sm:grid-cols-2">
      <SelectField label="Service" value={service} onChange={(e) => setService(e.target.value)} required><option value="">Choose…</option>{p.services.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</SelectField>
      <SelectField label="Doctor" value={docs.some((d) => d.id === doctor) ? doctor : ''} onChange={(e) => setDoctor(e.target.value)}><option value="">Any available</option>{docs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</SelectField>
    </div>
    <SlotPicker p={p} serviceId={service} doctorId={docs.some((d) => d.id === doctor) ? doctor : undefined} date={date} setDate={setDate} value={slot} onPick={setSlot} />
    <div className="grid gap-4 sm:grid-cols-2"><TextField label="Patient name" name="name" required minLength={2} maxLength={80} autoComplete="off" /><TextField label="WhatsApp number" name="phone" type="tel" required hint="10 digits, or with country code" autoComplete="off" /></div>
    <Check name="notify" label="Send WhatsApp confirmation and reminders" hint="Tick only if the patient has agreed to receive them." />
    <div className="flex justify-end gap-2 pt-1"><Button onClick={done}>Close</Button><Button type="submit" variant="primary" disabled={!slot || busy}>{busy ? 'Booking…' : 'Book appointment'}</Button></div>
  </form>
}

function Detail({ a, p, doctor, service }: { a: Appt; p: Props; doctor: string; service: string }) {
  const [mode, setMode] = useState<'view' | 'move' | 'cancel'>('view'); const [date, setDate] = useState(localDate(a.starts_at, p.tz) < p.today ? p.today : localDate(a.starts_at, p.tz)); const [slot, setSlot] = useState<Slot | null>(null); const { run, busy } = useRun()
  const rows: [string, string][] = [['Reference', a.booking_ref], ['When', `${fmtDate(a.starts_at, p.tz)}, ${fmtTime(a.starts_at, p.tz)} to ${fmtTime(a.ends_at, p.tz)}`], ['Service', service], ['Doctor', doctor], ['Fee', a.fee_inr == null ? 'Not set' : `₹${Number(a.fee_inr).toLocaleString('en-IN')}`], ['WhatsApp', a.patients.is_synthetic ? 'Synthetic patient' : a.patients.wa_id.startsWith('erased') ? 'Erased' : `+${a.patients.wa_id}`], ['Booked by', { whatsapp_ai: 'Assistant on WhatsApp', simulator: 'Assistant in the simulator', dashboard: 'Staff' }[a.source] ?? a.source]]
  return <>
    <div className="mb-4"><StatusBadge status={a.status} /></div>
    <dl className="mb-5 grid grid-cols-[100px_1fr] gap-y-2">{rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-soft">{k}</dt><dd>{v}</dd></div>)}{a.cancel_reason && <><dt className="text-soft">Reason</dt><dd>{a.cancel_reason}</dd></>}</dl>
    {mode === 'view' && a.status !== 'cancelled' && <div className="flex flex-wrap gap-2 border-t border-line pt-4">
      {a.status === 'confirmed' && <><Button variant="primary" disabled={busy} onClick={() => run(() => setStatus({ id: a.id, status: 'arrived' }))}>Mark arrived</Button><Button onClick={() => setMode('move')}>Reschedule</Button><Button disabled={busy} onClick={() => run(() => setStatus({ id: a.id, status: 'no_show' }))}>No-show</Button><Button variant="danger" onClick={() => setMode('cancel')}>Cancel appointment</Button></>}
      {a.status === 'arrived' && <Button variant="primary" disabled={busy} onClick={() => run(() => setStatus({ id: a.id, status: 'completed' }))}>Mark completed</Button>}
      {a.status !== 'confirmed' && <Button disabled={busy} onClick={() => run(() => setStatus({ id: a.id, status: 'confirmed' }))}>Back to confirmed</Button>}
    </div>}
    {mode === 'move' && <div className="border-t border-line pt-4"><SlotPicker p={p} serviceId={a.service_id} date={date} setDate={setDate} ignore={a.id} value={slot} onPick={setSlot} /><div className="mt-4 flex justify-end gap-2"><Button onClick={() => setMode('view')}>Back</Button><Button variant="primary" disabled={!slot || busy} onClick={async () => { const r = await run(() => rescheduleAppointment({ id: a.id, starts_at: slot!.starts_at, doctor_id: slot!.doctor_id })); if (r?.ok) setMode('view') }}>Move appointment</Button></div></div>}
    {mode === 'cancel' && <form className="border-t border-line pt-4" onSubmit={async (e) => { e.preventDefault(); const reason = String(new FormData(e.currentTarget).get('reason') ?? ''); const r = await run(() => cancelAppointment({ id: a.id, reason })); if (r?.ok) setMode('view') }}><TextField label="Reason (kept internally)" name="reason" maxLength={300} /><div className="mt-4 flex justify-end gap-2"><Button onClick={() => setMode('view')}>Back</Button><Button type="submit" variant="danger" disabled={busy}>Cancel appointment</Button></div></form>}
  </>
}

function BlockForm({ p, done }: { p: Props; done: () => void }) {
  const [allDay, setAllDay] = useState(true); const { run, busy } = useRun(); const d = p.date < p.today ? p.today : p.date
  return <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)); const r = await run(() => blockTime({ start: '00:00', end: '23:59', ...f, all_day: allDay })); if (r?.ok) done() }}>
    <div className="grid gap-4 sm:grid-cols-2"><SelectField label="Applies to" name="doctor_id" defaultValue={p.doctorId}><option value="">Whole clinic</option>{p.doctors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</SelectField><SelectField label="Type" name="kind" defaultValue="holiday"><option value="holiday">Holiday</option><option value="leave">Leave</option><option value="break">Break</option><option value="block">Other</option></SelectField><TextField label="From" name="from" type="date" defaultValue={d} min={p.today} required /><TextField label="To" name="to" type="date" defaultValue={d} min={p.today} required /></div>
    <Check label="All day" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
    {!allDay && <div className="grid gap-4 sm:grid-cols-2"><TextField label="Start time" name="start" type="time" defaultValue="13:00" required /><TextField label="End time" name="end" type="time" defaultValue="14:00" required /></div>}
    <TextField label="Reason" name="reason" maxLength={200} hint="Whole-clinic reasons are shared with patients as closure information." />
    <div className="flex justify-end gap-2"><Button onClick={done}>Close</Button><Button type="submit" variant="primary" disabled={busy}>Block time</Button></div>
  </form>
}
function BlockDetail({ b, tz, doctor, done }: { b: Block; tz: string; doctor: string; done: () => void }) {
  const { run, busy } = useRun()
  return <><p className="mb-1">{doctor} <Badge>{b.kind}</Badge></p><p className="mb-5 text-soft">{fmtDateShort(b.starts_at, tz)}, {fmtTime(b.starts_at, tz)} to {fmtDateShort(b.ends_at, tz)}, {fmtTime(b.ends_at, tz)}</p><div className="flex justify-end"><Button variant="danger" disabled={busy} onClick={async () => { const r = await run(() => unblockTime(b.id)); if (r?.ok) done() }}>Remove block</Button></div></>
}
