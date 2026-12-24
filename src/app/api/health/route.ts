import { db } from '@/server/db'

export const dynamic = 'force-dynamic'
export async function GET() {
  try {
    const { error } = await db().from('clinics').select('id', { head: true, count: 'exact' })
    return Response.json({ ok: !error }, { status: error ? 503 : 200 })
  } catch { return Response.json({ ok: false }, { status: 503 }) }
}
