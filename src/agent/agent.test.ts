import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import * as db from '../core/db.ts'
import * as L from '../learning/service.ts'
import type { Provider, ProviderConfig, StreamEvent, StreamOptions } from '../llm/types.ts'
import { Aborted } from '../llm/types.ts'
import { announcesAction, runTurn, toChatMessages } from './loop.ts'
import { parseFix, parseTerm, runTool } from './tools.ts'

type Reply = { text?: string; calls?: { id: string; name: string; args: Record<string, unknown>; argsError?: string }[]; abort?: boolean; stop?: 'stop' | 'length' }

/** Modelo simulado: responde na ordem e guarda o que recebeu em cada passo. */
class Scripted implements Provider {
  config: ProviderConfig = { id: 's', kind: 'openai', label: 'Scripted', baseUrl: '', model: 'm' }
  seen: StreamOptions[] = []
  replies: Reply[]
  constructor(replies: Reply[]) {
    this.replies = replies
  }
  async listModels() {
    return ['m']
  }
  async *stream(o: StreamOptions): AsyncGenerator<StreamEvent> {
    this.seen.push(o)
    const r = this.replies.shift() ?? { text: '' }
    if (r.abort) throw new Aborted()
    if (r.text) yield { kind: 'text', text: r.text }
    yield { kind: 'done', content: r.text ?? '', toolCalls: r.calls ?? [], stop: r.calls?.length ? 'tool_calls' : (r.stop ?? 'stop') }
  }
}

const lang = { target: 'en', targetName: 'English', native: 'pt-BR', nativeName: 'Brazilian Portuguese' }
async function turn(chatId: string, replies: Reply[], signal = new AbortController().signal) {
  const provider = new Scripted(replies)
  const saved: db.StoredMessage[] = []
  const deltas: string[] = []
  const status = await runTurn({ chatId, provider, model: 'm', signal, lang, events: { onMessage: (m) => saved.push(m), onDelta: (t) => deltas.push(t) } })
  return { provider, saved, deltas, status }
}
const quizArgs = { topic: 'Past simple', skill: 'grammar', purpose: 'assessment', questions: [{ q: 'I ___ yesterday', options: ['go', 'went'], answer: 1 }] }

let chatId = ''
beforeEach(async () => {
  await db.resetDb()
  L.setLang(lang)
  chatId = (await db.createChat('t')).id
  await db.addMessage({ chatId, role: 'user', content: 'Hi! Let us start.' })
})

