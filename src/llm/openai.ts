// Provedor compativel com a API da OpenAI (/chat/completions com streaming e ferramentas).
// Serve para OpenAI, OpenRouter, Gemini (endpoint compativel), Groq, DeepSeek, Ollama, LM Studio e qualquer servidor parecido.

import type { ToolCall } from '../core/db.ts'
import { doFetch, failure, networkError, sse } from './http.ts'
import type { ChatMsg, Provider, ProviderConfig, StreamEvent, StreamOptions, ToolSpec } from './types.ts'
import { Aborted, LLMError } from './types.ts'

export function toOpenAiMessages(system: string, messages: ChatMsg[]): unknown[] {
  const out: unknown[] = []
  if (system.trim()) out.push({ role: 'system', content: system })
  for (const m of messages) {
    if (m.role === 'user') out.push({ role: 'user', content: m.content })
    else if (m.role === 'assistant') {
      const msg: Record<string, unknown> = { role: 'assistant', content: m.content || (m.toolCalls?.length ? null : '') }
      if (m.toolCalls?.length) {
        msg.tool_calls = m.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args ?? {}) } }))
      }
      out.push(msg)
    } else out.push({ role: 'tool', tool_call_id: m.toolCallId, content: m.content })
  }
  return out
}

export function toOpenAiTools(tools: ToolSpec[]): unknown[] {
  return tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }))
}

interface PartialCall {
  id: string
  name: string
  args: string
}

export class OpenAiProvider implements Provider {
  config: ProviderConfig
  private key: string
  constructor(config: ProviderConfig, key: string) {
    this.config = config
    this.key = key
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' }
    if (this.key) h.Authorization = `Bearer ${this.key}`
    if (this.config.baseUrl.includes('openrouter.ai')) h['X-Title'] = 'Preceptora'
    return h
  }

  private url(path: string): string {
    return this.config.baseUrl.replace(/\/+$/, '') + path
  }

  async listModels(): Promise<string[]> {
    let res: Response
    try {
      res = await doFetch(this.url('/models'), { headers: this.headers() })
    } catch (e) {
      throw networkError(e, this.config.label)
    }
    if (!res.ok) throw await failure(res, this.config.label)
    const j = (await res.json()) as { data?: { id: string }[] }
    return (j.data ?? []).map((m) => m.id).sort()
  }

  /** Embeddings (/embeddings): um vetor por texto, na mesma ordem. Nem todo provedor tem (Anthropic, Groq e DeepSeek nao). */
  async embed(inputs: string[], model: string, signal?: AbortSignal): Promise<number[][]> {
    let res: Response
    try {
      res = await doFetch(this.url('/embeddings'), { method: 'POST', headers: this.headers(), body: JSON.stringify({ model, input: inputs }), signal })
    } catch (e) {
      throw networkError(e, this.config.label)
    }
    if (!res.ok) throw await failure(res, this.config.label)
    const j = (await res.json()) as { data?: { index?: number; embedding?: number[] }[] }
    const rows = [...(j.data ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    if (rows.length !== inputs.length || rows.some((r) => !Array.isArray(r.embedding) || !r.embedding.length)) {
      throw new LLMError(`${this.config.label} devolveu embeddings inesperados (modelo "${model}"). Confira o nome do modelo.`)
    }
    return rows.map((r) => r.embedding as number[])
  }

  async *stream(o: StreamOptions): AsyncGenerator<StreamEvent> {
    const body: Record<string, unknown> = {
      model: o.model, messages: toOpenAiMessages(o.system, o.messages), stream: true, stream_options: { include_usage: true },
    }
    if (o.tools.length) body.tools = toOpenAiTools(o.tools)
    if (o.maxTokens) body.max_tokens = o.maxTokens
    let res: Response
    try {
      res = await doFetch(this.url('/chat/completions'), { method: 'POST', headers: this.headers(), body: JSON.stringify(body), signal: o.signal })
    } catch (e) {
      throw networkError(e, this.config.label)
    }
    if (!res.ok) throw await failure(res, this.config.label)

    let content = ''
    let finish: string | null = null
    let usage: { input?: number; output?: number } | undefined
    const calls = new Map<number, PartialCall>()
    try {
      for await (const { data } of sse(res, o.signal)) {
        if (data === '[DONE]') break
        let j: Record<string, any>
        try {
          j = JSON.parse(data)
        } catch {
          continue
        }
        if (j.error) throw new LLMError(`${this.config.label}: ${j.error.message ?? JSON.stringify(j.error)}`)
        if (j.usage) usage = { input: j.usage.prompt_tokens, output: j.usage.completion_tokens }
        const choice = j.choices?.[0]
        if (!choice) continue
        const d = choice.delta ?? {}
        if (typeof d.content === 'string' && d.content) {
          content += d.content
          yield { kind: 'text', text: d.content }
        }
        for (const tc of d.tool_calls ?? []) {
          const i = tc.index ?? 0
          const cur = calls.get(i) ?? { id: '', name: '', args: '' }
          if (tc.id) cur.id = tc.id
          if (tc.function?.name) cur.name += tc.function.name
          if (tc.function?.arguments) cur.args += tc.function.arguments
          calls.set(i, cur)
        }
        if (choice.finish_reason) finish = choice.finish_reason
      }
    } catch (e) {
      throw networkError(e, this.config.label)
    }
    const toolCalls: ToolCall[] = [...calls.entries()]
      .sort((a, b) => a[0] - b[0])
      .filter(([, c]) => c.name)
      .map(([i, c]) => {
        const call: ToolCall = { id: c.id || `call_${i}_${Math.random().toString(36).slice(2, 8)}`, name: c.name, args: {} }
        try {
          const parsed = c.args.trim() ? JSON.parse(c.args) : {}
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) call.args = parsed
          else call.argsError = 'arguments must be a JSON object'
        } catch (err) {
          call.argsError = `invalid tool call arguments (${(err as Error).message}). Send valid JSON.`
        }
        return call
      })
    const stop = toolCalls.length ? 'tool_calls' : finish === 'length' ? 'length' : finish === 'stop' || finish === null ? 'stop' : 'other'
    yield { kind: 'done', content, toolCalls, stop, usage }
  }
}

export { Aborted }
