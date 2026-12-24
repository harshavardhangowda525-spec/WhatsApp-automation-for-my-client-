'use client'
import { Activity, BookOpen, Bot, CalendarDays, LayoutDashboard, ListChecks, LogOut, Menu, MessagesSquare, Plug, Smartphone, X } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { browserClient } from '@/lib/supabase-browser'
import { cx, ToastProvider } from './ui'

const NAV = [
  { href: '/', label: 'Overview', icon: LayoutDashboard }, { href: '/appointments', label: 'Appointments', icon: CalendarDays }, { href: '/inbox', label: 'Inbox', icon: MessagesSquare },
  { href: '/simulator', label: 'Simulator', icon: Smartphone }, { href: '/knowledge', label: 'Knowledge base', icon: BookOpen, sep: true },
  { href: '/ai', label: 'AI settings', icon: Bot, admin: true }, { href: '/integrations', label: 'Integrations', icon: Plug, admin: true }, { href: '/setup', label: 'Setup guide', icon: ListChecks, admin: true }, { href: '/activity', label: 'Activity log', icon: Activity, admin: true },
]

export function Shell({ children, clinic, clinicId, email, role, isDemo, attention }: { children: ReactNode; clinic: string; clinicId: string; email: string; role: string; isDemo: boolean; attention: number }) {
  const path = usePathname(); const router = useRouter(); const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [path])
  const items = NAV.filter((n) => !n.admin || role !== 'receptionist')
  const nav = <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-2">{items.map((n) => {
    const on = n.href === '/' ? path === '/' : path.startsWith(n.href)
    return <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined} className={cx('mb-0.5 flex h-9 items-center gap-2.5 rounded-md px-2.5 transition-colors', n.sep && 'mt-4', on ? 'bg-teal-50 font-medium text-teal-800' : 'text-soft hover:bg-wash hover:text-ink')}>
      <n.icon size={17} strokeWidth={1.8} aria-hidden />{n.label}
      {n.href === '/inbox' && attention > 0 && <span className="ml-auto rounded bg-[#fdf3dc] px-1.5 text-[12px] font-semibold text-[#7a4b00]" aria-label={`${attention} need attention`}>{attention}</span>}
    </Link>
  })}</nav>
  const brand = <div className="flex h-16 items-center gap-2.5 px-5"><img src="/icon.svg" alt="" width={26} height={26} /><span className="truncate text-[15px] font-semibold">{clinic}</span></div>
  const foot = <div className="border-t border-line p-3"><div className="flex items-center gap-2 px-2.5"><div className="min-w-0 flex-1"><p className="truncate text-[13px]">{email}</p><p className="text-[12px] text-soft capitalize">{role}</p></div>
    <button type="button" aria-label="Sign out" title="Sign out" className="rounded-md p-2 text-soft hover:bg-wash hover:text-ink" onClick={async () => { await browserClient().auth.signOut(); router.replace('/login'); router.refresh() }}><LogOut size={16} /></button></div></div>
  return <ToastProvider>
    <a href="#main" className="sr-only z-50 rounded bg-white p-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col border-r border-line bg-white lg:flex">{brand}{nav}{foot}</aside>
    <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-white pr-3 lg:hidden"><div className="min-w-0">{brand}</div><button type="button" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen(!open)} className="rounded-md p-2 hover:bg-wash">{open ? <X size={20} /> : <Menu size={20} />}</button></div>
    {open && <div className="fixed inset-x-0 top-14 bottom-0 z-30 flex flex-col bg-white lg:hidden">{nav}{foot}</div>}
    <Live clinicId={clinicId} />
    <div className="lg:pl-60">
      {isDemo && <p className="border-b border-line bg-wash px-4 py-1.5 text-center text-[12.5px] text-soft">Demonstration clinic. All doctors, patients, prices and contact details are fictional.</p>}
      <main id="main" className="mx-auto max-w-[1280px] px-4 py-6 sm:px-7 sm:py-8">{children}</main>
    </div>
  </ToastProvider>
}

/** Refreshes server-rendered data when the database changes; falls back to polling if the live
 *  connection drops. */
function Live({ clinicId }: { clinicId: string }) {
  const router = useRouter(); const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    const sb = browserClient(); let live = false
    const bump = () => { clearTimeout(timer.current); timer.current = setTimeout(() => router.refresh(), 350) }
    const filter = `clinic_id=eq.${clinicId}`
    let ch = sb.channel(`clinic-${clinicId}`)
    for (const table of ['appointments', 'conversations', 'messages', 'escalation_requests']) ch = ch.on('postgres_changes', { event: '*', schema: 'public', table, filter }, bump)
    // Join only once the socket carries the staff member's token: joining as "anon" is refused.
    let gone = false
    void sb.auth.getSession().then(({ data }) => sb.realtime.setAuth(data.session?.access_token)).then(() => {
      if (!gone) ch.on('system', {}, (m: { status?: string; extension?: string }) => { if (m.extension === 'postgres_changes') live = m.status === 'ok' }).subscribe((s) => { if (s !== 'SUBSCRIBED') live = false })
    })
    const poll = setInterval(() => { if (!live && document.visibilityState === 'visible') router.refresh() }, 15_000)
    return () => { gone = true; clearInterval(poll); clearTimeout(timer.current); void sb.removeChannel(ch) }
  }, [clinicId, router])
  return null
}
