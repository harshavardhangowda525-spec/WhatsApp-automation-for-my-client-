'use client'
import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { saveHours } from '@/app/actions/appointments'
import { fmtWeekday } from '@/lib/time'
import { Button, useRun } from './ui'

type Range = { weekday: number; start: string; end: string }
const flat = (l: Range[]) => l.map((r) => `${r.weekday} ${r.start} ${r.end}`).sort().join()
export function HoursEditor({ doctorId, initial, readOnly }: { doctorId: string | null; initial: Range[]; readOnly?: boolean }) {
  const [list, set] = useState(initial); const { run, busy } = useRun(); const dirty = flat(list) !== flat(initial)
  const edit = (i: number, patch: Partial<Range>) => set(list.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  return <div><div className="divide-y divide-line border-y border-line">{[1, 2, 3, 4, 5, 6, 0].map((d) => { const rows = list.map((r, i) => ({ r, i })).filter((x) => x.r.weekday === d); return <div key={d} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2"><span className="w-24 shrink-0 font-medium">{fmtWeekday(d)}</span><div className="flex flex-1 flex-wrap items-center gap-2">
    {rows.map(({ r, i }) => <span key={i} className="inline-flex items-center gap-1 rounded-md border border-line pr-0.5 pl-1.5"><input disabled={readOnly} aria-label={`${fmtWeekday(d)} start`} type="time" value={r.start} onChange={(e) => edit(i, { start: e.target.value })} className="h-8 bg-transparent text-[13px]" /><span className="text-soft">to</span><input disabled={readOnly} aria-label={`${fmtWeekday(d)} end`} type="time" value={r.end} onChange={(e) => edit(i, { end: e.target.value })} className="h-8 bg-transparent text-[13px]" />{!readOnly && <button type="button" aria-label="Remove these hours" onClick={() => set(list.filter((_, j) => j !== i))} className="rounded p-1 text-soft hover:bg-wash hover:text-ink"><X size={14} /></button>}</span>)}
    {!rows.length && <span className="text-soft">Closed</span>}
    {!readOnly && <button type="button" onClick={() => set([...list, { weekday: d, start: rows.length ? '17:00' : '09:00', end: rows.length ? '20:00' : '13:00' }])} className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[13px] text-teal-700 hover:bg-teal-50"><Plus size={14} />Add</button>}
  </div></div> })}</div>
  {!readOnly && <div className="mt-3"><Button variant="primary" disabled={!dirty || busy} onClick={() => run(() => saveHours({ doctor_id: doctorId, ranges: list }))}>{busy ? 'Saving…' : 'Save hours'}</Button></div>}</div>
}
