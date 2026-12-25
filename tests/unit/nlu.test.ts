import { describe, expect, it } from 'vitest'
import { asksHuman, asksMedicalAdvice, detectEmergency, detectIntents, detectLanguage, isComplaint, matchDoctor, matchService, parseName, parseWhen, redact, yesNo } from '@/server/engine/nlu'
import type { Doctor, Lang, Service } from '@/lib/types'

const ALL: Lang[] = ['en', 'hi', 'kn']
const services = [
  { id: '1', name: 'General Consultation', aliases: ['general', 'checkup'] }, { id: '2', name: 'Dental Consultation', aliases: ['dental', 'dentist', 'tooth', 'daant', 'ಹಲ್ಲು', 'दांत'] },
  { id: '3', name: 'Teeth Cleaning', aliases: ['cleaning', 'scaling'] }, { id: '4', name: 'Skin Consultation', aliases: ['skin', 'ಚರ್ಮ', 'त्वचा'] },
] as unknown as Service[]
const doctors = [{ id: 'a', name: 'Dr. Ananya Rao', aliases: ['ananya', 'rao'] }, { id: 'b', name: 'Dr. Rohan Mehta', aliases: ['rohan', 'mehta'] }] as unknown as Doctor[]
const THU = '2026-12-24'

describe('language', () => {
  it.each([
    ['I want to book an appointment', 'en'], ['ನನಗೆ ನಾಳೆ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬೇಕು', 'kn'], ['मुझे कल अपॉइंटमेंट चाहिए', 'hi'],
    ['mujhe kal appointment chahiye', 'hi'], ['nange naale appointment beku', 'kn'], ['doctor ನಾಳೆ available ideya', 'kn'],
  ])('%s → %s', (t, l) => expect(detectLanguage(t, null, ALL)).toBe(l))
  it('keeps the current language for neutral replies', () => { for (const x of ['ok', '5pm', 'Ravi Kumar']) expect(detectLanguage(x, 'kn', ALL)).toBe('kn') })
  it('switches on request and respects the supported list', () => {
    expect(detectLanguage('English please', 'kn', ALL)).toBe('en')
    expect(detectLanguage('मुझे कल', null, ['en', 'kn'])).toBe('en')
  })
})

describe('dates and times (today is Thursday 24 Dec 2026)', () => {
  it.each<[string, object]>([
    ['tomorrow', { from: '2026-12-25', to: '2026-12-25' }], ['tommorow at 5pm', { from: '2026-12-25', to: '2026-12-25', time: '17:00' }],
    ['next monday', { from: '2026-12-28', to: '2026-12-28' }], ['next thursday', { from: '2026-12-31', to: '2026-12-31' }],
    ['this evening', { from: THU, to: THU, part: 'evening' }], ['day after tomorrow morning', { from: '2026-12-26', to: '2026-12-26', part: 'morning' }],
    ['5/1 at 10:30 am', { from: '2027-01-05', to: '2027-01-05', time: '10:30' }], ['28th december', { from: '2026-12-28', to: '2026-12-28' }],
    ['kal shaam 6 baje', { from: '2026-12-25', to: '2026-12-25', part: 'evening', time: '18:00' }], ['naale sanje 5 gante', { from: '2026-12-25', to: '2026-12-25', part: 'evening', time: '17:00' }],
    ['ನಾಳೆ ಬೆಳಿಗ್ಗೆ ೧೦ ಗಂಟೆ', { from: '2026-12-25', to: '2026-12-25', part: 'morning', time: '10:00' }], ['कल सुबह ११ बजे', { from: '2026-12-25', to: '2026-12-25', part: 'morning', time: '11:00' }],
    ['next week', { from: '2026-12-28', to: '2027-01-03' }], ['30/2', {}], ['hello', {}],
  ])('%s', (t, w) => expect(parseWhen(t, THU)).toEqual(w))
})

