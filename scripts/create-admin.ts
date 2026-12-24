import { config } from 'dotenv'
import { randomBytes } from 'node:crypto'
import { createUser } from '../src/server/accounts'
import { db, must, pool } from '../src/server/db'

config({ path: ['.env.local', '.env'], quiet: true })

/** npm run create-admin -- email@example.com [owner|admin|receptionist] [clinic-slug]
 *  The password is read from ADMIN_PASSWORD, or generated and printed once. */
async function main() {
  const [email, role = 'owner', slug = process.env.DEFAULT_CLINIC_SLUG || 'infinity-demo-clinic'] = process.argv.slice(2)
  if (!email?.includes('@') || !['owner', 'admin', 'receptionist'].includes(role)) throw new Error('Usage: npm run create-admin -- email@example.com [owner|admin|receptionist] [clinic-slug]')
  const clinic = must(await db().from('clinics').select('id,name').eq('slug', slug).maybeSingle())
  if (!clinic) throw new Error(`Clinic "${slug}" not found. Run "npm run db:migrate -- --seed" first.`)
  const given = process.env.ADMIN_PASSWORD
  if (given && given.length < 10) throw new Error('ADMIN_PASSWORD must be at least 10 characters')
  const password = given || randomBytes(12).toString('base64url')
  const { id, existed } = await createUser(email, password)
  must({ ...(await db().from('clinic_users').upsert({ clinic_id: clinic.id, user_id: id, role, display_name: email.split('@')[0] }, { onConflict: 'clinic_id,user_id' }).select('role')) })
  console.log(`${email} is now ${role} of ${clinic.name}.`)
  console.log(existed ? 'The account already existed; its password is unchanged.' : given ? 'Sign in with the password from ADMIN_PASSWORD.' : `Password (shown once): ${password}`)
  await pool().end()
}
main().catch((e) => { console.error(e.message); process.exit(1) })
