'use client'
import { Check as Tick, Copy } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { checkGoogle, checkWhatsApp, saveWhatsApp, sendTest, syncTemplates } from '@/app/actions/integrations'
import { fmtDateShort, fmtTime } from '@/lib/time'
import type { IntegrationStatus } from '@/server/integrations'
import { Section } from './static'
import { ActionForm, AreaField, Badge, Button, Check, SelectField, Submit, TextField, useRun, type Tone } from './ui'

const WA: Record<IntegrationStatus['whatsapp'], { t: string; tone: Tone }> = { none: { t: 'Not configured', tone: 'gray' }, unchecked: { t: 'Credentials saved, not checked', tone: 'amber' }, connected: { t: 'Connected', tone: 'teal' }, error: { t: 'Connection failed', tone: 'red' } }
export function CopyField({ value, label }: { value: string; label: string }) {
  const [ok, setOk] = useState(false)
  return <div className="flex items-center gap-2"><code className="min-w-0 flex-1 truncate rounded-md bg-wash px-3 py-2 text-[13px]">{value}</code><Button size="sm" aria-label={`Copy ${label}`} onClick={async () => { await navigator.clipboard.writeText(value); setOk(true); setTimeout(() => setOk(false), 1500) }}>{ok ? <Tick size={14} /> : <Copy size={14} />}{ok ? 'Copied' : 'Copy'}</Button></div>
}
export function Integrations({ s, tz, children }: { s: IntegrationStatus; tz: string; children: ReactNode }) {
  const { run, busy } = useRun(); const at = (d: string) => `${fmtDateShort(d, tz)}, ${fmtTime(d, tz)}`; const saved = (x: boolean) => (x ? 'Saved. Leave empty to keep it' : 'Not set'); const approved = s.templates.filter((t) => t.status === 'APPROVED').length
  const row = (k: string, v: ReactNode) => <div className="flex flex-wrap items-center justify-between gap-2 py-2.5"><dt className="text-soft">{k}</dt><dd className="text-right">{v}</dd></div>
  const ready = s.has.accessToken && s.has.phoneNumberId && s.has.appSecret && s.has.verifyToken; const own = s.source === 'dashboard'
  const fields = <div className="space-y-4">{!s.has.encryptionKey && <p className="rounded-md bg-[#fdf3dc] px-3 py-2.5 text-[13.5px] text-[#6b4200]">Set CREDENTIALS_ENCRYPTION_KEY on the server to save secrets here.</p>}
    <div className="grid gap-4 sm:grid-cols-2"><TextField label="Phone number ID" name="phone_number_id" inputMode="numeric" defaultValue={own ? s.phoneNumberId : ''} /><TextField label="WhatsApp Business Account ID" name="business_account_id" inputMode="numeric" defaultValue={own ? s.businessAccountId : ''} />
      <TextField label="Access token" name="access_token" type="password" autoComplete="off" placeholder={saved(s.has.accessToken)} /><TextField label="App secret" name="app_secret" type="password" autoComplete="off" placeholder={saved(s.has.appSecret)} /><TextField label="Verify token" name="verify_token" type="password" autoComplete="off" placeholder={saved(s.has.verifyToken)} hint="Any long random phrase. Enter the same one in Meta." /></div></div>
  return <>
    <Section title="WhatsApp" note="Official Meta WhatsApp Business Cloud API." action={<Button size="sm" disabled={busy || s.whatsapp === 'none'} onClick={() => run(checkWhatsApp)}>Check connection</Button>}>
      <dl className="divide-y divide-line border-y border-line">{row('Status', <Badge tone={WA[s.whatsapp].tone}>{WA[s.whatsapp].t}</Badge>)}{s.checkedAt && row('Last check', at(s.checkedAt))}{s.error && row('Error', <span className="text-[#96241a]">{s.error}</span>)}{row('Credentials from', { dashboard: 'This page (encrypted)', environment: 'Server environment', none: 'None' }[s.source])}{row('Webhook verified by Meta', s.webhookVerifiedAt ? at(s.webhookVerifiedAt) : <Badge>Not yet</Badge>)}{row('Last message received', s.lastInboundAt ? at(s.lastInboundAt) : <Badge>None yet</Badge>)}{row('API version', s.graphVersion)}</dl>
      <p className="mt-5 mb-1.5 text-[13px] font-medium">Webhook address</p><CopyField label="webhook address" value={s.webhookUrl} />{!s.publicHttps && <p className="mt-1.5 text-[13px] text-[#7a4b00]">Meta needs a public HTTPS address. Set APP_BASE_URL once the app is deployed.</p>}
    </Section>
    <Section title={ready ? 'Keys and allowed numbers' : 'Credentials'} note="Keys are never sent back to the browser. Any you enter here are encrypted before they are stored.">
      <ActionForm clear action={saveWhatsApp} className="space-y-5">
        {ready ? <div><p className="mb-3 flex items-start gap-2 font-medium"><Tick size={17} className="mt-0.5 shrink-0 text-teal-700" aria-hidden />{s.source === 'environment' ? 'All keys are set on the server and in use. You do not need to enter anything.' : 'All keys are saved and in use. You do not need to enter anything.'}</p>
          <dl className="divide-y divide-line border-y border-line">{row('Phone number ID', <span className="tabular-nums">{s.phoneNumberId}</span>)}{row('WhatsApp Business Account ID', <span className="tabular-nums">{s.businessAccountId || 'Not set'}</span>)}{(['Access token', 'App secret', 'Verify token'] as const).map((k) => <div key={k}>{row(k, <Badge tone="teal">Set</Badge>)}</div>)}</dl>
          <details className="mt-3"><summary className="cursor-pointer text-[13px] text-soft hover:text-ink">Use different keys</summary><div className="mt-4">{fields}</div></details></div> : fields}
        <Check name="allowlist_enabled" label="Only talk to the numbers below" hint="Keep this on for demonstrations. Everyone else is ignored." defaultChecked={s.allowlistEnabled} /><AreaField label="Allowed numbers" name="allowlist" defaultValue={s.allowlist.join('\n')} hint="One per line, with country code: 919876543210" /><Submit>{ready ? 'Save changes' : 'Save credentials'}</Submit></ActionForm>
    </Section>
    <Section title="Test message" note="Goes to a real phone. The number must be allowed above, and added as a test recipient in Meta."><ActionForm action={sendTest} className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]"><TextField label="WhatsApp number" name="to" type="tel" required /><SelectField label="Message" name="kind"><option value="template">hello_world template</option><option value="text">Plain text (needs an open chat)</option></SelectField><Submit>Send test</Submit></ActionForm></Section>
    <Section title="Message templates" note="WhatsApp requires approved templates for reminders sent more than 24 hours after a patient's last message."><p className="mb-3">{approved} of {s.templates.length} templates approved{s.templates[0]?.synced_at ? `, checked ${at(s.templates[0].synced_at)}` : ''}.</p>
      <details className="mb-4"><summary className="cursor-pointer text-[13px] text-soft hover:text-ink">Show each template</summary><ul className="mt-2 grid gap-x-8 sm:grid-cols-2">{s.templates.map((t) => <li key={t.kind + t.language} className="flex justify-between border-b border-line py-1.5 text-[13px]"><span>{t.kind.replace(/_/g, ' ')} ({t.language})</span><Badge tone={t.status === 'APPROVED' ? 'teal' : t.status === 'REJECTED' ? 'red' : t.status === 'PENDING' ? 'amber' : 'gray'}>{t.status.toLowerCase().replace(/_/g, ' ')}</Badge></li>)}</ul></details>
      <div className="flex flex-wrap gap-2"><Button disabled={busy || s.whatsapp === 'none'} onClick={() => run(() => syncTemplates(false))}>Refresh status</Button><Button disabled={busy || s.whatsapp === 'none'} onClick={() => run(() => syncTemplates(true))}>Submit missing templates to Meta</Button></div></Section>
    <Section title="Google Calendar" note="Optional. Copies appointments one way into a calendar, without patient names." action={<Button size="sm" disabled={busy || !s.calendar.configured} onClick={() => run(checkGoogle)}>Check connection</Button>}><Badge tone={!s.calendar.configured ? 'gray' : s.calendar.ok ? 'teal' : s.calendar.ok === false ? 'red' : 'amber'}>{!s.calendar.configured ? 'Not configured' : s.calendar.ok ? 'Connected' : s.calendar.ok === false ? 'Connection failed' : 'Credentials set, not checked'}</Badge>{s.calendar.error && <p className="mt-2 text-[#96241a]">{s.calendar.error}</p>}</Section>
    {children}
  </>
}
