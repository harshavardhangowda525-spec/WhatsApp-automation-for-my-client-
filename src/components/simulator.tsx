'use client'
import { List, RotateCcw, SendHorizontal } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { fmtTime } from '@/lib/time'
import { options, rich, type Msg } from './message'
import { Button, cx, Dialog, useToast } from './ui'

type Thread = { messages: Msg[]; paused: boolean; conversationId?: string }
const TRY = ['What are your consultation fees?', 'I need a dental appointment tomorrow', 'ನಾಳೆ ಚರ್ಮ ವೈದ್ಯರ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬೇಕು', 'mujhe kal shaam general checkup karwana hai', 'Reschedule my appointment', 'Which tablet should I take for fever?', 'I want to talk to a person']

export function Simulator({ tz, receptionist, clinic }: { tz: string; receptionist: string; clinic: string }) {
  const [who, setWho] = useState<'a' | 'b'>('a'); const [data, setData] = useState<Record<string, Thread>>({}); const [pending, setPending] = useState<Record<string, string | null>>({}); const [text, setText] = useState(''); const [list, setList] = useState<Msg | null>(null)
  const toast = useToast(); const box = useRef<HTMLDivElement>(null); const t = data[who]; const waiting = pending[who]
  useEffect(() => { for (const w of ['a', 'b'] as const) void fetch(`/api/simulator?who=${w}`).then((r) => r.json()).then((d) => setData((x) => ({ ...x, [w]: d }))).catch(() => {}) }, [])
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' }) }, [t?.messages.length, waiting, who])
  const send = useCallback(async (w: 'a' | 'b', body: Record<string, unknown>) => {
    setPending((p) => ({ ...p, [w]: String(body.text ?? '') }))
    try { const r = await fetch('/api/simulator', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ who: w, ...body }) }); const j = await r.json(); if (!r.ok) toast(false, j.error); else setData((x) => ({ ...x, [w]: j })) } catch { toast(false, 'Could not reach the server.') } finally { setPending((p) => ({ ...p, [w]: null })) }
  }, [toast])
  const say = (s: string) => { if (s.trim() && !waiting) { setText(''); void send(who, { text: s.trim() }) } }
  const last = t?.messages.at(-1)
  return <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,430px)_minmax(0,1fr)]">
    <div className="flex h-[min(720px,calc(100dvh-190px))] min-h-[460px] flex-col overflow-hidden rounded-2xl border border-line shadow-sm">
      <div className="flex items-center gap-3 bg-teal-800 px-4 py-3 text-white"><span className="grid size-9 place-items-center rounded-full bg-white/15 font-semibold">{receptionist[0]}</span><div className="min-w-0 flex-1"><p className="truncate font-medium">{clinic}</p><p className="text-[12px] text-white/80">{waiting != null ? 'typing…' : t?.paused ? 'staff have taken over' : `${receptionist}, virtual receptionist`}</p></div><button type="button" title="Start over" aria-label="Start this patient over" disabled={waiting != null} onClick={() => send(who, { reset: true })} className="rounded-md p-2 hover:bg-white/10"><RotateCcw size={17} /></button></div>
      <div ref={box} className="flex-1 space-y-2 overflow-y-auto bg-[#eef3f1] p-3.5" aria-live="polite">
        {!t ? <div className="skeleton h-16 w-3/4" /> : !t.messages.length && waiting == null && <p className="px-6 pt-16 text-center text-soft">Write as a patient would. Messages go through the real assistant, booking engine and database.</p>}
        {t?.messages.map((m) => { const o = options(m); const live = m.id === last?.id; return <div key={m.id} className={cx('enter flex', m.direction === 'inbound' && 'justify-end')}><div className="max-w-[85%]"><div className={cx('rounded-lg px-3 py-2 shadow-xs', m.direction === 'inbound' ? 'bg-[#d3f3e3]' : 'bg-white')}><p className="break-words whitespace-pre-wrap">{rich(m.body)}</p><p className="mt-0.5 flex justify-end gap-1 text-[11px] text-soft">{fmtTime(m.created_at, tz)}</p></div>
          {o.buttons.map((b) => <button type="button" key={b.id} disabled={waiting != null || !live} onClick={() => send(who, { text: b.title, interactive_id: b.id })} className="mt-1 block w-full rounded-lg bg-white py-2 text-center font-medium text-teal-700 shadow-xs transition-colors hover:bg-teal-50 disabled:text-soft">{b.title}</button>)}
          {o.list && <button type="button" disabled={waiting != null || !live} onClick={() => setList(m)} className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg bg-white py-2 font-medium text-teal-700 shadow-xs hover:bg-teal-50 disabled:text-soft"><List size={15} />{o.list.button}</button>}</div></div> })}
        {waiting && <div className="flex justify-end"><p className="max-w-[85%] rounded-lg bg-[#d3f3e3] px-3 py-2 opacity-70">{waiting}</p></div>}
      </div>
      <form className="flex gap-2 border-t border-line bg-white p-3" onSubmit={(e) => { e.preventDefault(); say(text) }}><input className="input" aria-label="Message" placeholder="Message" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} /><Button type="submit" variant="primary" aria-label="Send" disabled={waiting != null || !text.trim()} className="h-[39px]"><SendHorizontal size={16} /></Button></form>
    </div>
    <div className="max-w-md space-y-7">
      <section><h2 className="mb-2 font-semibold">Who is writing?</h2><div className="flex gap-2">{(['a', 'b'] as const).map((w) => <Button key={w} aria-pressed={who === w} variant={who === w ? 'primary' : 'secondary'} onClick={() => setWho(w)}>Patient {w.toUpperCase()}</Button>)}</div><p className="mt-2 text-[13px] text-soft">To see double-booking protection, bring both patients to the same time, then confirm one after the other. The second is offered other times.</p></section>
      <section><h2 className="mb-2 font-semibold">Try a message</h2><ul className="space-y-1.5">{TRY.map((s) => <li key={s}><button type="button" disabled={waiting != null} onClick={() => say(s)} className="w-full rounded-md border border-line px-3 py-2 text-left transition-colors hover:border-teal-600 disabled:opacity-50">{s}</button></li>)}</ul></section>
      {last?.direction === 'outbound' && last.engine && <p className="text-[13px] text-soft">Last reply: {({ groq: 'Groq', gemini: 'Gemini', openai: 'OpenAI', builtin: 'built-in engine', flow: 'booking flow, no AI call', safety: 'safety response, no AI call', notification: 'automatic notification' } as Record<string, string>)[last.engine] ?? last.engine}{last.latency_ms ? `, ${(last.latency_ms / 1000).toFixed(2)} s` : ''}</p>}
    </div>
    <Dialog open={Boolean(list)} onClose={() => setList(null)} title={list ? options(list).list?.button ?? '' : ''}><ul className="divide-y divide-line">{list && options(list).list?.rows.map((r) => <li key={r.id}><button type="button" className="w-full px-1 py-2.5 text-left hover:bg-wash" onClick={() => { setList(null); void send(who, { text: r.title, interactive_id: r.id }) }}><span className="block font-medium">{r.title}</span>{r.description && <span className="text-[13px] text-soft">{r.description}</span>}</button></li>)}</ul></Dialog>
  </div>
}
