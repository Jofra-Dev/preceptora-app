// Estrutura de uma avaliacao (eval). Cada uma e um "cartao" que diz, antes do numero:
//   qual estudo sustenta a ideia, o que ele afirma, como medimos AQUI, qual e o criterio de aprovacao e o que a avaliacao NAO prova.
// O criterio de aprovacao e escrito antes de olhar o resultado. Se o resultado reprova, a reprovacao e o achado: ou se corrige o
// codigo (quando a literatura apoia), ou o limite fica registrado em docs/EVALS.md. Nunca se ajusta o limiar para passar.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

export interface Study {
  cite: string
  url?: string
}

export interface EvalCard {
  id: string
  title: string
  area: 'memoria' | 'dificuldade' | 'pratica' | 'adaptacao' | 'busca' | 'conteudo' | 'robustez'
  studies: Study[]
  /** O que a literatura (ou a propriedade desejada) afirma. */
  claim: string
  /** Como medimos aqui, com que aprendiz simulado ou dados. */
  method: string
  /** Criterio de aprovacao, definido antes do resultado. */
  pass: string
  /** O que esta avaliacao nao prova. */
  limits: string
  /**
   * Se a avaliacao reprova e a causa ja foi investigada e e uma troca ou limite conhecido (nao um erro), a explicacao vai aqui.
   * O resultado fica registrado como "lacuna conhecida" e aparece no relatorio; a suite nao quebra. Sem este campo, reprovar quebra a suite.
   */
  knownGap?: string
}

export interface EvalResult {
  metrics: Record<string, number | string>
  pass: boolean
  detail?: string
}

const DIR = join(import.meta.dirname, 'results')

function write(card: EvalCard, status: 'pass' | 'fail' | 'gap' | 'skipped', r: EvalResult | null, ms: number, note?: string): void {
  mkdirSync(DIR, { recursive: true })
  writeFileSync(join(DIR, `${card.id}.json`), JSON.stringify({ card, status, metrics: r?.metrics ?? {}, detail: r?.detail ?? note ?? '', ms, at: new Date().toISOString() }, null, 2))
}

export function evalCase(card: EvalCard, run: () => Promise<EvalResult> | EvalResult): void {
  it(`${card.id} ${card.title}`, async () => {
    const t0 = Date.now()
    const r = await run()
    const gap = !r.pass && !!card.knownGap
    write(card, r.pass ? 'pass' : gap ? 'gap' : 'fail', r, Date.now() - t0)
    if (gap) return
    expect(r.pass, `${card.id}: ${r.detail ?? JSON.stringify(r.metrics)}`).toBe(true)
  })
}

/** Avaliacao que precisa de algo que nao esta disponivel agora (ex.: uma chave de API). Fica registrada como "pulada", com o motivo. */
export function evalSkipped(card: EvalCard, reason: string): void {
  it.skip(`${card.id} ${card.title}`, () => undefined)
  write(card, 'skipped', null, 0, reason)
}

export const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
export const round = (x: number, d = 3): number => Math.round(x * 10 ** d) / 10 ** d
