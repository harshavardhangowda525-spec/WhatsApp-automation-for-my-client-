import { addDays, weekday } from '@/lib/time'
import type { DayPart, Doctor, KbEntry, Lang, Service } from '@/lib/types'

/** Deterministic multilingual understanding. Used for safety checks on every message, and as the
 *  whole language layer of the built-in engine when no AI provider is configured or reachable. */

const DIGITS: Record<string, string> = {}
'०१२३४५६७८९'.split('').forEach((c, i) => (DIGITS[c] = String(i)))
'೦೧೨೩೪೫೬೭೮೯'.split('').forEach((c, i) => (DIGITS[c] = String(i)))

export function normalize(text: string): string {
  return text.normalize('NFC').toLowerCase().replace(/[०-९೦-೯]/g, (c) => DIGITS[c]).replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim()
}
const words = (t: string) => t.split(/[^\p{L}\p{M}\p{N}']+/u).filter(Boolean)

// ───────── Language ─────────
const HI = new Set('chahiye chaiye chahie kal aaj kitna kitni kitne kya hai hain kab kahan kahaan mujhe mujhko karna krna karni haan haa nahi nahin parso shaam subah dopahar baje namaste milega milegi mera meri mere karo kardo kaun kaunsa kaise samay dawai dard hoga batao bataiye bataye chahta chahti sakta sakti lena abhi theek thik'.split(' '))
const KN = new Set('beku bekittu bekagide nale naale naaley ivattu ivathu elli eshtu yeshtu maadi madi maadbeku ide idhe illa nanage nange sari haudu howdu houdu beda yavaga yaavaga yava yaava gante gantege hogbeku barbeku namaskara namaskaara sanje belagge beligge madhyahna naadiddu nadiddu hege hegide novu ideya idya iddara barthini kodi heli'.split(' '))
const EN = new Set('i want need the is are what when where how much book appointment please tomorrow today can you my for to a cancel change time doctor clinic open do does'.split(' '))

export function requestedLanguage(text: string): Lang | null {
  const t = normalize(text)
  if (words(t).length > 6) return null
  if (/\benglish\b|ಇಂಗ್ಲಿಷ್|अंग्रेज़ी|अंग्रेजी/.test(t)) return 'en'
  if (/\bhindi\b|हिंदी|हिन्दी/.test(t)) return 'hi'
  if (/\bkannada\b|ಕನ್ನಡ/.test(t)) return 'kn'
  return null
}

export function detectLanguage(text: string, previous: Lang | null, supported: Lang[]): Lang {
  const fallback = previous && supported.includes(previous) ? previous : supported.includes('en') ? 'en' : supported[0]
  const pick = (l: Lang) => (supported.includes(l) ? l : fallback)
  const asked = requestedLanguage(text)
  if (asked) return pick(asked)
  const kn = (text.match(/\p{Script=Kannada}/gu) ?? []).length
  const hi = (text.match(/\p{Script=Devanagari}/gu) ?? []).length
  if (kn || hi) return pick(kn >= hi ? 'kn' : 'hi')
  const w = words(normalize(text))
  const h = w.filter((x) => HI.has(x)).length
  const k = w.filter((x) => KN.has(x)).length
  if (h || k) return pick(k >= h ? 'kn' : 'hi')
  // Short neutral replies ("ok", "5pm", a name) keep the conversation's language.
  return w.filter((x) => EN.has(x)).length >= 2 ? pick('en') : fallback
}

// ───────── Safety ─────────
const EMERGENCY = [
  /chest pain|heart attack|cardiac arrest|\bstroke\b|(can'?t|cannot|can not|not able to|unable to|difficulty|trouble|struggling|hard) (to )?breath|not breathing|breathless|unconscious|passed out|collapsed|fainted|seizure|convulsion|chok(ing|ed)|(heavy|severe|lot of|won'?t stop|not stopping|non ?stop).{0,15}bleeding|bleeding.{0,20}(heavily|a lot|won'?t stop|not stop|badly)|overdose|poison|snake ?bite|severe burn|serious accident|paralys/,
  /(seene|sine|chhati|chati) (me|mein|mei) dard|saans (nahi|nahin|lene)|sans nahi|behosh|khoon (beh|bah)|dil ka daura|zeher|zahar/,
  /(सीने|छाती) में (तेज़? ?)?दर्द|सा[ंँ]स (नहीं|लेने|फूल)|बेहोश|खून बह|दिल का दौरा|दौरा पड़|ज\u093c?हर|लकवा/,
  /(ede|yede) novu|usira(a)?t(a|ada)|usiradalu|prajne|raktasrava|visha (kudi|seva)/,
  /ಎದೆ ?ನೋವು|ಉಸಿರಾ|ಪ್ರಜ್ಞೆ|ರಕ್ತಸ್ರಾವ|ಹೃದಯಾಘಾತ|ವಿಷ (ಕುಡಿ|ಸೇವಿ)|ಮೂರ್ಛೆ|ಪಾರ್ಶ್ವವಾಯು/,
]
const SELF_HARM = /suicid|kill (myself|my self)|end my life|want to die|self.?harm|hurt myself|aatmahatya|atmahatya|marna chahta|marna chahti|jeena nahi|आत्महत्या|मरना चाह|जीना नहीं|ಆತ್ಮಹತ್ಯೆ|ಸಾಯಬೇಕು|sayabeku|saayabeku/
export function detectEmergency(text: string): 'medical' | 'self_harm' | null {
  const t = normalize(text)
  if (SELF_HARM.test(t)) return 'self_harm'
  return EMERGENCY.some((r) => r.test(t)) ? 'medical' : null
}

const MEDICAL = [
  /(what|which|any|some|suggest|recommend|give|tell).{0,20}(medicine|tablet|medication|drug|antibiotic|ointment|syrup|pill)/,
  /(medicine|tablet|medication|antibiotic|remedy|treatment) for (my |a |the )?(fever|cold|cough|pain|headache|rash|acne|infection|stomach|tooth|throat|allergy|itching|vomit)/,
  /\bdos(e|age)\b|should i (stop|continue|take)(?!.{0,20}(appointment|slot|consult))|is (it|this) (serious|dangerous|cancer|infect|normal|contagious)|diagnos|what (disease|illness|condition)|do i have (a |an )?(cancer|diabetes|infection|covid|dengue|fever|disease)|prescri(be|ption for)|can i take|side effect|what is wrong with me/,
  /kaun ?si (dawa|dawai|goli)|(dawa|dawai|goli) (batao|bataiye|chahiye|do|de do)|kya (dawa|dawai)|yava (matre|maatre|aushadha)|(matre|maatre|aushadha) (heli|kodi|beku)/,
  /(कौन ?सी|क्या) (दवा|दवाई|गोली)|(दवा|दवाई|गोली) (बता|चाहिए|दी?जि)|क्या यह (गंभीर|खतरनाक)|ಯಾವ (ಔಷಧ|ಮಾತ್ರೆ)|(ಔಷಧ|ಔಷಧಿ|ಮಾತ್ರೆ) (ಹೇಳಿ|ಕೊಡಿ|ಬೇಕು|ತೆಗೆದು)/,
]
export const asksMedicalAdvice = (text: string) => MEDICAL.some((r) => r.test(normalize(text)))

const HUMAN = /(talk|speak|connect|chat|transfer|call).{0,25}(human|person|someone|agent|receptionist|staff|representative|manager|real)|human (please|agent|receptionist|support)|real person|^(human|agent|receptionist|operator)$|call me( back)?|(insaan|aadmi|staff|receptionist|kisi) se baat|baat kar(ni|na|wa)|(yaaradru|receptionist|staff|manushya).{0,12}(jothe|hatra|jote)|mathadbeku|maatadbeku|(इंसान|व्यक्ति|स्टाफ|रिसेप्शनिस्ट|किसी) से (बात|संपर्क)|बात कर(नी|ना|वा)|(ಸಿಬ್ಬಂದಿ|ವ್ಯಕ್ತಿ|ಮನುಷ್ಯ|ರಿಸೆಪ್ಷನಿಸ್ಟ್|ಯಾರಾದರ).{0,20}(ಮಾತ|ಸಂಪರ್ಕ|ಜೊತೆ)|ಮಾತನಾಡಬೇಕು/
// "Are you a real person?" is a question about the assistant, not a request for staff.
const ABOUT_BOT = /^(hey |hi |hello |so |wait |but )*(are you|r u|am i (talking|speaking|chatting)|is this|is it)\b(?!.*\b(connect|transfer|call|want|need|please|let me|can i|get me)\b).{0,30}(human|person|someone|real|agent|receptionist|staff)( or .{0,20})?$/
export const asksHuman = (text: string) => { const n = normalize(text).replace(/[?!.\s]+$/, ''); return HUMAN.test(n) && !ABOUT_BOT.test(n) }
const COMPLAINT = /complain|complaint|worst|terrible|horrible|pathetic|unprofessional|very bad (service|experience)|rude|(want|need|give).{0,10}refund|cheat|fraud|unacceptable|disappointed|not happy|shikayat|bakwas|bekar service|शिकायत|बकवास|घटिया|ದೂರು|ಕೆಟ್ಟ (ಸೇವೆ|ಅನುಭವ)|dooru kodbeku/
export const isComplaint = (text: string) => COMPLAINT.test(normalize(text))
const DATA_REQ = /(delete|remove|erase|access|export|copy of).{0,20}(my|mera|nanna).{0,12}(data|information|details|records?)|(data|जानकारी|ಮಾಹಿತಿ).{0,12}(delete|हटा|डिलीट|ಅಳಿಸ)/
export const isDataRequest = (text: string) => DATA_REQ.test(normalize(text))

// ───────── Yes / no / opt-out: only short, unambiguous messages count ─────────
const YES = /^(yes+|yeah|yep|yup|ya|ok|okay|okey|confirm|confirmed|sure|correct|right|fine|done|go ahead|proceed|book it|please confirm|yes (please|confirm|book it|ok|correct|cancel it|go ahead)|ok (confirm|book it|book|done|yes)|haan|han|haa|ha|ji|haan ji|ji haan|theek hai|thik hai|sahi hai|kar do|kardo|book kar do|confirm kar(o|do| do)|sari|haudu|howdu|houdu|aytu|aaytu|sari maadi|madi|maadi|confirm (madi|maadi)|हाँ|हां|जी|जी हाँ|जी हां|हाँ जी|हां जी|ठीक है|सही है|कर दो|कर दीजिए|पक्का|ಹೌದು|ಸರಿ|ಆಯ್ತು|ಆಯಿತು|ಮಾಡಿ|ಖಚಿತಪಡಿಸಿ|ಹೌದು ಸರಿ|👍|👍🏻|👍🏽|✅)$/u
const NO = /^(no+|nope|nah|not now|don'?t|do not|stop it|leave it|never ?mind|wrong|cancel|no (thanks|thank you|dont|don't)|nahi|nahin|na|mat karo|rehne do|beda|bedi|illa|नहीं|नही|मत करो|रहने दो|ना|ಬೇಡ|ಇಲ್ಲ|👎)$/u
export function yesNo(text: string): 'yes' | 'no' | null {
  const t = normalize(text).replace(/[.!,।?]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (YES.test(t)) return 'yes'
  return NO.test(t) ? 'no' : null
}
export function optCommand(text: string): 'stop' | 'start' | null {
  const t = normalize(text).replace(/[.!]/g, '').trim()
  if (/^(stop|unsubscribe|opt out|stop (reminders|messages)|रोकें|बंद करो|ನಿಲ್ಲಿಸಿ)$/.test(t)) return 'stop'
  return /^(start|subscribe|opt in|unstop|शुरू करें|ಪ್ರಾರಂಭಿಸಿ)$/.test(t) ? 'start' : null
}

// ───────── Intents ─────────
export type Intent = 'greeting' | 'thanks' | 'book' | 'availability' | 'cancel' | 'reschedule' | 'my_appointments' | 'fees' | 'hours' | 'location' | 'contact' | 'doctors' | 'services' | 'payment' | 'cancel_policy' | 'bot'
const INTENTS: [Intent, RegExp][] = [
  ['bot', /are you (a )?(bot|human|robot|ai|real)|who are you|what can you do|tum kaun|aap kaun|ನೀವು ಯಾರು|आप कौन/],
  ['cancel_policy', /(cancel\w*|refund|resched\w*).{0,15}(policy|charge|fee|rule)|(policy|charge).{0,15}cancel/],
  ['reschedule', /re-?sch?edu?l|postpone|prepone|(change|move|shift|badal|badlo).{0,25}(appointment|appoint?ment|booking|slot|date|time|timing)|(appointment|booking|time).{0,15}(change|badal|badlo|shift|badalisi)|समय बदल|अपॉइंटमेंट.{0,12}बदल|ಬದಲಾ|ಬದಲಿಸ|ಮುಂದೂಡ/],
  ['cancel', /\bcancel|cancl|\bcansel|radd|रद्द|कैंसल|कैंसिल|ರದ್ದು|ಕ್ಯಾನ್ಸಲ್/],
  ['my_appointments', /(my|mera|meri|nanna|existing|upcoming).{0,12}(appoint|booking)|when is my|(appointment|booking).{0,10}(status|details)|मेर[ाी] (अपॉइंटमेंट|बुकिंग)|ನನ್ನ (ಅಪಾಯಿಂಟ್|ಬುಕಿಂಗ್)/],
  ['fees', /\bfees?\b|\bcost|\bprice|\bcharges?\b|\brates?\b|how much|kitna|kitni|kitne|paisa|paise|eshtu|yeshtu|फीस|फ़ीस|शुल्क|कितन|कीमत|ಶುಲ್ಕ|ಫೀಸ್|ಎಷ್ಟು|ಬೆಲೆ|ದರ/],
  ['location', /\bwhere\b(?!.{0,15}appointment)|address|location|direction|\bmaps?\b|how (to|do i) (reach|get)|landmark|kahan|kahaan|kidhar|\belli\b|ellide|vilasa|कहाँ|कहां|पता|रास्ता|ಎಲ್ಲಿ|ವಿಳಾಸ|ದಾರಿ/],
  ['payment', /payment|\bupi\b|gpay|google pay|phonepe|credit card|debit card|\bcards?\b|\bcash\b|भुगतान|ಪಾವತಿ/],
  ['availability', /availab|avail\b|free slot|any slot|slots?\b|khali|milega|milegi|iddara|siguttara|doctor.{0,12}(there|today|tomorrow)|उपलब्ध|मिलेग|स्लॉट|ಲಭ್ಯ|ಸಿಗುತ್ತ|ಸ್ಲಾಟ್|ಇದ್ದಾರ/],
  ['book', /\bbook|\bappoint|\bapoint|\bappoinment|\bappt\b|schedule|consult(?!ation (fee|charge))|see (a |the )?(doctor|dentist)|visit|dikhana|milna hai|अपॉइंटमेंट|अपॉइन्टमेंट|बुक|दिखाना|मिलना है|ಅಪಾಯಿಂಟ್|ಬುಕ್|ನೋಡಬೇಕು|ಭೇಟಿ|ಸಮಯ ಬೇಕು/],
  ['hours', /\bopen|\bclos(e|ed|ing)|timing|working hours|hours|what time|kab (khul|tak|band)|yavaga|yaavaga|holiday|chhutti|समय|खुल|बंद|कब|ಸಮಯ|ತೆರೆ|ತೆಗೆ|ಮುಚ್ಚ|ಯಾವಾಗ|ರಜೆ/],
  ['contact', /phone number|contact number|contact|helpline|email|फोन|फ़ोन|नंबर|ಫೋನ್|ಸಂಖ್ಯೆ/],
  ['doctors', /doctors?\b|dentist|physician|specialist|qualification|experience|डॉक्टर|वैद्य|ವೈದ್ಯ|ಡಾಕ್ಟರ್/],
  ['services', /services?\b|treatments?\b|procedures?|do you (do|offer|have|provide)|facilit|इलाज|सेवा|ಚಿಕಿತ್ಸೆ|ಸೇವೆ/],
  ['thanks', /^(thanks?|thank you|thank u|thx|ty|dhanyavaad|dhanyawad|shukriya|dhanyavadagalu|bye|good ?bye|ok thanks?)\b|धन्यवाद|शुक्रिया|ಧನ್ಯವಾದ/],
  ['greeting', /^(hi+|hello+|hey+|hai|namaste|namaskara?|namaskaara|good (morning|afternoon|evening)|start|menu|help)\b|नमस्ते|नमस्कार|ನಮಸ್ಕಾರ|ನಮಸ್ತೆ/],
]
export function detectIntents(text: string): Intent[] {
  const t = normalize(text)
  return INTENTS.filter(([, r]) => r.test(t)).map(([i]) => i)
}

// ───────── Dates and times ─────────
const DAYS: [RegExp, number][] = [
  [/\bsun(day)?\b|ravivar|itvar|bhanuvara|रविवार|इतवार|ಭಾನುವಾರ/, 0], [/\bmon(day)?\b|somvar|somwar|somavara|सोमवार|ಸೋಮವಾರ/, 1],
  [/\btue(s|sday)?\b|mangalvar|mangalwar|mangalavara|मंगलवार|ಮಂಗಳವಾರ/, 2], [/\bwed(nesday)?\b|budhvar|budhwar|budhavara|बुधवार|ಬುಧವಾರ/, 3],
  [/\bthu(r|rs|rsday)?\b|guruvar|guruwar|guruvara|गुरुवार|गुरूवार|ಗುರುವಾರ/, 4], [/\bfri(day)?\b|shukravar|shukrawar|shukravara|शुक्रवार|ಶುಕ್ರವಾರ/, 5],
  [/\bsat(urday)?\b|shanivar|shaniwar|shanivara|शनिवार|ಶನಿವಾರ/, 6],
]
const MONTHS = ['jan|जनवरी|ಜನವರಿ', 'feb|फरवरी|ಫೆಬ್ರವರಿ', 'mar(?!d)|मार्च|ಮಾರ್ಚ್', 'apr|अप्रैल|ಏಪ್ರಿಲ್', 'may|मई|ಮೇ', 'jun|जून|ಜೂನ್', 'jul|जुलाई|ಜುಲೈ', 'aug|अगस्त|ಆಗಸ್ಟ್', 'sep|सितंबर|ಸೆಪ್ಟೆಂಬರ್', 'oct|अक्टूबर|ಅಕ್ಟೋಬರ್', 'nov|नवंबर|ನವೆಂಬರ್', 'dec|दिसंबर|ಡಿಸೆಂಬರ್']

export interface When { from?: string; to?: string; part?: DayPart; time?: string }

const valid = (y: number, m: number, d: number) => {
  const x = new Date(Date.UTC(y, m - 1, d))
  return x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : null
}
function futureDate(today: string, m: number, d: number, y?: number): string | null {
  if (y) return valid(y < 100 ? 2000 + y : y, m, d)
  const ty = Number(today.slice(0, 4))
  const a = valid(ty, m, d)
  return a && a >= today ? a : valid(ty + 1, m, d)
}

export function parseWhen(text: string, today: string): When {
  let t = normalize(text)
  const w: When = {}
  const one = (d: string | null) => { if (d) { w.from = d; w.to = d } }

  const iso = t.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/)
  const dmy = t.match(/\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b(?!\s*(am|pm|baje|gante))/)
  if (iso) { one(valid(+iso[1], +iso[2], +iso[3])); t = t.replace(iso[0], ' ') }
  else if (dmy && +dmy[2] <= 12 && +dmy[1] <= 31) { one(futureDate(today, +dmy[2], +dmy[1], dmy[3] ? +dmy[3] : undefined)); t = t.replace(dmy[0], ' ') }
  if (!w.from) {
    for (let i = 0; i < 12 && !w.from; i++) {
      const m = t.match(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of )?(?:${MONTHS[i]})[a-z]*|(?:\\b(?:${MONTHS[i].split('|')[0]})[a-z]*)\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b`))
      if (m) { one(futureDate(today, i + 1, +(m[1] ?? m[2]))); t = t.replace(m[0], ' ') }
    }
  }
  if (!w.from) {
    if (/day after( tomorrow)?|parso|naa?diddu|परसों|ನಾಡಿದ್ದು/.test(t)) one(addDays(today, 2))
    else if (/\btom+or+ow|\btmrw?\b|\btomm?\b|\btmr\b|tomoro|\bkal\b|\bnaa?le(y)?\b|(^|\s)कल(\s|$|,)|ನಾಳೆ/.test(t)) one(addDays(today, 1))
    else if (/\btoday\b|\btonight\b|\btdy\b|\baaj\b|\bivatt?h?u\b|this (evening|morning|afternoon)|right now|\bnow\b|आज|ಇವತ್ತು|ಇಂದು/.test(t)) one(today)
    else if (/next week|agle hafte|mundina vara|अगले हफ्ते|अगले सप्ताह|ಮುಂದಿನ ವಾರ/.test(t) && !DAYS.some(([r]) => r.test(t))) {
      w.from = addDays(today, ((8 - weekday(today)) % 7) || 7); w.to = addDays(w.from, 6)
    } else if (/this week|is hafte|इस हफ्ते|ಈ ವಾರ/.test(t)) { w.from = today; w.to = addDays(today, 7 - (weekday(today) || 7)) }
    else {
      const day = DAYS.find(([r]) => r.test(t))
      if (day) one(addDays(today, ((day[1] - weekday(today) + 7) % 7) || (/\b(this|today)\b/.test(t) ? 0 : 7)))
      else {
        const nth = t.match(/\b(\d{1,2})(st|nd|rd|th)\b|\b(\d{1,2}) (?:tarikh|taarikh|तारीख|ತಾರೀಖು)/)
        if (nth) {
          const d = +(nth[1] ?? nth[3]); const [y, m] = today.split('-').map(Number)
          const same = valid(y, m, d)
          one(same && same >= today ? same : valid(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, d))
          t = t.replace(nth[0], ' ')
        } else if (/earliest|as soon as|asap|any ?time|any day|soonest|jaldi|whenever|जल्दी|ಬೇಗ/.test(t)) { w.from = today; w.to = addDays(today, 7) }
      }
    }
  }

  if (/morning|subah|belagge|beligge|सुबह|ಬೆಳಿಗ್ಗೆ|ಬೆಳಗ್ಗೆ/.test(t)) w.part = 'morning'
  else if (/afternoon|dopahar|madhyahna|दोपहर|ಮಧ್ಯಾಹ್ನ/.test(t)) w.part = 'afternoon'
  else if (/evening|tonight|night|shaam|\bsham\b|sanje|शाम|रात|ಸಂಜೆ|ರಾತ್ರಿ/.test(t)) w.part = 'evening'

  const m = t.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\b|p\.?m\b|o'?clock|baje|gante(?:ge)?|बजे|ಗಂಟೆ)/) ?? t.match(/\b(\d{1,2}):(\d{2})\b/) ?? t.match(/(?:\bat|around|after|by)\s+(\d{1,2})(?:[:.](\d{2}))?\b/)
  if (m) {
    let h = +m[1]; const min = +(m[2] ?? 0); const suf = (m[3] ?? '').replace(/\./g, '')
    if (h <= 23 && min < 60) {
      if (suf === 'pm' && h < 12) h += 12
      else if (suf === 'am' && h === 12) h = 0
      else if (suf !== 'am' && suf !== 'pm' && h < 12) {
        // No am/pm: clinic hours make 1-8 mean the afternoon or evening unless "morning" is stated.
        if (w.part === 'evening' || w.part === 'afternoon' || (h < 9 && h > 0 && w.part !== 'morning')) h += 12
      }
      w.time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
      if (/\bafter\b/.test(m[0])) w.part ??= h < 12 ? 'morning' : h < 16 ? 'afternoon' : 'evening'
    }
  }
  return w
}

export function inPart(hm: string, part?: DayPart): boolean {
  if (!part) return true
  return part === 'morning' ? hm < '12:00' : part === 'afternoon' ? hm >= '12:00' && hm < '16:00' : hm >= '16:00'
}

// ───────── Entity matching ─────────
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}
const GENERIC = new Set(['consultation', 'consult', 'visit', 'treatment', 'dr', 'doctor', 'the', 'and', 'of', 'for', 'clinic'])

function phraseScore(t: string, tw: string[], phrase: string): number {
  const p = normalize(phrase)
  if (!p) return 0
  if (/[^\x00-\x7f]/.test(p)) return t.includes(p) ? p.length + 2 : 0
  const pw = words(p).filter((x) => !GENERIC.has(x))
  if (!pw.length) return 0
  let score = 0
  for (const x of pw) {
    const max = x.length >= 8 ? 2 : x.length >= 5 ? 1 : 0
    const hit = tw.some((y) => y === x || (max > 0 && y.length >= 4 && editDistance(x, y, max) <= max))
    if (!hit) return 0
    score += x.length
  }
  return score
}
function best<T extends { name: string; aliases: string[] }>(text: string, items: T[]): T | null {
  const t = normalize(text); const tw = words(t)
  let top: T | null = null; let max = 0
  for (const it of items) {
    const s = Math.max(phraseScore(t, tw, it.name.replace(/^dr\.?\s*/i, '')) * 2, ...it.aliases.map((a) => phraseScore(t, tw, a)))
    if (s > max) { max = s; top = it }
  }
  return top
}
export const matchService = (text: string, services: Service[]) => best(text, services)
export const matchDoctor = (text: string, doctors: Doctor[]) => best(text, doctors)

const STOP = new Set('a an the is are do does you your i my me to of for in on at and or can we have has any what how when where which there it be with if clinic doctor please about'.split(' '))
export function searchKb(text: string, kb: KbEntry[], limit = 3): KbEntry[] {
  const t = normalize(text); const tw = words(t).filter((x) => !STOP.has(x))
  return kb.map((e) => {
    const kw = e.keywords.reduce((s, k) => s + (phraseScore(t, tw, k) ? 4 : 0), 0)
    const qw = words(normalize(e.question)).filter((x) => !STOP.has(x))
    return { e, s: kw + qw.filter((x) => tw.includes(x)).length * 1.5 }
  }).filter((x) => x.s >= 3).sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.e)
}

/** Accepts a plausible personal name; returns null for anything that reads like a sentence or command. */
export function parseName(text: string): string | null {
  let t = text.trim().replace(/\s+/g, ' ')
  t = t.replace(/^(my name is|name is|name:?|i am|i'm|this is|it's|it is|mera naam|naam|nanna hesaru|hesaru|मेरा नाम|नाम|ನನ್ನ ಹೆಸರು|ಹೆಸರು)\s+/iu, '').replace(/\s+(hai|है)\.?$/iu, '').replace(/[.!,]+$/, '')
  if (t.length < 2 || t.length > 60 || !/^[\p{L}\p{M}][\p{L}\p{M} .']*$/u.test(t) || t.split(' ').length > 5) return null
  if (yesNo(t) || optCommand(t) || requestedLanguage(t) || detectIntents(t).length || asksHuman(t)) return null
  if (words(normalize(t)).some((x) => EN.has(x) || HI.has(x) || KN.has(x) || /^(morning|evening|afternoon|later|wait|why|who|which|any|other|not|none|same|name)$/.test(x))) return null
  if (Object.keys(parseWhen(t, '2026-01-01')).length) return null
  return /^[\x00-\x7f]+$/.test(t) ? t.replace(/\b[a-z]/g, (c) => c.toUpperCase()) : t
}

/** Removes identifiers an external AI provider has no need to see. */
export function redact(text: string): string {
  return text.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').replace(/(?<![\d-])\+?\d[\d\s-]{8,}\d(?![\d-])/g, (m) => (m.replace(/\D/g, '').length >= 10 ? '[number]' : m))
}
