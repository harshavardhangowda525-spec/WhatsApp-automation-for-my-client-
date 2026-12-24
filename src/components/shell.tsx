'use client'
import { Activity, BookOpen, Bot, CalendarDays, LayoutDashboard, ListChecks, LogOut, Menu, MessagesSquare, Plug, Smartphone, X } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { signOut } from '@/app/actions/session'
import { cx, ToastProvider } from './ui'

const NAV = [
  { href: '/', label: 'Overview', icon: LayoutDashboard }, { href: '/appointments', label: 'Appointments', icon: CalendarDays }, { href: '/inbox', label: 'Inbox', icon: MessagesSquare },
  { href: '/simulator', label: 'Simulator', icon: Smartphone }, { href: '/knowledge', label: 'Knowledge base', icon: BookOpen, sep: true },
  { href: '/ai', label: 'AI settings', icon: Bot, admin: true }, { href: '/integrations', label: 'Integrations', icon: Plug, admin: true }, { href: '/setup', label: 'Setup guide', icon: ListChecks, admin: true }, { href: '/activity', label: 'Activity log', icon: Activity, admin: true },
]

export function Shell({ children, clinic, email, role, isDemo, attention }: { children: ReactNode; clinic: string; email: string; role: string; isDemo: boolean; attention: number }) {
  const path = usePathname(); const [open, setOpen] = useState(false)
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
    <button type="button" aria-label="Sign out" title="Sign out" className="rounded-md p-2 text-soft hover:bg-wash hover:text-ink" onClick={() => signOut()}><LogOut size={16} /></button></div></div>
  return <ToastProvider>
    <a href="#main" className="sr-only z-50 rounded bg-white p-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col border-r border-line bg-white lg:flex">{brand}{nav}{foot}</aside>
    <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-white pr-3 lg:hidden"><div className="min-w-0">{brand}</div><button type="button" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen(!open)} className="rounded-md p-2 hover:bg-wash">{open ? <X size={20} /> : <Menu size={20} />}</button></div>
    {open && <div className="fixed inset-x-0 top-14 bottom-0 z-30 flex flex-col bg-white lg:hidden">{nav}{foot}</div>}
    <Live />
    <div className="lg:pl-60">
      {isDemo && <p className="border-b border-line bg-wash px-4 py-1.5 text-center text-[12.5px] text-soft">Demonstration clinic. All doctors, patients, prices and contact details are fictional.</p>}
      <main id="main" className="mx-auto max-w-[1280px] px-4 py-6 sm:px-7 sm:py-8">{children}</main>
    </div>
  </ToastProvider>
}

/** Asks for a small version value every few seconds while the tab is visible, and refreshes the
 *  page only when it changes. Hidden tabs ask for nothing, so the database can go to sleep. */
function Live() {
  const router = useRouter(); const seen = useRef<string | null>(null)
  useEffect(() => {
    let stop = false; let timer: ReturnType<typeof setTimeout> | undefined
    const look = async () => {
      clearTimeout(timer)
      if (stop || document.visibilityState !== 'visible') return
      try {
        const r = await fetch('/api/changes', { cache: 'no-store' })
        if (r.status === 401) return router.replace('/login')
        if (r.ok) { const { v } = await r.json(); if (seen.current !== null && seen.current !== v) router.refresh(); seen.current = v }
      } catch { /* offline: try again shortly */ }
      if (!stop) timer = setTimeout(look, 4000)
    }
    void look(); document.addEventListener('visibilitychange', look)
    return () => { stop = true; clearTimeout(timer); document.removeEventListener('visibilitychange', look) }
  }, [router])
  return null
}
