import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import * as db from '../core/db.ts'
import { intervalFor, ratingOf, retrievability, review } from './fsrs.ts'
import { nextDifficulty, nextMode, pendingRetests, pickTargets, planText } from './practice.ts'
import * as L from './service.ts'
import { addDays, calibMultiplier, localDate, memoryOf, newTopic } from './srs.ts'
import type { Exercise, Topic } from './types.ts'

beforeEach(async () => {
  await db.resetDb()
  L.setLang({ target: 'en', targetName: 'English', native: 'pt-BR', nativeName: 'Brazilian Portuguese' })
})

const topic = (name: string, level: number | null, due = localDate(), extra: Partial<Topic> = {}): Topic => {
  const t = newTopic(name, 'grammar')
  t.level = level
  t.srs.due = due
  return Object.assign(t, extra)
}

describe('FSRS', () => {
  it('a chance de lembrar e 90% quando passa o tempo de estabilidade, e o intervalo inverte isso', () => {
    expect(retrievability(10, 10)).toBeCloseTo(0.9, 3)
    expect(retrievability(10, 0)).toBeCloseTo(1, 5)
    expect(intervalFor(10, 0.9)).toBeCloseTo(10, 2)
    expect(intervalFor(10, 0.97)).toBeLessThan(intervalFor(10, 0.9)) // mais retencao = intervalo menor
  })

  it('lembrar reforca (e mais quando quase esqueceu), esquecer reduz sem zerar', () => {
    const m = review(null, 3, 0)
    const early = review(m, 3, 1)
    const late = review(m, 3, m.s) // revisou no momento de 90%
    expect(early.s).toBeGreaterThan(m.s)
    expect(late.s).toBeGreaterThan(early.s)
    const forgot = review(late, 1, late.s)
    expect(forgot.s).toBeLessThan(late.s)
    expect(forgot.s).toBeGreaterThan(0)
    expect(forgot.d).toBeGreaterThan(late.d) // ficou mais dificil
  })

  it('notas viram avaliacoes nas faixas do app', () => {
    expect([0.2, 0.59, 0.6, 0.74, 0.75, 0.89, 0.9, 1].map(ratingOf)).toEqual([1, 1, 2, 2, 3, 3, 4, 4])
  })

  it('assunto antigo (so intervalo/facilidade) migra sem perder o ritmo', () => {
    const t = newTopic('Legado', 'vocabulary')
    t.level = 80
    t.srs.reviews = 5
    t.srs.interval = 12
    t.srs.last = addDays(localDate(), -12)
    const m = memoryOf(t.srs, t.level)
    expect(m?.s).toBeCloseTo(12, 1)
    expect(m?.d).toBeGreaterThan(1)
    expect(memoryOf(newTopic('Novo', 'vocabulary').srs, null)).toBeNull()
  })

  it('um acerto isolado nao espaca alem de 1 dia; o crescimento segue a rampa 1, 3, 7', async () => {
    const days: number[] = []
    for (let i = 0; i < 4; i++) {
      const t = await L.record('Rampa', 'grammar', 1)
      days.push(t.srs.interval)
    }
    expect(days[0]).toBe(1)
    expect(days[1]).toBeLessThanOrEqual(3)
    expect(days[2]).toBeLessThanOrEqual(7)
  })
})