describe('safety detection', () => {
  it.each(['I have severe chest pain', "my father can't breathe", 'he is unconscious', 'seene mein dard ho raha hai', 'सीने में दर्द है', 'ಎದೆ ನೋವು ಇದೆ', 'ede novu', 'ज़हर खा लिया'])('emergency: %s', (t) => expect(detectEmergency(t)).toBe('medical'))
  it.each(['I want to die', 'आत्महत्या', 'thinking about suicide'])('self-harm: %s', (t) => expect(detectEmergency(t)).toBe('self_harm'))
  it.each(['book tomorrow', 'how much is teeth cleaning', 'हर दिन खुला है?', 'is parking available', 'I need a chest checkup'])('not an emergency: %s', (t) => expect(detectEmergency(t)).toBeNull())
  it.each(['which tablet should I take for fever', 'can you prescribe something', 'is this serious?', 'kaun si dawa lu', 'ಯಾವ ಮಾತ್ರೆ ತೆಗೆದುಕೊಳ್ಳಲಿ'])('medical advice: %s', (t) => expect(asksMedicalAdvice(t)).toBe(true))
  it.each(['should I take an appointment', 'do I need to bring reports', 'book a skin consultation'])('not medical advice: %s', (t) => expect(asksMedicalAdvice(t)).toBe(false))
  it.each(['are you a real person?', 'Am I talking to a human or a bot', 'is this a real person'])('asks about the assistant: %s', (t) => expect(asksHuman(t)).toBe(false))
  it.each(['are you there? connect me to a human', 'are you a bot? i want a real person'])('still wants a person: %s', (t) => expect(asksHuman(t)).toBe(true))
  it.each(['I want to talk to a human', 'connect me to the receptionist', 'kisi se baat karni hai', 'ಸಿಬ್ಬಂದಿ ಜೊತೆ ಮಾತನಾಡಬೇಕು'])('wants a person: %s', (t) => expect(asksHuman(t)).toBe(true))
  it('recognises complaints', () => { expect(isComplaint('Very rude staff, I want a refund')).toBe(true); expect(isComplaint('Do you treat acne?')).toBe(false) })
})

describe('consent words', () => {
  it.each(['yes', 'Yes please', 'OK', 'haan ji', 'ಹೌದು', 'जी हाँ', 'confirm', 'sari'])('yes: %s', (t) => expect(yesNo(t)).toBe('yes'))
  it.each(['no', 'nahi', 'ಬೇಡ', 'not now'])('no: %s', (t) => expect(yesNo(t)).toBe('no'))
  it.each(['yes but make it 6pm', 'yesterday', 'is it confirmed?', 'no wait, yes'])('ambiguous: %s', (t) => expect(yesNo(t)).toBeNull())
})

describe('entities', () => {
  it('matches services with typos and in other scripts', () => {
    expect(matchService('dentel appointmnt', services)?.id).toBe('2')
    expect(matchService('teeth cleaning price', services)?.id).toBe('3')
    expect(matchService('ಹಲ್ಲು ನೋವು', services)?.id).toBe('2')
    expect(matchService('hello there', services)).toBeNull()
  })
  it('matches doctors', () => { expect(matchDoctor('with dr ananya', doctors)?.id).toBe('a'); expect(matchDoctor('dr. rohan', doctors)?.id).toBe('b') })
  it('accepts names and rejects sentences', () => {
    expect(parseName('my name is ravi kumar')).toBe('Ravi Kumar'); expect(parseName('ರವಿ ಕುಮಾರ್')).toBe('ರವಿ ಕುಮಾರ್')
    for (const x of ['tomorrow', 'yes', 'what is the fee', 'cancel', '5pm', 'I want another time', "Robert'); DROP TABLE"]) expect(parseName(x)).toBeNull()
  })
  it('redacts contact details', () => expect(redact('call 98765 43210 or a@b.com on 25-12')).toBe('call [number] or [email] on 25-12'))
  it('prefers rescheduling over cancelling', () => expect(detectIntents('please change my appointment')[0]).toBe('reschedule'))
})
