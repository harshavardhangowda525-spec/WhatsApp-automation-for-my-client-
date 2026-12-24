'use client'
import { X } from 'lucide-react'
import { createContext, useActionState, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useFormStatus } from 'react-dom'

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

// ───────── Buttons ─────────
const variants = {
  primary: 'bg-teal-700 text-white hover:bg-teal-800', secondary: 'border border-line bg-white text-ink hover:border-[#c9d4d1] hover:bg-wash',
  ghost: 'text-soft hover:bg-wash hover:text-ink', danger: 'border border-[#efc7c3] bg-white text-[#a3271d] hover:bg-[#fdf3f2]',
}
export function Button({ variant = 'secondary', size = 'md', className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants; size?: 'sm' | 'md' }) {
  return <button type="button" {...p} className={cx('inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition active:scale-[.98] disabled:opacity-50 disabled:active:scale-100', size === 'sm' ? 'h-8 px-2.5 text-[13px]' : 'h-9 px-3.5', variants[variant], className)} />
}
export function Submit({ children = 'Save changes', variant = 'primary' as const }: { children?: ReactNode; variant?: keyof typeof variants }) {
  const { pending } = useFormStatus()
  return <Button type="submit" variant={variant} disabled={pending}>{pending ? 'Saving…' : children}</Button>
}

// ───────── Toasts ─────────
type Toast = { id: number; ok: boolean; text: string }
const ToastCtx = createContext<(ok: boolean, text?: string) => void>(() => {})
export const useToast = () => useContext(ToastCtx)
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, set] = useState<Toast[]>([]); const n = useRef(0); const layer = useRef<HTMLDivElement>(null)
  // A manual popover sits in the top layer; re-showing it lifts messages above an open dialog.
  useEffect(() => { const el = layer.current; if (!el) return; if (el.matches(':popover-open')) el.hidePopover(); if (list.length) el.showPopover() }, [list])
  const push = useCallback((ok: boolean, text?: string) => { if (!text) return; const id = ++n.current; set((l) => [...l.slice(-2), { id, ok, text }]); setTimeout(() => set((l) => l.filter((t) => t.id !== id)), ok ? 4000 : 8000) }, [])
  return <ToastCtx value={push}>{children}
    <div ref={layer} popover="manual" aria-live="polite" className="pointer-events-none fixed inset-x-4 top-3 bottom-auto m-0 w-auto border-0 bg-transparent p-0 text-ink"><div className="flex flex-col items-center gap-2">
      {list.map((t) => <div key={t.id} role={t.ok ? 'status' : 'alert'} className={cx('enter pointer-events-auto max-w-sm rounded-md px-4 py-2.5 text-[13.5px] shadow-lg', t.ok ? 'bg-ink text-white' : 'border border-[#efc7c3] bg-[#fdf3f2] text-[#8a1f16]')}>{t.text}</div>)}
    </div></div></ToastCtx>
}

/** Runs a server action from an event handler, with a pending flag and a toast. */
export function useRun() {
  const toast = useToast(); const [busy, setBusy] = useState(false)
  const run = useCallback(async <R extends { ok: boolean; message?: string }>(fn: () => Promise<R>, quiet = false): Promise<R | null> => {
    setBusy(true)
    try { const r = await fn(); if (!r.ok || !quiet) toast(r.ok, r.message); return r } catch { toast(false, 'Could not reach the server. Check your connection and try again.'); return null } finally { setBusy(false) }
  }, [toast])
  return { run, busy }
}

export type FormAction = (prev: any, fd: FormData) => Promise<{ ok: boolean; message?: string; at?: number }>
/** A form bound to a server action. Values stay in place when validation fails. */
export function ActionForm({ action, children, className, onDone, clear }: { action: FormAction; children: ReactNode; className?: string; onDone?: () => void; clear?: boolean }) {
  const [state, dispatch] = useActionState(action, null); const toast = useToast(); const form = useRef<HTMLFormElement>(null); const done = useRef(onDone); done.current = onDone
  useEffect(() => { if (state) { toast(state.ok, state.message); if (state.ok) { if (clear) form.current?.reset(); done.current?.() } } }, [state, toast, clear])
  return <form ref={form} className={className} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); import('react').then(({ startTransition }) => startTransition(() => dispatch(fd))) }}>{children}</form>
}

// ───────── Fields ─────────
export function Field({ label, hint, children, className }: { label: string; hint?: string; children: (id: string) => ReactNode; className?: string }) {
  const id = useId()
  return <div className={className}><label htmlFor={id} className="mb-1.5 block text-[13px] font-medium">{label}</label>{children(id)}{hint && <p className="mt-1 text-[12.5px] text-soft">{hint}</p>}</div>
}
type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'children'> & { label: string; hint?: string; wrap?: string }
export const TextField = ({ label, hint, wrap, className, ...p }: InputProps) => <Field label={label} hint={hint} className={wrap}>{(id) => <input id={id} className={cx('input', className)} {...p} />}</Field>
export const AreaField = ({ label, hint, wrap, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string; wrap?: string }) => <Field label={label} hint={hint} className={wrap}>{(id) => <textarea id={id} rows={3} className="input resize-y" {...p} />}</Field>
export const SelectField = ({ label, hint, wrap, children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: string; wrap?: string }) => <Field label={label} hint={hint} className={wrap}>{(id) => <select id={id} className="input h-[39px]" {...p}>{children}</select>}</Field>
export function Check({ label, hint, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return <label className="flex cursor-pointer items-start gap-2.5 py-1"><input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-teal-700" {...p} /><span><span className="block text-[14px]">{label}</span>{hint && <span className="block text-[12.5px] text-soft">{hint}</span>}</span></label>
}

// ───────── Dialog ─────────
export function Dialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null); const id = useId()
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close() }, [open])
  return <dialog ref={ref} aria-labelledby={id} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose() }} className={cx('max-h-[90dvh] w-[calc(100vw-2rem)] overflow-y-auto rounded-xl bg-white p-0 text-ink shadow-2xl', wide ? 'max-w-2xl' : 'max-w-lg')}>
    {open && <div className="p-5 sm:p-6"><div className="mb-5 flex items-start justify-between gap-4"><h2 id={id} className="text-[17px] font-semibold">{title}</h2><button type="button" onClick={onClose} aria-label="Close" className="-m-1.5 rounded-md p-1.5 text-soft hover:bg-wash hover:text-ink"><X size={18} /></button></div>{children}</div>}
  </dialog>
}

// ───────── Status ─────────
const tones = { teal: 'bg-teal-50 text-teal-800', gray: 'bg-[#eef2f1] text-[#45524f]', amber: 'bg-[#fdf3dc] text-[#7a4b00]', red: 'bg-[#fcebe9] text-[#96241a]', blue: 'bg-[#eaf2fd] text-[#1d4f91]' }
export type Tone = keyof typeof tones
export const Badge = ({ tone = 'gray', children }: { tone?: Tone; children: ReactNode }) => <span className={cx('inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[12px] font-medium whitespace-nowrap', tones[tone])}>{children}</span>
export const APPT: Record<string, { label: string; tone: Tone }> = { confirmed: { label: 'Confirmed', tone: 'teal' }, arrived: { label: 'Arrived', tone: 'blue' }, completed: { label: 'Completed', tone: 'gray' }, cancelled: { label: 'Cancelled', tone: 'red' }, no_show: { label: 'No-show', tone: 'amber' } }
export const StatusBadge = ({ status }: { status: string }) => <Badge tone={APPT[status]?.tone}>{APPT[status]?.label ?? status}</Badge>
