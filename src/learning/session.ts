// Sessao de tarefas (estilo Duolingo): cada item de um exercicio vira uma tarefa, respondida uma por vez, com retorno na hora.
// Aqui fica so a logica pura (quais tarefas, se acertou, quantos pontos); a tela esta em ui/Session.tsx.

import { align } from './align.ts'
import type { AlignOp, DictationExercise, Exercise, McqExercise, PronunciationExercise, WrittenExercise } from './types.ts'

/** Uma tarefa = um item de um exercicio. `last` marca o ultimo item: so ali o exercicio inteiro e corrigido e gravado na memoria. */
export interface Task {
  exId: string
  index: number
  last: boolean
}

/** Exercicios ja respondidos ficam de fora (reabrir um cartao antigo nao regrava nada). */
export function tasksOf(exercises: Exercise[]): Task[] {
  const out: Task[] = []
  for (const ex of exercises) {
    if (ex.result) continue
    ex.items.forEach((_, index) => out.push({ exId: ex.id, index, last: index === ex.items.length - 1 }))
  }
  return out
}

/** Nota minima para contar como acerto em ditado e pronuncia. */
export const PASS_SCORE = 0.85

/** `right`/`wrong`: tem gabarito automatico. `done`: respondida, mas corrigida depois pela professora (escrita) ou pulada. */
export type Outcome = 'right' | 'wrong' | 'done'

export interface Verdict {
  outcome: Outcome
  /** Para mostrar a frase certa quando errou (ditado, pronuncia) ou a resposta de exemplo (escrita). */
  answer?: string
  ops?: AlignOp[]
  score?: number
}

export function mcqVerdict(item: McqExercise['items'][number], pick: number | null): Verdict {
  return { outcome: pick === item.answer ? 'right' : 'wrong', answer: item.options[item.answer] }
}

export function dictationVerdict(item: DictationExercise['items'][number], typed: string, lang: string): Verdict {
  const a = align(item.text, typed, lang)
  return { outcome: a.score >= PASS_SCORE ? 'right' : 'wrong', answer: item.text, ops: a.ops, score: a.score }
}

export function writtenVerdict(item: WrittenExercise['items'][number]): Verdict {
  return { outcome: 'done', answer: item.reference || undefined }
}

export function pronunciationVerdict(item: PronunciationExercise['items'][number]): Verdict | null {
  const a = item.attempt
  if (!a) return null
  return { outcome: a.score >= PASS_SCORE ? 'right' : 'wrong', answer: item.text, ops: a.ops, score: a.score }
}

export interface Tally {
  right: number
  wrong: number
  done: number
  /** Maior sequencia de acertos seguidos. */
  bestCombo: number
  xp: number
}

export const XP_RIGHT = 10
export const XP_DONE = 5
export const XP_WRONG = 3
export const XP_PERFECT = 10

/** Sequencia atual: so acertos a aumentam, um erro a zera, tarefas sem gabarito nao mexem. */
export function comboAfter(outcomes: Outcome[]): number {
  let c = 0
  for (const o of outcomes) {
    if (o === 'right') c++
    else if (o === 'wrong') c = 0
  }
  return c
}

export function tally(outcomes: Outcome[]): Tally {
  let combo = 0, best = 0, xp = 0
  const n = { right: 0, wrong: 0, done: 0 }
  for (const o of outcomes) {
    n[o]++
    if (o === 'right') { combo++; best = Math.max(best, combo); xp += XP_RIGHT + (combo >= 3 ? 2 : 0) }
    else if (o === 'wrong') { combo = 0; xp += XP_WRONG }
    else xp += XP_DONE
  }
  if (n.right > 0 && n.wrong === 0 && n.done === 0) xp += XP_PERFECT
  return { ...n, bestCombo: best, xp }
}

/** Porcentagem de acertos entre as tarefas com gabarito (0 quando nao ha nenhuma). */
export function accuracy(t: Tally): number {
  const graded = t.right + t.wrong
  return graded ? Math.round((t.right / graded) * 100) : 0
}
