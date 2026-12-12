import { describe, expect, it } from 'vitest'
import { rng } from '../core/rng.ts'
import { FORMATS, HALF_LIFE_DAYS, MIN_SAMPLES, chooseFormat, formatStats, sampleBeta, totalSamples } from './adapt.ts'
import type { Format } from './adapt.ts'
import { newTopic } from './srs.ts'
import type { Topic } from './types.ts'

const DAY = 86_400_000
const NOW = new Date(2026, 11, 12, 12).getTime()

/** Assunto com revisoes: cada item e [tipo de pratica, nota, dias atras]. */
function topic(name: string, reviews: [string, number, number][]): Topic {
  const t = newTopic(name, 'grammar', 0, '2026-12-12')
  return { ...t, srs: { ...t.srs, history: reviews.map(([kind, score, ago]) => ({ at: NOW - ago * DAY, score, kind })) } }
}

describe('formatStats', () => {
  it('credita o tipo de pratica da revisao ANTERIOR com o resultado da seguinte', () => {
    const s = formatStats([topic('A', [['dictation', 0.8, 10], ['mcq', 0.9, 5], ['pronunciation', 0.5, 0]])], NOW)
    // dictation -> mcq 0,9 (lembrou); mcq -> pronunciation 0,5 (nao lembrou)
    expect(s.dictation.wins).toBeGreaterThan(0)
    expect(s.dictation.losses).toBe(0)
    expect(s.mcq.losses).toBeGreaterThan(0)
    expect(s.mcq.wins).toBe(0)
    expect(s.pronunciation.samples).toBe(0) // a ultima revisao nao tem "seguinte"
  })

  it('ignora o mesmo dia (reteste), tipos que nao sao exercicios e historico fora de ordem', () => {
    const s = formatStats([topic('A', [['mcq', 0.4, 3], ['mcq', 0.9, 3], ['review', 0.9, 2], ['conversation', 0.9, 1], ['dictation', 0.9, 0]])], NOW)
    // o reteste do mesmo dia nao conta; so o quiz seguido de outra revisao, um dia depois, vira amostra (do quiz); 'review' e 'conversation' nao sao formatos
    expect(s.mcq.samples).toBe(1)
    expect(totalSamples(s)).toBe(1)
    const sorted = formatStats([topic('B', [['dictation', 0.9, 0], ['mcq', 0.4, 8]])], NOW) // fora de ordem no array
    expect(sorted.mcq.samples).toBe(1)
  })

  it('intervalo maior pesa mais; o mais antigo pesa menos', () => {
    const near = formatStats([topic('A', [['mcq', 0.8, 3], ['mcq', 0.9, 1]])], NOW).mcq.wins
    const far = formatStats([topic('A', [['mcq', 0.8, 8], ['mcq', 0.9, 1]])], NOW).mcq.wins
    expect(far).toBeGreaterThan(near)
    const fresh = formatStats([topic('A', [['mcq', 0.8, 6], ['mcq', 0.9, 1]])], NOW).mcq.wins
    const old = formatStats([topic('A', [['mcq', 0.8, 6 + HALF_LIFE_DAYS], ['mcq', 0.9, HALF_LIFE_DAYS]])], NOW).mcq.wins
    expect(old).toBeCloseTo(fresh / 2, 1)
  })

  it('a taxa e suavizada: sem dados vale 0,5 e nunca chega a 0 nem a 1', () => {
    const empty = formatStats([], NOW)
    for (const f of FORMATS) expect(empty[f].rate).toBe(0.5)
    const many = formatStats(Array.from({ length: 30 }, (_, i) => topic(`T${i}`, [['dictation', 0.9, 20], ['mcq', 0.95, 10]])), NOW)
    expect(many.dictation.rate).toBeGreaterThan(0.9)
    expect(many.dictation.rate).toBeLessThan(1)
  })
})

