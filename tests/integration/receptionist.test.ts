import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { db, must } from '@/server/db'
import { sendDueNotifications } from '@/server/jobs/notifications'
import { zonedToUtc } from '@/lib/time'
import { destroyClinic, makeClinic, makePatient, nextWorkday, TZ, type TestClinic } from './helpers'

let clinic: TestClinic
beforeAll(async () => { clinic = await makeClinic() })
afterAll(() => destroyClinic(clinic.id))
const book = async (p: ReturnType<typeof makePatient>, name: string, day = nextWorkday(), time = '10:00') => {
  await p.say(`book general consultation on ${day} at ${time}`)
  await p.say(name)
  return p.tap('confirm:')
}

describe('enquiries (acceptance: fees, hours, unsupported)', () => {
  it('answers fees, hours, location and FAQs from the knowledge base', async () => {
    const p = makePatient(clinic)
    expect(await p.say('how much is the general consultation?')).toContain('₹500')
    expect(await p.say('what are your opening hours')).toMatch(/Monday: 9:00 AM - 8:00 PM[\s\S]*Sunday: Closed/)
    expect(await p.say('where is the clinic')).toContain('1 Test Road')
    expect(await p.say('do you have parking')).toContain('basement')
  })
  it('sends the privacy notice exactly once', async () => {
    const p = makePatient(clinic)
    expect(await p.say('hello')).toContain('Privacy:'); expect(await p.say('hello')).not.toContain('Privacy:')
  })
  it('reflects knowledge-base edits without a redeploy', async () => {
    const p = makePatient(clinic)
    await db().from('services').update({ fee_inr: 650 }).eq('id', clinic.skinId)
    const { invalidateClinic } = await import('@/server/clinic'); invalidateClinic(clinic.id)
    expect(await p.say('skin consultation fee?')).toContain('₹650')
  })
  it('does not guess at unsupported questions and flags them for staff', async () => {
    const p = makePatient(clinic)
    expect(await p.say('Do you sell spectacles frames?')).toContain('do not have verified information')
    const e = must(await db().from('escalation_requests').select('reason').eq('conversation_id', (await p.conversation()).id))
    expect(e).toEqual([{ reason: 'unanswered' }])
  })
})

