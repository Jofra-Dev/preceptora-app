import { afterEach, describe, expect, it } from 'vitest'
import { describeSchema, parseOutput, safePrefix, toTextMessages, toolCatalog } from './act.ts'
import { ChatGptProvider } from './chatgpt.ts'
import { setFetch } from './http.ts'
import type { ProviderConfig, StreamEvent } from './types.ts'
import { LLMError } from './types.ts'
import { TOOL_SPECS } from '../agent/tools.ts'

afterEach(() => setFetch(null))

describe('protocolo <act>', () => {
  it('le uma chamada e deixa o texto visivel', () => {
    const { visible, calls } = parseOutput('Vou criar a prova.\n<act>{"name":"learn_quiz","arguments":{"topic":"x"}}</act>')
    expect(visible).toBe('Vou criar a prova.')
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ name: 'learn_quiz', args: { topic: 'x' } })
    expect(calls[0].argsError).toBeUndefined()
  })

  it('aceita [act], &lt;act&gt;, <tool_call>, cerca de codigo e argumentos como texto JSON', () => {
    for (const body of [
      '[act]{"name":"a","arguments":{"n":1}}[/act]',
      '&lt;act&gt;{"name":"a","arguments":{"n":1}}&lt;/act&gt;',
      '<tool_call>{"name":"a","args":{"n":1}}</tool_call>',
      '<act>```json\n{"name":"a","arguments":{"n":1}}\n```</act>',
      '<act>{"name":"a","arguments":"{\\"n\\":1}"}</act>',
    ]) expect(parseOutput(body).calls[0], body).toMatchObject({ name: 'a', args: { n: 1 } })
  })

  it('varias chamadas no mesmo turno; simbolos estranhos no inicio sao ignorados', () => {
    const { visible, calls } = parseOutput('⟂ Ok.<act>{"name":"a","arguments":{}}</act><act>{"name":"b","arguments":{}}</act>')
    expect(calls.map((c) => c.name)).toEqual(['a', 'b'])
    expect(visible).toBe('Ok.')
  })

  it('JSON quebrado e tag sem fechar viram erro para o modelo corrigir', () => {
    const broken = parseOutput('<act>{"name":"learn_quiz","arguments":{"a":}</act>')
    expect(broken.calls[0].name).toBe('learn_quiz')
    expect(broken.calls[0].argsError).toMatch(/invalid call/)
    const cut = parseOutput('Vamos la <act>{"name":"learn_quiz","arguments":{"topic":"x"')
    expect(cut.visible).toBe('Vamos la')
    expect(cut.calls[0].argsError).toMatch(/incomplete/)
  })

  it('nao mostra a tag nem o comeco dela enquanto o texto chega', () => {
    expect(safePrefix('Vou criar', true)).toBe('Vou criar')
    expect(safePrefix('Vou criar <ac', true)).toBe('Vou criar ')
    expect(safePrefix('Vou criar <', true)).toBe('Vou criar ')
    expect(safePrefix('Vou criar <act>{"na', true)).toBe('Vou criar ')
    expect(safePrefix('1 < 2 e 3 > 2', true)).toBe('1 < 2 e 3 > 2')
    expect(safePrefix('<act>', false)).toBe('<act>')
  })

  it('historico em texto: resultados viram mensagens do usuario e papeis iguais se juntam', () => {
    const out = toTextMessages([
      { role: 'user', content: 'oi' },
      { role: 'assistant', content: 'ok', toolCalls: [{ id: 'a', name: 'x', args: { n: 1 } }] },
      { role: 'tool', toolCallId: 'a', name: 'x', content: 'r </act_result> fim' },
      { role: 'user', content: 'e agora?' },
    ])
    expect(out.map((m) => m.role)).toEqual(['user', 'assistant', 'user'])
    expect(out[1].content).toBe('ok\n<act>{"name":"x","arguments":{"n":1}}</act>')
    expect(out[2].content).toContain('<act_result id="a" name="x" status="ok">')
    expect(out[2].content).toContain('</ act_result>') // o resultado nao consegue fechar a tag antes da hora
    expect(out[2].content).toContain('e agora?')
  })

  it('catalogo mostra o formato dos parametros aninhados das ferramentas reais', () => {
    expect(describeSchema({ type: 'array', items: { type: 'object', properties: { q: { type: 'string' }, answer: { type: 'integer' } }, required: ['q'] } }))
      .toBe('{q*: string, answer: integer}[]')
    const text = toolCatalog(TOOL_SPECS)
    expect(text).toContain('learn_quiz(')
    expect(text).toMatch(/questions\*: \{q\*: string, options\*: string\[\], answer\*: integer/)
  })
})

const cfg: ProviderConfig = { id: 'chatgpt', kind: 'chatgpt', label: 'ChatGPT', baseUrl: 'https://api.openai.com/v1', model: 'gpt-x', keyOptional: true }
const enc = new TextEncoder()
function sseBody(events: object[], chunk = 11): Response {
  const bytes = enc.encode(events.map((e) => `data: ${JSON.stringify(e)}`).join('\n\n') + '\n\n')
  return new Response(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += chunk) c.enqueue(bytes.slice(i, i + chunk)); c.close() } }),
    { headers: { 'Content-Type': 'text/event-stream' } })
}
const tokens = { accessToken: async () => 'tok-123' }
const delta = (t: string) => ({ type: 'response.output_text.delta', delta: t })
async function run(p: ChatGptProvider, tools = TOOL_SPECS.slice(0, 2)) {
  const evs: StreamEvent[] = []
  for await (const e of p.stream({ system: 'sys', messages: [{ role: 'user', content: 'oi' }], tools, model: 'gpt-x' })) evs.push(e)
  return evs
}

