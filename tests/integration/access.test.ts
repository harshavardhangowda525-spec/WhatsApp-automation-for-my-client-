import { randomUUID } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { db, must } from '@/server/db'
import { destroyClinic, makeClinic, makePatient, type TestClinic } from './helpers'

/** Row Level Security, exercised with real signed-in users and the public anon key. */
let a: TestClinic; let b: TestClinic; const users: string[] = []
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!; const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const anon = () => createClient(url, anonKey, { auth: { persistSession: false } })
async function login(clinic: string | null, role = 'owner'): Promise<SupabaseClient> {
  const email = `t-${randomUUID()}@example.com`; const password = randomUUID()
  const u = await db().auth.admin.createUser({ email, password, email_confirm: true }); users.push(u.data.user!.id)
  if (clinic) await db().from('clinic_users').insert({ clinic_id: clinic, user_id: u.data.user!.id, role })
  const c = anon(); const r = await c.auth.signInWithPassword({ email, password }); if (r.error) throw r.error
  return c
}
beforeAll(async () => { a = await makeClinic(); b = await makeClinic(); await makePatient(a).say('hello'); await makePatient(b).say('hello') })
afterAll(async () => { await destroyClinic(a.id); await destroyClinic(b.id); for (const id of users) await db().auth.admin.deleteUser(id) })
const TABLES = ['clinics', 'ai_settings', 'clinic_users', 'clinic_hours', 'doctors', 'services', 'doctor_services', 'doctor_schedules', 'blocked_slots', 'patients', 'appointments', 'conversations', 'messages', 'pending_actions', 'knowledge_base', 'notification_jobs', 'webhook_events', 'escalation_requests', 'audit_logs', 'integration_settings', 'message_templates', 'rate_limits']

describe('row level security', () => {
  it('gives anonymous visitors nothing, in any table', async () => { for (const t of TABLES) { const r = await anon().from(t).select('*').limit(1); expect(r.data ?? [], t).toEqual([]) } })
  it('gives a signed-in user without a clinic nothing', async () => { const c = await login(null); for (const t of TABLES) { const r = await c.from(t).select('*').limit(1); expect(r.data ?? [], t).toEqual([]) } })
  it('confines staff to their own clinic', async () => {
    const c = await login(a.id)
    for (const t of ['patients', 'conversations', 'messages', 'doctors', 'services']) { const r = must(await c.from(t).select('clinic_id')) as any[]; expect(r.length, t).toBeGreaterThan(0); expect(r.every((x) => x.clinic_id === a.id), t).toBe(true) }
    expect(must(await c.from('services').update({ fee_inr: 1 }).eq('clinic_id', b.id).select('id'))).toEqual([])
    expect((await c.from('services').insert({ clinic_id: b.id, name: 'x', duration_minutes: 10 })).error).toBeTruthy()
  })
  it('hides credentials and queues even from owners', async () => { const c = await login(a.id); for (const t of ['integration_settings', 'webhook_events', 'pending_actions', 'rate_limits']) expect((await c.from(t).select('*')).error, t).toBeTruthy() })
  it('blocks direct writes and booking functions from the browser', async () => {
    const c = await login(a.id)
    for (const t of ['appointments', 'messages', 'conversations', 'patients', 'audit_logs']) expect((await c.from(t).delete().eq('clinic_id', a.id)).error, t).toBeTruthy()
    for (const f of ['create_appointment', 'cancel_appointment', 'commit_pending_action', 'erase_patient', 'claim_webhook_events', 'purge_expired_data', 'get_available_slots', 'dashboard_stats']) expect((await c.rpc(f)).error, f).toBeTruthy()
    expect((await c.rpc('cancel_appointment', { p_clinic: a.id, p_appointment: randomUUID(), p_staff: randomUUID() })).error?.code).toBe('42501')
  })
  it('receptionists can read but not reconfigure', async () => {
    const c = await login(a.id, 'receptionist'); expect(must(await c.from('services').select('id')).length).toBe(2)
    expect(must(await c.from('services').update({ fee_inr: 1 }).eq('clinic_id', a.id).select('id'))).toEqual([]); expect(must(await c.from('audit_logs').select('id'))).toEqual([])
    expect((await c.from('clinic_users').update({ role: 'owner' }).eq('clinic_id', a.id)).error).toBeTruthy()
  })
  it('audits configuration changes', async () => {
    const c = await login(a.id); must(await c.from('services').update({ fee_inr: 555 }).eq('id', a.serviceId).select('id'))
    expect(must(await c.from('audit_logs').select('action,detail').eq('entity_id', a.serviceId).eq('action', 'services.update'))).toEqual([{ action: 'services.update', detail: { fields: ['fee_inr'] } }])
  })
  it('erases a patient on request', async () => {
    const p = makePatient(a); await p.say('hello'); const { id } = await p.patient(); expect(must(await db().rpc('erase_patient', { p_clinic: b.id, p_patient: id, p_staff: null })) || false).toBe(false)
    await db().rpc('erase_patient', { p_clinic: a.id, p_patient: id, p_staff: users[0] })
    expect(must(await db().from('patients').select('wa_id,name').eq('id', id).single())).toEqual({ wa_id: `erased-${id}`, name: '' }); expect(must(await db().from('conversations').select('id').eq('patient_id', id))).toEqual([])
  })
})
