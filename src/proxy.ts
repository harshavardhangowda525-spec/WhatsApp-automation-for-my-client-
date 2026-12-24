import { NextResponse, type NextRequest } from 'next/server'
import { SESSION_COOKIE } from '@/lib/session'

/** Sends signed-out visitors to the login page early. This is a convenience only:
 *  every page, action and database policy checks the session itself. */
export function proxy(request: NextRequest) {
  if (!request.cookies.has(SESSION_COOKIE) && request.nextUrl.pathname !== '/login') return NextResponse.redirect(new URL('/login', request.url))
  return NextResponse.next()
}
// API routes authenticate themselves: Meta and cron callers have no session.
export const config = { matcher: ['/((?!api/|_next/|favicon|icon|.*\\.(?:svg|png|ico|woff2?)$).*)'] }
