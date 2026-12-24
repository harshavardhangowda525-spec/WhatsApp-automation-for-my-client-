import 'server-only'
import type { Pool, PoolClient } from 'pg'

/** A small query builder over Postgres. Every value is a bound parameter; every identifier is
 *  checked against a strict pattern. Rows come back as JSON, so dates are ISO strings. */
export interface DbError { message: string; code?: string }
export interface DbResult<T = any> { data: T; error: DbError | null; count: number | null }
type Row = Record<string, unknown>
type Op = '=' | '<>' | '>' | '>=' | '<' | '<=' | 'like' | 'ilike' | 'not like'
interface Filter { embed?: string; sql: (alias: string, bind: (v: unknown) => string) => string }
interface Embed { table: string; inner: boolean; cols: Cols }
interface Cols { all: boolean; names: string[]; embeds: Embed[] }

const ident = (s: string) => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(`Invalid identifier: ${s.slice(0, 40)}`); return s }
const column = (alias: string, c: string) => { const [a, b, extra] = c.split('->>'); if (extra !== undefined) throw new Error('Invalid column'); return b ? `${alias}.${ident(a)}->>'${ident(b)}'` : `${alias}.${ident(a)}` }
/** `doctors` is reached through `doctor_id`, and so on. */
const link = (table: string) => `${ident(table).replace(/s$/, '')}_id`

/** Parses `id,name,doctors(name),conversations!inner(channel)`. */
function parseCols(s: string): Cols {
  const out: Cols = { all: false, names: [], embeds: [] }; let depth = 0; let part = ''
  const take = () => {
    const p = part.trim(); part = ''; if (!p) return
    const m = /^([a-z_]+)(!inner)?\((.*)\)$/s.exec(p)
    if (m) out.embeds.push({ table: ident(m[1]), inner: Boolean(m[2]), cols: parseCols(m[3]) })
    else if (p === '*') out.all = true
    else out.names.push(ident(p))
  }
  for (const ch of s) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) take(); else part += ch }
  take(); return out
}
function json(c: Cols, alias: string, n = 0): string {
  const pairs = [...c.names.map((x) => `'${x}', ${alias}.${x}`), ...c.embeds.map((e) => { const a = `e${n}_${e.table}`; return `'${e.table}', (select ${json(e.cols, a, n + 1)} from public.${e.table} ${a} where ${a}.id = ${alias}.${link(e.table)})` })]
  const obj = pairs.length ? `jsonb_build_object(${pairs.join(', ')})` : ''
  return c.all ? `to_jsonb(${alias})${obj && ` || ${obj}`}` : obj || `'{}'::jsonb`
}

export type Runner = <T>(fn: (c: Pool | PoolClient) => Promise<T>) => Promise<T>

export class Query<T = any[]> implements PromiseLike<DbResult<T>> {
  private verb: 'select' | 'insert' | 'update' | 'delete' = 'select'
  private cols: Cols | null = null; private filters: Filter[] = []; private sort: string[] = []; private max?: number
  private one: 'one' | 'maybe' | null = null; private counting = false; private head = false
  private rows: Row[] = []; private conflict?: { on: string[]; skip: boolean }

  constructor(private run: Runner, private table: string) { ident(table) }

  select(cols = '*', o: { count?: 'exact'; head?: boolean } = {}) { this.cols = parseCols(cols); this.counting = o.count === 'exact'; this.head = Boolean(o.head); return this }
  insert(v: Row | Row[]) { this.verb = 'insert'; this.rows = [v].flat(); return this }
  upsert(v: Row | Row[], o: { onConflict: string; ignoreDuplicates?: boolean }) { this.insert(v); this.conflict = { on: o.onConflict.split(',').map(ident), skip: Boolean(o.ignoreDuplicates) }; return this }
  update(v: Row) { this.verb = 'update'; this.rows = [v]; return this }
  delete() { this.verb = 'delete'; return this }

  private where(c: string, op: Op, v: unknown) {
    const [a, b] = c.split('.'); const [embed, name] = b ? [ident(a), b] : [undefined, a]
    this.filters.push({ embed, sql: (alias, bind) => `${column(alias, name)} ${op} ${bind(v)}` }); return this
  }
  eq(c: string, v: unknown) { return this.where(c, '=', v) }
  neq(c: string, v: unknown) { return this.where(c, '<>', v) }
  gt(c: string, v: unknown) { return this.where(c, '>', v) }
  gte(c: string, v: unknown) { return this.where(c, '>=', v) }
  lt(c: string, v: unknown) { return this.where(c, '<', v) }
  lte(c: string, v: unknown) { return this.where(c, '<=', v) }
  like(c: string, v: string) { return this.where(c, 'like', v) }
  notLike(c: string, v: string) { return this.where(c, 'not like', v) }
  isNull(c: string) { this.filters.push({ sql: (a) => `${column(a, c)} is null` }); return this }
  in(c: string, v: readonly unknown[]) { this.filters.push({ sql: (a, bind) => (v.length ? `${column(a, c)} in (${v.map(bind).join(', ')})` : 'false') }); return this }
  /** Case-insensitive "contains" over several columns of a joined table. */
  search(embed: string, cols: string[], term: string) {
    const v = `%${term.replace(/[\\%_]/g, '\\$&')}%`
    this.filters.push({ embed: ident(embed), sql: (a, bind) => { const p = bind(v); return `(${cols.map((c) => `${column(a, c)} ilike ${p}`).join(' or ')})` } }); return this
  }
  order(c: string, o: { ascending?: boolean } = {}) { this.sort.push(`${column('t', c)} ${o.ascending === false ? 'desc nulls last' : 'asc nulls last'}`); return this }
  limit(n: number) { this.max = Math.trunc(n); return this }
  single(): Query<any> { this.one = 'one'; return this as unknown as Query<any> }
  maybeSingle(): Query<any> { this.one = 'maybe'; return this as unknown as Query<any> }

