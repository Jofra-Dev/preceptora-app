// Motor de simulacao das avaliacoes de memoria: politicas de revisao (o agendador do app e as de comparacao) conduzindo aprendizes simulados.

import { applyReview, addDays, newTopic } from '../src/learning/srs.ts'
import type { Calibration, Topic } from '../src/learning/types.ts'
import { makeLearner, seeded } from './learners.ts'
import type { Family, Learner } from './learners.ts'

export const DAY = 86_400_000
export const START = '2026-01-01'

export interface ReviewInfo {
  ok: boolean
  known: boolean
  p: number
  rnd: () => number
}

export interface Policy {
  name: string
  due(i: number, day: number): boolean
  after(i: number, day: number, r: ReviewInfo): void
}

/** O agendador do app (FSRS + regras), com ou sem calibracao ao aprendiz e com ou sem a certeza declarada. */
export function appPolicy(n: number, o: { calibrated?: boolean; useConfidence?: boolean; name?: string } = {}): Policy {
  const topics: Topic[] = Array.from({ length: n }, (_, i) => newTopic(`t${i}`, 'vocabulary', 0, START))
  const calib: Calibration = { obs: 0, pred: 0, n: 0 }
  return {
    name: o.name ?? (o.calibrated === false ? 'app (sem calibracao)' : 'app'),
    due: (i, day) => topics[i].srs.due <= addDays(START, day),
    after: (i, day, r) => {
      const score = r.ok ? 0.8 + r.rnd() * 0.2 : 0.15 + r.rnd() * 0.3
      const opts: Parameters<typeof applyReview>[5] = { calib: o.calibrated === false ? undefined : calib }
      if (o.useConfidence) {
        // certeza declarada ("chute", "acho que sim", "certeza"): quem sabe costuma dizer certeza; o acerto por chute, chute; o erro, quase sempre chute
        const conf = r.ok ? (r.known ? (r.rnd() < 0.75 ? 95 : 66) : r.rnd() < 0.8 ? 33 : 66) : r.rnd() < 0.15 ? 95 : 33
        if (r.ok && conf <= 40) opts.fragile = 1
        if (!r.ok && conf >= 85) opts.confidentMiss = 1
      }
      applyReview(topics[i], score, 'sim', day * DAY, addDays(START, day), opts)
    },
  }
}

/** Caixas de Leitner (1, 2, 4, 8, 16, 32, 64, 128 dias): acertou sobe uma caixa, errou volta para a primeira. A comparacao classica de Settles e Meeder. */
export function leitnerPolicy(n: number): Policy {
  const steps = [1, 2, 4, 8, 16, 32, 64, 128]
  const box = new Array<number>(n).fill(0)
  const due = new Array<number>(n).fill(0)
  return {
    name: 'Leitner',
    due: (i, day) => due[i] <= day,
    after: (i, day, r) => {
      box[i] = r.ok ? Math.min(box[i] + 1, steps.length - 1) : 0
      due[i] = day + steps[box[i]]
    },
  }
}

/** Revisa tudo todo dia: o teto de memoria e o piso de eficiencia. */
export const dailyPolicy = (): Policy => ({ name: 'todo dia', due: () => true, after: () => undefined })

export interface SimOut {
  reviews: number // por assunto, fora o estudo inicial do dia 0
  overall: number // chance media de lembrar no comeco de cada dia
  atReview: number // chance media de lembrar no momento de cada revisao
  end: number
  lapses: number // por assunto
}

export function simulate(family: Family, make: (n: number) => Policy, o: { topics?: number; days?: number; seed: number; guess?: number }): SimOut {
  const n = o.topics ?? 24
  const days = o.days ?? 180
  const rnd = seeded(o.seed)
  const learners: Learner[] = Array.from({ length: n }, () => makeLearner(family, rnd))
  const policy = make(n)
  let reviews = 0
  let lapses = 0
  let atReview = 0
  let overall = 0
  let overallN = 0
  for (let day = 0; day < days; day++) {
    for (let i = 0; i < n; i++) {
      if (day > 0) {
        overall += learners[i].p(day)
        overallN++
      }
      if (!policy.due(i, day)) continue
      const r = learners[i].study(day, rnd, o.guess ?? 0)
      if (day > 0) {
        reviews++
        atReview += r.p
        if (!r.known) lapses++
      }
      policy.after(i, day, { ...r, rnd })
    }
  }
  const end = learners.reduce((s, l) => s + l.p(days), 0) / n
  return { reviews: reviews / n, overall: overall / Math.max(1, overallN), atReview: atReview / Math.max(1, reviews), end, lapses: lapses / n }
}

export const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]
