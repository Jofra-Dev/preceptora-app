import { describe, expect, it } from 'vitest'
import { activityTotals, bestStreak, forecast, heatGrid, lastDays, memoryDots, skillLevels } from './stats.ts'
import { addDays, newTopic } from './srs.ts'
import type { Topic } from './types.ts'

const TODAY = '2026-12-12' // sabado
const at = (date: string) => new Date(`${date}T12:00:00`).getTime()
function topic(name: string, skill: Topic['skill'], level: number | null, days: string[], due = TODAY): Topic {
  const t = newTopic(name, skill, 0, TODAY)
  t.level = level
  t.srs.due = due
  t.srs.history = days.map((d) => ({ at: at(d), score: 1, kind: 'mcq' }))
  return t
}

describe('mapa de atividade', () => {
  const topics = [topic('a', 'grammar', 80, [TODAY, TODAY, addDays(TODAY, -1)]), topic('b', 'writing', 50, [TODAY])]
  it('tem 16 colunas de 7 dias, a ultima com hoje no dia da semana certo', () => {
    const g = heatGrid(topics, 16, TODAY)
    expect(g).toHaveLength(16)
    expect(g.every((c) => c.length === 7)).toBe(true)
    const last = g[15]
    expect(last[5].date).toBe(TODAY) // sabado = indice 5 com segunda = 0
    expect(last[5].count).toBe(3)
    expect(last[6].future).toBe(true) // domingo ainda nao chegou
    expect(last[6].count).toBe(0)
  })
  it('a intensidade e relativa ao melhor dia', () => {
    const last = heatGrid(topics, 16, TODAY)[15]
    expect(last[5].level).toBe(4)
    expect(last[4].level).toBe(2) // 1 de 3 revisoes: 1/3 de 4, arredondado para cima
    expect(last[3].level).toBe(0)
  })
  it('totais: revisoes, melhor dia e dias ativos', () => {
    expect(activityTotals(topics)).toEqual({ total: 4, bestDay: 3, activeDays: 2 })
  })
  it('sem nenhum historico nao quebra', () => {
    expect(heatGrid([], 4, TODAY).flat().every((c) => c.level === 0)).toBe(true)
    expect(activityTotals([])).toEqual({ total: 0, bestDay: 0, activeDays: 0 })
  })
})

describe('sequencias', () => {
  it('a melhor sequencia atravessa varios assuntos e ignora buracos', () => {
    const d = (n: number) => addDays(TODAY, -n)
    const t1 = topic('a', 'grammar', 70, [d(10), d(9), d(8), d(7), d(2), d(1)])
    const t2 = topic('b', 'writing', 70, [d(6)]) // fecha o buraco: 10,9,8,7,6 = 5 dias
    expect(bestStreak([t1, t2])).toBe(5)
    expect(bestStreak([t1])).toBe(4)
    expect(bestStreak([])).toBe(0)
  })
  it('os ultimos dias marcam onde houve pratica, terminando em hoje', () => {
    const days = lastDays([topic('a', 'grammar', 70, [TODAY, addDays(TODAY, -2)])], 7, TODAY)
    expect(days).toHaveLength(7)
    expect(days[6]).toEqual({ date: TODAY, active: true })
    expect(days.map((x) => x.active)).toEqual([false, false, false, false, true, false, true])
  })
})

describe('habilidades e memoria', () => {
  const topics = [topic('a', 'grammar', 80, []), topic('b', 'grammar', 60, []), topic('c', 'writing', 40, []), topic('d', 'reading', null, [])]
  it('nivel medio por habilidade, e nulo onde nao ha assunto ou nivel', () => {
    const s = skillLevels(topics)
    expect(s.grammar).toBe(70)
    expect(s.writing).toBe(40)
    expect(s.reading).toBeNull()
    expect(s.listening).toBeNull()
  })
  it('um ponto por assunto, do mais firme ao mais fraco', () => {
    const m = memoryDots(topics)
    expect(m.dots).toEqual(['solid', 'growing', 'weak', 'new'])
    expect(m.solid).toBe(1)
  })
})

describe('previsao de revisoes', () => {
  it('conta por dia, as atrasadas entram em hoje e o que passa do horizonte vai para o ultimo dia', () => {
    const f = forecast([
      topic('a', 'grammar', 70, [], addDays(TODAY, -3)),
      topic('b', 'grammar', 70, [], TODAY),
      topic('c', 'grammar', 70, [], addDays(TODAY, 2)),
      topic('d', 'grammar', 70, [], addDays(TODAY, 90)),
    ], 14, TODAY)
    expect(f).toHaveLength(14)
    expect(f[0]).toBe(2)
    expect(f[2]).toBe(1)
    expect(f[13]).toBe(1)
    expect(f.reduce((a, b) => a + b, 0)).toBe(4)
  })
})
