import 'server-only'
import { createServerClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import type { Role } from '@/lib/types'

/** Client that acts as the signed-in user, so Row Level Security applies. */
export async function userClient(): Promise<SupabaseClient> {
  const jar = await cookies()
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => { try { list.forEach(({ name, value, options }) => jar.set(name, value, options)) } catch { /* read-only in server components; proxy.ts refreshes */ } },
    },
  })
}

export interface Member { userId: string; email: string; role: Role; clinicId: string; clinicName: string; isDemo: boolean; timezone: string; supabase: SupabaseClient }

export const currentMember = cache(async (): Promise<Member | null> => {
  const supabase = await userClient()
  const { data: { user } } = await supabase.auth.getUser() // verified with the auth server, not just decoded
  if (!user) return null
  const { data } = await supabase.from('clinic_users').select('role,clinic_id,clinics(name,is_demo,timezone)').eq('user_id', user.id).order('created_at').limit(1).maybeSingle()
  if (!data) return null
  const c = data.clinics as unknown as { name: string; is_demo: boolean; timezone: string }
  return { userId: user.id, email: user.email ?? '', role: data.role as Role, clinicId: data.clinic_id, clinicName: c.name, isDemo: c.is_demo, timezone: c.timezone, supabase }
})

export async function requirePage(admin = false): Promise<Member> {
  const m = await currentMember()
  if (!m) redirect('/login')
  if (admin && m.role === 'receptionist') redirect('/')
  return m
}
export const isAdmin = (m: Member) => m.role !== 'receptionist'
