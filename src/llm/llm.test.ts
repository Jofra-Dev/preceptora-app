import { afterEach, describe, expect, it } from 'vitest'
import { AnthropicProvider, toAnthropicMessages } from './anthropic.ts'
import { setFetch } from './http.ts'
import { OpenAiProvider, toOpenAiMessages } from './openai.ts'
import { PRESETS } from './presets.ts'
import type { ProviderConfig, StreamEvent } from './types.ts'
import { Aborted, LLMError } from './types.ts'

const enc = new TextEncoder()
/** Resposta SSE em pedacos arbitrarios (para exercitar a remontagem entre blocos). */
function sseResponse(lines: string[], chunk = 17, status = 200): Response {
  const bytes = enc.encode(lines.join('\n') + '\n\n')
  const stream = new ReadableStream({
    start(c) {
      for (let i = 0; i < bytes.length; i += chunk) c.enqueue(bytes.slice(i, i + chunk))
      c.close()
    },
  })
  return new Response(stream, { status, headers: { 'Content-Type': 'text/event-stream' } })
}
const data = (o: unknown) => `data: ${JSON.stringify(o)}`

async function collect(gen: AsyncGenerator<StreamEvent>) {
  const events: StreamEvent[] = []
  for await (const e of gen) events.push(e)
  const done = events.at(-1)
  if (done?.kind !== 'done') throw new Error('sem evento final')
  return { text: events.filter((e) => e.kind === 'text').map((e) => (e as { text: string }).text).join(''), done }
}

const openaiCfg: ProviderConfig = { id: 'x', kind: 'openai', label: 'Teste', baseUrl: 'https://api.test/v1/', model: 'm' }
const anthCfg: ProviderConfig = { id: 'a', kind: 'anthropic', label: 'Claude', baseUrl: 'https://api.anthropic.test', model: 'm' }
const base = { system: 'sys', messages: [{ role: 'user' as const, content: 'oi' }], tools: [], model: 'm' }

afterEach(() => setFetch(null))

describe('provedor compativel com OpenAI', () => {
  it('junta texto em fluxo e devolve uso', async () => {
    setFetch(async () => sseResponse([
      data({ choices: [{ delta: { content: 'Hel' } }] }), data({ choices: [{ delta: { content: 'lo!' }, finish_reason: 'stop' }] }),
      data({ choices: [], usage: { prompt_tokens: 5, completion_tokens: 2 } }), 'data: [DONE]',
    ]))
    const { text, done } = await collect(new OpenAiProvider(openaiCfg, 'k').stream(base))
    expect(text).toBe('Hello!')
    expect(done).toMatchObject({ content: 'Hello!', stop: 'stop', usage: { input: 5, output: 2 }, toolCalls: [] })
  })

  it('monta chamadas de ferramenta enviadas em pedacos', async () => {
    setFetch(async () => sseResponse([
      data({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'learn_quiz', arguments: '{"topic":"Pa' } }] } }] }),
      data({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'st","questions":[]}' } }] } }] }),
      data({ choices: [{ delta: { tool_calls: [{ index: 1, id: 'c2', function: { name: 'learn_status', arguments: '' } }] }, finish_reason: 'tool_calls' }] }),
      'data: [DONE]',
    ], 9))
    const { done } = await collect(new OpenAiProvider(openaiCfg, 'k').stream({ ...base, tools: [{ name: 'learn_quiz', description: 'd', parameters: { type: 'object', properties: {} } }] }))
    expect(done.kind === 'done' && done.stop).toBe('tool_calls')
    expect(done.kind === 'done' && done.toolCalls).toEqual([
      { id: 'c1', name: 'learn_quiz', args: { topic: 'Past', questions: [] } },
      { id: 'c2', name: 'learn_status', args: {} },
    ])
  })

  it('JSON de argumentos quebrado vira erro para o modelo corrigir', async () => {
    setFetch(async () => sseResponse([data({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'x', arguments: '{"a":' } }] }, finish_reason: 'tool_calls' }] }), 'data: [DONE]']))
    const { done } = await collect(new OpenAiProvider(openaiCfg, 'k').stream(base))
    expect(done.kind === 'done' && done.toolCalls[0].argsError).toMatch(/invalid tool call arguments/)
  })

  it('envia cabecalhos, corpo e historico com ferramentas no formato certo', async () => {
    let seen: { url: string; init: RequestInit } | null = null
    setFetch(async (url, init) => {
      seen = { url: String(url), init: init as RequestInit }
      return sseResponse([data({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }), 'data: [DONE]'])
    })
    const messages = [
      { role: 'user' as const, content: 'faz uma prova' },
      { role: 'assistant' as const, content: '', toolCalls: [{ id: 'c1', name: 'learn_quiz', args: { topic: 'x' } }] },
      { role: 'tool' as const, toolCallId: 'c1', name: 'learn_quiz', content: 'criada' },
    ]
    await collect(new OpenAiProvider(openaiCfg, 'sk-123').stream({ ...base, messages, maxTokens: 500 }))
    expect(seen!.url).toBe('https://api.test/v1/chat/completions')
    expect((seen!.init.headers as Record<string, string>).Authorization).toBe('Bearer sk-123')
    const body = JSON.parse(String(seen!.init.body))
    expect(body.stream).toBe(true)
    expect(body.max_tokens).toBe(500)
    expect(body.messages[0]).toEqual({ role: 'system', content: 'sys' })
    expect(body.messages[2].tool_calls[0]).toEqual({ id: 'c1', type: 'function', function: { name: 'learn_quiz', arguments: '{"topic":"x"}' } })
    expect(body.messages[3]).toEqual({ role: 'tool', tool_call_id: 'c1', content: 'criada' })
    expect(toOpenAiMessages('', [{ role: 'user', content: 'a' }])).toEqual([{ role: 'user', content: 'a' }]) // sem system vazio
  })

  it('sem chave (servidor local) nao envia Authorization', async () => {
    let headers: Record<string, string> = {}
    setFetch(async (_u, init) => {
      headers = (init as RequestInit).headers as Record<string, string>
      return sseResponse(['data: [DONE]'])
    })
    await collect(new OpenAiProvider(openaiCfg, '').stream(base))
    expect(headers.Authorization).toBeUndefined()
  })

  it('erros de HTTP trazem dica e a mensagem do provedor', async () => {
    setFetch(async () => new Response(JSON.stringify({ error: { message: 'Incorrect API key provided' } }), { status: 401 }))
    const err = await collect(new OpenAiProvider(openaiCfg, 'k').stream(base)).catch((e) => e)
    expect(err).toBeInstanceOf(LLMError)
    expect(err.message).toMatch(/HTTP 401.*chave de API invalida.*Incorrect API key/)
    expect(err.retryable).toBe(false)
    setFetch(async () => new Response('x', { status: 429 }))
    expect((await collect(new OpenAiProvider(openaiCfg, 'k').stream(base)).catch((e) => e)).retryable).toBe(true)
  })

  it('falha de rede vira mensagem clara e cancelar vira Aborted', async () => {
    setFetch(async () => {
      throw new TypeError('Failed to fetch')
    })
    expect((await collect(new OpenAiProvider(openaiCfg, 'k').stream(base)).catch((e) => e)).message).toMatch(/Nao consegui falar com Teste/)
    setFetch(async () => {
      throw new DOMException('x', 'AbortError')
    })
    expect(await collect(new OpenAiProvider(openaiCfg, 'k').stream(base)).catch((e) => e)).toBeInstanceOf(Aborted)
  })

  it('lista de modelos', async () => {
    setFetch(async () => new Response(JSON.stringify({ data: [{ id: 'b' }, { id: 'a' }] })))
    expect(await new OpenAiProvider(openaiCfg, 'k').listModels()).toEqual(['a', 'b'])
  })
})

