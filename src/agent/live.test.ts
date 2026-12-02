// Teste "ao vivo" com um modelo de verdade. So roda se LIVE_LLM_URL estiver definido (nao roda no CI, nao gasta chave).
//   LIVE_LLM_URL=https://opencode.ai/inference LIVE_LLM_MODEL=deepseek-v4.1-flash npx vitest run src/agent/live.test.ts
//   (LIVE_LLM_KEY opcional; LIVE_LLM_KIND=anthropic para a API da Anthropic)
import 'fake-indexeddb/auto'
import { beforeAll, describe, expect, it } from 'vitest'
import * as db from '../core/db.ts'
import * as L from '../learning/service.ts'
import { makeProvider } from '../llm/presets.ts'
import { runTurn } from './loop.ts'

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
const url = env.LIVE_LLM_URL
const lang = { target: 'en', targetName: 'English', native: 'pt-BR', nativeName: 'Brazilian Portuguese' }

describe.skipIf(!url)('modelo de verdade', () => {
  const provider = makeProvider(
    { id: 'live', kind: (env.LIVE_LLM_KIND as 'openai' | 'anthropic') ?? 'openai', label: 'Live', baseUrl: url ?? '', model: env.LIVE_LLM_MODEL ?? '' },
    env.LIVE_LLM_KEY ?? '',
  )
  beforeAll(() => L.setLang(lang))

  async function run(chatId: string, text: string) {
    await db.addMessage({ chatId, role: 'user', content: text })
    const deltas: string[] = []
    const status = await runTurn({
      chatId, provider, model: env.LIVE_LLM_MODEL ?? '', signal: new AbortController().signal, lang, goal: 'work meetings',
      events: { onMessage: () => {}, onDelta: (d) => deltas.push(d) },
    })
    const rows = await db.listMessages(chatId)
    return { status, rows, text: deltas.join('') }
  }
  const dump = (rows: db.StoredMessage[]) =>
    rows.map((m) => `${m.role}${m.name ? `:${m.name}` : ''}${m.isError ? '!' : ''} ${(m.content || JSON.stringify(m.toolCalls?.map((c) => c.name))).slice(0, 140).replace(/\n/g, ' ')}`).join('\n')

  it('abre a sessao com uma avaliacao em prova interativa', async () => {
    await db.resetDb()
    const chat = await db.createChat('live')
    const { status, rows } = await run(chat.id, 'Hi! I want to start studying English.')
    console.log('\n' + dump(rows))
    expect(status).toBe('done')
    const quiz = rows.find((m) => m.role === 'tool' && m.name === 'learn_quiz' && !m.isError)
    expect(quiz, 'o modelo deveria ter criado uma prova com learn_quiz').toBeTruthy()
    const ex = await L.getExercise(String((quiz!.meta?.artifact as { id: string }).id))
    expect(ex.kind).toBe('mcq')
    expect(ex.items.length).toBeGreaterThanOrEqual(3)
    expect(ex.purpose).toBe('assessment')
  }, 120_000)

  it('comenta o resultado da prova e registra na memoria', async () => {
    const chat = (await db.listChats())[0]
    const ex = (await db.getDb().then((d) => d.getAll('exercises')))[0] as import('../learning/types.ts').McqExercise
    const answered = await L.answer(ex.id, { answers: ex.items.map((it, i) => (i === 0 ? (it.answer + 1) % it.options.length : it.answer)) })
    const { status, rows } = await run(chat.id, L.summaryText(answered))
    console.log('\n' + dump(rows.slice(-6)))
    expect(status).toBe('done')
    const names = rows.filter((m) => m.role === 'tool').map((m) => m.name)
    expect(names).toContain('learn_record')
    expect((await L.overview()).topics.length).toBeGreaterThan(0)
  }, 120_000)
})
