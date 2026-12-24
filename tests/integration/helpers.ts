import { createHmac, randomInt, randomUUID } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { db, must } from '@/server/db'
import { invalidateClinic } from '@/server/clinic'
import { drainEvents } from '@/server/engine/pipeline'
import { enqueue } from '@/server/whatsapp/webhook'
import { addDays, localDate, weekday } from '@/lib/time'

if (!['127.0.0.1', 'localhost'].includes(new URL(process.env.DATABASE_URL ?? 'postgres://none').hostname)) throw new Error('Integration tests only run against a local database')

export const TZ = 'Asia/Kolkata'
export const APP_SECRET = 'test-app-secret'
export const nextWorkday = (n = 1) => { let d = addDays(localDate(new Date(), TZ), n); while (weekday(d) === 0) d = addDays(d, 1); return d }

/** A disposable clinic open every day except Sunday, with one doctor, so files never interfere. */
export async function makeClinic(opts: { whatsapp?: boolean; ai?: Record<string, unknown> } = {}) {
  const id = randomUUID(); const doctorId = randomUUID(); const doctor2 = randomUUID(); const serviceId = randomUUID(); const skinId = randomUUID()
  const phoneNumberId = String(randomInt(1e11, 1e12))
  const ok = async (p: PromiseLike<{ error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message) }
  await ok(db().from('clinics').insert({ id, slug: `test-${id}`, name: 'Test Clinic', booking_prefix: 'TST', address: '1 Test Road', maps_url: 'https://maps.example/t', payment_methods: ['Cash', 'UPI'], cancellation_policy: 'Free cancellation up to 2 hours before.' }))
  await ok(db().from('ai_settings').insert({ clinic_id: id, provider: 'builtin', ...opts.ai }))
  await ok(db().from('clinic_hours').insert([1, 2, 3, 4, 5, 6].map((w) => ({ clinic_id: id, weekday: w, opens: '09:00', closes: '20:00' }))))
  await ok(db().from('doctors').insert([{ id: doctorId, clinic_id: id, name: 'Dr. Ananya Rao', specialization: 'General Physician', aliases: ['ananya'] }, { id: doctor2, clinic_id: id, name: 'Dr. Kavya Shetty', specialization: 'Dermatologist', aliases: ['kavya'] }]))
  await ok(db().from('services').insert([
    { id: serviceId, clinic_id: id, name: 'General Consultation', fee_inr: 500, duration_minutes: 30, aliases: ['general', 'checkup', 'ಸಾಮಾನ್ಯ', 'सामान्य'] },
    { id: skinId, clinic_id: id, name: 'Skin Consultation', fee_inr: 700, duration_minutes: 30, aliases: ['skin', 'ಚರ್ಮ'] }]))
  await ok(db().from('doctor_services').insert([{ clinic_id: id, doctor_id: doctorId, service_id: serviceId }, { clinic_id: id, doctor_id: doctor2, service_id: skinId }]))
  await ok(db().from('doctor_schedules').insert([doctorId, doctor2].flatMap((d) => [1, 2, 3, 4, 5, 6].flatMap((w) => [{ clinic_id: id, doctor_id: d, weekday: w, start_time: '09:00', end_time: '13:00' }, { clinic_id: id, doctor_id: d, weekday: w, start_time: '17:00', end_time: '20:00' }]))))
  await ok(db().from('knowledge_base').insert({ clinic_id: id, question: 'Is parking available?', answer: 'Yes, free parking in the basement.', keywords: ['parking'] }))
  await ok(db().from('integration_settings').insert({ clinic_id: id, provider: 'whatsapp', config: opts.whatsapp ? { phone_number_id: phoneNumberId, business_account_id: '1' } : {} }))
  invalidateClinic(id)
  return { id, doctorId, doctor2, serviceId, skinId, phoneNumberId }
}
export type TestClinic = Awaited<ReturnType<typeof makeClinic>>

