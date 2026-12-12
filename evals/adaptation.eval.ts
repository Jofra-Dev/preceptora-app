import { describe } from 'vitest'
import { MIN_SAMPLES, chooseFormat, formatStats, totalSamples } from '../src/learning/adapt.ts'
import type { Format } from '../src/learning/adapt.ts'
import { newTopic } from '../src/learning/srs.ts'
import type { Topic } from '../src/learning/types.ts'
import { evalCase, mean, round } from './harness.ts'
import { seeded } from './learners.ts'
import { DAY, SEEDS, START } from './sim.ts'

type Audio = 'dictation' | 'pronunciation'
type Truth = Record<Audio, number>

/**
 * Um aprendiz que revisa 6 assuntos em rodizio, 1 por dia. Quando revisa um assunto, lembra com a chance do formato com que praticou
 * da vez anterior. O app escolhe o formato desta vez com o PIPELINE REAL (formatStats + chooseFormat, com o minimo de amostras e a
 * ponderacao por idade): nada do que esta em src/learning/adapt.ts e reimplementado aqui.
 */
function runUser(truthAt: (trial: number) => Truth, trials: number, seed: number) {
  const rnd = seeded(seed)
  let topics: Topic[] = Array.from({ length: 6 }, (_, i) => newTopic(`t${i}`, 'grammar', 0, START))
  const prev: (Audio | null)[] = new Array(6).fill(null)
  const chosen: Audio[] = []
  let regret = 0, randomRegret = 0
  for (let t = 0; t < trials; t++) {
    const i = t % 6
    const now = t * DAY
    const truth = truthAt(t)
    const remembered = rnd() < (prev[i] ? truth[prev[i]!] : 0.5)
    const stats = formatStats(topics, now)
    const options: Audio[] = ['dictation', 'pronunciation']
    // antes de ter amostras o app segue o padrao da camada de pratica, que alterna os formatos: aqui, sorteio igual
    const fmt: Audio = totalSamples(stats) < MIN_SAMPLES ? options[Math.floor(rnd() * 2)] : (chooseFormat(stats, options as Format[], rnd) as Audio)
    topics = topics.map((tp, k) => (k === i ? { ...tp, srs: { ...tp.srs, history: [...tp.srs.history, { at: now, score: remembered ? 0.9 : 0.3, kind: fmt }].slice(-40) } } : tp))
    prev[i] = fmt
    chosen.push(fmt)
    const best = Math.max(truth.dictation, truth.pronunciation)
    regret += best - truth[fmt]
    randomRegret += best - (truth.dictation + truth.pronunciation) / 2
  }
  return { chosen, regret, randomRegret }
}

const share = (xs: Audio[], f: Audio, from: number, to = xs.length) => xs.slice(from, to).filter((x) => x === f).length / (to - from)
const A: Truth = { dictation: 0.85, pronunciation: 0.55 }
const B: Truth = { dictation: 0.55, pronunciation: 0.85 }
const C: Truth = { dictation: 0.7, pronunciation: 0.7 }

describe('adaptacao ao jeito de estudar', () => {
  evalCase({
    id: 'E08', title: 'A mistura de formatos converge para o que funciona para a pessoa, acompanha mudancas e nao se prende', area: 'adaptacao',
    studies: [
      { cite: 'Thompson (1933). On the likelihood that one unknown probability exceeds another in view of the evidence of two samples. Biometrika, 25, 285-294.' },
      { cite: 'Chapelle & Li (2011). An empirical evaluation of Thompson sampling. NIPS 2011.', url: 'https://papers.nips.cc/paper/2011/hash/e53a0a2978c28872a4505bdb51db06dc-Abstract.html' },
      { cite: 'Pashler, McDaniel, Rohrer & Bjork (2008). Learning styles: Concepts and evidence. Psychological Science in the Public Interest, 9(3), 105-119.', url: 'https://pubmed.ncbi.nlm.nih.gov/26162104/' },
    ],
    claim: 'A amostragem de Thompson equilibra explorar e aproveitar: converge para a melhor opcao sem abandonar as outras cedo demais. ATENCAO: Pashler et al. mostram que nao ha evidencia de que ajustar o ensino a "estilos de aprendizagem" melhore a aprendizagem. Esta adaptacao nao pergunta o estilo da pessoa: mede o que seguiu uma lembranca bem-sucedida DELA e so muda a mistura dos formatos, e a eficacia disso em pessoas reais nao esta demonstrada.',
    method: 'Pipeline real (formatStats com ponderacao por idade, chooseFormat, minimo de 8 amostras), 8 sementes. Cenarios: A) ditado 0,85 x pronuncia 0,55 (300 lances); B) o inverso; C) iguais, 0,70 (400 lances); D) muda de A para B no lance 180 (360 lances). Mede a fracao do melhor formato nos ultimos 40% e o arrependimento acumulado contra um sorteio igual.',
    pass: 'A e B: melhor formato em >= 80% dos ultimos 40% e arrependimento <= 60% do sorteio. C: nenhum formato abaixo de 15% nem acima de 85%. D: o novo melhor formato em >= 55% dos ultimos 60 lances.',
    limits: 'So mostra que o algoritmo faz o que se propoe sobre um aprendiz sintetico. NAO mostra que a mistura adaptativa melhora a aprendizagem de pessoas: isso exige um teste controlado. O app mostra os numeros em Progresso para a pessoa poder discordar.',
  }, () => {
    const scenario = (truthAt: (t: number) => Truth, trials: number) => SEEDS.map((s) => runUser(truthAt, trials, s * 101))
    const a = scenario(() => A, 300), b = scenario(() => B, 300), c = scenario(() => C, 400), d = scenario((t) => (t < 180 ? A : B), 360)
    const late = (n: number) => Math.floor(n * 0.6)
    const M = {
      a: mean(a.map((r) => share(r.chosen, 'dictation', late(300)))), aReg: mean(a.map((r) => r.regret / r.randomRegret)),
      b: mean(b.map((r) => share(r.chosen, 'pronunciation', late(300)))), bReg: mean(b.map((r) => r.regret / r.randomRegret)),
      c: mean(c.map((r) => share(r.chosen, 'dictation', late(400)))),
      d: mean(d.map((r) => share(r.chosen, 'pronunciation', 300))),
    }
    return {
      metrics: {
        'A: ditado melhor, fracao do ditado no fim | arrependimento vs sorteio': `${round(M.a)} | ${round(M.aReg)}`,
        'B: pronuncia melhor, fracao da pronuncia no fim | arrependimento vs sorteio': `${round(M.b)} | ${round(M.bReg)}`,
        'C: iguais, fracao do ditado no fim': round(M.c),
        'D: mudou no lance 180, fracao do novo melhor nos ultimos 60': round(M.d),
      },
      pass: M.a >= 0.8 && M.aReg <= 0.6 && M.b >= 0.8 && M.bReg <= 0.6 && M.c >= 0.15 && M.c <= 0.85 && M.d >= 0.55,
    }
  })
})