describe('booking', () => {
  it('books end to end: request, slot, name, summary, explicit confirmation', async () => {
    const p = makePatient(clinic); const day = nextWorkday()
    expect(await p.say('I need an appointment')).toContain('Which service')
    expect(await p.tap(/General/)).toContain('which day')
    expect(await p.tap(`date:${day}`)).toContain('Available times')
    const slot = p.options().find((o) => o.id.startsWith('slot:'))!
    expect(await p.tap(slot.title)).toContain('full name')
    expect(await p.say('ravi kumar')).toMatch(/check your appointment[\s\S]*Ravi Kumar[\s\S]*₹500/)
    expect(await p.appointments()).toHaveLength(0) // nothing booked before consent
    const done = await p.tap('confirm:')
    const [a] = await p.appointments()
    expect(done).toContain('Appointment confirmed'); expect(done).toContain(a.booking_ref)
    expect(a).toMatchObject({ status: 'confirmed', source: 'simulator', patient_name: 'Ravi Kumar' })
    expect(a.booking_ref).toMatch(/^TST-[2-9A-Z]{6}$/)
    expect((await p.patient()).consented_at).toBeTruthy()
    const jobs = must(await db().from('notification_jobs').select('kind,offset_minutes,status').eq('appointment_id', a.id))
    expect(jobs.every((j: any) => j.kind === 'reminder' && j.status === 'pending')).toBe(true); expect(jobs.length).toBeGreaterThan(0)
    const audit = must(await db().from('audit_logs').select('action,actor_type').eq('entity_id', a.id))
    expect(audit).toEqual([{ action: 'appointment.created', actor_type: 'patient' }])
  })
  it('understands everything given in one sentence', async () => {
    const p = makePatient(clinic)
    expect(await p.say(`I want to see dr ananya on ${nextWorkday(3)} at 5:30 pm`)).toMatch(/5:30 PM with Dr. Ananya Rao/)
  })
  it('does not book when the patient declines, hesitates or changes', async () => {
    const p = makePatient(clinic)
    await p.say(`book general on ${nextWorkday(2)} at 11:00`); await p.say('Asha Test')
    expect(await p.say('hmm let me think about parking')).toContain('basement')
    expect(await p.say('no')).toContain('nothing has been changed'); expect(await p.appointments()).toHaveLength(0)
  })
  it('a double-tapped or replayed confirmation books once', async () => {
    const p = makePatient(clinic)
    await p.say(`book general on ${nextWorkday(2)} at 12:00`); await p.say('Double Tap')
    const id = p.options().find((o) => o.id.startsWith('confirm:'))!.id
    await Promise.all([p.push('Confirm', id), p.push('Confirm', id)])
    await p.tapId(id)
    expect(await p.appointments()).toHaveLength(1)
  })
  it('keeps clinic breaks, closing days and blocked time free', async () => {
    const p = makePatient(clinic); const day = nextWorkday(5)
    expect(await p.say(`book general on ${day} at 2pm`)).toContain('2:00 PM is not available')
    await db().from('blocked_slots').insert({ clinic_id: clinic.id, kind: 'holiday', starts_at: `${day}T00:00:00+05:30`, ends_at: `${day}T23:59:00+05:30`, reason: 'Holiday' })
    const q = makePatient(clinic)
    expect(await q.say(`book general on ${day}`)).toContain('no free times')
  })
})

describe('double booking', () => {
  it('two patients confirming the same slot: one wins, the other gets alternatives', async () => {
    const a = makePatient(clinic); const b = makePatient(clinic); const day = nextWorkday(4)
    for (const [p, n] of [[a, 'First Patient'], [b, 'Second Patient']] as const) { await p.say(`book general on ${day} at 09:30`); await p.say(n) }
    const ids = [a, b].map((p) => p.options().find((o) => o.id.startsWith('confirm:'))!.id)
    await Promise.all([a.push('Confirm', ids[0]), b.push('Confirm', ids[1])])
    const { drainEvents } = await import('@/server/engine/pipeline'); await Promise.all([drainEvents(), drainEvents()])
    const counts = [(await a.appointments()).length, (await b.appointments()).length].sort()
    expect(counts).toEqual([0, 1])
    const loser = (await a.appointments()).length ? b : a
    const conv = await loser.conversation()
    const m = must(await db().from('messages').select('body,payload').eq('conversation_id', conv.id).eq('direction', 'outbound').order('created_at', { ascending: false }).limit(1).single()) as any
    expect(m.body).toContain('has just been taken'); expect(m.payload.interactive.action.sections[0].rows.length).toBeGreaterThan(1)
  })
  it('20 simultaneous transactions for one slot produce exactly one booking', async () => {
    const day = nextWorkday(6)
    const ps = must(await db().from('patients').insert(Array.from({ length: 20 }, () => ({ clinic_id: clinic.id, wa_id: `sim-${randomUUID()}`, is_synthetic: true }))).select('id')) as { id: string }[]
    const rs = await Promise.all(ps.map((p) => db().rpc('create_appointment', { p_clinic: clinic.id, p_patient: p.id, p_doctor: clinic.doctorId, p_service: clinic.serviceId, p_starts_at: `${day}T18:00:00+05:30`, p_patient_name: 'Race', p_source: 'simulator' })))
    expect(rs.every((r) => !r.error)).toBe(true)
    expect(rs.filter((r) => r.data.ok)).toHaveLength(1); expect(rs.filter((r) => r.data.error === 'slot_unavailable')).toHaveLength(19)
  })
  it('the database itself refuses an overlap that bypasses the booking functions', async () => {
    const row = must(await db().from('appointments').select('*').eq('clinic_id', clinic.id).eq('status', 'confirmed').limit(1).single()) as any
    const { id, booking_ref, ...copy } = row
    expect((await db().from('appointments').insert({ ...copy, booking_ref: 'TST-ZZZZZZ' })).error?.code).toBe('23P01')
  })
})

