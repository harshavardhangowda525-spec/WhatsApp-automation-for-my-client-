import { Check } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { CopyField } from '@/components/integrations'
import { PageHead } from '@/components/static'
import { requirePage } from '@/server/auth'
import { integrationStatus } from '@/server/integrations'

const A = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noreferrer" className="font-medium text-teal-700 underline underline-offset-2">{children}</a>
const L = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className="font-medium text-teal-700 underline underline-offset-2">{children}</Link>
const B = ({ children }: { children: ReactNode }) => <strong className="font-semibold">{children}</strong>

export default async function Setup() {
  const m = await requirePage(true); const s = await integrationStatus(m.clinicId)
  // done: true or false when the app can observe it; undefined when only you can.
  const steps: { t: string; done?: boolean; body: ReactNode }[] = [
    { t: 'Create a Meta developer app', body: <>Sign in at <A href="https://developers.facebook.com/apps">developers.facebook.com/apps</A>, choose <B>Create app</B>, and pick the use case for connecting with customers on WhatsApp. Link it to a Meta business portfolio when asked.</> },
    { t: 'Add WhatsApp to the app', body: <>Open the app, find <B>WhatsApp</B>, and choose <B>API Setup</B>. Meta creates a test WhatsApp Business Account for you.</> },
    { t: 'Get the test phone number', done: s.has.phoneNumberId, body: <>API Setup lists a free test number under <B>From</B>. Note its <B>Phone number ID</B> and the <B>WhatsApp Business Account ID</B>. These are long IDs, not the phone number itself.</> },
    { t: 'Allow your own phone', done: s.allowlist.length > 0, body: <>In API Setup, open the <B>To</B> list, choose <B>Manage phone number list</B>, add your WhatsApp number and enter the code you receive. Then add the same number under Allowed numbers in <L href="/integrations">Integrations</L>.</> },
    { t: 'Enter the credentials', done: s.has.accessToken && s.has.appSecret && s.has.verifyToken, body: <>In <L href="/integrations">Integrations</L>, enter the access token, both IDs, the app secret (Meta: <B>App settings, Basic</B>) and a verify token you make up. The token on API Setup is temporary; for a longer demonstration create a permanent one through a system user in Meta Business Settings.</> },
    { t: 'Check the connection', done: s.whatsapp === 'connected', body: <>Press <B>Check connection</B> in <L href="/integrations">Integrations</L>. This page shows it as done only after Meta accepts the credentials.</> },
    { t: 'Verify the webhook', done: Boolean(s.webhookVerifiedAt), body: <><p className="mb-2">In Meta, open <B>WhatsApp, Configuration</B>, choose <B>Edit</B> beside Webhook, and enter this address with your verify token.</p><CopyField label="webhook address" value={s.webhookUrl} />{!s.publicHttps && <p className="mt-2 text-[#7a4b00]">This address is not public yet. Deploy the app, or use an HTTPS tunnel, and set APP_BASE_URL.</p>}</> },
    { t: 'Subscribe to messages', done: Boolean(s.lastInboundAt), body: <>On the same page, choose <B>Manage</B> under Webhook fields and subscribe to <B>messages</B>. This also delivers read and failure updates.</> },
    { t: 'Send and receive', done: s.outboundDelivered > 0 && Boolean(s.lastInboundAt), body: <>Send the hello_world template to your phone from <L href="/integrations">Integrations</L>, then reply with <B>Hi</B>. The assistant should answer within a few seconds, and the chat appears in the <L href="/inbox">Inbox</L>.</> },
    { t: 'Book from your phone', done: s.whatsappBookings > 0, body: <>Write <B>I need a dental appointment tomorrow</B>. Choose a time, give a made-up name, and confirm.</> },
    { t: 'See it in the calendar', body: <>Open <L href="/appointments">Appointments</L>. The booking is there, marked as booked by the assistant on WhatsApp.</> },
  ]
  const known = steps.filter((x) => x.done !== undefined); const n = known.filter((x) => x.done).length
  const extra: [string, boolean, string][] = [['AI provider key', s.ai.groq || s.ai.gemini || s.ai.openai, 'Without one, the built-in engine answers.'], ['Scheduled jobs secret', s.has.cron, 'Needed for reminders and retries.'], ['Credential encryption key', s.has.encryptionKey, 'Needed to save credentials in the dashboard.'], ['Public HTTPS address', s.publicHttps, 'Needed for Meta to reach the webhook.']]
  return <><PageHead title="Setup guide" note={`Connect Meta's test number and run a live demonstration on your own phone. ${n} of ${known.length} checks complete.`} />
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-10 xl:grid-cols-[minmax(0,1fr)_300px]"><ol className="max-w-2xl">{steps.map((x, i) => <li key={x.t} className="grid grid-cols-[32px_minmax(0,1fr)] gap-4 pb-7"><span aria-hidden className={`grid size-8 place-items-center rounded-full text-[13px] font-semibold ${x.done ? 'bg-teal-700 text-white' : 'border border-line text-soft'}`}>{x.done ? <Check size={16} /> : i + 1}</span><div className="pt-1"><h2 className="mb-1 text-[15px] font-semibold">{x.t}{x.done !== undefined && <span className={`ml-2 text-[13px] font-normal ${x.done ? 'text-teal-700' : 'text-soft'}`}>{x.done ? 'Done' : 'Waiting'}</span>}</h2><div className="text-soft">{x.body}</div></div></li>)}</ol>
      <aside><h2 className="mb-2 text-[15px] font-semibold">Server settings</h2><ul className="divide-y divide-line border-y border-line">{extra.map(([k, ok, why]) => <li key={k} className="py-2.5"><p className="flex justify-between"><span>{k}</span><span className={ok ? 'text-teal-700' : 'text-[#7a4b00]'}>{ok ? 'Set' : 'Missing'}</span></p>{!ok && <p className="text-[13px] text-soft">{why}</p>}</li>)}</ul></aside></div></>
}