describe('provedor ChatGPT', () => {
  it('envia o formato da API Responses: instructions, input em texto, store false, stream true, bearer', async () => {
    let seen: { url: string; init: RequestInit } | null = null
    setFetch(async (url, init) => {
      seen = { url: String(url), init: init as RequestInit }
      return sseBody([delta('Ola!'), { type: 'response.completed' }])
    })
    await run(new ChatGptProvider(cfg, tokens))
    expect(seen!.url).toBe('https://api.openai.com/v1/responses')
    expect((seen!.init.headers as Record<string, string>).Authorization).toBe('Bearer tok-123')
    const body = JSON.parse(String(seen!.init.body))
    expect(body).toMatchObject({ model: 'gpt-x', store: false, stream: true, input: [{ role: 'user', content: 'oi' }] })
    expect(body.instructions).toContain('sys')
    expect(body.instructions).toContain('How to call tools')
    expect(body.instructions).toContain('learn_status(')
    for (const banned of ['temperature', 'max_output_tokens', 'previous_response_id', 'tools', 'user']) expect(body).not.toHaveProperty(banned)
  })

  it('sem ferramentas nao ensina o protocolo', async () => {
    let body: Record<string, string> = {}
    setFetch(async (_u, init) => {
      body = JSON.parse(String((init as RequestInit).body))
      return sseBody([delta('Oi'), { type: 'response.completed' }])
    })
    const evs = await run(new ChatGptProvider(cfg, tokens), [])
    expect(body.instructions).toBe('sys')
    expect(evs.at(-1)).toMatchObject({ kind: 'done', content: 'Oi', stop: 'stop' })
  })

  it('mostra o texto aos poucos, esconde a tag e devolve a chamada de ferramenta', async () => {
    setFetch(async () => sseBody([
      delta('Vou '), delta('criar. <a'), delta('ct>{"name":"learn_quiz",'), delta('"arguments":{"topic":"x","questions":[]}}'), delta('</act>'), { type: 'response.completed' },
    ], 7))
    const evs = await run(new ChatGptProvider(cfg, tokens))
    const shown = evs.filter((e) => e.kind === 'text').map((e) => (e as { text: string }).text).join('')
    expect(shown).toBe('Vou criar. ')
    expect(shown).not.toContain('<')
    const done = evs.at(-1)
    expect(done).toMatchObject({ kind: 'done', content: 'Vou criar.', stop: 'tool_calls' })
    expect(done?.kind === 'done' && done.toolCalls[0]).toMatchObject({ name: 'learn_quiz', args: { topic: 'x', questions: [] } })
  })

  it('erros: falha da resposta, limite do plano, token invalido e fluxo cortado', async () => {
    const p = new ChatGptProvider(cfg, tokens)
    setFetch(async () => sseBody([delta('x'), { type: 'response.failed', response: { error: { message: 'model overloaded' } } }]))
    expect((await run(p).catch((e) => e)).message).toMatch(/model overloaded/)
    setFetch(async () => sseBody([delta('x')]))
    expect((await run(p).catch((e) => e)).message).toMatch(/ended before completion/)
    setFetch(async () => new Response(JSON.stringify({ error: { message: 'usage cap reached' } }), { status: 429 }))
    const limit = await run(p).catch((e) => e)
    expect(limit).toBeInstanceOf(LLMError)
    expect(limit.message).toMatch(/429.*limite de uso.*usage cap reached/)
    const expired = new ChatGptProvider(cfg, { accessToken: async () => { throw new Error('Your ChatGPT connection has expired. Sign in again in Settings.') } })
    const err = await run(expired).catch((e) => e)
    expect(err.status).toBe(401)
    expect(err.message).toMatch(/Sign in again/)
  })

  it('lista so os modelos visiveis e, sem modelo escolhido, usa o primeiro', async () => {
    let urls: string[] = []
    setFetch(async (url) => {
      urls.push(String(url))
      if (String(url).endsWith('/models')) return new Response(JSON.stringify({ models: [{ slug: 'hidden', visibility: 'hide' }, { slug: 'gpt-a', visibility: 'list' }, { slug: 'gpt-b', visibility: 'list' }] }))
      return sseBody([delta('ok'), { type: 'response.completed' }])
    })
    const p = new ChatGptProvider(cfg, tokens)
    expect(await p.listModels()).toEqual(['gpt-a', 'gpt-b'])
    urls = []
    const evs: StreamEvent[] = []
    for await (const e of p.stream({ system: 's', messages: [{ role: 'user', content: 'x' }], tools: [], model: '' })) evs.push(e)
    expect(urls).toEqual(['https://api.openai.com/v1/models', 'https://api.openai.com/v1/responses'])
  })
})
