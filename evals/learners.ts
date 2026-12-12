// Aprendizes simulados. A regra de ouro das avaliacoes de agendamento: o aprendiz NUNCA usa o mesmo modelo de memoria do agendador
// (FSRS, curva de potencia), senao o agendador "acerta" por construcao. Aqui ha quatro familias de esquecimento, todas diferentes entre si:
//  - exp-spacing: um unico expoente que cresce mais quando a revisao vem perto de esquecer (o modelo ja usado para afinar o agendador:
//    serve para ver se ele sobreajustou);
//  - two-process: uma parte "recente" que some depressa e uma base consolidada que decai devagar; lembrar com esforco consolida e
//    encolhe a parte recente;
//  - act-r: tracos de memoria com decaimento que depende da ativacao no momento do estudo (familia de Pavlik & Anderson, 2005; parametros
//    escolhidos para dar um efeito de espacamento plausivel, nao ajustados a dados);
//  - mixed: cada assunto sorteia uma das tres (pessoas reais misturam assuntos faceis e dificeis, de naturezas diferentes).

import { rng } from '../src/core/rng.ts'

export type Family = 'exp-spacing' | 'two-process' | 'act-r' | 'mixed'
export const FAMILIES: Family[] = ['exp-spacing', 'two-process', 'act-r', 'mixed']

export interface StudyResult {
  ok: boolean // o aprendiz acertou (inclui chute, se houver)
  known: boolean // acertou de verdade (nao foi chute)
  p: number // chance de lembrar de verdade antes desta revisao
}

export interface Learner {
  /** Chance de lembrar no dia `day`, sem alterar nada. */
  p(day: number): number
  /** Revisa no dia `day`: sorteia o resultado e atualiza a memoria. `guess` = chance de acertar chutando (prova de multipla escolha). */
  study(day: number, rnd: () => number, guess?: number): StudyResult
}

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))

class ExpSpacing implements Learner {
  t90: number
  last = 0
  constructor(rnd: () => number) {
    this.t90 = 0.8 + rnd() * 2.2
  }
  p(day: number): number {
    return Math.pow(0.9, (day - this.last) / this.t90)
  }
  study(day: number, rnd: () => number, guess = 0): StudyResult {
    const p = this.p(day)
    const known = rnd() < p
    this.t90 = known ? this.t90 * (1.35 + 2.2 * (1 - p)) : Math.max(0.6, this.t90 * 0.45)
    this.last = day
    return { ok: known || rnd() < guess, known, p }
  }
}

class TwoProcess implements Learner {
  tf: number
  ts: number
  w: number // parte da memoria que e so "recente" e some depressa
  last = 0
  constructor(rnd: () => number) {
    this.tf = 0.7 + rnd() * 0.8
    this.ts = 8 + rnd() * 12
    this.w = 0.45 + rnd() * 0.2
  }
  p(day: number): number {
    const d = Math.max(0, day - this.last)
    // a parte recente decai depressa e sobra a base consolidada, que decai devagar
    return (this.w * Math.exp(-d / this.tf) + (1 - this.w)) * Math.exp(-d / this.ts)
  }
  study(day: number, rnd: () => number, guess = 0): StudyResult {
    const p = this.p(day)
    const known = rnd() < p
    // lembrar com esforco (p baixo) consolida mais a memoria lenta e encolhe a parte recente; esquecer faz o contrario
    if (known) {
      this.ts *= 1.25 + 2 * (1 - p)
      this.w = Math.max(0.05, this.w * 0.8)
    } else {
      this.ts = Math.max(0.8, this.ts * 0.5)
      this.w = Math.min(0.7, this.w * 1.3)
    }
    this.last = day
    return { ok: known || rnd() < guess, known, p }
  }
}

class ActR implements Learner {
  traces: { t: number; d: number }[] = []
  c: number
  alpha: number
  tau = -0.5
  s = 0.25
  constructor(rnd: () => number) {
    this.c = 0.2 + rnd() * 0.1
    this.alpha = 0.25 + rnd() * 0.2
    this.traces.push({ t: 0, d: this.alpha }) // 1o estudo: sem traco anterior, decai so com alpha
  }
  private activation(day: number): number {
    let sum = 0
    for (const tr of this.traces) sum += Math.pow(Math.max(day - tr.t, 0) + 0.02, -tr.d)
    return Math.log(sum)
  }
  p(day: number): number {
    return sigmoid((this.activation(day) - this.tau) / this.s)
  }
  study(day: number, rnd: () => number, guess = 0): StudyResult {
    const m = this.activation(day)
    const p = sigmoid((m - this.tau) / this.s)
    const known = rnd() < p
    // quanto mais ativo o traco no momento do estudo, mais rapido o novo traco decai (e o que gera o efeito de espacamento)
    this.traces.push({ t: day, d: this.c * Math.exp(Math.min(m, 3)) + this.alpha })
    return { ok: known || rnd() < guess, known, p }
  }
}

export function makeLearner(family: Family, rnd: () => number): Learner {
  if (family === 'exp-spacing') return new ExpSpacing(rnd)
  if (family === 'two-process') return new TwoProcess(rnd)
  if (family === 'act-r') return new ActR(rnd)
  const pick = rnd()
  return pick < 1 / 3 ? new ExpSpacing(rnd) : pick < 2 / 3 ? new TwoProcess(rnd) : new ActR(rnd)
}

export const seeded = rng
