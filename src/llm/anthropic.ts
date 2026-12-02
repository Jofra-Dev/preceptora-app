// Provedor da API da Anthropic (Messages com streaming e ferramentas).

import type { ToolCall } from '../core/db.ts'
import { doFetch, failure, networkError, sse } from './http.ts'
import type { ChatMsg, Provider, ProviderConfig, StreamEvent, StreamOptions } from './types.ts'
import { LLMError } from './types.ts'

export function toAnthropicMessages(messages: ChatMsg[]): unknown[] {
  const out: { role: 'user' | 'assistant'; content: unknown[] }[] = []
  const push = (role: 'user' | 'assistant', block: unknown) => {
    const last = out[out.length - 1]
    if (last && last.role === role) last.content.push(block) // resultados de varias ferramentas seguidas vao na mesma mensagem
    else out.push({ role, content: [block] })
  }
  for (const m of messages) {
    if (m.role === 'user') push('user', { type: 'text', text: m.content })
    else if (m.role === 'assistant') {
      if (m.content) push('assistant', { type: 'text', text: m.content })
      for (const c of m.toolCalls ?? []) push('assistant', { type: 'tool_use', id: c.id, name: c.name, input: c.args ?? {} })
    } else push('user', { type: 'tool_result', tool_use_id: m.toolCallId, content: m.content, is_error: !!m.isError })
  }
  return out
}

export class AnthropicProvider implements Provider {
  config: ProviderConfig
  private key: string
  constructor(config: ProviderConfig, key: string) {
    this.config = config
    this.key = key
  }

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      'x-api-key': this.key,
      'anthropic-version': '2023-06-01',
      // a chave e do proprio usuario e fica so no aparelho
      'anthropic-dangerous-direct-browser-access': 'true',
    }
  }
  private url(path: string): string {
    return this.config.baseUrl.replace(/\/+$/, '') + path
  }

  async listModels(): Promise<string[]> {
    let res: Response
    try {
      res = await doFetch(this.url('/v1/models?limit=100'), { headers: this.headers() })
    } catch (e) {
      throw networkError(e, this.config.label)
    }
    if (!res.ok) throw await failure(res, this.config.label)
    const j = (await res.json()) as { data?: { id: string }[] }
    return (j.data ?? []).map((m) => m.id)
  }

  async *stream(o: StreamOptions): AsyncGenerator<StreamEvent> {
    const body: Record<string, unknown> = {
      model: o.model, max_tokens: o.maxTokens ?? 4096, system: o.system, messages: toAnthropicMessages(o.messages), stream: true,
    }
    if (o.tools.length) body.tools = o.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }))
    let res: Response
    try {
      res = await doFetch(this.url('/v1/messages'), { method: 'POST', headers: this.headers(), body: JSON.stringify(body), signal: o.signal })
    } catch (e) {
      throw networkError(e, this.config.label)
    }
    if (!res.ok) throw await failure(res, this.config.label)

    let content = ''
    let stopReason = ''
    const usage: { input?: number; output?: number } = {}
    const blocks = new Map<number, { id: string; name: string; json: string }>()
    try {
      for await (const { data } of sse(res, o.signal)) {
        let j: Record<string, any>
        try {
          j = JSON.parse(data)
        } catch {
          continue
        }
        switch (j.type) {
          case 'message_start':
            usage.input = j.message?.usage?.input_tokens
            break
          case 'content_block_start':
            if (j.content_block?.type === 'tool_use') blocks.set(j.index, { id: j.content_block.id, name: j.content_block.name, json: '' })
            break
          case 'content_block_delta':
            if (j.delta?.type === 'text_delta' && j.delta.text) {
              content += j.delta.text
              yield { kind: 'text', text: j.delta.text }
            } else if (j.delta?.type === 'input_json_delta') {
              const b = blocks.get(j.index)
              if (b) b.json += j.delta.partial_json ?? ''
            }
            break
          case 'message_delta':
            if (j.delta?.stop_reason) stopReason = j.delta.stop_reason
            if (j.usage?.output_tokens !== undefined) usage.output = j.usage.output_tokens
            break
          case 'error':
            throw new LLMError(`${this.config.label}: ${j.error?.message ?? JSON.stringify(j.error)}`, undefined, j.error?.type === 'overloaded_error')
        }
      }
    } catch (e) {
      throw networkError(e, this.config.label)
    }
    const toolCalls: ToolCall[] = [...blocks.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, b]) => {
        const call: ToolCall = { id: b.id, name: b.name, args: {} }
        try {
          const parsed = b.json.trim() ? JSON.parse(b.json) : {}
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) call.args = parsed
          else call.argsError = 'input must be a JSON object'
        } catch (err) {
          call.argsError = `invalid tool call input (${(err as Error).message}). Send valid JSON.`
        }
        return call
      })
    const stop = toolCalls.length ? 'tool_calls' : stopReason === 'max_tokens' ? 'length' : stopReason === 'end_turn' || !stopReason ? 'stop' : 'other'
    yield { kind: 'done', content, toolCalls, stop, usage }
  }
}