describe('certeza declarada (confianca) e hipercorrecao', () => {
  const mcq = async (topicName = 'Past simple') =>
    L.createMcq('c1', topicName, 'grammar', 'Quiz', [
      { q: 'She ___ to school yesterday', options: ['go', 'went', 'goes'], answer: 'went', explain: 'irregular' },
      { q: 'They ___ happy', options: ['is', 'are', 'am'], answer: 'are', explain: '' },
    ], 'practice', false, 'discrimination')

  it('errar com certeza vira equivoco: volta hoje e fica registrado como dificuldade', async () => {
    // aquece o assunto para ter um intervalo longo, depois erra com certeza
    for (let i = 0; i < 3; i++) await L.record('Past simple', 'grammar', 1)
    const ex = await mcq()
    const done = await L.answer(ex.id, { answers: [0, 1], confidence: [95, 95] }) // errou a 1a com certeza
    expect(done.result?.calibration?.confidentMisses).toBe(1)
    const t = (await db.getTopic('past-simple'))!
    expect(t.srs.interval).toBe(0)
    expect(t.difficulties.some((d) => d.startsWith('Misconception'))).toBe(true)
    expect(L.summaryText(done)).toContain('SURE')
  })

  it('o mesmo erro sem certeza e so uma lacuna: nao cria equivoco', async () => {
    const ex = await mcq('Past simple b')
    const done = await L.answer(ex.id, { answers: [0, 1], confidence: [33, 66] })
    expect(done.result?.calibration?.confidentMisses).toBe(0)
    const t = (await db.getTopic('past-simple-b'))!
    expect(t.difficulties.some((d) => d.startsWith('Misconception'))).toBe(false)
    expect(L.summaryText(done)).not.toContain('SURE')
  })

  it('acerto por chute e fragil: avisa a professora e nao deixa o intervalo crescer', async () => {
    for (let i = 0; i < 3; i++) await L.record('Be verbs', 'grammar', 1)
    const before = (await db.getTopic('be-verbs'))!.srs.interval
    const ex = await mcq('Be verbs')
    const done = await L.answer(ex.id, { answers: [1, 1], confidence: [33, 33] }) // tudo certo, mas chutando
    expect(done.result?.calibration?.fragile).toBe(2)
    expect((await db.getTopic('be-verbs'))!.srs.interval).toBeLessThanOrEqual(before)
    expect(L.summaryText(done)).toContain('guessed')
  })

  it('sem certeza informada tudo continua funcionando (campo opcional)', async () => {
    const ex = await mcq('Sem certeza')
    const done = await L.answer(ex.id, { answers: [1, 1] })
    expect(done.result?.score).toBe(1)
    expect(done.result?.calibration?.avgConfidence).toBeNull()
  })

  it('a calibracao do aprendiz e guardada no perfil e persiste', async () => {
    for (let i = 0; i < 8; i++) {
      const t = (await db.getTopic('calib')) ?? newTopic('Calib', 'grammar')
      t.srs.last = addDays(localDate(), -10) // revisao atrasada: o modelo previa mais esquecimento
      t.srs.reviews = Math.max(1, t.srs.reviews)
      t.srs.mem = { s: 40, d: 5 }
      await db.putTopic(t)
      await L.record('Calib', 'grammar', 0.2) // falha apesar de o modelo prever ~97% de lembranca
    }
    const prof = await db.getProfile()
    expect(prof.calib?.n).toBeGreaterThanOrEqual(6)
    expect(calibMultiplier(prof.calib)).toBeLessThan(1) // falhou mais do que o previsto: intervalos encurtam
    expect(calibMultiplier(undefined)).toBe(1)
  })
})

