import 'server-only'
import { safeEqual, verifyMetaSignature } from '../crypto'
import { db } from '../db'
import { findConfigByPhoneNumberId, isKnownVerifyToken } from './config'
import { enqueue, parseChange } from './webhook'

export async function verifySubscription(p: URLSearchParams): Promise<{ status: number; body: string }> {
  const token = p.get('hub.verify_token'); const challenge = p.get('hub.challenge')
  if (p.get('hub.mode') !== 'subscribe' || !token || !challenge || !/^[\w-]{1,200}$/.test(challenge)) return { status: 400, body: 'Bad request' }
  const clinicId = await isKnownVerifyToken((t) => safeEqual(t, token))
  if (!clinicId) return { status: 403, body: 'Forbidden' }
  await db().from('integration_settings').upsert({ clinic_id: clinicId, provider: 'whatsapp', webhook_verified_at: new Date().toISOString() }, { onConflict: 'clinic_id,provider' })
  return { status: 200, body: challenge }
}

/** Authenticates and stores a delivery. The phone number id is read from the unverified body only
 *  to choose which app secret to check; nothing is stored unless that check passes. */
export async function receive(raw: string, signature: string | null): Promise<{ status: number; queued: number }> {
  let body: any
  try { body = JSON.parse(raw) } catch { return { status: 400, queued: 0 } }
  if (!signature) return { status: 401, queued: 0 }
  const changes = (Array.isArray(body?.entry) ? body.entry : []).flatMap((e: any) => (Array.isArray(e?.changes) ? e.changes : [])).filter((c: any) => c?.field === 'messages')
  const ids = [...new Set<string>(changes.map((c: any) => String(c.value?.metadata?.phone_number_id ?? '')))].filter((x) => /^\d{5,25}$/.test(x)).slice(0, 5)
  let queued = 0; let verified = false
  for (const id of ids) {
    const cfg = await findConfigByPhoneNumberId(id)
    if (!cfg?.appSecret || !verifyMetaSignature(raw, signature, cfg.appSecret)) continue
    verified = true
    for (const c of changes) if (String(c.value.metadata.phone_number_id) === id) queued += await enqueue(parseChange(c.value, cfg))
  }
  // Unsigned, badly signed or unknown-number traffic is refused.
  return { status: verified ? 200 : 401, queued }
}
