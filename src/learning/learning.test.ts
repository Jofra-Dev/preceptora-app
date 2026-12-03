import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import * as db from '../core/db.ts'
import { align, near, words } from './align.ts'
import * as L from './service.ts'
import { addDays, daysUntil, dueTopics, localDate, struggling } from './srs.ts'

beforeEach(async () => {
  await db.resetDb()
  L.setLang({ target: 'en', targetName: 'English', native: 'pt-BR', nativeName: 'Brazilian Portuguese' })
})

const days = (t: { srs: { due: string } }) => daysUntil(t.srs.due)

describe('revisao espacada', () => {
  it('dificuldade nunca e espacada', async () => {
    let t = await L.record('Present perfect', 'grammar', 0.3)
    expect(days(t)).toBe(0)
    expect(struggling(t)).toBe(true)
    for (let i = 0; i < 2; i++) {
      t = await L.record('Present perfect', undefined, 0.9)
      expect(days(t)).toBeLessThanOrEqual(1)
    }
  })

  it('acerto consistente espaca aos poucos', async () => {
    const intervals: number[] = []
    for (let i = 0; i < 6; i++) intervals.push(days(await L.record('Phrasal verbs', 'vocabulary', 1)))
    expect(intervals[0]).toBe(1)
    expect([...intervals].sort((a, b) => a - b)).toEqual(intervals)
    expect(intervals.at(-1)).toBeGreaterThan(7)
  })

  it('erro volta a revisao diaria e um acerto logo depois nao libera', async () => {
    let t = await L.record('Linking words', 'writing', 1)
    for (let i = 0; i < 4; i++) t = await L.record('Linking words', undefined, 1)
    expect(days(t)).toBeGreaterThan(3)
    t = await L.record('Linking words', undefined, 0.4)
    expect(days(t)).toBe(0)
    expect(t.srs.lapses).toBe(1)
    t = await L.record('Linking words', undefined, 0.95)
    expect(days(t)).toBeLessThanOrEqual(1)
  })

  it('nota "dificil" (0.6 a 0.75) nao aumenta o intervalo', async () => {
    let t = await L.record('Email phrases', 'writing', 1)
    for (let i = 0; i < 3; i++) t = await L.record('Email phrases', undefined, 1)
    const before = t.srs.interval
    t = await L.record('Email phrases', undefined, 0.72)
    expect(t.srs.interval).toBeLessThanOrEqual(before)
  })

  it('vencidas: dificuldades primeiro', async () => {
    await L.record('Facil', 'vocabulary', 1)
    await L.record('Dificil', 'grammar', 0.2)
    const due = dueTopics(await db.allTopics(), addDays(localDate(), 2))
    expect(due[0].name).toBe('Dificil')
  })

  it('fortes e dificuldades sem duplicar; resolver remove', async () => {
    await L.record('TH sound', 'pronunciation', undefined, ['clear vowels'], ['th as in think'])
    let t = await L.record('th sound', undefined, undefined, undefined, ['TH as in think', 'word stress'])
    expect(t.difficulties).toHaveLength(2)
    t = await L.resolveDifficulty('TH sound', 'word stress')
    expect(t.difficulties).toEqual(['TH as in think'])
  })

  it('datas sao locais e somam dias corretamente', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(daysUntil('2026-12-05', '2026-12-01')).toBe(4)
  })
})

describe('correcao palavra a palavra', () => {
  it('erros de digitacao e contracoes', () => {
    expect(align("I'm going to deploy the workflow.", 'im going to deploy the workflwo').score).toBeGreaterThan(0.85)
    expect(align("Don't worry", 'do not worry').score).toBe(1)
    const a = align('We should automate the onboarding emails', 'we should the emails today')
    expect(a.ops.filter((o) => o.s === 'missing').map((o) => o.w)).toContain('automate')
    expect(a.ops.filter((o) => o.s === 'extra').map((o) => o.got)).toContain('today')
    expect(a.score).toBeLessThan(0.7)
  })

  it('so o acento errado vale meio ponto (outros idiomas)', () => {
    const a = align('Ella está en casa', 'ella esta en casa', 'es')
    expect(a.ops.find((o) => o.w === 'está')?.s).toBe('typo')
    expect(a.score).toBeGreaterThan(0.85)
    expect(words('ça va très bien', 'fr')).toEqual(['ça', 'va', 'très', 'bien'])
  })

  it('idiomas sem espaco comparam por caractere', () => {
    expect(words('こんにちは、世界', 'ja')).toEqual([...'こんにちは世界'])
    expect(align('こんにちは世界', 'こんにちは').score).toBeCloseTo(5 / 7, 2)
  })

  it('near: troca de letras vizinhas', () => {
    expect(near('workflow', 'workflwo')).toBe(true)
    expect(near('cat', 'cut')).toBe(false) // curta demais
  })
})

