import 'server-only'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { SESSION_COOKIE } from '@/lib/session'
import type { Role } from '@/lib/types'
import { sessionUser } from './accounts'
import { dbAs, must } from './db'
import type { Db } from './query'

/** `db` acts as this person, so row level security applies. */
export interface Member { userId: string; email: string; role: Role; clinicId: string; clinicName: string; isDemo: boolean; timezone: string; db: Db }

export const currentMember = cache(async (): Promise<Member | null> => {
  const user = await sessionUser((await cookies()).get(SESSION_COOKIE)?.value)
  if (!user) return null
  const own = dbAs(user.id)
  const row = must(await own.from('clinic_users').select('role,clinic_id,clinics(name,is_demo,timezone)').eq('user_id', user.id).order('created_at').limit(1).maybeSingle()) as { role: Role; clinic_id: string; clinics: { name: string; is_demo: boolean; timezone: string } } | null
  if (!row) return null
  return { userId: user.id, email: user.email, role: row.role, clinicId: row.clinic_id, clinicName: row.clinics.name, isDemo: row.clinics.is_demo, timezone: row.clinics.timezone, db: own }
})

export async function requirePage(admin = false): Promise<Member> {
  const m = await currentMember()
  if (!m) redirect('/login')
  if (admin && m.role === 'receptionist') redirect('/')
  return m
}
export const isAdmin = (m: Member) => m.role !== 'receptionist'
