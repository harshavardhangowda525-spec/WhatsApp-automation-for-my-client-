import 'server-only'
import type { AppointmentInfo, Conversation, Lang, NoticeKind, Patient } from '@/lib/types'
import { getClinicContext } from '../clinic'
import { db, must } from '../db'
import { inServiceWindow, sendOutbound } from '../outbound'
import { noticeParams, renderNotice, templateMessage } from '../whatsapp/templates'

interface Job { id: string; clinic_id: string; appointment_id: string; kind: NoticeKind; dedupe_key: string; expected_starts_at: string; attempts: number }

export async function sendDueNotifications(): Promise<number> {
  const jobs = must(await db().rpc('claim_notification_jobs', { p_limit: 20 })) as Job[]
  for (const job of jobs) {
    let patch: Record<string, unknown>
    try { patch = await run(job) } catch (e) {
      const err = (e as Error).message.slice(0, 300)
      console.error(`[notifications] ${job.id} failed: ${err}`)
      patch = job.attempts < 4
        ? { status: 'pending', scheduled_for: new Date(Date.now() + 60_000 * 2 ** job.attempts).toISOString(), last_error: err }
        : { status: 'failed', last_error: err }
    }
    must(await db().from('notification_jobs').update(patch).eq('id', job.id).select('id'))
  }
  return jobs.length
}

async function run(job: Job): Promise<Record<string, unknown>> {
  const skip = (why: string) => ({ status: 'skipped', last_error: why })
  const row = must(await db().from('appointments').select('*,doctors(name),services(name),patients(*)').eq('id', job.appointment_id).single()) as any
  const { doctors, services, patients, ...rest } = row
  const a: AppointmentInfo = { ...rest, doctor_name: doctors.name, service_name: services.name }
  const patient = patients as Patient
  const ctx = await getClinicContext(job.clinic_id)

  // The world may have changed since the job was queued.
  if (new Date(a.starts_at).getTime() !== new Date(job.expected_starts_at).getTime()) return skip('Appointment was moved')
  if ((job.kind === 'cancelled' || job.kind === 'clinic_cancelled') !== (a.status === 'cancelled')) return skip(`Appointment is ${a.status}`)
  if (job.kind === 'reminder' && (a.status !== 'confirmed' || new Date(a.starts_at).getTime() < Date.now())) return skip('Appointment is no longer upcoming')
  if (patient.opted_out_at) return skip('Patient opted out')
  if (job.kind === 'reminder' && !patient.reminders_enabled) return skip('Reminders are off for this patient')
  if (!patient.reminders_enabled && !patient.consented_at) return skip('Patient has not agreed to WhatsApp messages')
  const off = job.kind === 'confirmation' ? !ctx.ai.notify_confirmation : job.kind.endsWith('rescheduled') ? !ctx.ai.notify_reschedule : job.kind.endsWith('cancelled') ? !ctx.ai.notify_cancellation : false
  if (off) return skip('This notification is switched off')

  const convs = must(await db().from('conversations').select('*').eq('patient_id', patient.id).order('last_message_at', { ascending: false })) as Conversation[]
  let conv = convs[0]
  if (!conv) {
    if (patient.is_synthetic) return skip('Synthetic demo patient')
    conv = must(await db().from('conversations').upsert({ clinic_id: job.clinic_id, patient_id: patient.id, channel: 'whatsapp' }, { onConflict: 'clinic_id,patient_id,channel' }).select('*').single())
  }
  const lang: Lang = patient.preferred_language ?? 'en'
  const params = noticeParams(a, ctx.clinic, lang)
  const body = renderNotice(job.kind, lang, params)

  let template: { message: Record<string, unknown>; body: string } | undefined
  if (conv.channel === 'whatsapp' && !inServiceWindow(conv.last_inbound_at)) {
    const tpls = must(await db().from('message_templates').select('language,wa_name,status').eq('clinic_id', job.clinic_id).eq('kind', job.kind).eq('status', 'APPROVED')) as { language: Lang; wa_name: string }[]
    const tpl = tpls.find((x) => x.language === lang) ?? tpls.find((x) => x.language === 'en')
    if (!tpl) return { status: 'failed', last_error: 'Outside the 24-hour window and no approved WhatsApp template is available' }
    const p = noticeParams(a, ctx.clinic, tpl.language)
    template = { message: templateMessage(tpl.wa_name, tpl.language, p), body: renderNotice(job.kind, tpl.language, p) }
  }
  // The dedupe key makes a second send of the same notice impossible, even after a crash.
  const sent = await sendOutbound({ clinicId: job.clinic_id, conversationId: conv.id, author: 'system', idempotencyKey: `job:${job.dedupe_key}`, engine: 'notification', ...(template ? { template } : { reply: { text: body } }) })
  return sent.status === 'failed' ? { status: 'failed', message_id: sent.id, last_error: sent.error ?? 'Delivery failed' } : { status: 'sent', message_id: sent.id, last_error: null }
}
