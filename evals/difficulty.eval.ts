import { describe } from 'vitest'
import { nextDifficulty } from '../src/learning/practice.ts'
import { evalCase, mean, round } from './harness.ts'
import { seeded } from './learners.ts'
import { SEEDS } from './sim.ts'

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))
/** Dificuldade do app (1 a 5) em unidades logit: o nivel 3 e "do tamanho" de quem tem habilidade 0. */
const delta = (level: number) => (level - 3) * 1.0

type Policy = (state: { level: number; outcomes: number[]; trial: number }, rnd: () => number) => number

/** Um aprendiz com habilidade `theta` pratica `trials` vezes; devolve a taxa de acerto nos ultimos 2/3. */
function run(theta: number, seed: number, policy: Policy, trials = 300): number {
  const rnd = seeded(seed)
  const state = { level: 2, outcomes: [] as number[], trial: 0 }
  const hits: number[] = []
  for (let t = 0; t < trials; t++) {
    state.trial = t
    const ok = rnd() < sigmoid(theta - delta(state.level))
    state.outcomes.push(ok ? 0.95 : 0.3)
    if (t >= trials / 3) hits.push(ok ? 1 : 0)
    state.level = policy(state, rnd)
  }
  return mean(hits)
}

const controller: Policy = (s) => nextDifficulty(s.level, s.outcomes)
const fixed = (level: number): Policy => () => level
const random: Policy = (_s, rnd) => 1 + Math.floor(rnd() * 5)

describe('dificuldade', () => {
  evalCase({
    id: 'E04', title: 'O controle de dificuldade mantem o acerto perto de 85%', area: 'dificuldade',
    studies: [
      { cite: 'Wilson, Shenhav, Straccia & Cohen (2019). The Eighty Five Percent Rule for optimal learning. Nature Communications, 10, 4646.', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6831579' },
      { cite: 'Bjork & Bjork (2011). Making things hard on yourself, but in a good way: Creating desirable difficulties to enhance learning.' },
    ],
    claim: 'A aprendizagem e mais rapida quando a tarefa tem dificuldade em que o aprendiz acerta cerca de 85% das vezes (erra ~15%), nem facil demais nem dificil demais.',
    method: 'Aprendizes de 4 habilidades diferentes (theta = 0, 1, 2, 3 em logit) praticam 300 vezes; a chance de acerto e sigmoide(theta - dificuldade), com a dificuldade 1 a 5 do app. Compara o controle do app (nextDifficulty) com nivel fixo 3, nivel fixo 2 (o inicial) e nivel sorteado. Mede o acerto medio nos ultimos 200 lances, 8 sementes.',
    pass: 'Desvio medio do controle em relacao a 0,85 <= 0,08 e menor que o de CADA uma das tres alternativas.',
    limits: 'Wilson et al. demonstram a regra em tarefas simples de classificacao binaria com ruido gaussiano e avisam que estende-la a aprendizagem escolar e especulativo. Aqui so se mostra que o controle do app mira esse alvo; nao que 85% seja o ideal para aprender ingles.',
  }, () => {
    const thetas = [0, 1, 2, 3]
    const dev = (p: Policy) => mean(thetas.map((th) => mean(SEEDS.map((s) => Math.abs(run(th, s * 31, p) - 0.85)))))
    const rate = (p: Policy, th: number) => mean(SEEDS.map((s) => run(th, s * 31, p)))
    const D = { controle: dev(controller), 'nivel 3': dev(fixed(3)), 'nivel 2': dev(fixed(2)), sorteado: dev(random) }
    const out: Record<string, number | string> = {}
    for (const [k, v] of Object.entries(D)) out[`desvio medio de 0,85: ${k}`] = round(v)
    for (const th of thetas) out[`acerto do controle, habilidade ${th}`] = round(rate(controller, th))
    const pass = D.controle <= 0.08 && D.controle < D['nivel 3'] && D.controle < D['nivel 2'] && D.controle < D.sorteado
    return { metrics: out, pass, detail: pass ? undefined : 'o controle ficou longe de 85% ou nao venceu as alternativas' }
  })
})
