import { Inbox } from '@/components/inbox'
import { isAdmin, requirePage } from '@/server/auth'
import { must } from '@/server/db'

const UUID = /^[0-9a-f-]{36}$/
export default async function InboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const m = await requirePage(); const { q = '', f = '', c } = await searchParams; const sb = m.db
  const cols = '*,patients!inner(id,wa_id,name,profile_name,reminders_enabled,opted_out_at,is_synthetic)'
  let list = sb.from('conversations').select(cols).eq('clinic_id', m.clinicId).order('last_message_at', { ascending: false }).limit(100)
  const term = q.trim().slice(0, 60)
  if (term) list = list.search('patients', ['name', 'profile_name', 'wa_id'], /^[+\d][\d\s-]*$/.test(term) ? term.replace(/\D/g, '') : term)
  if (f === 'attention') list = list.eq('status', 'needs_human')
  if (f === 'unread') list = list.gt('unread_count', 0)
  if (f === 'paused') list = list.eq('ai_paused', true)
  const id = c && UUID.test(c) ? c : null
  const [rows, active, messages, escalations] = await Promise.all([
    list, id ? sb.from('conversations').select(cols).eq('id', id).eq('clinic_id', m.clinicId).maybeSingle() : null,
    id ? sb.from('messages').select('id,direction,author,body,payload,status,error_detail,engine,latency_ms,created_at').eq('conversation_id', id).order('created_at', { ascending: false }).limit(200) : null,
    id ? sb.from('escalation_requests').select('id,reason,summary,priority,created_at').eq('conversation_id', id).eq('status', 'open') : null,
  ])
  const a = active?.data as any
  const appts = a ? must(await sb.from('appointments').select('id,booking_ref,starts_at,status,services(name)').eq('patient_id', a.patients.id).order('starts_at', { ascending: false }).limit(10)) : []
  return <Inbox list={must(rows) as any} active={a ?? null} messages={((messages?.data ?? []) as any[]).reverse()} appts={appts as any} escalations={(escalations?.data ?? []) as any} tz={m.timezone} q={q} filter={f} admin={isAdmin(m)} />
}
