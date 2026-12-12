// Adaptacao ao jeito de estudar de cada pessoa. Ideia simples e honesta: olhar, no historico de revisoes, QUE TIPO de pratica veio antes de
// cada lembranca bem sucedida ou falha, e dar mais espaco ao tipo que costuma funcionar para esta pessoa, sem parar de testar os outros.
//
// Nao e ciencia: o tipo de pratica anterior nao e a unica causa de lembrar (o assunto, o intervalo e o dia contam). E um guia aproximado
// que muda a mistura da licao, nunca esconde um formato para sempre, e que a pessoa pode ver em Progresso ("Como voce aprende").

import type { Topic } from './types.ts'

export const FORMATS = ['mcq', 'dictation', 'pronunciation'] as const
export type Format = (typeof FORMATS)[number]

export interface FormatStat {
  format: Format
  wins: number // lembrancas ponderadas (revisao seguinte com nota >= 0,7)
  losses: number
  samples: number // pares de revisoes considerados (sem ponderar)
  rate: number // taxa suavizada, 0 a 1
}

const DAY = 86_400_000
const PASS = 0.7
/** O que aconteceu ha esta quantidade de dias vale metade: o jeito de estudar de alguem muda, e a escolha acompanha. */
export const HALF_LIFE_DAYS = 90
/** Menos que isso de pares no total e o historico ainda nao diz nada: a licao segue o padrao da camada de pratica. */
export const MIN_SAMPLES = 8

const isFormat = (k: string): k is Format => (FORMATS as readonly string[]).includes(k)

/**
 * Para cada par de revisoes seguidas do mesmo assunto, credita o tipo de pratica da PRIMEIRA com o resultado da SEGUNDA (lembrou ou nao).
 * Pares no mesmo dia (reteste) nao medem retencao e ficam de fora; quanto maior o intervalo, mais o par pesa, e os mais antigos pesam menos.
 */
export function formatStats(topics: Topic[], now: number = Date.now()): Record<Format, FormatStat> {
  const acc = Object.fromEntries(FORMATS.map((f) => [f, { wins: 0, losses: 0, samples: 0 }])) as Record<Format, { wins: number; losses: number; samples: number }>
  for (const t of topics) {
    const h = [...t.srs.history].sort((a, b) => a.at - b.at)
    for (let i = 0; i + 1 < h.length; i++) {
      const prev = h[i]
      const next = h[i + 1]
      const days = (next.at - prev.at) / DAY
      if (!isFormat(prev.kind) || days < 0.5) continue
      const age = Math.max(0, (now - next.at) / DAY)
      const w = Math.min(1, Math.max(0.3, days / 5)) * 0.5 ** (age / HALF_LIFE_DAYS)
      const a = acc[prev.kind]
      a.samples++
      if (next.score >= PASS) a.wins += w
      else a.losses += w
    }
  }
  return Object.fromEntries(FORMATS.map((f) => [f, { format: f, ...acc[f], rate: (acc[f].wins + 1) / (acc[f].wins + acc[f].losses + 2) }])) as Record<Format, FormatStat>
}

export const totalSamples = (s: Record<Format, FormatStat>) => FORMATS.reduce((n, f) => n + s[f].samples, 0)

function normal(rnd: () => number): number {
  return Math.sqrt(-2 * Math.log(rnd() || 1e-12)) * Math.cos(2 * Math.PI * rnd())
}

/** Gama (forma >= 1) pelo metodo de Marsaglia e Tsang. */
function gamma(shape: number, rnd: () => number): number {
  const d = shape - 1 / 3
  const c = 1 / Math.sqrt(9 * d)
  for (;;) {
    let x: number
    let v: number
    do {
      x = normal(rnd)
      v = 1 + c * x
    } while (v <= 0)
    v = v * v * v
    const u = rnd() || 1e-12
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v
  }
}

/** Sorteio de uma taxa plausivel para quem teve `wins` lembrancas e `losses` falhas (Beta(1 + wins, 1 + losses)). */
export function sampleBeta(wins: number, losses: number, rnd: () => number): number {
  const x = gamma(1 + wins, rnd)
  const y = gamma(1 + losses, rnd)
  return x / (x + y)
}

/**
 * Escolhe entre os formatos por amostragem de Thompson: sorteia uma taxa plausivel de cada um e fica com a maior. Quem tem poucas
 * amostras tem taxa muito incerta e ganha de vez em quando (explora); quem tem muitas e vai bem ganha quase sempre (aproveita).
 */
export function chooseFormat(stats: Record<Format, FormatStat>, options: Format[], rnd: () => number): Format {
  let best = options[0]
  let top = -1
  for (const f of options) {
    const s = sampleBeta(stats[f].wins, stats[f].losses, rnd)
    if (s > top) {
      top = s
      best = f
    }
  }
  return best
}
