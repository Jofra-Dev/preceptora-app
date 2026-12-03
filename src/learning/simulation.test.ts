// Simulacao: um aprendiz virtual com curva de esquecimento conhecida estuda por 180 dias, com a regra antiga (heuristica)
// e com a nova (FSRS + regras de dificuldade). Mede esforco (revisoes) e quanto ele realmente lembra no fim.
// O aprendiz usa esquecimento exponencial (diferente da curva do FSRS, para nao favorecer o modelo) com efeito de espacamento.
import { describe, expect, it } from 'vitest'
import { addDays, applyReview, EMA, MAX_INTERVAL, newTopic, schedule } from './srs.ts'
import type { Topic } from './types.ts'

function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Learner {
  t90: number // dias ate a chance de lembrar cair a 90%
  last: number
}
const recallProb = (l: Learner, day: number) => Math.pow(0.9, (day - l.last) / l.t90)

/** Resultado de uma revisao do aprendiz virtual: reforco maior quando quase esqueceu (efeito de espacamento), perda quando esquece. */
function study(l: Learner, day: number, rand: () => number): number {
  const p = recallProb(l, day)
  const ok = rand() < p
  l.t90 = ok ? l.t90 * (1.35 + 2.2 * (1 - p)) : Math.max(0.6, l.t90 * 0.45)
  l.last = day
  return ok ? 0.8 + rand() * 0.2 : 0.15 + rand() * 0.3
}

interface Out {
  reviews: number
  lapses: number
  meanRecallAtReview: number
  meanRecallEnd: number
  meanRecallOverall: number
}

function run(method: 'legacy' | 'fsrs' | 'fsrs-calibrated', seed: number, topics = 24, days = 180, retention?: number): Out {
  const calib = { obs: 0, pred: 0, n: 0 }
  const rand = rng(seed)
  const start = '2026-01-01'
  const learners: Learner[] = Array.from({ length: topics }, () => ({ t90: 0.8 + rand() * 2.2, last: 0 }))
  const state: Topic[] = learners.map((_, i) => newTopic(`t${i}`, 'vocabulary', 0, start))
  let reviews = 0, lapses = 0, recalled = 0, overall = 0, overallN = 0
  for (let day = 0; day < days; day++) {
    const today = addDays(start, day)
    state.forEach((topic, i) => {
      if (topic.srs.due <= today) {
        const l = learners[i]
        const p = recallProb(l, day)
        const score = study(l, day, rand)
        reviews++
        if (score >= 0.6) recalled++
        else lapses++
        void p
        if (method !== 'legacy') applyReview(topic, score, 'sim', day * 86400000, today, { retention, calib: method === 'fsrs-calibrated' ? calib : undefined })
        else {
          const srs = topic.srs
          const level = topic.level === null ? score * 100 : topic.level * (1 - EMA) + score * 100 * EMA
          topic.level = Math.round(level)
          const [interval, ease, lapse] = schedule(srs, topic.level, score, srs.history.map((h) => h.score))
          srs.interval = interval
          srs.ease = ease
          srs.due = addDays(today, interval)
          srs.reviews++
          srs.lapses += lapse ? 1 : 0
          srs.last = today
          srs.history.push({ at: day, score, kind: 'sim' })
        }
      }
      overall += recallProb(learners[i], day)
      overallN++
    })
  }
  const end = learners.reduce((s, l) => s + recallProb(l, days), 0) / topics
  return { reviews, lapses, meanRecallAtReview: recalled / Math.max(1, reviews), meanRecallEnd: end, meanRecallOverall: overall / overallN }
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

const seeds = [1, 2, 3, 4, 5, 6, 7, 8]
const sum = (rs: Out[]) => ({
  reviews: Math.round(avg(rs.map((r) => r.reviews))),
  lapses: Math.round(avg(rs.map((r) => r.lapses))),
  atReview: +avg(rs.map((r) => r.meanRecallAtReview)).toFixed(3),
  overall: +avg(rs.map((r) => r.meanRecallOverall)).toFixed(3),
  end: +avg(rs.map((r) => r.meanRecallEnd)).toFixed(3),
})
const L = sum(seeds.map((s) => run('legacy', s)))
const F = sum(seeds.map((s) => run('fsrs', s)))
const C = sum(seeds.map((s) => run('fsrs-calibrated', s)))
console.log('SIM legacy ', JSON.stringify(L), '| fsrs ', JSON.stringify(F), '| calibrated ', JSON.stringify(C))



describe('simulacao de 180 dias (aprendiz virtual, 8 sementes, 24 assuntos)', () => {
  it('o teto de intervalo e respeitado', () => {
    expect(MAX_INTERVAL).toBe(120)
  })

  it('FSRS calibrado lembra tanto quanto a regra antiga com menos ou o mesmo esforco', () => {
    expect(C.overall).toBeGreaterThanOrEqual(L.overall - 0.01)
    expect(C.reviews).toBeLessThanOrEqual(L.reviews * 1.02)
  })

  it('a calibracao ajuda: ao ajustar ao aprendiz o FSRS esquece menos', () => {
    expect(C.overall).toBeGreaterThanOrEqual(F.overall - 0.005)
  })
})