describe('managing appointments', () => {
  it('reschedules atomically and rebuilds reminders', async () => {
    const p = makePatient(clinic); await book(p, 'Move Me', nextWorkday(7), '10:00')
    const [before] = await p.appointments()
    expect(await p.say('please reschedule my appointment')).toContain('which day')
    expect(await p.say(`${nextWorkday(8)} at 6pm`)).toMatch(/check the new time[\s\S]*6:00 PM/)
    expect((await p.appointments())[0].starts_at).toBe(before.starts_at)
    expect(await p.say('yes')).toContain('Appointment moved')
    const [after] = await p.appointments()
    expect(after.id).toBe(before.id); expect(after.booking_ref).toBe(before.booking_ref); expect(new Date(after.starts_at).toISOString()).toBe(new Date(`${nextWorkday(8)}T18:00:00+05:30`).toISOString())
    const jobs = must(await db().from('notification_jobs').select('status,expected_starts_at').eq('appointment_id', after.id)) as any[]
    expect(jobs.filter((j) => j.status === 'pending').every((j) => j.expected_starts_at === after.starts_at)).toBe(true)
    expect(jobs.filter((j) => j.status === 'cancelled')).toHaveLength(2)
  })
  it('cancels after showing the policy, frees the slot and drops reminders', async () => {
    const p = makePatient(clinic); const day = nextWorkday(9); await book(p, 'Divya Shah', day, '11:30')
    expect(await p.say('cancel my appointment')).toMatch(/Cancel this appointment\?[\s\S]*Policy: Free cancellation/)
    expect((await p.appointments())[0].status).toBe('confirmed')
    expect(await p.tap('confirm:')).toContain('has been cancelled')
    const [a] = await p.appointments(); expect(a.status).toBe('cancelled')
    expect(must(await db().from('notification_jobs').select('id').eq('appointment_id', a.id).eq('status', 'pending'))).toHaveLength(0)
    const q = makePatient(clinic); expect(await book(q, 'Next Person', day, '11:30')).toContain('Appointment confirmed')
  })
  it("never reveals or changes another patient's appointment", async () => {
    const owner = makePatient(clinic); await book(owner, 'Private Person', nextWorkday(10), '10:30')
    const [a] = await owner.appointments(); const thief = makePatient(clinic)
    for (const msg of [`cancel ${a.booking_ref}`, `reschedule ${a.booking_ref} to tomorrow`]) { const r = await thief.say(msg); expect(r).toContain('could not find that booking'); expect(r).not.toContain('Private Person') }
    expect(await thief.tapId(`cancel:${a.id}`)).toContain('could not find that booking')
    expect(await thief.tapId(`move:${a.id}`)).toContain('could not find that booking')
    const pid = (await thief.patient()).id
    for (const fn of [() => db().rpc('cancel_appointment', { p_clinic: clinic.id, p_appointment: a.id, p_patient: pid }), () => db().rpc('reschedule_appointment', { p_clinic: clinic.id, p_appointment: a.id, p_starts_at: a.starts_at, p_patient: pid })]) expect((await fn()).data.error).toBe('not_found')
    expect((await db().rpc('cancel_appointment', { p_clinic: clinic.id, p_appointment: a.id })).data.error).toBe('forbidden')
    expect((await owner.appointments())[0].status).toBe('confirmed')
  })
  it("cannot confirm another conversation's pending request", async () => {
    const a = makePatient(clinic); const b = makePatient(clinic)
    await a.say(`book general on ${nextWorkday(11)} at 10:00`); await a.say('Meera Iyer')
    const id = a.options().find((o) => o.id.startsWith('confirm:'))!.id
    await b.say('hi'); await b.tapId(id)
    expect(await b.appointments()).toHaveLength(0); expect(await a.appointments()).toHaveLength(0)
  })
})