  private build() {
    const values: unknown[] = []; const bind = (v: unknown) => { values.push(v); return `$${values.length}` }
    const t = `public.${this.table}`
    const conditions = () => {
      const own = this.filters.filter((f) => !f.embed).map((f) => f.sql('t', bind))
      const joined = new Set([...(this.cols?.embeds.filter((e) => e.inner).map((e) => e.table) ?? []), ...this.filters.flatMap((f) => f.embed ?? [])])
      for (const j of joined) own.push(`exists (select 1 from public.${j} j where ${[`j.id = t.${link(j)}`, ...this.filters.filter((f) => f.embed === j).map((f) => f.sql('j', bind))].join(' and ')})`)
      return own.length ? ` where ${own.join(' and ')}` : ''
    }
    if (this.verb === 'select') {
      const c = this.cols ?? parseCols('*')
      if (this.head) return { text: `select count(*)::int as n from ${t} t${conditions()}`, values }
      return { text: `select ${json(c, 't')} as r from ${t} t${conditions()}${this.sort.length ? ` order by ${this.sort.join(', ')}` : ''}${this.max === undefined ? '' : ` limit ${this.max}`}`, values }
    }
    // Changing every row of a table is never intended here.
    if (this.verb !== 'insert' && !this.filters.length) throw new Error(`Refusing to ${this.verb} ${this.table} without a filter`)
    const back = this.cols ? ' returning t.*' : ''
    let sql: string
    if (this.verb === 'delete') sql = `delete from ${t} t${conditions()}${back}`
    else {
      // Postgres itself converts the JSON to the column types, arrays and jsonb included.
      const data = this.rows.map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)))
      const keys = [...new Set(data.flatMap(Object.keys))].map(ident)
      if (!keys.length) throw new Error('Nothing to write')
      if (this.verb === 'update') sql = `update ${t} t set ${keys.map((k) => `${k} = p.${k}`).join(', ')} from jsonb_populate_record(null::${t}, ${bind(JSON.stringify(data[0]))}::jsonb) p${conditions()}${back}`
      else {
        const on = this.conflict; const set = keys.filter((k) => !on?.on.includes(k)); const updates = (set.length ? set : on?.on ?? []).map((k) => `${k} = excluded.${k}`)
        sql = `insert into ${t} as t (${keys.join(', ')}) select ${keys.map((k) => `p.${k}`).join(', ')} from jsonb_populate_recordset(null::${t}, ${bind(JSON.stringify(data))}::jsonb) p${on ? ` on conflict (${on.on.join(', ')}) ${on.skip ? 'do nothing' : `do update set ${updates.join(', ')}`}` : ''}${back}`
      }
    }
    return { text: this.cols ? `with t as (${sql}) select ${json(this.cols, 't')} as r from t` : sql, values }
  }

  async execute(): Promise<DbResult<T>> {
    try {
      const q = this.build(); const r = await this.run((c) => c.query(q))
      if (this.head) return { data: null as T, error: null, count: r.rows[0].n }
      if (!this.cols && this.verb !== 'select') return { data: null as T, error: null, count: null }
      const list = r.rows.map((x: { r: unknown }) => x.r)
      if (this.one && (list.length > 1 || (this.one === 'one' && !list.length))) return { data: null as T, error: { code: 'NOT_ONE_ROW', message: `Expected one row from ${this.table}, found ${list.length}` }, count: null }
      return { data: (this.one ? list[0] ?? null : list) as T, error: null, count: this.counting ? list.length : null }
    } catch (e) { return { data: null as T, error: toError(e), count: null } }
  }
  then<A = DbResult<T>, B = never>(ok?: ((v: DbResult<T>) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) { return this.execute().then(ok, bad) }
}
const toError = (e: unknown): DbError => ({ message: (e as Error).message || String((e as { code?: string }).code ?? 'Database unavailable'), code: (e as { code?: string }).code })

const RETURNS_ROWS = new Set(['get_available_slots', 'claim_webhook_events', 'claim_notification_jobs', 'claim_outbound_messages'])

export class Db {
  constructor(private run: Runner) {}
  from(table: string) { return new Query(this.run, table) }
  /** Calls one of our Postgres functions with named arguments. */
  async rpc(name: string, args: Row = {}): Promise<DbResult> {
    try {
      const e = Object.entries(args).filter(([, v]) => v !== undefined); const call = `public.${ident(name)}(${e.map(([k], i) => `${ident(k)} => $${i + 1}`).join(', ')})`
      const rows = RETURNS_ROWS.has(name)
      const r = await this.run((c) => c.query(rows ? `select to_jsonb(f) as r from ${call} f` : `select to_jsonb(${call}) as r`, e.map(([, v]) => v)))
      return { data: rows ? r.rows.map((x: { r: unknown }) => x.r) : r.rows[0].r, error: null, count: null }
    } catch (err) { return { data: null, error: toError(err), count: null } }
  }
}
