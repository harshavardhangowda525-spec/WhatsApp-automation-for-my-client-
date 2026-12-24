import { config } from 'dotenv'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { Client } from 'pg'

config({ path: ['.env.local', '.env'], quiet: true })

/** npm run db:migrate [-- --seed]
 *  Applies db/migrations in order, each once and in its own transaction. --seed adds the demo clinic. */
async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL
  if (!url) throw new Error('Set DATABASE_URL first. See .env.example.')
  const c = new Client({ connectionString: url }); await c.connect()
  try {
    await c.query('create schema if not exists private; create table if not exists private.migrations (name text primary key, applied_at timestamptz not null default now())')
    const done = new Set((await c.query('select name from private.migrations')).rows.map((r) => r.name))
    const dir = join(import.meta.dirname, '../db/migrations')
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
      if (done.has(f)) continue
      try { await c.query('begin'); await c.query(readFileSync(join(dir, f), 'utf8')); await c.query('insert into private.migrations (name) values ($1)', [f]); await c.query('commit') } catch (e) { await c.query('rollback'); throw new Error(`${f}: ${(e as Error).message}`) }
      console.log(`Applied ${f}`)
    }
    if (process.argv.includes('--seed')) { await c.query(readFileSync(join(dir, '../seed.sql'), 'utf8')); console.log('Demo clinic is in place') }
    console.log('Database is up to date')
  } finally { await c.end() }
}
main().catch((e) => { console.error(e.message); process.exit(1) })
