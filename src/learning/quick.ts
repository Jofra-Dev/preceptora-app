// Acoes rapidas (botao +): cada uma prepara uma pratica SEM IA, com o mesmo motor das licoes da trilha.

import * as db from '../core/db.ts'
import { GUIDE_BY_SKILL, buildLesson, buildLevelCheck } from './lesson.ts'
import type { LessonOptions, LessonPlan } from './lesson.ts'
import { planDay } from './path.ts'
import type { Station } from './path.ts'
import { localDate } from './srs.ts'
import type { Skill } from './types.ts'

export type QuickKind = 'review' | 'dictation' | 'pronunciation' | 'level'

/** O dispositivo nao tem como fazer a pratica pedida (sem voz para ditar ou sem reconhecimento de fala para a pronuncia). */
export class QuickUnavailable extends Error {
  reason: 'noVoice' | 'sttMissing'
  constructor(reason: 'noVoice' | 'sttMissing') {
    super(reason)
    this.reason = reason
  }
}

export interface Quick {
  /** Nome que aparece no topo da pratica (o assunto, ou a verificacao de nivel). */
  title: string
  plan: LessonPlan
}

/** A proxima estacao da trilha de hoje: a atual; se nao ha, uma por fazer; se tudo esta feito, a primeira (da para praticar de novo). */
async function nextStation(today: string): Promise<Station | null> {
  const plan = planDay(await db.allTopics(), today)
  return plan.stations.find((s) => s.state === 'current') ?? plan.stations.find((s) => s.state === 'todo') ?? plan.stations[0] ?? null
}

/** Sem nada na memoria ainda: um assunto de partida, do primeiro guia da habilidade. */
async function starter(skill: Skill): Promise<Pick<Station, 'name' | 'skill' | 'mode' | 'difficulty'>> {
  const slug = GUIDE_BY_SKILL[skill][0]
  const title = (await db.getNote(`pack_${slug}`))?.title ?? 'English at work'
  return { name: title, skill, mode: 'recall', difficulty: 2 }
}

export async function buildQuick(kind: QuickKind, o: LessonOptions = {}): Promise<Quick> {
  const today = o.today ?? localDate()
  if (kind === 'level') {
    const plan = await buildLevelCheck({ ...o, today })
    return { title: plan.topic, plan }
  }
  if ((kind === 'dictation' && o.speak === false) || (kind === 'pronunciation' && o.listen === false)) {
    throw new QuickUnavailable(kind === 'dictation' ? 'noVoice' : 'sttMissing')
  }
  const station = await nextStation(today)
  // revisar sem nenhum assunto na memoria ainda: o melhor comeco e a verificacao de nivel
  if (!station && kind === 'review') return buildQuick('level', o)
  const target = station ?? (await starter(kind === 'pronunciation' ? 'pronunciation' : 'listening'))
  const plan = await buildLesson(target, { ...o, today, only: kind === 'review' ? undefined : kind })
  return { title: target.name, plan }
}