describe('loop do agente', () => {
  it('chama a ferramenta, devolve o resultado ao modelo e termina com texto', async () => {
    const { provider, saved, status } = await turn(chatId, [
      { text: 'Vamos comecar.', calls: [{ id: 'c1', name: 'learn_quiz', args: quizArgs }] },
      { text: 'Responda a prova acima.' },
    ])
    expect(status).toBe('done')
    expect(saved.map((m) => m.role)).toEqual(['assistant', 'tool', 'assistant'])
    expect(saved[1].meta).toMatchObject({ artifact: { type: 'learn' } })
    expect(saved[1].isError).toBeFalsy()
    expect(provider.seen).toHaveLength(2)
    // no 2o passo o modelo recebe o resultado da ferramenta
    const second = provider.seen[1].messages
    expect(second.at(-1)).toMatchObject({ role: 'tool', toolCallId: 'c1' })
    expect(provider.seen[0].system).toContain('NEW LEARNING SESSION')
    expect(provider.seen[0].system).toContain('Brazilian Portuguese')
  })

  it('erro de ferramenta volta para o modelo corrigir, sem derrubar o turno', async () => {
    const bad = { topic: 'X', questions: [{ q: 'q', options: ['a', 'b'], answer: 9 }] }
    const { saved, status } = await turn(chatId, [
      { calls: [{ id: 'c1', name: 'learn_quiz', args: bad }] },
      { calls: [{ id: 'c2', name: 'learn_quiz', args: quizArgs }] },
      { text: 'Pronto, a prova esta no chat.' },
    ])
    expect(status).toBe('done')
    const tools = saved.filter((m) => m.role === 'tool')
    expect(tools[0].isError).toBe(true)
    expect(tools[0].content).toMatch(/answer/)
    expect(tools[1].isError).toBeFalsy()
  })

  it('argumentos quebrados do modelo viram erro de ferramenta', async () => {
    const { saved } = await turn(chatId, [
      { calls: [{ id: 'c1', name: 'learn_quiz', args: {}, argsError: 'invalid tool call arguments (Unexpected end)' }] },
      { text: 'ok' },
    ])
    expect(saved.find((m) => m.role === 'tool')).toMatchObject({ isError: true, content: expect.stringMatching(/invalid tool call/) })
  })

  it('durante a conversa so a ferramenta de encerrar e oferecida', async () => {
    await L.conversationStart(chatId, 'Stand-up', 'Daily with the US team', 'Scrum master')
    const { provider } = await turn(chatId, [{ text: 'Good morning! What did you work on yesterday?' }])
    expect(provider.seen[0].tools.map((t) => t.name)).toEqual(['learn_conversation_end'])
    expect(provider.seen[0].system).toContain('ACTIVE CONVERSATION SESSION')
  })

  it('resposta vazia: pede de novo uma vez e nao grava bolha vazia', async () => {
    const { saved, provider, status } = await turn(chatId, [{ text: '' }, { text: 'Good morning! How was yesterday?' }])
    expect(status).toBe('done')
    expect(provider.seen).toHaveLength(2)
    expect(provider.seen[1].messages.at(-1)).toMatchObject({ role: 'user', content: expect.stringContaining('empty') })
    expect(saved.map((m) => m.content)).toEqual(['Good morning! How was yesterday?'])
    // duas vazias seguidas: termina em silencio
    const again = await turn(chatId, [{ text: '' }, { text: '' }, { text: '' }])
    expect(again.status).toBe('done')
    expect(again.provider.seen).toHaveLength(2)
  })

  it('anunciou e nao fez: lembra uma vez de executar', async () => {
    const { provider, saved } = await turn(chatId, [
      { text: 'Vou criar uma prova rapida para voce.' },
      { text: '', calls: [{ id: 'c1', name: 'learn_quiz', args: quizArgs }] },
      { text: 'Prova criada, boa sorte!' },
    ])
    expect(provider.seen[1].messages.at(-1)).toMatchObject({ role: 'user', content: expect.stringContaining('did not emit any tool call') })
    expect(saved.some((m) => m.role === 'tool' && !m.isError)).toBe(true)
    // o lembrete nao fica no historico
    expect((await db.listMessages(chatId)).some((m) => m.content.includes('[System]'))).toBe(false)
  })

  it('cancelar guarda o texto parcial e para', async () => {
    const ctl = new AbortController()
    ctl.abort()
    const { status } = await turn(chatId, [{ text: 'x' }], ctl.signal)
    expect(status).toBe('aborted')
    const r = await turn(chatId, [{ abort: true }])
    expect(r.status).toBe('aborted')
  })

  it('deixa o erro do provedor chegar a quem chamou', async () => {
    const provider = new Scripted([])
    provider.stream = async function* () {
      throw new Error('Teste respondeu HTTP 401 (chave de API invalida ou ausente)')
    } as Provider['stream']
    const status = await runTurn({ chatId, provider, model: 'm', signal: new AbortController().signal, lang, events: { onMessage: () => {}, onDelta: () => {} } })
    expect(status).toMatch(/401/)
  })
})

describe('detector de anuncio sem acao', () => {
  it('detecta nos tres idiomas e ignora respostas reais', () => {
    for (const t of ['Vou criar uma prova.', "I'll create a quick quiz for you.", 'Voy a preparar un dictado.', 'Deixa eu conferir isso rapidinho.',
      'Voce acertou 3 de 5. Seu nivel parece A2. Vou guardar esses pontos para as proximas aulas.']) expect(announcesAction(t)).toBe(true)
    for (const t of ['The capital of France is Paris.', 'Pronto! Criei o exercicio.', 'Quer praticar agora? Vou preparar assim que voce disser.', '', 'x'.repeat(1300)]) {
      expect(announcesAction(t)).toBe(false)
    }
  })
})

