import { currentMember } from '@/server/auth'
import { db, must } from '@/server/db'

export const dynamic = 'force-dynamic'
/** Lets an open dashboard notice new activity without reloading everything. */
export async function GET() {
  const m = await currentMember()
  if (!m) return Response.json({ error: 'Signed out' }, { status: 401 })
  return Response.json({ v: must(await db().rpc('clinic_version', { p_clinic: m.clinicId })) }, { headers: { 'Cache-Control': 'no-store' } })
}