describe('languages', () => {
  it('books in Kannada', async () => {
    const p = makePatient(clinic)
    expect(await p.say('ನಮಸ್ಕಾರ')).toContain('ವರ್ಚುವಲ್ ರಿಸೆಪ್ಷನಿಸ್ಟ್')
    expect(await p.say('ಸಾಮಾನ್ಯ ತಪಾಸಣೆಗೆ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬೇಕು')).toContain('ಯಾವ ದಿನ')
    await p.say(`${nextWorkday(12)}`); await p.tap('slot:')
    expect(await p.say('ರವಿ ಕುಮಾರ್')).toContain('ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಪರಿಶೀಲಿಸಿ')
    expect(await p.say('ಹೌದು')).toContain('ಖಚಿತವಾಗಿದೆ'); expect(await p.appointments()).toHaveLength(1)
    expect((await p.patient()).preferred_language).toBe('kn')
  })
  it('follows Hindi and Hinglish', async () => {
    const p = makePatient(clinic)
    expect(await p.say('सामान्य जांच की फीस कितनी है?')).toContain('₹500'); expect(await p.say('mujhe kal appointment chahiye general ke liye')).toMatch(/उपलब्ध|कोई समय/)
  })
})

describe('safety and people', () => {
  it('declines medical advice', async () => {
    const p = makePatient(clinic); expect(await p.say('which tablet should I take for fever?')).toContain('cannot give medical advice')
  })
  it('answers an emergency immediately, pauses, and still answers one while paused', async () => {
    const p = makePatient(clinic)
    expect(await p.say('my father has chest pain and cannot breathe')).toMatch(/112[\s\S]*108/)
    expect((await p.conversation()).ai_paused).toBe(true)
    const e = must(await db().from('escalation_requests').select('reason,priority').eq('conversation_id', (await p.conversation()).id)); expect(e).toEqual([{ reason: 'emergency', priority: 'urgent' }])
    expect(await p.say('hello?')).toContain('call 112'); expect(await p.say('he is unconscious now')).toContain('112')
  })
  it('hands over to a person, never leaves the patient in silence, and is quiet once staff step in', async () => {
    const p = makePatient(clinic); expect(await p.say('I want to talk to a human')).toContain('reception team')
    expect(await p.say('what are your fees')).toContain('Our team has your request'); expect(p.options().map((o) => o.id)).toEqual(['menu:resume'])
    const c = await p.conversation(); expect(c).toMatchObject({ ai_paused: true, status: 'needs_human' })
    expect(await p.tapId('menu:resume')).toContain('I am back'); expect(await p.say('what are your fees')).toContain('₹500')
    expect(await p.conversation()).toMatchObject({ ai_paused: false, status: 'needs_human' })
    await db().from('conversations').update({ ai_paused: true, ai_paused_reason: 'staff_reply' }).eq('id', c.id)
    const count = async () => must(await db().from('messages').select('id').eq('conversation_id', c.id).eq('direction', 'outbound')).length
    const before = await count(); await p.say('what are your fees'); await p.tapId('menu:resume'); expect(await count()).toBe(before)
  })
  it('refuses a late change without going quiet', async () => {
    const p = makePatient(clinic); await p.say('hi'); const c = await p.conversation()
    const book = await db().from('appointments').insert({ clinic_id: clinic.id, patient_id: c.patient_id, doctor_id: clinic.doctorId, service_id: clinic.serviceId, patient_name: 'Nisha Verma', booking_ref: 'TST-ABCDEF', starts_at: new Date(Date.now() + 3600_000).toISOString(), ends_at: new Date(Date.now() + 5400_000).toISOString(), busy_until: new Date(Date.now() + 5400_000).toISOString(), status: 'confirmed', source: 'dashboard' }).select('id').single()
    expect(await p.tapId(`cancel:${must(book).id}`)).toContain('too close'); expect(await p.conversation()).toMatchObject({ ai_paused: false, status: 'needs_human' })
    expect(await p.say('what are your fees')).toContain('₹500')
  })
  it('honours STOP and START', async () => {
    const p = makePatient(clinic); await p.say('hi'); expect(await p.say('STOP')).toContain('no longer receive')
    expect((await p.patient()).opted_out_at).toBeTruthy(); await p.say('START'); expect((await p.patient()).opted_out_at).toBeNull()
  })
  it('limits a flood of messages', async () => {
    const p = makePatient(clinic); for (let i = 0; i < 24; i++) await p.push('hi')
    await (await import('@/server/engine/pipeline')).drainEvents()
    const c = await p.conversation(); const n = must(await db().from('messages').select('id').eq('conversation_id', c.id).eq('direction', 'outbound')).length
    expect(n).toBeLessThanOrEqual(22)
  })
})

