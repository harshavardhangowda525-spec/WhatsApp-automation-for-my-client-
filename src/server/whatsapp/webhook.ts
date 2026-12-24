import 'server-only'
import { db, must } from '../db'
import type { WhatsAppConfig } from './config'
import { isAllowed } from './config'

export interface MessageEvent {
  channel: 'whatsapp' | 'simulator'; wa_id: string; profile_name: string; message_id: string; at: string
  type: 'text' | 'interactive' | 'unsupported'; text: string; interactive_id?: string
}
export interface StatusEvent { message_id: string; status: 'sent' | 'delivered' | 'read' | 'failed'; at: string; error_code?: string; error_detail?: string }
interface Row { clinic_id: string; event_key: string; kind: 'message' | 'status'; sender_key: string; payload: MessageEvent | StatusEvent | null; status?: string }

const iso = (ts: unknown) => { const n = Number(ts); return new Date(n > 0 ? n * 1000 : Date.now()).toISOString() }

/** Reduces Meta's payload to the few fields we use; nothing else is stored. */
export function parseChange(value: any, cfg: WhatsAppConfig): Row[] {
  const rows: Row[] = []
  const names = new Map<string, string>((value.contacts ?? []).map((c: any) => [c.wa_id, String(c.profile?.name ?? '').slice(0, 80)]))
  for (const m of value.messages ?? []) {
    if (typeof m?.id !== 'string' || !/^\d{6,20}$/.test(m.from ?? '')) continue
    const base = { clinic_id: cfg.clinicId, event_key: m.id, kind: 'message' as const, sender_key: `${cfg.clinicId}:${m.from}` }
    if (!isAllowed(cfg, m.from)) { rows.push({ ...base, payload: null, status: 'ignored' }); continue }
    const ir = m.interactive?.button_reply ?? m.interactive?.list_reply
    const text: string | undefined = m.type === 'text' ? m.text?.body : m.type === 'interactive' ? ir?.title : m.type === 'button' ? m.button?.text : undefined
    if (m.type === 'reaction' || m.type === 'system') { rows.push({ ...base, payload: null, status: 'ignored' }); continue }
    rows.push({ ...base, payload: {
      channel: 'whatsapp', wa_id: m.from, profile_name: names.get(m.from) ?? '', message_id: m.id, at: iso(m.timestamp),
      type: text == null ? 'unsupported' : ir ? 'interactive' : 'text', text: text == null ? `[${String(m.type).slice(0, 20)}]` : String(text).slice(0, 2000),
      ...(ir?.id ? { interactive_id: String(ir.id).slice(0, 256) } : {}),
    } })
  }
  for (const s of value.statuses ?? []) {
    if (typeof s?.id !== 'string' || !['sent', 'delivered', 'read', 'failed'].includes(s.status)) continue
    const err = s.errors?.[0]
    rows.push({ clinic_id: cfg.clinicId, event_key: `${s.id}:${s.status}`, kind: 'status', sender_key: `status:${s.id}`, payload: {
      message_id: s.id, status: s.status, at: iso(s.timestamp),
      ...(err ? { error_code: String(err.code ?? ''), error_detail: String(err.error_data?.details ?? err.title ?? '').slice(0, 300) } : {}),
    } })
  }
  return rows
}

/** Stores events once each. Redelivered events hit the unique key and are dropped. */
export async function enqueue(rows: Row[]): Promise<number> {
  if (!rows.length) return 0
  // Sequential timestamps preserve order within one delivery.
  const now = Date.now()
  const res = await db().from('webhook_events').upsert(rows.map((r, i) => ({ status: 'pending', ...r, received_at: new Date(now + i).toISOString() })), { onConflict: 'event_key', ignoreDuplicates: true }).select('id')
  return must(res).length
}