describe('historico enviado ao modelo', () => {
  it('chamada sem resultado ganha um resultado de interrupcao; resultado solto some', () => {
    const rows: db.StoredMessage[] = [
      { chatId: 'c', role: 'user', content: 'oi', created: 1 },
      { chatId: 'c', role: 'assistant', content: '', toolCalls: [{ id: 'a', name: 'x', args: {} }, { id: 'b', name: 'y', args: {} }], created: 2 },
      { chatId: 'c', role: 'tool', toolCallId: 'a', name: 'x', content: 'r', created: 3 },
      { chatId: 'c', role: 'tool', toolCallId: 'zzz', name: 'x', content: 'solto', created: 4 },
      { chatId: 'c', role: 'notice', content: 'aviso', created: 5 },
    ]
    const out = toChatMessages(rows)
    expect(out.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'tool'])
    expect(out[3]).toMatchObject({ toolCallId: 'b', isError: true })
  })
})

describe('ferramentas: formatos que os modelos mandam', () => {
  it('termos e correcoes aceitam texto ou nomes alternativos', () => {
    expect(parseTerm('blocked — bloqueado; “I’m blocked.”')).toEqual({ term: 'blocked', meaning: 'bloqueado', example: 'I’m blocked.' })
    expect(parseTerm({ word: 'rollout', definition: 'implantacao' })).toMatchObject({ term: 'rollout', meaning: 'implantacao' })
    expect(parseFix('“Yesterday I work.” → “Yesterday, I worked.” Use o passado.')).toEqual({ said: 'Yesterday I work.', better: 'Yesterday, I worked.', why: 'Use o passado.' })
    expect(parseFix({ original: 'I work', corrected: 'I worked', explanation: 'passado' })).toEqual({ said: 'I work', better: 'I worked', why: 'passado' })
    expect(parseFix('I work -> I worked (passado)')).toEqual({ said: 'I work', better: 'I worked', why: 'passado' })
  })

  it('fim da conversa: erro nao fecha a sessao; certo grava nota e mostra o resumo', async () => {
    await L.conversationStart(chatId, 'Stand-up', 'daily')
    const bad = await runTool('learn_conversation_end', { score: 'muito bom' }, { chatId })
    expect(bad.isError).toBe(true)
    expect(await L.activeConversation(chatId)).not.toBeNull()
    const ok = await runTool('learn_conversation_end', {
      score: 0.65, terms: ['blocked — bloqueado'], corrections: ['“I work in it.” → “I worked on it.” passado'], difficulties: ['past tense'],
    }, { chatId })
    expect(ok.isError).toBeFalsy()
    expect(ok.meta).toMatchObject({ artifact: { kind: 'recap', score: 0.65 } })
    expect(await L.activeConversation(chatId)).toBeNull()
    expect((await L.overview()).topics[0]).toMatchObject({ skill: 'conversation', level: 65 })
    expect((await runTool('learn_conversation_end', { score: 1 }, { chatId })).isError).toBe(true)
  })

  it('registrar, perfil, status e ferramenta desconhecida', async () => {
    expect((await runTool('learn_record', { topic: 'Clarify', skill: 'vocabulario', score: 0.5, difficulties: ['clarify me'] }, { chatId })).text).toContain('STRUGGLING')
    expect((await runTool('learn_profile', { level: 'B1' }, { chatId })).text).toContain('level B1')
    expect((await runTool('learn_status', {}, { chatId })).text).toContain('Reviews due: clarify')
    expect((await runTool('learn_status', { topic: 'Clarify' }, { chatId })).text).toContain('clarify me')
    expect((await runTool('learn_record', {}, { chatId })).text).toMatch(/Missing required/)
    expect((await runTool('learn_record', { topic: 'x', score: 3 }, { chatId })).isError).toBe(true)
    expect((await runTool('nope', {}, { chatId })).text).toMatch(/Unknown tool/)
  })
})