describe('reminders', () => {
  it('sends a due reminder once, and skips it after cancellation or opt-out', async () => {
    const p = makePatient(clinic); await book(p, 'Remind Me', nextWorkday(13), '10:00'); const [a] = await p.appointments()
    const due = () => db().from('notification_jobs').update({ scheduled_for: new Date(Date.now() - 1000).toISOString() }).eq('appointment_id', a.id).eq('offset_minutes', 1440)
    await due(); await Promise.all([sendDueNotifications(), sendDueNotifications()])
    const c = await p.conversation(); const sent = () => db().from('messages').select('body').eq('conversation_id', c.id).eq('author', 'system').then((r) => must(r) as any[])
    expect(await sent()).toHaveLength(1); expect((await sent())[0].body).toContain('reminder of your appointment')
    await db().from('notification_jobs').update({ status: 'pending' }).eq('appointment_id', a.id).eq('offset_minutes', 1440)
    await sendDueNotifications(); expect(await sent()).toHaveLength(1) // dedupe key holds even if the job is re-run
    await p.say('STOP')
    await db().from('notification_jobs').update({ scheduled_for: new Date(Date.now() - 1000).toISOString() }).eq('appointment_id', a.id).eq('offset_minutes', 120)
    await sendDueNotifications()
    expect(must(await db().from('notification_jobs').select('status').eq('appointment_id', a.id).eq('offset_minutes', 120).single())).toEqual({ status: 'skipped' })
  })
  it('does not message a patient whom staff booked without their agreement', async () => {
    const wa = `sim-${randomUUID()}`
    const patient = must(await db().from('patients').insert({ clinic_id: clinic.id, wa_id: wa, name: 'No Consent', reminders_enabled: false }).select('id').single()) as { id: string }
    const at = zonedToUtc(nextWorkday(14), '11:00', TZ).toISOString()
    const r = must(await db().rpc('create_appointment', { p_clinic: clinic.id, p_patient: patient.id, p_doctor: clinic.doctorId, p_service: clinic.serviceId, p_starts_at: at, p_patient_name: 'No Consent', p_source: 'dashboard', p_staff: randomUUID(), p_notify: false })) as any
    must(await db().rpc('cancel_appointment', { p_clinic: clinic.id, p_appointment: r.appointment?.id ?? r.id, p_staff: randomUUID(), p_notify: true }))
    await sendDueNotifications()
    const jobs = must(await db().from('notification_jobs').select('status,last_error').eq('appointment_id', r.appointment?.id ?? r.id).eq('kind', 'clinic_cancelled')) as any[]
    expect(jobs).toEqual([{ status: 'skipped', last_error: 'Patient has not agreed to WhatsApp messages' }])
  })
})
