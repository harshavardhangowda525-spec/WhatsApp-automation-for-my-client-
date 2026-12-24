import type { NextRequest } from 'next/server'
import { safeEqual } from '@/server/crypto'
import { env } from '@/server/env'
import { tick } from '@/server/jobs/tick'

export const runtime = 'nodejs'
export const maxDuration = 60

async function run(req: NextRequest) {
  const secret = env.cronSecret
  if (!secret) return Response.json({ error: 'CRON_SECRET is not set' }, { status: 503 })
  if (!safeEqual(req.headers.get('authorization') ?? '', `Bearer ${secret}`)) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  return Response.json(await tick())
}
export { run as GET, run as POST }
