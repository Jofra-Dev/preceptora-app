// Planejador de pratica. Ideias do LearnHarness (doutrina de pratica) em codigo deterministico, para o modelo nao ter que "adivinhar":
//  - recuperar > reler: o assunto tem de estar INATIVO quando a situacao chega (nada de blocos do mesmo assunto em sequencia);
//  - camadas da mais barata para a mais cara: lembrar -> distinguir -> compor; roda a mais barata que ainda nao foi demonstrada;
//  - dificuldade na faixa de ~85% de acerto: sobe com acerto limpo, desce com erro;
//  - todo erro e retestado antes de a sessao acabar, numa superficie nova.

import { retrievability } from './fsrs.ts'
import { daysUntil, localDate, memoryOf, struggling } from './srs.ts'
import { MODES } from './types.ts'
import type { Exercise, Mode, Topic } from './types.ts'

export const BAND_LOW = 0.7
export const BAND_HIGH = 0.92
export const MIN_DIFFICULTY = 1
export const MAX_DIFFICULTY = 5
export const MODE_TTL_DAYS = 30 // uma camada demonstrada ha mais tempo que isso volta a valer como "nao demonstrada"

/** Chance atual de lembrar o assunto (0 a 1); assuntos sem historico valem 0. */
export function recallNow(t: Topic, today: string = localDate()): number {
  const mem = memoryOf(t.srs, t.level)
  if (!mem || !t.srs.last) return 0
  return retrievability(mem.s, Math.max(0, -daysUntil(t.srs.last, today)))
}

/** Camada a treinar: a mais barata ainda nao demonstrada (ou com demonstracao antiga); se todas valem, a mais antiga. */
export function nextMode(t: Topic, today: string = localDate()): Mode {
  const seen = t.modes ?? {}
  const fresh = (m: Mode) => {
    const d = seen[m]
    return !!d && -daysUntil(d, today) <= MODE_TTL_DAYS
  }
  const missing = MODES.find((m) => !fresh(m))
  if (missing) return missing
  return [...MODES].sort((a, b) => (seen[a] ?? '').localeCompare(seen[b] ?? ''))[0]
}

/** Registra que uma camada foi demonstrada (acerto >= 0.7). As camadas posteriores dependem das anteriores: falhar uma derruba as seguintes. */
export function markMode(t: Topic, mode: Mode, score: number, today: string = localDate()): void {
  const modes = { ...(t.modes ?? {}) }
  if (score >= BAND_LOW) modes[mode] = today
  else {
    // o que nao vem a mente nao se distingue, e o que nao se distingue nao se compoe
    for (const m of MODES.slice(MODES.indexOf(mode))) delete modes[m]
  }
  t.modes = modes
}

/** Quantos acertos seguidos para subir um nivel. Com "n para cima, 1 para baixo" a escada converge para o acerto p em que p^n = 0,5: n = 4 da ~84%. */
export const STEPS_UP = 4

/**
 * Dificuldade (1 a 5) da proxima demanda, mirando ~85% de acerto: escada "4 para cima, 1 para baixo" (Levitt, 1971).
 * Um erro (nota < BAND_LOW) desce um nivel na hora; quatro acertos seguidos (nota >= BAND_LOW) sobem um. Conta os acertos desde o ultimo
 * erro, entao nao precisa guardar estado: o 5o acerto seguido nao sobe de novo, so o 8o. `outcomes` = notas deste assunto, a mais antiga primeiro.
 */
export function nextDifficulty(current: number, outcomes: number[]): number {
  let d = current
  if (outcomes.length) {
    let streak = 0
    for (let i = outcomes.length - 1; i >= 0 && outcomes[i] >= BAND_LOW; i--) streak++
    if (outcomes[outcomes.length - 1] < BAND_LOW) d -= 1
    else if (streak % STEPS_UP === 0) d += 1
  }
  return Math.min(MAX_DIFFICULTY, Math.max(MIN_DIFFICULTY, d))
}

export interface Target {
  topic: Topic
  mode: Mode
  difficulty: number
  why: string
}

/**
 * Proximos alvos da sessao: mais fracos primeiro, mais "servidos" (muitas dificuldades), menos ativos recentemente.
 * Intercala: nunca o mesmo assunto duas vezes seguidas (a troca limpa a ativacao e e o que faz a recuperacao valer).
 */
export function pickTargets(topics: Topic[], n = 4, today: string = localDate(), avoid: string | null = null): Target[] {
  const scored = topics.map((t) => {
    const r = recallNow(t, today)
    const idle = t.srs.last ? Math.max(0, -daysUntil(t.srs.last, today)) : 30
    const due = t.srs.due <= today ? 1 : 0
    const score =
      (struggling(t) ? 2 : 0) + (1 - r) * 2 + due * 1.2 + Math.min(1, t.difficulties.length / 4) * 0.8 + Math.min(1, idle / 14) * 0.6 +
      (t.level === null ? 0.5 : (100 - t.level) / 100)
    const why = struggling(t) ? 'struggling' : due ? 'due for review' : r < 0.8 ? `recall ${Math.round(r * 100)}%` : 'keep fresh'
    return { t, score, why }
  })
  scored.sort((a, b) => b.score - a.score)
  const out: Target[] = []
  const pool = [...scored]
  let last = avoid
  while (out.length < n && pool.length) {
    const i = pool.findIndex((x) => x.t.id !== last)
    const [pick] = pool.splice(i < 0 ? 0 : i, 1)
    out.push({ topic: pick.t, mode: nextMode(pick.t, today), difficulty: pick.t.difficultyLevel ?? 2, why: pick.why })
    last = pick.t.id
  }
  return out
}

export interface Retest {
  topic: string
  score: number
  exerciseId: string
}

/**
 * Erros e acertos "no limite" desta sessao que ainda nao foram retestados: um exercicio com nota < 0.7 sem exercicio posterior
 * no mesmo assunto com nota >= 0.7. O retestes devem usar frases/situacoes NOVAS.
 */
export function pendingRetests(exercises: Exercise[]): Retest[] {
  const done = exercises.filter((e) => e.result && e.result.score !== null).sort((a, b) => a.created - b.created)
  const out: Retest[] = []
  done.forEach((e, i) => {
    if ((e.result?.score ?? 1) >= BAND_LOW) return
    const later = done.slice(i + 1).some((x) => x.topic === e.topic && (x.result?.score ?? 0) >= BAND_LOW)
    if (!later) out.push({ topic: e.topic, score: e.result!.score!, exerciseId: e.id })
  })
  return out
}

/** Bloco de texto para o prompt do tutor: o que praticar agora, em que camada, em que dificuldade, e o que ainda precisa de reteste. */
export function planText(targets: Target[], retests: Retest[]): string[] {
  const lines: string[] = []
  if (targets.length) {
    lines.push('- PRACTICE PLAN (interleaved, weakest first; follow this order and do not announce the target or the mode to the user):')
    targets.forEach((x, i) => lines.push(`  ${i + 1}. ${x.topic.name} | mode: ${x.mode} | difficulty ${x.difficulty}/5 | ${x.why}`))
  }
  if (retests.length) {
    lines.push('- RETEST BEFORE ENDING THE SESSION (new sentences/situations, never the same items): ' + retests.map((r) => `${r.topic} (${Math.round(r.score * 100)}%)`).join(', '))
  }
  return lines
}
