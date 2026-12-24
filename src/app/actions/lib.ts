import 'server-only'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { currentMember, type Member } from '@/server/auth'
import { invalidateClinic } from '@/server/clinic'

export interface Result<T = unknown> { ok: boolean; message?: string; data?: T; at?: number }
export class UserError extends Error {}

/** Wraps every mutation: authenticates, authorises, validates and hides internal errors. */
export async function act<S extends z.ZodType, T>(o: { admin?: boolean; schema: S; input: unknown; run: (m: Member, v: z.infer<S>) => Promise<{ message?: string; data?: T } | void> }): Promise<Result<T>> {
  const m = await currentMember()
  if (!m) return { ok: false, message: 'Your session has ended. Please sign in again.' }
  if (o.admin && m.role === 'receptionist') return { ok: false, message: 'Only an owner or admin can change this.' }
  const v = o.schema.safeParse(o.input)
  if (!v.success) { const i = v.error.issues[0]; return { ok: false, message: `${(i.path.filter((x) => typeof x === 'string').join(' ').replace(/_/g, ' ') || 'input').replace(/^./, (c) => c.toUpperCase())}: ${i.message}` } }
  try {
    const r = await o.run(m, v.data)
    if (o.admin) invalidateClinic(m.clinicId)
    revalidatePath('/', 'layout')
    return { ok: true, message: r?.message ?? 'Saved', data: r?.data, at: Date.now() }
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message }
    console.error(`[action] ${(e as Error).message}`)
    return { ok: false, message: 'Something went wrong. Nothing was saved.' }
  }
}
/** Turns a PostgREST result into a value, or a friendly message for expected constraint errors. */
export function check<T>(r: { data: T; error: { code?: string; message: string } | null }): NonNullable<T> {
  if (r.error) {
    if (r.error.code === '23505') throw new UserError('That already exists.')
    if (r.error.code === '23503') throw new UserError('This is used by existing records. Make it inactive instead.')
    if (r.error.code === '23514') throw new UserError('One of the values is out of range.')
    if (r.error.code === '42501') throw new UserError('You do not have permission to do that.')
    throw new Error(r.error.message)
  }
  return r.data as NonNullable<T>
}
export const formObject = (fd: FormData): Record<string, unknown> => {
  const o: Record<string, unknown> = {}
  for (const k of new Set(fd.keys())) { if (k.startsWith('$')) continue; const a = fd.getAll(k); o[k.replace('[]', '')] = k.endsWith('[]') ? a.filter(Boolean) : a[0] }
  return o
}
export const csv = z.string().max(1000).default('').transform((s) => [...new Set(s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean))].slice(0, 40))
export const bool = z.union([z.literal('on'), z.literal('true'), z.literal('false'), z.literal('')]).optional().transform((v) => v === 'on' || v === 'true')
export const optUuid = z.union([z.uuid(), z.literal('')]).optional().transform((v) => v || undefined)
