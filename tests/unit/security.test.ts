import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { guardReply, tidy } from '@/server/ai/agent'
import { TOOL_SPECS } from '@/server/ai/tools'
import { decryptJson, encryptJson, verifyMetaSignature } from '@/server/crypto'
import { buildMessage } from '@/server/whatsapp/client'
import { TEMPLATE_BODIES } from '@/server/whatsapp/templates'
import { zonedToUtc } from '@/lib/time'

describe('webhook signature', () => {
  const body = '{"a":1}'; const sig = 'sha256=' + createHmac('sha256', 's3cret').update(body).digest('hex')
  it('accepts only the exact body and secret', () => {
    expect(verifyMetaSignature(body, sig, 's3cret')).toBe(true)
    expect(verifyMetaSignature(body + ' ', sig, 's3cret')).toBe(false)
    expect(verifyMetaSignature(body, sig, 'other')).toBe(false)
    expect(verifyMetaSignature(body, null, 's3cret')).toBe(false)
    expect(verifyMetaSignature(body, sig, '')).toBe(false)
  })
})
describe('stored credentials', () => {
  it('round-trips and detects tampering', () => {
    const s = encryptJson({ access_token: 'EAAB' })
    expect(s).not.toContain('EAAB'); expect(decryptJson(s)).toEqual({ access_token: 'EAAB' })
    const p = s.split('.'); p[3] = Buffer.from('xxxxxxxxxxxxxxxxxxxxxxxx').toString('base64')
    expect(() => decryptJson(p.join('.'))).toThrow()
  })
})
describe('AI output guard', () => {
  const facts = 'General Consultation ₹500, 15 min. Teeth ₹1,200. Map: https://maps.example/x. '
  it('hides internal codes and uses WhatsApp formatting', () => {
    expect(tidy('* **General Consultation (S4)** – ₹500\n* Skin Consultation (S5) with Dr. Kavya Shetty (D2)')).toBe('- *General Consultation* – ₹500\n- Skin Consultation with Dr. Kavya Shetty')
    expect(tidy('- S1 – Chemical Peel – ₹2,500\n- **S2** Teeth\n• S3: Follow-up\nS4 General')).toBe('- Chemical Peel – ₹2,500\n- Teeth\n• Follow-up\nGeneral')
    expect(tidy('Open (Sunday closed), fee ₹500 (incl. tax)')).toBe('Open (Sunday closed), fee ₹500 (incl. tax)')
  })
  it.each(['Your appointment is confirmed!', 'I have booked it for you', 'आपका अपॉइंटमेंट बुक हो गया', 'ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬುಕ್ ಆಗಿದೆ', 'appointment book ho gaya'])('blocks false confirmation: %s', (t) => expect(guardReply(t, facts)).toBe('claims_completed_action'))
  it('blocks invented prices, references, links and times', () => {
    expect(guardReply('It costs ₹99', facts)).toBe('unverified_price')
    expect(guardReply('It costs 99 rupees', facts)).toBe('unverified_price')
    expect(guardReply('Your reference is IDC-ABC234', facts)).toBe('unverified_reference')
    expect(guardReply('See https://evil.example/pay', facts)).toBe('unverified_link')
    expect(guardReply('5:00 PM is available', facts)).toBe('unverified_availability')
    expect(guardReply('5:00 PM is available', facts, true)).toBeNull()
  })
  it('allows verified answers', () => { expect(guardReply('A general consultation is ₹500 and cleaning is ₹1,200.', facts)).toBeNull(); expect(guardReply('Shall I look for a time tomorrow?', facts)).toBeNull() })
})
describe('WhatsApp messages', () => {
  it('stays inside platform limits', () => {
    const m: any = buildMessage({ text: 'x', list: { button: 'b'.repeat(40), rows: Array.from({ length: 14 }, (_, i) => ({ id: String(i), title: 't'.repeat(50), description: 'd'.repeat(200) })) } })
    expect(m.interactive.action.button.length).toBe(20); expect(m.interactive.action.sections[0].rows).toHaveLength(10)
    expect(m.interactive.action.sections[0].rows[0].title.length).toBe(24); expect(m.interactive.action.sections[0].rows[0].description.length).toBe(72)
  })
  it('templates use all six parameters and never start or end with one', () => {
    for (const k of Object.values(TEMPLATE_BODIES)) for (const b of Object.values(k)) { for (let i = 1; i <= 6; i++) expect(b).toContain(`{{${i}}}`); expect(b).not.toMatch(/^\{\{|\}\}$/) }
  })
})
describe('tool surface', () => {
  it('exposes the required tools and nothing resembling SQL', () => {
    const names = TOOL_SPECS.map((t) => t.name)
    for (const n of ['get_clinic_information', 'get_available_services', 'get_doctors', 'get_available_slots', 'create_appointment', 'get_patient_appointments', 'reschedule_appointment', 'cancel_appointment', 'escalate_to_human']) expect(names).toContain(n)
    expect(names.join()).not.toMatch(/sql|query|delete|update/)
  })
})
it('converts clinic time to UTC', () => { expect(zonedToUtc('2026-12-25', '17:30', 'Asia/Kolkata').toISOString()).toBe('2026-12-25T12:00:00.000Z'); expect(zonedToUtc('2026-07-01', '09:00', 'America/New_York').toISOString()).toBe('2026-07-01T13:00:00.000Z') })
