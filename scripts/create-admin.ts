import { config } from 'dotenv'
import { randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

config({ path: ['.env.local', '.env'], quiet: true })

/** npm run create-admin -- email@example.com [owner|admin|receptionist] [clinic-slug]
 *  The password is read from ADMIN_PASSWORD, or generated and printed once. */
async function main() {
  const [email, role = 'owner', slug = process.env.DEFAULT_CLINIC_SLUG || 'infinity-demo-clinic'] = process.argv.slice(2)
  if (!email?.includes('@') || !['owner', 'admin', 'receptionist'].includes(role)) throw new Error('Usage: npm run create-admin -- email@example.com [owner|admin|receptionist] [clinic-slug]')
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  const clinic = await db.from('clinics').select('id,name').eq('slug', slug).single()
  if (clinic.error) throw new Error(`Clinic "${slug}" not found. Has supabase/seed.sql been run?`)
  const given = process.env.ADMIN_PASSWORD
  if (given && given.length < 10) throw new Error('ADMIN_PASSWORD must be at least 10 characters')
  const password = given || randomBytes(12).toString('base64url')
  const made = await db.auth.admin.createUser({ email, password, email_confirm: true })
  let id = made.data.user?.id
  let existing = false
  for (let page = 1; !id; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw error
    id = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())?.id
    existing = Boolean(id)
    if (data.users.length < 200) break
  }
  if (!id) throw made.error ?? new Error('Could not create the user')
  const link = await db.from('clinic_users').upsert({ clinic_id: clinic.data.id, user_id: id, role, display_name: email.split('@')[0] })
  if (link.error) throw link.error
  console.log(`${email} is now ${role} of ${clinic.data.name}.`)
  console.log(existing ? 'The account already existed; its password is unchanged.' : given ? 'Sign in with the password from ADMIN_PASSWORD.' : `Password (shown once): ${password}`)
}
main().catch((e) => { console.error(e.message); process.exit(1) })
