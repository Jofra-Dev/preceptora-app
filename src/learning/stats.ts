// Numeros para a tela de Progresso: tudo calculado do historico de revisoes que ja existe (nada novo e gravado).

import { addDays, localDate, SOLID_LEVEL, STRUGGLE_LEVEL } from './srs.ts'
import { SKILLS } from './types.ts'
import type { Skill, Topic } from './types.ts'

/** Revisoes por dia (AAAA-MM-DD local). O historico guarda as 40 ultimas de cada assunto, entao dias muito antigos podem faltar. */
export function activityByDay(topics: Topic[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const t of topics) for (const h of t.srs.history) {
    const d = localDate(new Date(h.at))
    out.set(d, (out.get(d) ?? 0) + 1)
  }
  return out
}

export interface HeatCell {
  date: string
  count: number
  /** 0 = sem atividade; 1 a 4 = intensidade relativa ao melhor dia do periodo. */
  level: 0 | 1 | 2 | 3 | 4
  future: boolean
}

/** Calendario de atividade: `weeks` colunas de 7 dias (segunda a domingo), a ultima coluna contem hoje. */
export function heatGrid(topics: Topic[], weeks = 16, today: string = localDate()): HeatCell[][] {
  const by = activityByDay(topics)
  const weekday = (new Date(`${today}T00:00:00`).getDay() + 6) % 7 // segunda = 0
  const start = addDays(today, -(weekday + (weeks - 1) * 7))
  const dates = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i))
  const max = Math.max(1, ...dates.filter((d) => d <= today).map((d) => by.get(d) ?? 0))
  return Array.from({ length: weeks }, (_, c) =>
    Array.from({ length: 7 }, (_, r) => {
      const date = dates[c * 7 + r]
      const count = date > today ? 0 : (by.get(date) ?? 0)
      const level = count === 0 ? 0 : (Math.min(4, Math.max(1, Math.ceil((count / max) * 4))) as 1 | 2 | 3 | 4)
      return { date, count, level, future: date > today }
    }),
  )
}

export interface ActivityTotals {
  total: number
  bestDay: number
  activeDays: number
}

export function activityTotals(topics: Topic[]): ActivityTotals {
  const by = activityByDay(topics)
  let total = 0, bestDay = 0
  for (const n of by.values()) { total += n; bestDay = Math.max(bestDay, n) }
  return { total, bestDay, activeDays: by.size }
}

/** Maior sequencia de dias seguidos com pratica, em todo o historico guardado. */
export function bestStreak(topics: Topic[]): number {
  const days = [...activityByDay(topics).keys()].sort()
  let best = 0, run = 0, prev = ''
  for (const d of days) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1
    best = Math.max(best, run)
    prev = d
  }
  return best
}

/** Os ultimos 7 dias (do mais antigo ate hoje) e se houve pratica em cada um. */
export function lastDays(topics: Topic[], n = 7, today: string = localDate()): { date: string; active: boolean }[] {
  const by = activityByDay(topics)
  return Array.from({ length: n }, (_, i) => {
    const date = addDays(today, i - (n - 1))
    return { date, active: (by.get(date) ?? 0) > 0 }
  })
}

/** Nivel medio por habilidade (0 a 100); `null` quando nao ha nenhum assunto nela. */
export function skillLevels(topics: Topic[]): Record<Skill, number | null> {
  const out = {} as Record<Skill, number | null>
  for (const s of SKILLS) {
    const lv = topics.filter((t) => t.skill === s && t.level !== null).map((t) => t.level as number)
    out[s] = lv.length ? Math.round(lv.reduce((a, b) => a + b, 0) / lv.length) : null
  }
  return out
}

export type Dot = 'solid' | 'growing' | 'weak' | 'new'

/** Um ponto por assunto: firme (>= 75), crescendo, fraco (< 60, o mesmo corte de "dificuldade") ou ainda sem nivel. */
export function memoryDots(topics: Topic[]): { dots: Dot[]; solid: number } {
  const dots = topics
    .map((t): Dot => (t.level === null ? 'new' : t.level >= SOLID_LEVEL ? 'solid' : t.level < STRUGGLE_LEVEL ? 'weak' : 'growing'))
    .sort((a, b) => ORDER[a] - ORDER[b])
  return { dots, solid: dots.filter((d) => d === 'solid').length }
}
const ORDER: Record<Dot, number> = { solid: 0, growing: 1, weak: 2, new: 3 }

/** Quantas revisoes vencem em cada um dos proximos `days` dias; as atrasadas contam em hoje. */
export function forecast(topics: Topic[], days = 14, today: string = localDate()): number[] {
  const out = Array.from({ length: days }, () => 0)
  for (const t of topics) {
    const due = t.srs.due
    if (!due) continue
    const offset = Math.round((new Date(`${due}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) / 86400000)
    out[Math.min(days - 1, Math.max(0, offset))]++
  }
  return out.map((n, i) => (i < days ? n : 0))
}
