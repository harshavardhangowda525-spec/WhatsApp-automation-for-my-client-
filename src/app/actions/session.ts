'use server'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { SESSION_COOKIE } from '@/lib/session'
import { checkLogin, endSession, SESSION_DAYS, startSession } from '@/server/accounts'
import { db, must, rateLimit } from '@/server/db'
import { env } from '@/server/env'

export async function signIn(_: string | null, fd: FormData): Promise<string | null> {
  const email = String(fd.get('email') ?? '').trim().toLowerCase().slice(0, 200); const password = String(fd.get('password') ?? '').slice(0, 200)
  if (!email || !password) return 'Enter your email and password.'
  try {
    const ip = (await headers()).get('x-forwarded-for')?.split(',')[0].trim() || 'unknown'
    // Limits per account and per address, so guessing is slow either way.
    const [a, b] = await Promise.all([rateLimit(`login:${email}`, 900, 10), rateLimit(`login-ip:${ip}`, 900, 50)])
    if (!a || !b) return 'Too many attempts. Wait 15 minutes and try again.'
    const id = await checkLogin(email, password)
    if (!id) return 'The email or password is not correct.'
    if (!(must(await db().from('clinic_users').select('role').eq('user_id', id).limit(1)) as unknown[]).length) return 'This account is not linked to a clinic. Ask your administrator.'
    ;(await cookies()).set(SESSION_COOKIE, await startSession(id), { httpOnly: true, sameSite: 'lax', secure: env.appBaseUrl.startsWith('https://'), path: '/', maxAge: SESSION_DAYS * 86_400 })
  } catch (e) { console.error(`[login] ${(e as Error).message}`); return 'Could not sign in. Try again in a moment.' }
  redirect('/')
}
export async function signOut() {
  const jar = await cookies(); const token = jar.get(SESSION_COOKIE)?.value
  if (token) await endSession(token)
  jar.delete(SESSION_COOKIE); redirect('/login')
}
