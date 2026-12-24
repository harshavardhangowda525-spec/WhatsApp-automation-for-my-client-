import { after, type NextRequest } from 'next/server'
import { sendDueNotifications } from '@/server/jobs/notifications'
import { drainEvents } from '@/server/engine/pipeline'
import { receive, verifySubscription } from '@/server/whatsapp/receive'

export const runtime = 'nodejs'
export const maxDuration = 60
const MAX_BODY = 1_000_000

export async function GET(req: NextRequest) {
  const r = await verifySubscription(req.nextUrl.searchParams)
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': 'text/plain' } })
}

export async function POST(req: NextRequest) {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) return new Response(null, { status: 413 })
  const raw = await req.text()
  if (raw.length > MAX_BODY) return new Response(null, { status: 413 })
  try {
    const r = await receive(raw, req.headers.get('x-hub-signature-256'))
    // Acknowledge first; the conversation is handled after the response has been sent.
    if (r.queued) after(async () => { await drainEvents(); await sendDueNotifications() })
    return new Response(null, { status: r.status })
  } catch (e) {
    console.error(`[webhook] ${(e as Error).message}`)
    return new Response(null, { status: 500 }) // Meta redelivers; the unique event key prevents repeats
  }
}
