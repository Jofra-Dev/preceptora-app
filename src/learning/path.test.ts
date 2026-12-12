import { describe, expect, it } from 'vitest'
import { DAILY_STATIONS, planDay, streakDays } from './path.ts'
import { addDays, newTopic } from './srs.ts'
import type { Topic } from './types.ts'

const TODAY = '2026-12-12'
const at = (iso: string, hour = 10) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d, hour).getTime()
}

function topic(name: string, o: { last?: string | null; due?: string; level?: number; reviews?: string[]; difficulties?: string[] } = {}): Topic {
  const t = newTopic(name, 'grammar', 0, TODAY)
  return {
    ...t, level: o.level ?? 50, difficulties: o.difficulties ?? [],
    srs: { ...t.srs, due: o.due ?? addDays(TODAY, 5), last: o.last ?? null, reviews: (o.reviews ?? []).length, history: (o.reviews ?? []).map((d, i) => ({ at: at(d, 8 + i), score: 0.8, kind: 'review' })) },
  }
}

describe('streakDays', () => {
  it('conta dias seguidos terminando hoje', () => {
    const t = topic('A', { reviews: [TODAY, addDays(TODAY, -1), addDays(TODAY, -2)] })
    expect(streakDays([t], TODAY)).toBe(3)
  })
  it('se hoje ainda nao teve revisao, a sequencia vale a partir de ontem', () => {
    expect(streakDays([topic('A', { reviews: [addDays(TODAY, -1), addDays(TODAY, -2)] })], TODAY)).toBe(2)
  })
  it('um dia sem revisao quebra a sequencia', () => {
    expect(streakDays([topic('A', { reviews: [TODAY, addDays(TODAY, -2)] })], TODAY)).toBe(1)
    expect(streakDays([topic('A', { reviews: [addDays(TODAY, -3)] })], TODAY)).toBe(0)
  })
  it('junta os dias de assuntos diferentes e ignora quem nunca revisou', () => {
    const a = topic('A', { reviews: [TODAY] })
    const b = topic('B', { reviews: [addDays(TODAY, -1)] })
    expect(streakDays([a, b, topic('C')], TODAY)).toBe(2)
    expect(streakDays([], TODAY)).toBe(0)
  })
})

describe('planDay', () => {
  it('sem assuntos nao ha estacoes', () => {
    expect(planDay([], TODAY)).toEqual({ stations: [], done: 0, total: 0, streak: 0 })
  })

  it('a primeira estacao a fazer e a atual, as outras ficam por fazer', () => {
    const topics = ['A', 'B', 'C'].map((n) => topic(n, { due: TODAY }))
    const p = planDay(topics, TODAY)
    expect(p.stations.map((s) => s.state)).toEqual(['current', 'todo', 'todo'])
    expect(p.done).toBe(0)
    expect(p.total).toBe(3)
  })

  it('o que foi revisado hoje vira estacao feita, no comeco, e nao se repete na fila', () => {
    const topics = [
      topic('Feito 1', { last: TODAY, reviews: [TODAY] }),
      topic('Feito 2', { last: TODAY, reviews: [TODAY] }),
      topic('Pendente', { due: TODAY }),
      topic('Fraco', { due: TODAY, level: 20, difficulties: ['x', 'y'] }),
    ]
    const p = planDay(topics, TODAY)
    expect(p.stations.map((s) => s.state)).toEqual(['done', 'done', 'current', 'todo'])
    expect(p.done).toBe(2)
    const ids = p.stations.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(p.stations[2].name).toBe('Fraco') // o mais fraco vem primeiro
  })

  it('o plano tem no maximo o tamanho diario e nunca repete assunto em sequencia', () => {
    const topics = Array.from({ length: 12 }, (_, i) => topic(`T${i}`, { due: TODAY, level: 10 + i * 5 }))
    const p = planDay(topics, TODAY)
    expect(p.total).toBe(DAILY_STATIONS)
    expect(p.stations.filter((s) => s.state === 'current')).toHaveLength(1)
  })

  it('meta do dia cumprida: so estacoes feitas, nenhuma atual', () => {
    const topics = Array.from({ length: 7 }, (_, i) => topic(`T${i}`, { last: TODAY, reviews: [TODAY] }))
    const p = planDay(topics, TODAY)
    expect(p.done).toBe(7)
    expect(p.stations.every((s) => s.state === 'done')).toBe(true)
  })

  it('e determinista para a mesma memoria', () => {
    const topics = Array.from({ length: 8 }, (_, i) => topic(`T${i}`, { due: i % 2 ? TODAY : addDays(TODAY, 3), level: 30 + i * 7 }))
    expect(planDay(topics, TODAY)).toEqual(planDay(topics, TODAY))
  })
})
