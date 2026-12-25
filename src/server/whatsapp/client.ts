import 'server-only'
import type { Reply } from '@/lib/types'
import { env } from '../env'
import type { WhatsAppConfig } from './config'

export class WhatsAppError extends Error {
  constructor(message: string, readonly code: string, readonly retryable: boolean, readonly retryAfterMs?: number) { super(message) }
}

/** Codes Meta documents as rate limits or temporary faults. Everything else is permanent. */
const RETRYABLE = new Set([1, 2, 4, 80007, 130429, 131000, 131016, 131048, 131056, 131057, 133016])

async function call(cfg: Pick<WhatsAppConfig, 'accessToken'>, path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<any> {
  if (!cfg.accessToken) throw new WhatsAppError('WhatsApp access token is not configured', 'not_configured', false)
  const { timeoutMs = 10_000, ...rest } = init
  let res: Response
  try {
    res = await fetch(`${env.graphBaseUrl}/${env.graphVersion}/${path}`, {
      ...rest, signal: AbortSignal.timeout(timeoutMs),
      headers: { Authorization: `Bearer ${cfg.accessToken}`, 'Content-Type': 'application/json' },
    })
  } catch (e) {
    throw new WhatsAppError('Could not reach the WhatsApp API. Check the network and try again.', 'network', true)
  }
  const body: any = await res.json().catch(() => ({}))
  if (res.ok) return body
  const err = body.error ?? {}
  const after = Number(res.headers.get('retry-after'))
  throw new WhatsAppError(
    String(err.error_data?.details ?? err.message ?? `HTTP ${res.status}`).slice(0, 300), String(err.code ?? `http_${res.status}`),
    res.status === 429 || res.status >= 500 || RETRYABLE.has(Number(err.code)), after > 0 ? after * 1000 : undefined)
}

const cut = (s: string, n: number) => { const a = [...s]; return a.length > n ? a.slice(0, n - 1).join('') + '…' : s }

/** Converts a reply into a Cloud API message object, enforcing WhatsApp's length limits. */
export function buildMessage(r: Reply): Record<string, unknown> {
  // Interactive bodies allow 1024 characters; longer content falls back to text with numbered hints dropped.
  if (r.list?.rows.length && r.text.length <= 1024) {
    return { type: 'interactive', interactive: { type: 'list', body: { text: r.text }, action: { button: cut(r.list.button, 20), sections: [{ rows: r.list.rows.slice(0, 10).map((x) => ({ id: x.id.slice(0, 200), title: cut(x.title, 24), ...(x.description ? { description: cut(x.description, 72) } : {}) })) }] } } }
  }
  if (r.buttons?.length && r.text.length <= 1024) {
    return { type: 'interactive', interactive: { type: 'button', body: { text: r.text }, action: { buttons: r.buttons.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id.slice(0, 256), title: cut(b.title, 20) } })) } } }
  }
  return { type: 'text', text: { body: cut(r.text, 4096), preview_url: false } }
}

export async function sendMessage(cfg: WhatsAppConfig, to: string, message: Record<string, unknown>): Promise<string> {
  if (!cfg.phoneNumberId) throw new WhatsAppError('WhatsApp phone number ID is not configured', 'not_configured', false)
  const res = await call(cfg, `${cfg.phoneNumberId}/messages`, { method: 'POST', body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, ...message }) })
  const id = res.messages?.[0]?.id
  if (!id) throw new WhatsAppError('WhatsApp accepted the request but returned no message id', 'no_id', false)
  return id
}

/** Blue ticks plus a typing indicator while the reply is prepared. Best effort. */
export async function markRead(cfg: WhatsAppConfig, messageId: string, typing = true): Promise<void> {
  if (!cfg.phoneNumberId) return
  await call(cfg, `${cfg.phoneNumberId}/messages`, { method: 'POST', timeoutMs: 4000, body: JSON.stringify({ messaging_product: 'whatsapp', status: 'read', message_id: messageId, ...(typing ? { typing_indicator: { type: 'text' } } : {}) }) }).catch(() => {})
}

export const checkConnection = (cfg: WhatsAppConfig) =>
  call(cfg, `${cfg.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`) as Promise<{ display_phone_number?: string; verified_name?: string; quality_rating?: string }>

export async function listTemplates(cfg: WhatsAppConfig): Promise<{ name: string; language: string; status: string }[]> {
  const out: { name: string; language: string; status: string }[] = []
  let after = ''
  do {
    const page = await call(cfg, `${cfg.businessAccountId}/message_templates?fields=name,language,status&limit=100${after ? `&after=${encodeURIComponent(after)}` : ''}`)
    out.push(...(page.data ?? []))
    after = page.paging?.next ? page.paging.cursors?.after ?? '' : ''
  } while (after)
  return out
}
export const createTemplate = (cfg: WhatsAppConfig, t: { name: string; language: string; body: string; example: string[] }) =>
  call(cfg, `${cfg.businessAccountId}/message_templates`, { method: 'POST', body: JSON.stringify({ name: t.name, language: t.language, category: 'UTILITY', components: [{ type: 'BODY', text: t.body, example: { body_text: [t.example] } }] }) })
