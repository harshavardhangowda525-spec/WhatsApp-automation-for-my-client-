import 'server-only'
import { decryptJson } from '../crypto'
import { db, must } from '../db'
import { env } from '../env'

export interface WhatsAppConfig {
  clinicId: string
  accessToken?: string; phoneNumberId?: string; businessAccountId?: string; verifyToken?: string; appSecret?: string
  allowlistEnabled: boolean; allowlist: string[]
  source: 'dashboard' | 'environment' | 'none'
}
interface Secrets { access_token?: string; app_secret?: string; verify_token?: string }

const defaultSlug = () => process.env.DEFAULT_CLINIC_SLUG?.trim() || 'infinity-demo-clinic'

/** Credentials saved in the dashboard win; environment variables apply only to the default clinic. */
export async function getWhatsAppConfig(clinicId: string): Promise<WhatsAppConfig> {
  const [row, clinic] = await Promise.all([
    db().from('integration_settings').select('config,secrets_encrypted').eq('clinic_id', clinicId).eq('provider', 'whatsapp').maybeSingle(),
    db().from('clinics').select('slug,is_demo').eq('id', clinicId).single(),
  ])
  if (row.error) throw new Error(row.error.message)
  const c = must(clinic)
  const cfg = (row.data?.config ?? {}) as { phone_number_id?: string; business_account_id?: string; allowlist?: string[]; allowlist_enabled?: boolean }
  let s: Secrets = {}
  if (row.data?.secrets_encrypted) {
    try { s = decryptJson<Secrets>(row.data.secrets_encrypted) } catch { console.error('[whatsapp] stored credentials could not be decrypted; check CREDENTIALS_ENCRYPTION_KEY') }
  }
  const e = c.slug === defaultSlug() ? env.whatsapp : null
  // Never mix one account's token with another account's number.
  const stored = Boolean(cfg.phone_number_id && s.access_token)
  return {
    clinicId,
    accessToken: stored ? s.access_token : e?.accessToken,
    phoneNumberId: stored ? cfg.phone_number_id : e?.phoneNumberId,
    businessAccountId: stored ? cfg.business_account_id : e?.businessAccountId,
    verifyToken: s.verify_token ?? e?.verifyToken,
    appSecret: s.app_secret ?? e?.appSecret,
    allowlistEnabled: cfg.allowlist_enabled ?? c.is_demo,
    allowlist: [...new Set([...(cfg.allowlist ?? []), ...(e?.allowedRecipients ?? [])])],
    source: stored ? 'dashboard' : e?.accessToken && e.phoneNumberId ? 'environment' : 'none',
  }
}

export async function findConfigByPhoneNumberId(phoneNumberId: string): Promise<WhatsAppConfig | null> {
  const row = await db().from('integration_settings').select('clinic_id').eq('provider', 'whatsapp').eq('config->>phone_number_id', phoneNumberId).maybeSingle()
  if (row.error) throw new Error(row.error.message)
  let clinicId = row.data?.clinic_id as string | undefined
  if (!clinicId && env.whatsapp.phoneNumberId === phoneNumberId) {
    clinicId = (await db().from('clinics').select('id').eq('slug', defaultSlug()).maybeSingle()).data?.id
  }
  if (!clinicId) return null
  const cfg = await getWhatsAppConfig(clinicId)
  return cfg.phoneNumberId === phoneNumberId ? cfg : null
}

export async function isKnownVerifyToken(check: (t: string) => boolean): Promise<string | null> {
  const [rows, main] = await Promise.all([
    db().from('integration_settings').select('clinic_id').eq('provider', 'whatsapp'),
    db().from('clinics').select('id').eq('slug', defaultSlug()).maybeSingle(),
  ])
  // The default clinic can be configured by environment variables alone, with nothing saved.
  const ids = new Set<string>([...must(rows).map((r) => r.clinic_id), ...(main.data ? [main.data.id] : [])])
  for (const id of ids) {
    const c = await getWhatsAppConfig(id)
    if (c.verifyToken && check(c.verifyToken)) return id
  }
  return null
}

export const isAllowed = (cfg: Pick<WhatsAppConfig, 'allowlistEnabled' | 'allowlist'>, waId: string) =>
  !cfg.allowlistEnabled || cfg.allowlist.includes(waId.replace(/\D/g, ''))
