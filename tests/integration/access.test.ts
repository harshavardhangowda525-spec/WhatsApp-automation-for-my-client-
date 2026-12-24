import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { checkLogin, createUser, endSession, sessionUser, startSession } from '@/server/accounts'
import { db, dbAs, must, pool } from '@/server/db'
import type { Db } from '@/server/query'
import { destroyClinic, makeClinic, makePatient, type TestClinic } from './helpers'

/** Row Level Security, exercised through the same restricted role the dashboard uses. */
let a: TestClinic; let b: TestClinic; const users: string[] = []
const anon = () => dbAs(null)
async function login(clinic: string | null, role = 'owner'): Promise<Db> {
  const { id } = await createUser(`t-${randomUUID()}@example.com`, randomUUID()); users.push(id)
  if (clinic) must(await db().from('clinic_users').insert({ clinic_id: clinic, user_id: id, role }).select('role'))
  return dbAs(id)
}
beforeAll(async () => { a = await makeClinic(); b = await makeClinic(); await makePatient(a).say('hello'); await makePatient(b).say('hello') })
afterAll(async () => { await destroyClinic(a.id); await destroyClinic(b.id); await pool().query('delete from private.users where id = any($1)', [users]) })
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
  it('keeps accounts and sessions out of reach', async () => {
    const { id } = await createUser(`x-${randomUUID()}@example.com`, 'a-long-password'); users.push(id)
    for (const t of ['users', 'sessions', 'migrations']) await expect(pool().connect().then(async (c) => { try { await c.query('begin; set local role app_staff'); return await c.query(`select * from private.${t}`) } finally { await c.query('rollback'); c.release() } }), t).rejects.toThrow('permission denied')
  })
  it('does not let one query carry its identity into the next', async () => {
    const c = await login(a.id); must(await c.from('services').select('id'))
    const r = await Promise.all(Array.from({ length: 12 }, () => pool().query("select current_user <> 'app_staff' as ok, coalesce(current_setting('app.user_id', true), '') as uid")))
    expect(r.every((x) => x.rows[0].ok && x.rows[0].uid === '')).toBe(true)
  })
  it('blocks direct writes and booking functions for staff connections', async () => {
    const c = await login(a.id)
    for (const t of ['appointments', 'messages', 'conversations', 'patients', 'audit_logs']) expect((await c.from(t).delete().eq('clinic_id', a.id)).error, t).toBeTruthy()
    for (const f of ['create_appointment', 'cancel_appointment', 'commit_pending_action', 'erase_patient', 'claim_webhook_events', 'purge_expired_data', 'get_available_slots', 'dashboard_stats']) expect((await c.rpc(f)).error, f).toBeTruthy()
    expect((await c.rpc('cancel_appointment', { p_clinic: a.id, p_appointment: randomUUID(), p_staff: randomUUID() })).error?.code).toBe('42501')
  })
  it('receptionists can read but not reconfigure', async () => {
    const c = await login(a.id, 'receptionist'); expect((must(await c.from('services').select('id')) as any[]).length).toBe(2)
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

describe('sign-in', () => {
  it('accepts only the right password, and stores neither it nor the session token', async () => {
    const email = `L-${randomUUID()}@Example.com`; const { id } = await createUser(email, 'correct horse battery'); users.push(id)
    expect(await checkLogin(email.toLowerCase(), 'correct horse battery')).toBe(id); expect(await checkLogin(email, 'wrong')).toBeNull(); expect(await checkLogin('nobody@example.com', 'wrong')).toBeNull()
    const token = await startSession(id); expect((await sessionUser(token))?.id).toBe(id)
    const raw = JSON.stringify([(await pool().query('select * from private.users where id = $1', [id])).rows, (await pool().query('select * from private.sessions where user_id = $1', [id])).rows])
    expect(raw).not.toContain('correct horse'); expect(raw).not.toContain(token)
    await endSession(token); expect(await sessionUser(token)).toBeNull(); expect(await sessionUser(undefined)).toBeNull()
  })
  it('refuses an expired session', async () => {
    const { id } = await createUser(`e-${randomUUID()}@example.com`, 'another long one'); users.push(id); const token = await startSession(id)
    await pool().query("update private.sessions set expires_at = now() - interval '1 second' where user_id = $1", [id]); expect(await sessionUser(token)).toBeNull()
  })
  it('gives an existing account back unchanged', async () => {
    const email = `d-${randomUUID()}@example.com`; const one = await createUser(email, 'first password'); users.push(one.id)
    expect(await createUser(email, 'second password')).toEqual({ id: one.id, existed: true }); expect(await checkLogin(email, 'second password')).toBeNull()
  })
})

describe('query builder', () => {
  it('treats values as data and rejects crafted identifiers', async () => {
    const x = "x'); drop table public.services; --"
    expect(must(await db().from('services').select('id').eq('name', x))).toEqual([])
    expect((await db().from('services').select('id').eq('name = name or 1', x)).error?.message).toContain('Invalid identifier'); expect((await db().rpc('now(); select 1')).error?.message).toContain('Invalid identifier')
    expect(() => db().from('services; drop table x')).toThrow('Invalid identifier')
  })
  it('refuses to change or delete a whole table', async () => { for (const q of [db().from('services').delete(), db().from('services').update({ name: 'x' })]) expect((await q).error?.message).toContain('without a filter') })
  it('searches joined tables without treating % as a wildcard', async () => {
    const q = (t: string) => db().from('conversations').select('id,patients!inner(wa_id)').eq('clinic_id', a.id).search('patients', ['wa_id', 'name'], t)
    expect((must(await q('SIM-')) as any[]).length).toBeGreaterThan(0); expect(must(await q('%'))).toEqual([])
  })
})