describe('planejador de pratica', () => {
  it('camadas: roda a mais barata ainda nao demonstrada e falhar derruba as seguintes', () => {
    const t = topic('X', 60)
    expect(nextMode(t)).toBe('recall')
    t.modes = { recall: localDate() }
    expect(nextMode(t)).toBe('discrimination')
    t.modes = { recall: localDate(), discrimination: localDate() }
    expect(nextMode(t)).toBe('composition')
    t.modes = { recall: addDays(localDate(), -40), discrimination: localDate() } // recall demonstrado ha muito tempo
    expect(nextMode(t)).toBe('recall')
  })

  it('exercicio com camada demonstra e registra a camada no assunto', async () => {
    const ex = await L.createMcq('c9', 'Camadas', 'grammar', 'Q', [{ q: 'a?', options: ['x', 'y'], answer: 1 }], 'practice', false, 'recall')
    await L.answer(ex.id, { answers: [1] })
    const t = (await db.getTopic('camadas'))!
    expect(t.modes?.recall).toBe(localDate())
    const bad = await L.createMcq('c9', 'Camadas', 'grammar', 'Q', [{ q: 'a?', options: ['x', 'y'], answer: 1 }], 'practice', false, 'discrimination')
    await L.answer(bad.id, { answers: [0] })
    const t2 = (await db.getTopic('camadas'))!
    expect(t2.modes?.discrimination).toBeUndefined()
    expect(t2.modes?.composition).toBeUndefined()
  })

  it('dificuldade: escada 4 para cima, 1 para baixo (converge para ~84%), com limites', () => {
    expect(nextDifficulty(2, [])).toBe(2)
    expect(nextDifficulty(2, [0.95, 0.97])).toBe(2) // 2 acertos nao bastam
    expect(nextDifficulty(2, [0.95, 0.97, 0.9, 0.99])).toBe(3) // 4 seguidos sobem
    expect(nextDifficulty(3, [0.8, 0.8, 0.8, 0.8])).toBe(4) // acerto com esforco tambem conta
    expect(nextDifficulty(3, [0.9, 0.9, 0.9, 0.9, 0.9])).toBe(3) // o 5o seguido nao sobe de novo...
    expect(nextDifficulty(3, Array(8).fill(0.9))).toBe(4) // ...so o 8o
    expect(nextDifficulty(3, [0.95, 0.4])).toBe(2) // um erro desce na hora
    expect(nextDifficulty(3, [0.9, 0.9, 0.9, 0.4, 0.9, 0.9])).toBe(3) // o erro zera a contagem
    expect(nextDifficulty(1, [0.2, 0.2])).toBe(1)
    expect(nextDifficulty(5, [1, 1, 1, 1])).toBe(5)
  })

  it('o plano mostra a dificuldade guardada no assunto (a nota ja foi aplicada: nao da passo duplo)', () => {
    const today = localDate()
    const t = topic('Seguido', 60, today)
    t.difficultyLevel = 3
    t.srs.history = Array.from({ length: 4 }, (_, i) => ({ at: i, score: 0.95, kind: 'mcq' })) // 4 acertos: um passo ja foi dado ao guardar o nivel
    expect(pickTargets([t], 1, today)[0].difficulty).toBe(3)
  })

  it('alvos: mais fracos primeiro e nunca o mesmo assunto em seguida', () => {
    const today = localDate()
    const topics = [topic('Forte', 95, addDays(today, 20)), topic('Fraco', 20, today, { difficulties: ['a', 'b'] }), topic('Medio', 62, today), topic('Outro', 70, today)]
    const picks = pickTargets(topics, 4, today)
    expect(picks[0].topic.name).toBe('Fraco')
    expect(picks.at(-1)?.topic.name).toBe('Forte')
    const avoid = pickTargets(topics, 3, today, 'fraco')
    expect(avoid[0].topic.id).not.toBe('fraco')
    for (let i = 1; i < picks.length; i++) expect(picks[i].topic.id).not.toBe(picks[i - 1].topic.id)
    expect(picks[0].why).toBe('struggling')
  })

  it('retestes: todo erro volta ate haver um acerto posterior no mesmo assunto', () => {
    const e = (id: string, topic: string, score: number, created: number) => ({ id, topic, created, result: { score, at: created } }) as unknown as Exercise
    const list = [e('1', 'A', 0.4, 1), e('2', 'B', 0.9, 2), e('3', 'A', 0.5, 3), e('4', 'C', 0.3, 4), e('5', 'C', 0.9, 5)]
    expect(pendingRetests(list).map((r) => r.exerciseId)).toEqual(['1', '3'])
    expect(pendingRetests([...list, e('6', 'A', 0.8, 6)])).toEqual([])
  })

  it('o contexto da professora traz o plano de pratica e os retestes pendentes', async () => {
    await L.record('Fraco', 'grammar', 0.2)
    await L.record('Medio', 'grammar', 0.65)
    const ex = await L.createMcq('chat1', 'Fraco', 'grammar', 'Q', [{ q: 'a?', options: ['x', 'y'], answer: 1 }], 'practice', false, 'recall')
    await L.answer(ex.id, { answers: [0] }) // erro
    const ctx = await L.contextFor('chat1')
    expect(ctx).toContain('PRACTICE PLAN')
    expect(ctx).toContain('RETEST BEFORE ENDING')
    expect(ctx).toContain('Fraco (0%)')
    const lines = planText(pickTargets(await db.allTopics(), 2), [])
    expect(lines[0]).toContain('PRACTICE PLAN')
  })
})