describe('sampleBeta', () => {
  it('fica entre 0 e 1 e tem a media esperada da distribuicao Beta', () => {
    const rnd = rng(11)
    for (const [w, l] of [[0, 0], [8, 2], [1, 9], [30, 30]] as const) {
      const xs = Array.from({ length: 4000 }, () => sampleBeta(w, l, rnd))
      expect(Math.min(...xs)).toBeGreaterThan(0)
      expect(Math.max(...xs)).toBeLessThan(1)
      const mean = xs.reduce((a, b) => a + b, 0) / xs.length
      expect(Math.abs(mean - (1 + w) / (2 + w + l))).toBeLessThan(0.02)
    }
  })
})

describe('chooseFormat (Thompson)', () => {
  const stats = (d: [number, number], p: [number, number]) => {
    const base = formatStats([], NOW)
    return { ...base, dictation: { ...base.dictation, wins: d[0], losses: d[1] }, pronunciation: { ...base.pronunciation, wins: p[0], losses: p[1] } }
  }
  const share = (s: ReturnType<typeof stats>, f: Format, n = 2000) => {
    const rnd = rng(5)
    let c = 0
    for (let i = 0; i < n; i++) if (chooseFormat(s, ['dictation', 'pronunciation'], rnd) === f) c++
    return c / n
  }

  it('sem evidencia, divide por igual', () => {
    expect(share(stats([0, 0], [0, 0]), 'dictation')).toBeGreaterThan(0.45)
    expect(share(stats([0, 0], [0, 0]), 'dictation')).toBeLessThan(0.55)
  })
  it('com evidencia forte, quase sempre o que funciona; com pouca, ainda testa o outro', () => {
    expect(share(stats([18, 2], [4, 16]), 'dictation')).toBeGreaterThan(0.97)
    const weak = share(stats([2, 1], [1, 2]), 'dictation')
    expect(weak).toBeGreaterThan(0.6)
    expect(weak).toBeLessThan(0.9) // 2 contra 1 ainda deixa muita duvida
  })
  it('com uma unica opcao, devolve ela', () => {
    expect(chooseFormat(stats([0, 9], [9, 0]), ['dictation'], rng(1))).toBe('dictation')
  })
})

// Aprendiz simulado: a cada licao o app escolhe o formato, o aprendiz lembra com uma chance propria de cada um, e o resultado volta como
// evidencia. Mostra que a mistura converge para o que funciona sem abandonar o outro, e que acompanha uma mudanca.
describe('simulacao de aprendiz', () => {
  function run(truth: () => Record<'dictation' | 'pronunciation', number>, trials: number, seed: number) {
    const rnd = rng(seed)
    const base = formatStats([], NOW)
    const stats = { ...base }
    const chosen: Format[] = []
    for (let i = 0; i < trials; i++) {
      const f = chooseFormat(stats, ['dictation', 'pronunciation'], rnd) as 'dictation' | 'pronunciation'
      chosen.push(f)
      const ok = rnd() < truth()[f]
      stats[f] = { ...stats[f], wins: stats[f].wins + (ok ? 1 : 0), losses: stats[f].losses + (ok ? 0 : 1) }
    }
    return chosen
  }
  const frac = (xs: Format[], f: Format) => xs.filter((x) => x === f).length / xs.length

  it('converge para o formato que rende mais, mas testou o outro no comeco', () => {
    const chosen = run(() => ({ dictation: 0.85, pronunciation: 0.5 }), 300, 21)
    expect(chosen.slice(0, 30).includes('pronunciation')).toBe(true) // explorou
    expect(frac(chosen.slice(100), 'dictation')).toBeGreaterThan(0.85)
  })
  it('vale para os dois lados (nao tem preferencia embutida)', () => {
    const chosen = run(() => ({ dictation: 0.45, pronunciation: 0.85 }), 300, 22)
    expect(frac(chosen.slice(100), 'pronunciation')).toBeGreaterThan(0.85)
  })
  it('quando os dois rendem igual, continua misturando', () => {
    const chosen = run(() => ({ dictation: 0.7, pronunciation: 0.7 }), 400, 23)
    const d = frac(chosen.slice(100), 'dictation')
    expect(d).toBeGreaterThan(0.15)
    expect(d).toBeLessThan(0.85)
  })
  it('o minimo de amostras para adaptar e razoavel', () => {
    expect(MIN_SAMPLES).toBeGreaterThanOrEqual(6)
  })
})
