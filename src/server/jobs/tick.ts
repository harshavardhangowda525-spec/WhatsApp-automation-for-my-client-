import 'server-only'
import { db, must, rateLimit } from '../db'
import { drainEvents } from '../engine/pipeline'
import { retryDueMessages } from '../outbound'
import { syncCalendar } from './calendar'
import { sendDueNotifications } from './notifications'

/** One pass over every queue. Safe to run concurrently: all claims are atomic in Postgres. */
export async function tick() {
  const out: Record<string, unknown> = {}
  const step = async (name: string, fn: () => Promise<unknown>) => {
    try { out[name] = await fn() } catch (e) { out[name] = 'error'; console.error(`[tick] ${name}: ${(e as Error).message}`) }
  }
  await step('events', () => drainEvents(25_000))
  await step('retries', retryDueMessages)
  await step('notifications', sendDueNotifications)
  await step('calendar', syncCalendar)
  if (await rateLimit('purge', 86_400, 1)) await step('purge', async () => must(await db().rpc('purge_expired_data')))
  return out
}
