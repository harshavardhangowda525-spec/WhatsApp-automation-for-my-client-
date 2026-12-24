import 'server-only'
import { db, must } from './db'
import { env } from './env'
import { availableProviders } from './ai/providers'
import { calendarConfigured } from './jobs/calendar'
import { getWhatsAppConfig } from './whatsapp/config'

/** Integration state for the dashboard: facts only, never secret values. */
export async function integrationStatus(clinicId: string) {
  const [cfg, rows, templates, inbound, booked] = await Promise.all([
    getWhatsAppConfig(clinicId),
    db().from('integration_settings').select('provider,webhook_verified_at,last_checked_at,last_ok,last_error').eq('clinic_id', clinicId),
    db().from('message_templates').select('kind,language,status,synced_at').eq('clinic_id', clinicId),
    db().from('webhook_events').select('received_at').eq('clinic_id', clinicId).eq('kind', 'message').not('event_key', 'like', 'sim.%').order('received_at', { ascending: false }).limit(1),
    db().from('appointments').select('id', { count: 'exact', head: true }).eq('clinic_id', clinicId).eq('source', 'whatsapp_ai'),
  ])
  const all = must(rows) as any[]; const wa = all.find((r) => r.provider === 'whatsapp') ?? {}; const g = all.find((r) => r.provider === 'google_calendar') ?? {}
  const { count: sent } = await db().from('messages').select('id,conversations!inner(channel)', { count: 'exact', head: true }).eq('clinic_id', clinicId).eq('direction', 'outbound').eq('conversations.channel', 'whatsapp').in('status', ['sent', 'delivered', 'read'])
  const configured = Boolean(cfg.accessToken && cfg.phoneNumberId)
  return {
    webhookUrl: `${env.appBaseUrl}/api/webhooks/whatsapp`, publicHttps: env.appBaseUrl.startsWith('https://'), graphVersion: env.graphVersion,
    has: { accessToken: Boolean(cfg.accessToken), phoneNumberId: Boolean(cfg.phoneNumberId), businessAccountId: Boolean(cfg.businessAccountId), verifyToken: Boolean(cfg.verifyToken), appSecret: Boolean(cfg.appSecret), encryptionKey: Boolean(env.encryptionKey), cron: Boolean(env.cronSecret) },
    source: cfg.source, phoneNumberId: cfg.phoneNumberId ?? '', businessAccountId: cfg.businessAccountId ?? '', allowlist: cfg.allowlist, allowlistEnabled: cfg.allowlistEnabled,
    // "Connected" is only ever the result of a successful call to Meta with the current credentials.
    whatsapp: !configured ? 'none' as const : wa.last_ok === true ? 'connected' as const : wa.last_ok === false ? 'error' as const : 'unchecked' as const,
    checkedAt: wa.last_checked_at as string | null, error: wa.last_error as string | null, webhookVerifiedAt: wa.webhook_verified_at as string | null,
    lastInboundAt: (inbound.data?.[0]?.received_at ?? null) as string | null, outboundDelivered: sent ?? 0, whatsappBookings: booked.count ?? 0,
    templates: must(templates) as { kind: string; language: string; status: string; synced_at: string | null }[],
    calendar: { configured: calendarConfigured(), ok: g.last_ok as boolean | null, error: g.last_error as string | null }, ai: availableProviders(),
  }
}
export type IntegrationStatus = Awaited<ReturnType<typeof integrationStatus>>
