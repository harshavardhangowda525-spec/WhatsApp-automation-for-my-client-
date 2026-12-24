import { fmtDate, fmtTime } from '@/lib/time'
import type { AppointmentInfo, Clinic, Lang, NoticeKind } from '@/lib/types'

/** Template bodies submitted to Meta. The same text is used free-form inside the 24-hour window.
 *  Parameters: 1 patient, 2 clinic, 3 service, 4 doctor, 5 date and time, 6 booking reference. */
export const TEMPLATE_BODIES: Record<NoticeKind, Record<Lang, string>> = {
  confirmation: {
    en: 'Hello {{1}}, your appointment at {{2}} is confirmed. Service: {{3}}. Doctor: {{4}}. When: {{5}}. Reference: {{6}}. Reply here to change or cancel it.',
    hi: 'नमस्ते {{1}}, {{2}} में आपका अपॉइंटमेंट पक्का हो गया है। सेवा: {{3}}। डॉक्टर: {{4}}। समय: {{5}}। रेफरेंस: {{6}}। बदलने या रद्द करने के लिए यहाँ उत्तर दें।',
    kn: 'ನಮಸ್ಕಾರ {{1}}, {{2}} ನಲ್ಲಿ ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಖಚಿತವಾಗಿದೆ. ಸೇವೆ: {{3}}. ವೈದ್ಯರು: {{4}}. ಸಮಯ: {{5}}. ಉಲ್ಲೇಖ: {{6}}. ಬದಲಾಯಿಸಲು ಅಥವಾ ರದ್ದು ಮಾಡಲು ಇಲ್ಲೇ ಉತ್ತರಿಸಿ.',
  },
  rescheduled: {
    en: 'Hello {{1}}, your appointment at {{2}} has been moved as you asked. Service: {{3}}. Doctor: {{4}}. New time: {{5}}. Reference: {{6}}. Reply here if you need anything else.',
    hi: 'नमस्ते {{1}}, आपके अनुरोध पर {{2}} में आपका अपॉइंटमेंट बदल दिया गया है। सेवा: {{3}}। डॉक्टर: {{4}}। नया समय: {{5}}। रेफरेंस: {{6}}। और मदद के लिए यहाँ उत्तर दें।',
    kn: 'ನಮಸ್ಕಾರ {{1}}, ನಿಮ್ಮ ಕೋರಿಕೆಯಂತೆ {{2}} ನಲ್ಲಿನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬದಲಾಯಿಸಲಾಗಿದೆ. ಸೇವೆ: {{3}}. ವೈದ್ಯರು: {{4}}. ಹೊಸ ಸಮಯ: {{5}}. ಉಲ್ಲೇಖ: {{6}}. ಬೇರೆ ಸಹಾಯ ಬೇಕಿದ್ದರೆ ಇಲ್ಲೇ ಉತ್ತರಿಸಿ.',
  },
  cancelled: {
    en: 'Hello {{1}}, your appointment at {{2}} has been cancelled as you asked. Service: {{3}}. Doctor: {{4}}. It was on {{5}}. Reference: {{6}}. Reply here to book again.',
    hi: 'नमस्ते {{1}}, आपके अनुरोध पर {{2}} में आपका अपॉइंटमेंट रद्द कर दिया गया है। सेवा: {{3}}। डॉक्टर: {{4}}। समय था: {{5}}। रेफरेंस: {{6}}। फिर से बुक करने के लिए यहाँ उत्तर दें।',
    kn: 'ನಮಸ್ಕಾರ {{1}}, ನಿಮ್ಮ ಕೋರಿಕೆಯಂತೆ {{2}} ನಲ್ಲಿನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ರದ್ದಾಗಿದೆ. ಸೇವೆ: {{3}}. ವೈದ್ಯರು: {{4}}. ಸಮಯ: {{5}}. ಉಲ್ಲೇಖ: {{6}}. ಮತ್ತೆ ಬುಕ್ ಮಾಡಲು ಇಲ್ಲೇ ಉತ್ತರಿಸಿ.',
  },
  clinic_rescheduled: {
    en: 'Hello {{1}}, {{2}} has changed the time of your appointment. Service: {{3}}. Doctor: {{4}}. New time: {{5}}. Reference: {{6}}. If this does not suit you, reply here to choose another time.',
    hi: 'नमस्ते {{1}}, {{2}} ने आपके अपॉइंटमेंट का समय बदला है। सेवा: {{3}}। डॉक्टर: {{4}}। नया समय: {{5}}। रेफरेंस: {{6}}। यदि यह ठीक नहीं है, तो दूसरा समय चुनने के लिए यहाँ उत्तर दें।',
    kn: 'ನಮಸ್ಕಾರ {{1}}, {{2}} ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಸಮಯವನ್ನು ಬದಲಾಯಿಸಿದೆ. ಸೇವೆ: {{3}}. ವೈದ್ಯರು: {{4}}. ಹೊಸ ಸಮಯ: {{5}}. ಉಲ್ಲೇಖ: {{6}}. ಇದು ಅನುಕೂಲವಾಗದಿದ್ದರೆ ಬೇರೆ ಸಮಯಕ್ಕಾಗಿ ಇಲ್ಲೇ ಉತ್ತರಿಸಿ.',
  },
  clinic_cancelled: {
    en: 'Hello {{1}}, we are sorry, {{2}} has had to cancel your appointment. Service: {{3}}. Doctor: {{4}}. It was on {{5}}. Reference: {{6}}. Reply here and we will find you another time.',
    hi: 'नमस्ते {{1}}, क्षमा करें, {{2}} को आपका अपॉइंटमेंट रद्द करना पड़ा है। सेवा: {{3}}। डॉक्टर: {{4}}। समय था: {{5}}। रेफरेंस: {{6}}। दूसरा समय पाने के लिए यहाँ उत्तर दें।',
    kn: 'ನಮಸ್ಕಾರ {{1}}, ಕ್ಷಮಿಸಿ, {{2}} ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ರದ್ದು ಮಾಡಬೇಕಾಯಿತು. ಸೇವೆ: {{3}}. ವೈದ್ಯರು: {{4}}. ಸಮಯ: {{5}}. ಉಲ್ಲೇಖ: {{6}}. ಬೇರೆ ಸಮಯಕ್ಕಾಗಿ ಇಲ್ಲೇ ಉತ್ತರಿಸಿ.',
  },
  reminder: {
    en: 'Hello {{1}}, a reminder of your appointment at {{2}}. Service: {{3}}. Doctor: {{4}}. When: {{5}}. Reference: {{6}}. Reply here to change or cancel, or STOP to stop reminders.',
    hi: 'नमस्ते {{1}}, {{2}} में आपके अपॉइंटमेंट की याद दिलाना चाहते हैं। सेवा: {{3}}। डॉक्टर: {{4}}। समय: {{5}}। रेफरेंस: {{6}}। बदलने या रद्द करने के लिए उत्तर दें, या रिमाइंडर बंद करने के लिए STOP लिखें।',
    kn: 'ನಮಸ್ಕಾರ {{1}}, {{2}} ನಲ್ಲಿನ ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಜ್ಞಾಪನೆ. ಸೇವೆ: {{3}}. ವೈದ್ಯರು: {{4}}. ಸಮಯ: {{5}}. ಉಲ್ಲೇಖ: {{6}}. ಬದಲಾಯಿಸಲು ಅಥವಾ ರದ್ದು ಮಾಡಲು ಉತ್ತರಿಸಿ, ಜ್ಞಾಪನೆ ನಿಲ್ಲಿಸಲು STOP ಕಳುಹಿಸಿ.',
  },
}
export const TEMPLATE_EXAMPLE = ['Test Patient', 'Infinity Demo Clinic', 'General Consultation', 'Dr. Ananya Rao', 'Monday, 5 January, 5:30 PM', 'IDC-ABC234']

export function noticeParams(a: AppointmentInfo, clinic: Clinic, lang: Lang): string[] {
  // Meta rejects parameters containing newlines, tabs or long runs of spaces.
  return [a.patient_name, clinic.name, a.service_name, a.doctor_name, `${fmtDate(a.starts_at, clinic.timezone, lang)}, ${fmtTime(a.starts_at, clinic.timezone)}`, a.booking_ref].map((s) => s.replace(/\s+/g, ' ').trim() || '-')
}
export const renderNotice = (kind: NoticeKind, lang: Lang, params: string[]) =>
  TEMPLATE_BODIES[kind][lang].replace(/\{\{(\d)\}\}/g, (_, i) => params[Number(i) - 1])
export const templateMessage = (waName: string, lang: Lang, params: string[]) => ({
  type: 'template', template: { name: waName, language: { code: lang }, components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }] },
})