describe('exercicios', () => {
  it('prova: corrige, registra a revisao e marca a avaliacao', async () => {
    const ex = await L.createMcq('chat_a', 'Past simple', 'grammar', 'Diagnostico', [
      { q: 'I ___ to work yesterday.', options: ['go', 'went', 'gone'], answer: 1, explain: 'past simple' },
      { q: 'She ___ already left.', options: ['has', 'have'], answer: 0 },
    ], 'assessment', false)
    expect((await db.getSession('chat_a')).assessed).toBe(false)
    const res = await L.answer(ex.id, { answers: [1, 1] })
    expect(res.result?.right).toBe(1)
    expect((await db.getSession('chat_a')).assessed).toBe(true)
    const topic = (await db.allTopics())[0]
    expect(topic.level).toBe(50)
    expect(days(topic)).toBe(0)
    const text = L.summaryText(await L.getExercise(ex.id))
    expect(text).toContain('I got 1 of 2 right')
    expect(text).toContain('I chose "have"')
    await expect(L.answer(ex.id, { answers: [1, 0] })).rejects.toThrow(/already answered/)
  })

  it('prova aceita variacoes de nomes e embaralha sem perder o gabarito', async () => {
    const qs = Array.from({ length: 14 }, (_, i) => ({ question: `Q${i}`, choices: ['certa', 'errada 1', 'errada 2', 'errada 3'], correct: 'A' }))
    const ex = await L.createMcq('c', 'Misc', 'gramatica', '', qs)
    expect(ex.skill).toBe('grammar')
    expect(ex.items.every((it) => it.options[it.answer] === 'certa')).toBe(true)
    expect(new Set(ex.items.map((it) => it.answer)).size).toBeGreaterThan(1)
    const ex2 = await L.createMcq('c', 'Misc', null, '', [{ q: 'x', options: ['a', 'b'], answer: 'b' }], 'practice', false)
    expect(ex2.items[0].options[ex2.items[0].answer]).toBe('b')
    await expect(L.createMcq('c', 'Misc', null, '', [{ q: 'x', options: ['a', 'b'], answer: 5 }])).rejects.toThrow(/answer/)
  })

  it('escrito vai para a professora corrigir (sem nota automatica)', async () => {
    const ex = await L.createWritten('c', 'Meetings', 'writing', '', [{ prompt: 'Translate: vou atrasar 5 minutos', type: 'translate' }])
    const res = await L.answer(ex.id, { answers: ["I'll be 5 minutes late"] })
    expect(res.result?.score).toBeNull()
    expect(L.summaryText(res)).toContain("I'll be 5 minutes late")
    expect(await db.allTopics()).toHaveLength(0) // so a professora registra a nota
  })

  it('ditado corrige palavra a palavra e registra', async () => {
    const ex = await L.createDictation('c', 'Listening work', '', ["Let's sync after the stand-up.", 'The agent sends a summary.'])
    const res = (await L.answer(ex.id, { answers: ['lets sync after the standup', 'The agent sends a summary.'] })) as typeof ex
    const per = res.result?.items as { score: number }[]
    expect(per[1].score).toBe(1)
    expect(per[0].score).toBeGreaterThan(0.9)
    expect((await db.allTopics())[0].skill).toBe('listening')
  })

  it('pronuncia usa a transcricao e a confianca do reconhecedor', async () => {
    const ex = await L.createPronunciation('c', 'TH sound', '', ['I think this works'])
    const a = await L.pronunciationAttempt(ex.id, 0, {
      text: 'I think this works',
      words: [{ word: 'i', confidence: 0.99 }, { word: 'think', confidence: 0.41 }, { word: 'this', confidence: 0.95 }, { word: 'works', confidence: 0.97 }],
    })
    expect(a.unclear).toEqual(['think'])
    const res = await L.answer(ex.id, {})
    expect(res.result?.score).not.toBeNull()
    expect(L.summaryText(res)).toContain('unclear: think')
  })
})

describe('contexto da professora e sessoes', () => {
  it('pede avaliacao no chat novo, e so uma por chat', async () => {
    await L.record('Stand-up updates', 'conversation', 0.5, undefined, ['past tense'])
    let ctx = await L.contextFor('chat_x')
    expect(ctx).toContain('NEW LEARNING SESSION')
    expect(ctx).toContain('[STRUGGLING]')
    await L.markAssessed('chat_x')
    ctx = await L.contextFor('chat_x')
    expect(ctx).not.toContain('NEW LEARNING SESSION')
    expect(ctx).toContain('ALREADY done')
  })

  it('conversacao: regras rigidas enquanto ativa e some ao encerrar', async () => {
    await L.conversationStart('chat_y', 'Stand-up', 'Daily with the US team', 'Scrum master', ['blocker'])
    const ctx = await L.contextFor('chat_y')
    expect(ctx).toContain('ACTIVE CONVERSATION SESSION')
    expect(ctx).toContain('Brazilian Portuguese')
    expect(ctx).toContain('Target terms')
    expect(await L.activeConversation('chat_y')).not.toBeNull()
    await L.conversationEnd('chat_y')
    expect(await L.activeConversation('chat_y')).toBeNull()
    await expect(L.conversationEnd('chat_y')).rejects.toThrow(/no active/)
  })

  it('conversas: criar, listar, apagar com copia para desfazer', async () => {
    const chat = await db.createChat('Oi')
    await db.addMessage({ chatId: chat.id, role: 'user', content: 'hello' })
    await db.addMessage({ chatId: chat.id, role: 'assistant', content: 'hi!' })
    expect((await db.listMessages(chat.id)).map((m) => m.content)).toEqual(['hello', 'hi!'])
    const copy = await db.deleteChat(chat.id)
    expect(await db.listChats()).toHaveLength(0)
    await db.restoreChat(copy!)
    expect((await db.listMessages(chat.id)).length).toBe(2)
  })
})
