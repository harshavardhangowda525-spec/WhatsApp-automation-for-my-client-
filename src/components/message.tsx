'use client'
import { AlertCircle, Check, CheckCheck, Clock } from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from './ui'

export interface Msg { id: string; direction: 'inbound' | 'outbound'; author: string; body: string; payload: any; status: string; error_detail?: string | null; engine: string | null; latency_ms: number | null; created_at: string }

/** WhatsApp's *bold* and _italic_, rendered as elements (never as HTML). */
export function rich(text: string): ReactNode[] {
  return text.split(/(\*[^*\n]+\*|_[^_\n]+_)/g).map((s, i) => (/^\*[^*\n]+\*$/.test(s) ? <strong key={i} className="font-semibold">{s.slice(1, -1)}</strong> : /^_[^_\n]+_$/.test(s) ? <em key={i} className="text-[12.5px] not-italic opacity-70">{s.slice(1, -1)}</em> : s))
}
export function options(m: Msg): { buttons: { id: string; title: string }[]; list?: { button: string; rows: { id: string; title: string; description?: string }[] } } {
  const a = m.payload?.interactive?.action
  return { buttons: (a?.buttons ?? []).map((b: any) => b.reply), list: a?.sections ? { button: a.button, rows: a.sections[0].rows } : undefined }
}
export function Ticks({ m }: { m: Msg }) {
  if (m.direction === 'inbound') return null
  const s = m.status; const label = { queued: 'Waiting to retry', sending: 'Sending', sent: 'Sent', delivered: 'Delivered', read: 'Read', failed: `Not delivered. ${m.error_detail ?? ''}` }[s] ?? s
  const I = s === 'failed' ? AlertCircle : s === 'sent' ? Check : s === 'delivered' || s === 'read' ? CheckCheck : Clock
  return <span title={label} aria-label={label} className={cx('inline-flex', s === 'read' ? 'text-[#1d6fc0]' : s === 'failed' ? 'text-[#b3261e]' : 'text-soft')}><I size={14} /></span>
}
