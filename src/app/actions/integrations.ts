'use server'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { Lang, NoticeKind } from '@/lib/types'
import { decryptJson, encryptJson } from '@/server/crypto'
import { db, must, rateLimit } from '@/server/db'
import { env } from '@/server/env'
import { calendarConfigured, checkCalendar } from '@/server/jobs/calendar'
import { sendOutbound } from '@/server/outbound'
import { checkConnection, createTemplate, listTemplates, sendMessage, WhatsAppError } from '@/server/whatsapp/client'
import { getWhatsAppConfig, isAllowed } from '@/server/whatsapp/config'
import { TEMPLATE_BODIES, TEMPLATE_EXAMPLE } from '@/server/whatsapp/templates'
import { act, bool, formObject, UserError, type Result } from './lib'

const friendly = (e: unknown): never => { if (e instanceof WhatsAppError) throw new UserError(e.code === 'network' ? e.message : `WhatsApp says: ${e.message} (code ${e.code})`); throw e }

export async function saveWhatsApp(_: Result | null, fd: FormData) {
  const secret = z.string().trim().max(1000).default('')
  return act({ admin: true, input: formObject(fd), schema: z.object({
    phone_number_id: z.union([z.literal(''), z.string().trim().regex(/^\d{5,25}$/, 'digits only')]), business_account_id: z.union([z.literal(''), z.string().trim().regex(/^\d{5,25}$/, 'digits only')]),
    access_token: secret, app_secret: secret, verify_token: secret, allowlist_enabled: bool, allowlist: z.string().max(2000).default(''),
  }), run: async (m, v) => {
    const allowlist = [...new Set(v.allowlist.split(/[,\n]/).map((x) => x.replace(/\D/g, '')).filter(Boolean).map((x) => (x.length === 10 ? `91${x}` : x)))]
    if (allowlist.some((x) => x.length < 11 || x.length > 15)) throw new UserError('Allowlist numbers need a country code, for example 919876543210.')
    const row = (await db().from('integration_settings').select('config,secrets_encrypted').eq('clinic_id', m.clinicId).eq('provider', 'whatsapp').maybeSingle()).data
    let sealed = row?.secrets_encrypted ?? null
    const fresh = Object.fromEntries(Object.entries({ access_token: v.access_token, app_secret: v.app_secret, verify_token: v.verify_token }).filter(([, x]) => x))
    if (Object.keys(fresh).length) {
      if (!env.encryptionKey) throw new UserError('Set CREDENTIALS_ENCRYPTION_KEY on the server before saving credentials here, or use environment variables.')
      let old = {}; if (sealed) { try { old = decryptJson(sealed) } catch { /* the key changed: replace what can no longer be read */ } }
      sealed = encryptJson({ ...old, ...fresh }) // blank fields keep the saved value
    }
    // Changing only the allowed numbers leaves the last connection check valid.
    const before = row?.config ?? {}; const changed = Object.keys(fresh).length > 0 || (before.phone_number_id ?? '') !== v.phone_number_id || (before.business_account_id ?? '') !== v.business_account_id
    const r = await db().from('integration_settings').upsert({ clinic_id: m.clinicId, provider: 'whatsapp', config: { phone_number_id: v.phone_number_id, business_account_id: v.business_account_id, allowlist_enabled: v.allowlist_enabled, allowlist }, secrets_encrypted: sealed, ...(changed ? { last_ok: null, last_error: null, last_checked_at: null } : {}), ...(v.verify_token ? { webhook_verified_at: null } : {}) }, { onConflict: 'clinic_id,provider' })
    if (r.error?.code === '23505') throw new UserError('That phone number ID is already connected to another clinic.')
    if (r.error) throw new Error(r.error.message)
    await db().from('audit_logs').insert({ clinic_id: m.clinicId, actor_type: 'staff', actor_id: m.userId, action: 'integration.whatsapp_updated', entity: 'integration_settings', detail: { secrets_changed: Object.keys(fresh) } })
    return { message: changed ? 'Saved. Run the connection check to verify.' : 'Saved.' }
  } })
}
export async function checkWhatsApp() {
  return act({ admin: true, schema: z.undefined(), input: undefined, run: async (m) => {
    const cfg = await getWhatsAppConfig(m.clinicId)
    if (cfg.source === 'none') throw new UserError('Add an access token and phone number ID first.')
    const save = (ok: boolean, error: string | null) => db().from('integration_settings').upsert({ clinic_id: m.clinicId, provider: 'whatsapp', last_ok: ok, last_error: error, last_checked_at: new Date().toISOString() }, { onConflict: 'clinic_id,provider' })
    try { const i = await checkConnection(cfg); await save(true, null); return { message: `Connected to ${i.verified_name ?? 'WhatsApp'} (${i.display_phone_number ?? cfg.phoneNumberId})` } } catch (e) { await save(false, (e as Error).message); return friendly(e) }
  } })
}
export async function sendTest(_: Result | null, fd: FormData) {
  return act({ admin: true, input: formObject(fd), schema: z.object({ to: z.string().transform((s) => s.replace(/\D/g, '')).transform((s) => (s.length === 10 ? `91${s}` : s)).pipe(z.string().regex(/^\d{11,15}$/, 'include the country code')), kind: z.enum(['template', 'text']) }), run: async (m, v) => {
    if (!(await rateLimit(`test:${m.clinicId}`, 3600, 20))) throw new UserError('Too many test messages this hour.')
    const cfg = await getWhatsAppConfig(m.clinicId)
    if (cfg.source === 'none') throw new UserError('WhatsApp is not configured yet, so nothing was sent.')
    if (!isAllowed(cfg, v.to)) throw new UserError('That number is not on the allowlist. Add it first.')
    if (v.kind === 'template') {
      // hello_world ships with Meta's test number and is the only message allowed before the patient writes first.
      await sendMessage(cfg, v.to, { type: 'template', template: { name: 'hello_world', language: { code: 'en_US' } } }).catch(friendly)
      return { message: 'WhatsApp accepted the hello_world template.' }
    }
    const p = must(await db().from('patients').upsert({ clinic_id: m.clinicId, wa_id: v.to }, { onConflict: 'clinic_id,wa_id' }).select('id').single())
    const c = must(await db().from('conversations').upsert({ clinic_id: m.clinicId, patient_id: p.id, channel: 'whatsapp' }, { onConflict: 'clinic_id,patient_id,channel' }).select('id').single())
    const r = await sendOutbound({ clinicId: m.clinicId, conversationId: c.id, author: 'staff', sentBy: m.userId, idempotencyKey: `test:${randomUUID()}`, reply: { text: `Test message from ${m.clinicName}.` } })
    if (r.status !== 'sent') throw new UserError(r.error ?? 'Not sent')
    return { message: 'WhatsApp accepted the message.' }
  } })
}
export async function syncTemplates(submit: boolean) {
  return act({ admin: true, schema: z.boolean(), input: submit, run: async (m, create) => {
    const cfg = await getWhatsAppConfig(m.clinicId)
    if (cfg.source === 'none' || !cfg.businessAccountId) throw new UserError('Add the access token and WhatsApp Business Account ID first.')
    try {
      let remote = await listTemplates(cfg)
      const ours = must(await db().from('message_templates').select('*').eq('clinic_id', m.clinicId)) as { id: string; kind: NoticeKind; language: Lang; wa_name: string }[]
      const find = (t: { wa_name: string; language: string }) => remote.find((r) => r.name === t.wa_name && r.language === t.language)
      let made = 0
      if (create) {
        for (const t of ours) if (!find(t)) { await createTemplate(cfg, { name: t.wa_name, language: t.language, body: TEMPLATE_BODIES[t.kind][t.language], example: TEMPLATE_EXAMPLE }); made++ }
        remote = await listTemplates(cfg)
      }
      for (const t of ours) await db().from('message_templates').update({ status: find(t)?.status ?? 'NOT_SUBMITTED', synced_at: new Date().toISOString() }).eq('id', t.id)
      return { message: made ? `${made} templates submitted to Meta for review` : 'Template status updated' }
    } catch (e) { return friendly(e) }
  } })
}
export async function checkGoogle() {
  return act({ admin: true, schema: z.undefined(), input: undefined, run: async (m) => {
    if (!calendarConfigured()) throw new UserError('Google Calendar credentials are not set on the server.')
    let error: string | null = null
    try { await checkCalendar() } catch (e) { error = (e as Error).message }
    await db().from('integration_settings').update({ last_ok: !error, last_error: error, last_checked_at: new Date().toISOString() }).eq('clinic_id', m.clinicId).eq('provider', 'google_calendar')
    if (error) throw new UserError(`Google says: ${error}`)
    return { message: 'Google Calendar is reachable' }
  } })
}
