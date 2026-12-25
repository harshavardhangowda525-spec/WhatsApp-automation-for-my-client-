import 'server-only'
import type { AiSettings } from '@/lib/types'
import { env } from '../env'

export interface ToolSpec { name: string; description: string; parameters: Record<string, unknown> }
export interface ToolCall { id: string; name: string; args: unknown }
export interface ChatMessage { role: 'user' | 'assistant'; text: string }
export interface Step { text: string; toolCalls: ToolCall[]; raw: unknown }
export interface ToolResult { call: ToolCall; result: unknown }

/** One conversation turn with a model. Provider-specific history stays inside the session,
 *  so a new provider only has to implement this interface. */
export interface Session { next(results?: ToolResult[]): Promise<Step> }
export interface Provider { name: 'gemini' | 'groq' | 'openai'; start(o: { system: string; messages: ChatMessage[]; tools: ToolSpec[]; signal: AbortSignal }): Session }

export class ProviderError extends Error { constructor(message: string, readonly status?: number) { super(message) } }

async function post(url: string, headers: Record<string, string>, body: unknown, signal: AbortSignal, retryLimit = true): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    let res: Response
    try {
      res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal })
    } catch (e) { throw new ProviderError(`AI provider unreachable (${(e as Error).name})`) }
    if (res.ok) return res.json()
    // One quick retry for a transient fault; after that the built-in engine answers instead.
    if (attempt === 0 && ((res.status === 429 && retryLimit) || res.status >= 500)) { await new Promise((r) => setTimeout(r, 400)); continue }
    const detail = (await res.text().catch(() => '')).slice(0, 200)
    throw new ProviderError(`AI provider returned HTTP ${res.status}: ${detail}`, res.status)
  }
}

export const gemini: Provider = {
  name: 'gemini',
  start({ system, messages, tools, signal }) {
    const contents: any[] = messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] }))
    return {
      async next(results) {
        if (results) contents.push({ role: 'user', parts: results.map((r) => ({ functionResponse: { ...(r.call.id ? { id: r.call.id } : {}), name: r.call.name, response: { result: r.result } } })) })
        const res = await post(`${env.ai.geminiBaseUrl}/models/${encodeURIComponent(env.ai.geminiModel)}:generateContent`, { 'x-goog-api-key': env.ai.geminiKey! }, {
          systemInstruction: { parts: [{ text: system }] }, contents,
          tools: [{ functionDeclarations: tools }],
          generationConfig: { maxOutputTokens: 2048, thinkingConfig: { thinkingLevel: 'low' } },
        }, signal)
        const content = res.candidates?.[0]?.content
        const parts: any[] = content?.parts ?? []
        if (!parts.length) throw new ProviderError(`AI provider returned no content (${res.candidates?.[0]?.finishReason ?? res.promptFeedback?.blockReason ?? 'unknown'})`)
        // Echo the model turn untouched: Gemini 3 requires its thought signatures back during tool use.
        contents.push(content)
        return {
          text: parts.filter((p) => p.text && !p.thought).map((p) => p.text).join('').trim(),
          toolCalls: parts.filter((p) => p.functionCall).map((p) => ({ id: p.functionCall.id ?? '', name: p.functionCall.name, args: p.functionCall.args ?? {} })), raw: content,
        }
      },
    }
  },
}

/** Groq and OpenAI share one request format. */
const chatCompletions = (name: 'groq' | 'openai'): Provider => ({
  name,
  start({ system, messages, tools, signal }) {
    const history: any[] = [{ role: 'system', content: system }, ...messages.map((m) => ({ role: m.role, content: m.text }))]
    const { key, models, baseUrl } = env.ai[name]
    let at = 0
    return {
      async next(results) {
        for (const r of results ?? []) history.push({ role: 'tool', tool_call_id: r.call.id, content: JSON.stringify(r.result) })
        const ask = (model: string, last: boolean) => post(`${baseUrl}/chat/completions`, { Authorization: `Bearer ${key}` }, {
          model, messages: history, tools: tools.map((t) => ({ type: 'function', function: t })), max_completion_tokens: 2048,
          ...(name === 'openai' ? { store: false } : {}), // OpenAI only: do not keep the conversation
        }, signal, last)
        // Rate limits are per model, so when one is used up the next in the list takes over.
        let res: any
        for (; ;) {
          try { res = await ask(models[at], at === models.length - 1); break } catch (e) { if (!(e instanceof ProviderError && e.status === 429) || at === models.length - 1) throw e; at++ }
        }
        const msg = res.choices?.[0]?.message
        if (!msg) throw new ProviderError('AI provider returned no content')
        // Only standard fields go back: some services reject their own extras, such as reasoning.
        history.push({ role: 'assistant', content: msg.content ?? null, ...(msg.tool_calls?.length ? { tool_calls: msg.tool_calls } : {}) })
        return {
          text: (msg.content ?? '').trim(), raw: msg,
          toolCalls: (msg.tool_calls ?? []).map((c: any) => { let args: unknown = null; try { args = JSON.parse(c.function.arguments || '{}') } catch { /* rejected by validation */ } return { id: c.id, name: c.function.name, args } }),
        }
      },
    }
  },
})
export const groq = chatCompletions('groq')
export const openai = chatCompletions('openai')

export function availableProviders() {
  const ready = (p: { key?: string; models: string[] }) => Boolean(p.key && p.models.length)
  return { groq: ready(env.ai.groq), gemini: Boolean(env.ai.geminiKey), openai: ready(env.ai.openai) }
}
/** Providers to try in order. An empty list means the built-in engine answers. */
export function selectProviders(setting: AiSettings['provider']): Provider[] {
  const on = availableProviders()
  if (setting === 'builtin') return []
  const all = [groq, gemini, openai]
  const order = [...all.filter((p) => p.name === setting), ...all.filter((p) => p.name !== setting)]
  return order.filter((p) => on[p.name])
}
