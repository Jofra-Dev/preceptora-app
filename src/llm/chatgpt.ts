// Provedor "ChatGPT" (Sign in with ChatGPT): usa o plano Plus/Pro da propria pessoa pela API Responses.
// Formato de acordo com a documentacao oficial: POST /v1/responses com `instructions`, `input` so de texto (roles user/assistant),
// `store: false` e `stream: true`. Sem function calling nativo: as ferramentas usam o protocolo de texto <act> (ver act.ts).

import type { ToolCall } from '../core/db.ts'
import { PROTOCOL, parseOutput, safePrefix, toTextMessages, toolCatalog } from './act.ts'
import { doFetch, failure, networkError, sse } from './http.ts'
import type { Provider, ProviderConfig, StreamEvent, StreamOptions } from './types.ts'
import { LLMError } from './types.ts'

export interface TokenSource {
  /** Token de acesso valido (renova se preciso). Lanca se a pessoa precisa entrar de novo. */
  accessToken(): Promise<string>
  /** Encaminha chamadas pelo backend local quando o app roda no navegador. */
  request?(path: string, init?: RequestInit): Promise<Response>
}

export class ChatGptProvider implements Provider {
  config: ProviderConfig
  private tokens: TokenSource
  constructor(config: ProviderConfig, tokens: TokenSource) {
    this.config = config
    this.tokens = tokens
  }

  private url(path: string): string {
    return this.config.baseUrl.replace(/\/+$/, '') + path
  }

  private async headers(extra: Record<string, string> = {}): Promise<Record<string, string>> {
    let token: string
    try {
      token = await this.tokens.accessToken()
    } catch (e) {
      throw new LLMError(`ChatGPT: ${(e as Error).message}`, 401)
    }
    return { Authorization: `Bearer ${token}`, ...extra }
  }

  /** Modelos que a conta pode usar (visibility == "list"); o `slug` e o nome para pedir ao modelo. */
  async listModels(): Promise<string[]> {
    const headers = this.tokens.request ? undefined : await this.headers({ Accept: 'application/json' }) // erro de login fora do tratamento de rede
    let res: Response
    try {
      if (this.tokens.request) res = await this.tokens.request('/models', { headers: { Accept: 'application/json' } })
      else res = await doFetch(this.url('/models'), { headers })
    } catch (e) {
      throw networkError(e, this.config.label)
    }
    if (!res.ok) throw await failure(res, this.config.label)
    const body = (await res.json()) as { models?: { slug?: string; visibility?: string }[] }
    if (!Array.isArray(body.models)) throw new LLMError('ChatGPT returned an unexpected model list. Try again.', res.status, true)
    return body.models.filter((m) => m.visibility === 'list' && typeof m.slug === 'string' && m.slug).map((m) => m.slug as string)
  }

  async *stream(o: StreamOptions): AsyncGenerator<StreamEvent> {
    const useTools = o.tools.length > 0
    const instructions = useTools ? `${o.system}\n\n${PROTOCOL}${toolCatalog(o.tools)}` : o.system
    const input = toTextMessages(o.messages)
    if (!input.length) input.push({ role: 'user', content: '(empty)' })
    const model = o.model || (await this.listModels())[0]
    if (!model) throw new LLMError('No model is available on this ChatGPT account. Pick one in Settings.')

    const headers = this.tokens.request ? undefined : await this.headers({ 'Content-Type': 'application/json', Accept: 'text/event-stream' })
    let res: Response
    try {
      const init: RequestInit = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({ model, input, instructions, store: false, stream: true }),
        signal: o.signal,
      }
      res = this.tokens.request
        ? await this.tokens.request('/responses', init)
        : await doFetch(this.url('/responses'), { ...init, headers })
    } catch (e) {
      throw networkError(e, this.config.label)
    }
    if (!res.ok) throw await failure(res, this.config.label)

    let buf = ''
    let emitted = 0
    let completed = false
    let incomplete = false
    try {
      for await (const { data } of sse(res, o.signal)) {
        let ev: Record<string, any>
        try {
          ev = JSON.parse(data)
        } catch {
          continue
        }
        if (ev.type === 'response.output_text.delta' && typeof ev.delta === 'string') {
          buf += ev.delta
          const safe = safePrefix(buf, useTools)
          if (safe.length > emitted) {
            yield { kind: 'text', text: safe.slice(emitted) }
            emitted = safe.length
          }
        } else if (ev.type === 'response.failed' || ev.type === 'error') {
          const d = ev.type === 'response.failed' ? ev.response?.error ?? ev.response : ev.error ?? ev
          throw new LLMError(`${this.config.label}: ${d?.message ?? d?.code ?? 'the response failed'}`, undefined, true)
        } else if (ev.type === 'response.incomplete') {
          incomplete = true
          break
        } else if (ev.type === 'response.completed') {
          completed = true
          break
        }
      }
    } catch (e) {
      throw networkError(e, this.config.label)
    }
    if (!completed && !incomplete) throw new LLMError('The response ended before completion. Try again.', undefined, true)

    const { visible, calls } = useTools ? parseOutput(buf) : { visible: buf.trim(), calls: [] as ToolCall[] }
    yield { kind: 'done', content: visible, toolCalls: calls, stop: calls.length ? 'tool_calls' : incomplete ? 'length' : 'stop' }
  }
}
