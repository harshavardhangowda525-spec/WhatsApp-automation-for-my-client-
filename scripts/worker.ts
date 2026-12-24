import { config } from 'dotenv'
import { tick } from '../src/server/jobs/tick'

config({ path: ['.env.local', '.env'], quiet: true })

/** Long-running alternative to a cron job (Render worker, or local development). */
let stop = false
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { stop = true })
async function main() {
  console.log('[worker] started')
  while (!stop) {
    const r = await tick()
    if (Object.values(r).some((v) => v && v !== 0)) console.log('[worker]', JSON.stringify(r))
    await new Promise((res) => setTimeout(res, 5000))
  }
}
void main()
