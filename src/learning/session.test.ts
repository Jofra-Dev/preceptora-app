import { describe, expect, it } from 'vitest'
import { PASS_SCORE, XP_PERFECT, XP_RIGHT, accuracy, comboAfter, dictationVerdict, mcqVerdict, pronunciationVerdict, tally, tasksOf, writtenVerdict } from './session.ts'
import type { Outcome } from './session.ts'
import type { Exercise } from './types.ts'

const base = { chatId: 'c', title: 't', topic: 'x', skill: 'grammar', purpose: 'practice', created: 0, result: null } as const
const mcq = (id: string, n: number, result: Exercise['result'] = null): Exercise =>
  ({ ...base, id, kind: 'mcq', result, items: Array.from({ length: n }, () => ({ q: 'q', options: ['a', 'b'], answer: 1, explain: '' })) })

describe('tasksOf', () => {
  it('uma tarefa por item e so o ultimo item de cada exercicio fecha o exercicio', () => {
    const tasks = tasksOf([mcq('a', 3), mcq('b', 1)])
    expect(tasks.map((x) => `${x.exId}${x.index}${x.last ? '!' : ''}`)).toEqual(['a0', 'a1', 'a2!', 'b0!'])
  })
  it('pula exercicios que ja foram respondidos', () => {
    expect(tasksOf([mcq('a', 2, { score: 1, at: 1 }), mcq('b', 1)]).map((x) => x.exId)).toEqual(['b'])
  })
})

describe('veredito', () => {
  it('multipla escolha compara com o gabarito e devolve a resposta certa', () => {
    const item = { q: 'q', options: ['a', 'b'], answer: 1, explain: '' }
    expect(mcqVerdict(item, 1)).toEqual({ outcome: 'right', answer: 'b' })
    expect(mcqVerdict(item, 0).outcome).toBe('wrong')
    expect(mcqVerdict(item, null).outcome).toBe('wrong')
  })
  it('ditado: acerta com erro de digitacao pequeno e erra quando faltam palavras', () => {
    const item = { text: 'We deployed the fix yesterday', voice: '' }
    expect(dictationVerdict(item, 'we deployed the fix yesterday', 'en').outcome).toBe('right')
    const bad = dictationVerdict(item, 'we deployed', 'en')
    expect(bad.outcome).toBe('wrong')
    expect(bad.answer).toBe(item.text)
    expect(bad.score).toBeLessThan(PASS_SCORE)
  })
  it('escrita nao tem gabarito automatico: fica como respondida e mostra o exemplo, se houver', () => {
    expect(writtenVerdict({ prompt: 'p', type: 'write', reference: 'Example.' })).toEqual({ outcome: 'done', answer: 'Example.' })
    expect(writtenVerdict({ prompt: 'p', type: 'write', reference: '' }).answer).toBeUndefined()
  })
  it('pronuncia sem tentativa nao tem veredito', () => {
    expect(pronunciationVerdict({ text: 'hello', voice: '', attempt: null })).toBeNull()
    const attempt = { heard: 'hello', score: 0.95, ops: [], unclear: [], tries: 1 }
    expect(pronunciationVerdict({ text: 'hello', voice: '', attempt })?.outcome).toBe('right')
    expect(pronunciationVerdict({ text: 'hello', voice: '', attempt: { ...attempt, score: 0.4 } })?.outcome).toBe('wrong')
  })
})

describe('pontos e sequencia', () => {
  const o = (s: string): Outcome[] => [...s].map((c) => (c === 'r' ? 'right' : c === 'w' ? 'wrong' : 'done'))
  it('a sequencia sobe com acertos, zera com erro e ignora tarefas sem gabarito', () => {
    expect(comboAfter(o('rrr'))).toBe(3)
    expect(comboAfter(o('rrwr'))).toBe(1)
    expect(comboAfter(o('rdr'))).toBe(2)
  })
  it('sessao perfeita ganha o bonus, e a melhor sequencia e guardada', () => {
    const t = tally(o('rrrr'))
    expect(t.bestCombo).toBe(4)
    expect(t.xp).toBe(XP_RIGHT * 4 + 2 * 2 + XP_PERFECT) // a partir da 3a seguida, +2 por acerto
    expect(tally(o('rrwr')).xp).toBeLessThan(t.xp)
  })
  it('errar ainda rende pontos (tentar conta), menos que acertar', () => {
    expect(tally(o('w')).xp).toBeGreaterThan(0)
    expect(tally(o('w')).xp).toBeLessThan(tally(o('r')).xp)
  })
  it('precisao so conta tarefas com gabarito', () => {
    expect(accuracy(tally(o('rrwd')))).toBe(67)
    expect(accuracy(tally(o('dd')))).toBe(0)
    expect(accuracy(tally([]))).toBe(0)
  })
})
