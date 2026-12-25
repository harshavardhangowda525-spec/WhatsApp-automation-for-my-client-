'use server'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { Conversation } from '@/lib/types'
import type { Member } from '@/server/auth'
import { db, must } from '@/server/db'
import { sendOutbound } from '@/server/outbound'
import { act, check, UserError } from './lib'

async function own(m: Member, id: string): Promise<Conversation> {
  const c = (await m.db.from('conversations').select('*').eq('id', id).eq('clinic_id', m.clinicId).maybeSingle()).data
  if (!c) throw new UserError('Conversation not found.')
  return c as Conversation
}
const audit = (m: Member, action: string, id: string) => db().from('audit_logs').insert({ clinic_id: m.clinicId, actor_type: 'staff', actor_id: m.userId, action, entity: 'conversation', entity_id: id })

export async function sendStaffReply(input: { conversation_id: string; text: string }) {
  return act({ schema: z.object({ conversation_id: z.uuid(), text: z.string().trim().min(1).max(4000) }), input, run: async (m, v) => {
    const c = await own(m, v.conversation_id)
    // A person has stepped in: the assistant stays quiet until it is resumed.
    if (!c.ai_paused || !c.ai_paused_reason?.startsWith('staff')) { must(await db().from('conversations').update({ ai_paused: true, ai_paused_reason: 'staff_reply' }).eq('id', c.id).select('id')); await audit(m, 'conversation.taken_over', c.id) }
    const r = await sendOutbound({ clinicId: m.clinicId, conversationId: c.id, author: 'staff', sentBy: m.userId, idempotencyKey: `staff:${randomUUID()}`, reply: { text: v.text } })
    if (r.status === 'failed') throw new UserError(`Not delivered. ${r.error ?? ''}`)
    return { message: r.status === 'queued' ? 'WhatsApp is busy; the message will be retried.' : 'Sent' }
  } })
}
export async function setTakeover(input: { conversation_id: string; paused: boolean }) {
  return act({ schema: z.object({ conversation_id: z.uuid(), paused: z.boolean() }), input, run: async (m, v) => {
    const c = await own(m, v.conversation_id)
    must(await db().from('conversations').update({ ai_paused: v.paused, ai_paused_reason: v.paused ? 'staff' : null, ...(v.paused ? {} : { status: 'open' }) }).eq('id', c.id).select('id'))
    if (!v.paused) await db().from('escalation_requests').update({ status: 'resolved', resolved_by: m.userId, resolved_at: new Date().toISOString() }).eq('conversation_id', c.id).eq('status', 'open')
    await audit(m, v.paused ? 'conversation.taken_over' : 'conversation.ai_resumed', c.id)
    return { message: v.paused ? 'You have taken over. The assistant is paused.' : 'The assistant is handling this chat again.' }
  } })
}
export async function resolveConversation(id: string) {
  return act({ schema: z.uuid(), input: id, run: async (m, v) => {
    const c = await own(m, v)
    await db().from('escalation_requests').update({ status: 'resolved', resolved_by: m.userId, resolved_at: new Date().toISOString() }).eq('conversation_id', c.id).eq('status', 'open')
    must(await db().from('conversations').update({ status: 'open' }).eq('id', c.id).select('id')); await audit(m, 'conversation.resolved', c.id)
    return { message: 'Marked as resolved' }
  } })
}
export async function markSeen(id: string) {
  return act({ schema: z.uuid(), input: id, run: async (m, v) => { const c = await own(m, v); if (c.unread_count) await db().from('conversations').update({ unread_count: 0 }).eq('id', c.id); return { message: '' } } })
}
export async function erasePatient(id: string) {
  return act({ admin: true, schema: z.uuid(), input: id, run: async (m, v) => {
    if (!must({ data: check(await db().rpc('erase_patient', { p_clinic: m.clinicId, p_patient: v, p_staff: m.userId })), error: null })) throw new UserError('Patient not found.')
    return { message: 'Patient data erased' }
  } })
}
