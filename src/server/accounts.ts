import 'server-only'
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { pool } from './db'

const scrypt = promisify(scryptCb) as (p: string, s: Buffer, n: number, o: { N: number; r: number; p: number; maxmem: number }) => Promise<Buffer>
const COST = { N: 2 ** 16, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }
export const SESSION_DAYS = 7
const digest = (token: string) => createHash('sha256').update(token).digest('hex')

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  return `scrypt$${salt.toString('base64')}$${(await scrypt(password.normalize('NFKC'), salt, 32, COST)).toString('base64')}`
}
async function verifyPassword(password: string, stored: string) {
  const [, salt, hash] = stored.split('$'); const want = Buffer.from(hash, 'base64')
  return timingSafeEqual(await scrypt(password.normalize('NFKC'), Buffer.from(salt, 'base64'), want.length, COST), want)
}
let decoy: Promise<string> | undefined

export async function createUser(email: string, password: string): Promise<{ id: string; existed: boolean }> {
  const mail = email.trim().toLowerCase()
  const made = await pool().query('insert into private.users (email, password_hash) values ($1, $2) on conflict (email) do nothing returning id', [mail, await hashPassword(password)])
  if (made.rows[0]) return { id: made.rows[0].id, existed: false }
  return { id: (await pool().query('select id from private.users where email = $1', [mail])).rows[0].id, existed: true }
}
/** Takes the same time whether or not the account exists. */
export async function checkLogin(email: string, password: string): Promise<string | null> {
  const u = (await pool().query('select id, password_hash from private.users where email = $1', [email.trim().toLowerCase()])).rows[0]
  const ok = await verifyPassword(password, u?.password_hash ?? (await (decoy ??= hashPassword(randomBytes(12).toString('hex')))))
  return u && ok ? u.id : null
}
export async function startSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url')
  await pool().query('insert into private.sessions (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3))', [digest(token), userId, SESSION_DAYS])
  return token
}
export async function sessionUser(token: string | undefined): Promise<{ id: string; email: string } | null> {
  if (!token || token.length > 100) return null
  return (await pool().query('select u.id, u.email from private.sessions s join private.users u on u.id = s.user_id where s.token_hash = $1 and s.expires_at > now()', [digest(token)])).rows[0] ?? null
}
export const endSession = (token: string) => pool().query('delete from private.sessions where token_hash = $1', [digest(token)])
