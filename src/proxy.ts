import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

/** Refreshes the session cookie and sends signed-out visitors to the login page.
 *  Authorisation itself happens in every page, action and database policy. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request })
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
      },
    },
  })
  const { data: { user } } = await supabase.auth.getUser()
  const login = request.nextUrl.pathname === '/login'
  if (!user && !login) return NextResponse.redirect(new URL('/login', request.url))
  return response
}
// API routes authenticate themselves: Meta and cron callers have no session.
export const config = { matcher: ['/((?!api/|_next/|favicon|icon|.*\\.(?:svg|png|ico|woff2?)$).*)'] }
