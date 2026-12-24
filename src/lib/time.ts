import type { Lang } from './types'

const LOCALE: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' }

/** Calendar date (YYYY-MM-DD) of an instant in a timezone. */
export function localDate(d: Date | string, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d))
}
/** HH:mm, 24-hour, in a timezone. */
export function localTime(d: Date | string, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(d))
}
export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export const weekday = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay()

/** The instant at which a wall-clock time occurs in a timezone. */
export function zonedToUtc(ymd: string, hm: string, tz: string): Date {
  const guess = new Date(`${ymd}T${hm.slice(0, 5)}:00Z`)
  const offset = (at: Date) => {
    const asUtc = new Date(`${localDate(at, tz)}T${localTime(at, tz)}:00Z`)
    return asUtc.getTime() - Math.floor(at.getTime() / 60000) * 60000
  }
  const first = new Date(guess.getTime() - offset(guess))
  return new Date(guess.getTime() - offset(first))
}

export function fmtDate(d: Date | string, tz: string, lang: Lang = 'en'): string {
  return new Intl.DateTimeFormat(LOCALE[lang], { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', numberingSystem: 'latn' }).format(new Date(d))
}
export function fmtDateShort(d: Date | string, tz: string, lang: Lang = 'en'): string {
  return new Intl.DateTimeFormat(LOCALE[lang], { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', numberingSystem: 'latn' }).format(new Date(d))
}
/** Always "5:30 PM": understood in every language here and unambiguous. */
export function fmtTime(d: Date | string, tz: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(d)).replace(/\u202f/g, ' ')
}
export function fmtClock(hm: string): string {
  const [h, m] = hm.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h % 24 < 12 ? 'AM' : 'PM'}`
}
export function fmtWeekday(dow: number, lang: Lang = 'en', style: 'long' | 'short' = 'long'): string {
  return new Intl.DateTimeFormat(LOCALE[lang], { timeZone: 'UTC', weekday: style }).format(new Date(Date.UTC(2023, 0, 1 + dow)))
}