describe('provedor Anthropic', () => {
  it('texto, ferramenta e parada', async () => {
    setFetch(async () => sseResponse([
      'event: message_start', data({ type: 'message_start', message: { usage: { input_tokens: 11 } } }),
      'event: content_block_start', data({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }),
      data({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Vamos ' } }),
      data({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'la.' } }),
      data({ type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'tu1', name: 'learn_quiz' } }),
      data({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"topic":' } }),
      data({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '"Past"}' } }),
      data({ type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 30 } }), data({ type: 'message_stop' }),
    ], 13))
    const { text, done } = await collect(new AnthropicProvider(anthCfg, 'k').stream(base))
    expect(text).toBe('Vamos la.')
    expect(done).toMatchObject({ stop: 'tool_calls', usage: { input: 11, output: 30 }, toolCalls: [{ id: 'tu1', name: 'learn_quiz', args: { topic: 'Past' } }] })
  })

  it('mensagens: resultados seguidos de ferramenta ficam na mesma mensagem do usuario', () => {
    const out = toAnthropicMessages([
      { role: 'user', content: 'oi' },
      { role: 'assistant', content: 'ok', toolCalls: [{ id: 'a', name: 'x', args: {} }, { id: 'b', name: 'y', args: { n: 1 } }] },
      { role: 'tool', toolCallId: 'a', name: 'x', content: 'r1' },
      { role: 'tool', toolCallId: 'b', name: 'y', content: 'r2', isError: true },
    ]) as { role: string; content: { type: string }[] }[]
    expect(out.map((m) => m.role)).toEqual(['user', 'assistant', 'user'])
    expect(out[1].content.map((b) => b.type)).toEqual(['text', 'tool_use', 'tool_use'])
    expect(out[2].content).toEqual([
      { type: 'tool_result', tool_use_id: 'a', content: 'r1', is_error: false },
      { type: 'tool_result', tool_use_id: 'b', content: 'r2', is_error: true },
    ])
  })

  it('envia o cabecalho de acesso direto do navegador e o system', async () => {
    let seen: RequestInit = {}
    setFetch(async (_u, init) => {
      seen = init as RequestInit
      return sseResponse([data({ type: 'message_delta', delta: { stop_reason: 'end_turn' } })])
    })
    await collect(new AnthropicProvider(anthCfg, 'sk-ant').stream(base))
    const h = seen.headers as Record<string, string>
    expect(h['x-api-key']).toBe('sk-ant')
    expect(h['anthropic-dangerous-direct-browser-access']).toBe('true')
    expect(JSON.parse(String(seen.body)).system).toBe('sys')
  })

  it('erro enviado no meio do fluxo', async () => {
    setFetch(async () => sseResponse([data({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } })]))
    const err = await collect(new AnthropicProvider(anthCfg, 'k').stream(base)).catch((e) => e)
    expect(err.message).toMatch(/Overloaded/)
    expect(err.retryable).toBe(true)
  })
})

describe('provedores prontos', () => {
  it('ids unicos e enderecos validos', () => {
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length)
    for (const p of PRESETS.filter((x) => x.id !== 'custom' && x.id !== 'local')) expect(() => new URL(p.baseUrl)).not.toThrow()
    expect(PRESETS.find((p) => p.id === 'anthropic')!.kind).toBe('anthropic')
  })
})
