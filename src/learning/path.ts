// Trilha do dia: nao e uma sequencia fixa de licoes. E o plano adaptativo (os alvos de `pickTargets`) mostrado como estacoes.
// Uma estacao "feita" e um assunto revisado hoje; o resto vem do que a memoria diz que precisa de pratica agora.

import { pickTargets } from './practice.ts'
import { addDays, localDate } from './srs.ts'
import type { Mode, Skill, Topic } from './types.ts'

export interface Station {
  id: string // id do assunto
  name: string
  skill: Skill
  mode: Mode
  difficulty: number
  why: string
  state: 'done' | 'current' | 'todo'
}

export interface DayPlan {
  stations: Station[]
  done: number
  total: number
  streak: number
}

export const DAILY_STATIONS = 6

const lastReviewAt = (t: Topic) => t.srs.history.at(-1)?.at ?? 0

/** Dias seguidos com pelo menos uma revisao. Se hoje ainda nao teve, a sequencia segue valendo ate o fim do dia (conta a partir de ontem). */
export function streakDays(topics: Topic[], today: string = localDate()): number {
  const days = new Set<string>()
  for (const t of topics) for (const h of t.srs.history) days.add(localDate(new Date(h.at)))
  let d = days.has(today) ? today : addDays(today, -1)
  let n = 0
  while (days.has(d)) {
    n++
    d = addDays(d, -1)
  }
  return n
}

export function planDay(topics: Topic[], today: string = localDate(), size: number = DAILY_STATIONS): DayPlan {
  const doneTopics = topics.filter((t) => t.srs.last === today).sort((a, b) => lastReviewAt(a) - lastReviewAt(b))
  const doneIds = new Set(doneTopics.map((t) => t.id))
  const done: Station[] = doneTopics.map((t) => ({
    id: t.id, name: t.name, skill: t.skill, mode: 'recall', difficulty: t.difficultyLevel ?? 2, why: 'done today', state: 'done',
  }))
  const next = pickTargets(topics.filter((t) => !doneIds.has(t.id)), Math.max(0, size - done.length), today, doneTopics.at(-1)?.id ?? null)
  const todo: Station[] = next.map((x, i) => ({
    id: x.topic.id, name: x.topic.name, skill: x.topic.skill, mode: x.mode, difficulty: x.difficulty, why: x.why, state: i === 0 ? 'current' : 'todo',
  }))
  return { stations: [...done, ...todo], done: done.length, total: done.length + todo.length, streak: streakDays(topics, today) }
}
