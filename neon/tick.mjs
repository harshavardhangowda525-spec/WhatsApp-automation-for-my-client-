/** Neon Function, called by a Neon schedule trigger. It asks the app to send reminders, retry
 *  failed messages and clean up. Set APP_BASE_URL and CRON_SECRET on the function. */
const handler = {
  async fetch(request) {
    // Neon strips X-Neon-* headers from outside callers, so this proves the call is the schedule's.
    if (request.method !== 'POST' || !request.headers.get('x-neon-trigger-invocation-id')) return new Response(null, { status: 401 })
    const r = await fetch(`${process.env.APP_BASE_URL.replace(/\/$/, '')}/api/cron/tick`, { method: 'POST', headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` }, signal: AbortSignal.timeout(58_000) })
    console.log(`tick: ${r.status}`)
    return new Response(null, { status: r.ok ? 200 : 502 })
  },
}
export default handler
