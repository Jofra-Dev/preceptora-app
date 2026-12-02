// HTTP e leitura de SSE compartilhados pelos provedores.

import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { Aborted, LLMError } from './types.ts'

export type FetchFn = typeof fetch
let impl: FetchFn | null = null
/** Permite trocar o fetch (testes). */
export function setFetch(fn: FetchFn | null): void {
  impl = fn
}

/**
 * Alternativa no Android: alguns provedores nao liberam chamadas vindas de um WebView (CORS). Nesse caso a chamada
 * vai pelo HTTP nativo do aparelho. Perde o texto aparecendo aos poucos (a resposta chega inteira), mas funciona.
 */
async function nativeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const headers: Record<string, string> = {}
  new Headers(init?.headers).forEach((v, k) => (headers[k] = v))
  let data: unknown = init?.body ?? undefined
  if (typeof data === 'string' && /json/i.test(headers['content-type'] ?? '')) {
    try {
      data = JSON.parse(data)
    } catch {
      /* envia como texto */
    }
  } else if (typeof data === 'string' && /x-www-form-urlencoded/i.test(headers['content-type'] ?? '')) {
    data = Object.fromEntries(new URLSearchParams(data)) // o HTTP nativo codifica o formulario a partir do objeto
  }
  const res = await CapacitorHttp.request({
    url: typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    method: init?.method ?? 'GET', headers, data, responseType: 'text',
  })
  const body = typeof res.data === 'string' ? res.data : JSON.stringify(res.data)
  return new Response(body, { status: res.status, headers: res.headers as HeadersInit })
}

export const doFetch: FetchFn = async (input, init) => {
  if (impl) return impl(input, init)
  try {
    return await globalThis.fetch(input, init)
  } catch (e) {
    if (!Capacitor.isNativePlatform() || init?.signal?.aborted || (e instanceof DOMException && e.name === 'AbortError')) throw e
    return nativeFetch(input, init)
  }
}

const HINTS: Record<number, string> = {
  400: 'pedido invalido (verifique o modelo)', 401: 'chave de API invalida ou ausente', 402: 'sem creditos na conta do provedor',
  403: 'acesso negado a este modelo ou recurso', 404: 'modelo ou endereco nao encontrado', 408: 'o provedor demorou demais',
  413: 'conversa grande demais para o modelo', 429: 'limite de uso do provedor atingido',
}

export async function failure(res: Response, service: string): Promise<LLMError> {
  let detail = ''
  try {
    const raw = await res.text()
    try {
      const j = JSON.parse(raw)
      detail = j?.error?.message ?? j?.message ?? j?.error ?? raw
      if (typeof detail !== 'string') detail = JSON.stringify(detail)
    } catch {
      detail = raw
    }
  } catch {
    /* sem corpo */
  }
  const hint = HINTS[res.status] ?? (res.status >= 500 ? 'o provedor esta com problemas' : '')
  return new LLMError(`${service} respondeu HTTP ${res.status}` + (hint ? ` (${hint})` : '') + (detail ? `: ${detail.slice(0, 300)}` : ''), res.status,
    res.status === 429 || res.status >= 500)
}

export function networkError(e: unknown, service: string): Error {
  if (e instanceof Aborted) return e
  if (e instanceof DOMException && e.name === 'AbortError') return new Aborted()
  const msg = e instanceof Error ? e.message : String(e)
  return new LLMError(`Nao consegui falar com ${service}: ${msg}. Verifique a internet, o endereco e se o provedor aceita chamadas do app.`, undefined, true)
}

/** Le um corpo SSE e devolve cada `data:` (ja sem o prefixo). Ignora comentarios e linhas vazias. */
export async function* sse(res: Response, signal?: AbortSignal): AsyncGenerator<{ event?: string; data: string }> {
  if (!res.body) throw new LLMError('O provedor nao enviou corpo na resposta.')
  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  let event: string | undefined
  try {
    while (true) {
      if (signal?.aborted) throw new Aborted()
      const { done, value } = await reader.read()
      if (done) break
      buf += dec.decode(value, { stream: true })
      let nl: number
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).replace(/\r$/, '')
        buf = buf.slice(nl + 1)
        if (!line) {
          event = undefined
        } else if (line.startsWith('event:')) event = line.slice(6).trim()
        else if (line.startsWith('data:')) yield { event, data: line.slice(5).trim() }
      }
    }
    const last = buf.trim()
    if (last.startsWith('data:')) yield { event, data: last.slice(5).trim() }
  } finally {
    reader.cancel().catch(() => {})
  }
}
