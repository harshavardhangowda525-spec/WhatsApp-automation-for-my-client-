import type { ReactNode } from 'react'

/** Server-renderable layout pieces. */
export function PageHead({ title, children, note }: { title: string; note?: ReactNode; children?: ReactNode }) {
  return <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3"><div><h1 className="text-[22px] font-semibold">{title}</h1>{note && <p className="mt-0.5 max-w-[68ch] text-soft">{note}</p>}</div>{children && <div className="flex flex-wrap items-center gap-2">{children}</div>}</header>
}
export function Section({ title, note, children, action }: { title: string; note?: ReactNode; children: ReactNode; action?: ReactNode }) {
  return <section className="border-t border-line py-7 first:border-0 first:pt-0"><div className="grid gap-x-10 gap-y-5 lg:grid-cols-[230px_minmax(0,1fr)]"><div><h2 className="text-[15px] font-semibold">{title}</h2>{note && <p className="mt-1 text-[13px] text-soft">{note}</p>}{action && <div className="mt-3">{action}</div>}</div><div className="min-w-0">{children}</div></div></section>
}
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="px-4 py-12 text-center"><p className="font-medium">{title}</p>{children && <div className="mx-auto mt-1 max-w-[46ch] text-soft">{children}</div>}</div>
export const Skel = ({ className = '' }: { className?: string }) => <div className={`skeleton ${className}`} aria-hidden />