export async function destroyClinic(id: string) {
  for (const t of ['notification_jobs', 'conversations', 'appointments', 'webhook_events', 'clinics']) {
    const r = await db().from(t).delete().eq(t === 'clinics' ? 'id' : 'clinic_id', id)
    if (r.error) throw new Error(`${t}: ${r.error.message}`)
  }
}

/** A patient talking through the simulator channel, i.e. the full pipeline minus Meta. */
export function makePatient(clinic: TestClinic, waId = `sim-${randomUUID()}`) {
  let last: any
  const push = async (text: string, interactive_id?: string) => {
    const message_id = `sim.${randomUUID()}`
    await enqueue([{ clinic_id: clinic.id, event_key: message_id, kind: 'message', sender_key: `${clinic.id}:${waId}`, payload: { channel: 'simulator', wa_id: waId, profile_name: '', message_id, at: new Date().toISOString(), type: interactive_id ? 'interactive' : 'text', text, interactive_id } }])
  }
  const reply = async () => {
    const p = (await db().from('patients').select('id').eq('clinic_id', clinic.id).eq('wa_id', waId).maybeSingle()).data
    if (!p) return null
    const m = must(await db().from('messages').select('*,conversations!inner(patient_id)').eq('conversations.patient_id', p.id).order('created_at', { ascending: false }).limit(1))[0] as any
    return m?.direction === 'outbound' ? m : null
  }
  return {
    waId, push,
    async say(text: string) { await push(text); await drainEvents(); last = await reply(); return (last?.body ?? '') as string },
    async tap(match: string | RegExp) {
      const a = last?.payload?.interactive?.action
      const opts: { id: string; title: string }[] = [...(a?.buttons ?? []).map((b: any) => b.reply), ...(a?.sections?.[0]?.rows ?? [])]
      const o = opts.find((x) => (typeof match === 'string' ? x.id.startsWith(match) || x.title === match : match.test(x.title)))
      if (!o) throw new Error(`No option ${match} in ${JSON.stringify(opts.map((x) => x.title))}\n${last?.body}`)
      await push(o.title, o.id); await drainEvents(); last = await reply(); return (last?.body ?? '') as string
    },
    async tapId(id: string) { await push('tap', id); await drainEvents(); last = await reply(); return (last?.body ?? '') as string },
    options: () => { const a = last?.payload?.interactive?.action; return [...(a?.buttons ?? []).map((b: any) => b.reply), ...(a?.sections?.[0]?.rows ?? [])] as { id: string; title: string }[] },
    last: () => last,
    async patient() { return must(await db().from('patients').select('*').eq('clinic_id', clinic.id).eq('wa_id', waId).single()) as any },
    async conversation() { const p = await this.patient(); return must(await db().from('conversations').select('*').eq('patient_id', p.id).single()) as any },
    async appointments() { const p = await this.patient(); return must(await db().from('appointments').select('*').eq('patient_id', p.id).order('starts_at')) as any[] },
  }
}

/** A stand-in for an external HTTP API with scripted responses. */
export async function fakeServer(handler: (req: { path: string; method: string; body: any }) => { status?: number; body: unknown } | Promise<{ status?: number; body: unknown }>) {
  const calls: { path: string; method: string; body: any }[] = []
  const server: Server = createServer((req, res) => {
    let raw = ''
    req.on('data', (c) => (raw += c)).on('end', async () => {
      const call = { path: req.url ?? '', method: req.method ?? '', body: raw ? JSON.parse(raw) : null }
      calls.push(call)
      const r = await handler(call)
      res.writeHead(r.status ?? 200, { 'Content-Type': 'application/json' }).end(JSON.stringify(r.body))
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls, close: () => new Promise((r) => server.close(r)) }
}

export function signed(phoneNumberId: string, value: Record<string, unknown>, secret = APP_SECRET) {
  const raw = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '1', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: phoneNumberId }, ...value } }] }] })
  return { raw, signature: 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex') }
}
export const textMessage = (from: string, body: string, id = `wamid.${randomUUID()}`) => ({ contacts: [{ wa_id: from, profile: { name: 'Test' } }], messages: [{ from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body } }] })
