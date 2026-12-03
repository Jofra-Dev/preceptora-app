// Agendador FSRS-6 (Free Spaced Repetition Scheduler), em dias inteiros.
//
// Formulas e parametros padrao adaptados de ts-fsrs 5.2.3 (MIT, Open Spaced Repetition, https://github.com/open-spaced-repetition/ts-fsrs),
// via o plugin de flashcards do LearnHarness (AGPL-3.0, https://github.com/amosblomqvist/learnharness): a reescrita aqui e independente,
// sem passos de aprendizado em minutos (o app agenda por dia) e sem dependencias. Licenca do ts-fsrs: veja NOTICE.md.
//
// Ideia central: cada assunto tem uma ESTABILIDADE (S: dias ate a chance de lembrar cair para 90%) e uma DIFICULDADE (D: 1 a 10).
// Lembrar logo antes de esquecer reforca muito mais do que revisar cedo demais, e esquecer reduz a estabilidade em vez de zerar.

const W = [
  0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912,
  0.0658, 0.1542,
] as const
const DECAY = -W[20]
const FACTOR = Math.exp(Math.log(0.9) / DECAY) - 1
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)

export type Rating = 1 | 2 | 3 | 4 // 1 errou, 2 dificil, 3 bom, 4 facil

export interface Memory {
  s: number // estabilidade em dias
  d: number // dificuldade de 1 a 10
}

/** Chance de lembrar apos `elapsed` dias, dada a estabilidade. 0.9 quando elapsed = s. */
export function retrievability(s: number, elapsed: number): number {
  if (s <= 0) return 0
  return Math.pow(1 + (FACTOR * Math.max(0, elapsed)) / s, DECAY)
}

/** Dias ate a chance de lembrar cair para `retention` (0 a 1). */
export function intervalFor(s: number, retention = 0.9): number {
  const r = clamp(retention, 0.7, 0.99)
  return (s / FACTOR) * (Math.pow(r, 1 / DECAY) - 1)
}

const initD = (rating: Rating) => W[4] - Math.exp((rating - 1) * W[5]) + 1

export function initialMemory(rating: Rating): Memory {
  return { s: Math.max(W[rating - 1], 0.1), d: clamp(initD(rating), 1, 10) }
}

function nextD(d: number, rating: Rating): number {
  const delta = (-W[6] * (rating - 3) * (10 - d)) / 9
  return clamp(W[7] * initD(4) + (1 - W[7]) * (d + delta), 1, 10)
}

/** Nova estabilidade depois de uma revisao (`elapsed` dias desde a anterior). */
export function nextS(m: Memory, rating: Rating, elapsed: number): number {
  const r = retrievability(m.s, elapsed)
  if (rating === 1) {
    const forgot = W[11] * Math.pow(m.d, -W[12]) * (Math.pow(m.s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14])
    return clamp(Math.min(forgot, m.s / Math.exp(W[17] * W[18])), 0.1, 36500)
  }
  const hard = rating === 2 ? W[15] : 1
  const easy = rating === 4 ? W[16] : 1
  const gain = 1 + Math.exp(W[8]) * (11 - m.d) * Math.pow(m.s, -W[9]) * (Math.exp((1 - r) * W[10]) - 1) * hard * easy
  return clamp(m.s * gain, 0.1, 36500)
}

/** Aplica uma revisao. Mesmo dia (elapsed 0) usa a regra de curto prazo do FSRS-6. */
export function review(m: Memory | null, rating: Rating, elapsed: number): Memory {
  if (!m) return initialMemory(rating)
  const d = nextD(m.d, rating)
  if (elapsed < 1) {
    const inc = Math.pow(m.s, -W[19]) * Math.exp(W[17] * (rating - 3 + W[18]))
    return { s: clamp(m.s * (rating >= 3 ? Math.max(inc, 1) : inc), 0.1, 36500), d }
  }
  return { s: nextS(m, rating, elapsed), d }
}

/** Nota 0 a 1 vira avaliacao 1 a 4. Os cortes seguem as faixas do app: < 0.6 errou, < 0.75 dificil, < 0.9 bom. */
export function ratingOf(score: number): Rating {
  return score < 0.6 ? 1 : score < 0.75 ? 2 : score < 0.9 ? 3 : 4
}
