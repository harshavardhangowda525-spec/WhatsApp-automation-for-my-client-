import { config } from 'dotenv'
import { tick } from '../src/server/jobs/tick'

config({ path: ['.env.local', '.env'], quiet: true })

/** Long-running alternative to a cron job (Render worker, or local development). */
let stop = false
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { stop = true })
// Every run queries the database, which keeps a Neon compute awake. See docs/deployment.md.
const pause = Math.max(1, Number(process.env.WORKER_INTERVAL_SECONDS) || 5) * 1000
async function main() {
  console.log('[worker] started')
  while (!stop) {
    const r = await tick()
    if (Object.values(r).some((v) => v && v !== 0)) console.log('[worker]', JSON.stringify(r))
    await new Promise((res) => setTimeout(res, pause))
  }
}
void main()
