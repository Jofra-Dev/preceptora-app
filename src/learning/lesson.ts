// Licao de uma estacao da trilha, montada SEM IA a partir dos guias embutidos: perguntas do banco (src/knowledge/quizbank.ts) e frases de
// exemplo dos proprios guias para ditado e pronuncia. A camada de pratica (lembrar, distinguir, compor) define a ordem dos passos e a
// dificuldade define o tamanho das frases; perguntas que a pessoa ainda nao viu vem primeiro.

import * as db from '../core/db.ts'
import { t } from '../core/i18n.ts'
import { hash, rng } from '../core/rng.ts'
import { QUIZ } from '../knowledge/quizbank.ts'
import type { Q } from '../knowledge/quizbank.ts'
import { search } from '../knowledge/retrieve.ts'
import { MIN_SAMPLES, chooseFormat, formatStats, totalSamples } from './adapt.ts'
import type { Format, FormatStat } from './adapt.ts'
import * as L from './service.ts'
import { localDate } from './srs.ts'
import type { Exercise, Mode, Skill } from './types.ts'

export const GUIDE_BY_SKILL: Record<Skill, string[]> = {
  conversation: ['meetings', 'stand-up'],
  writing: ['pull-request', 'async-writing'],
  vocabulary: ['false-friends', 'bug-report'],
  grammar: ['false-friends', 'stand-up'],
  listening: ['stand-up', 'meetings'],
  pronunciation: ['interview', 'stand-up'],
  reading: ['bug-report', 'incident'],
}

export interface Guide {
  slug: string
  title: string
  body: string
}

const slugOf = (noteId: string) => noteId.replace(/^pack_/, '')

/** Frases de exemplo entre aspas dos guias ("- "Yesterday I finished the login bug."") boas para ditar: sem reticencias, codigo nem numeros de ticket. */
export function examplePhrases(body: string): string[] {
  const out: string[] = []
  for (const line of body.split('\n')) {
    const m = line.trim().match(/^[-*]\s+"([^"]{12,180})"\.?$/)
    if (!m) continue
    const s = m[1].trim()
    if (/\.\.\.|`|#|\bX\b/.test(s)) continue
    const words = s.split(/\s+/).length
    if (words >= 4 && words <= 22) out.push(s)
  }
  return out
}

/** Guias que combinam com o assunto (os 2 melhores pela busca); sem combinacao, os padrao da habilidade. Sempre devolve algo se o pacote esta instalado. */
export async function guidesFor(name: string, skill: Skill): Promise<Guide[]> {
  const notes = (await db.allNotes()).filter((n) => n.trust === 'curated')
  const bySlug = new Map(notes.map((n) => [slugOf(n.id), n]))
  const slugs: string[] = []
  for (const h of await search(name, { k: 6 })) {
    const s = slugOf(h.noteId)
    if (h.trust === 'curated' && bySlug.has(s) && !slugs.includes(s)) slugs.push(s)
  }
  for (const s of GUIDE_BY_SKILL[skill]) if (slugs.length < 2 && bySlug.has(s) && !slugs.includes(s)) slugs.push(s)
  return slugs.slice(0, 2).map((s) => ({ slug: s, title: bySlug.get(s)!.title, body: bySlug.get(s)!.body }))
}

export interface McqInput {
  q: string
  options: string[]
  answer: number
  explain: string
}

export interface LessonStep {
  kind: 'mcq' | 'dictation' | 'pronunciation'
  questions?: McqInput[]
  ids?: string[] // perguntas do banco usadas (para nao repetir na proxima vez)
  phrases?: string[]
}

type AudioFormat = Exclude<Format, 'mcq'>

export interface LessonPlan {
  topic: string
  skill: Skill
  mode: Mode
  guides: string[] // titulos usados
  pickedFormat: AudioFormat | null // formato de audio escolhido pela adaptacao (null = seguiu o padrao da camada de pratica)
  steps: LessonStep[]
}

export interface LessonOptions {
  today?: string
  speak?: boolean // o aparelho fala (ditado)
  listen?: boolean // o aparelho ouve (pronuncia)
  explainIn?: 'pt' | 'en'
  stats?: Record<Format, FormatStat> // para testes; por padrao sai do historico de revisoes
}

type Seen = Record<string, string>

async function getSeen(): Promise<Seen> {
  return ((await (await db.getDb()).get('kv', 'lessonSeen')) as Seen | undefined) ?? {}
}

/** Frases perto do tamanho que a dificuldade pede (1 a 5 = ~7 a ~15 palavras), com um pouco de sorteio para nao ser sempre as mesmas. */
function pickPhrases(pool: string[], n: number, difficulty: number, rnd: () => number, avoid: Set<string>): string[] {
  const target = 5 + difficulty * 2
  return [...new Set(pool)]
    .filter((p) => !avoid.has(p))
    .map((p) => ({ p, score: Math.abs(p.split(/\s+/).length - target) + rnd() * 1.5 }))
    .sort((a, b) => a.score - b.score)
    .slice(0, n)
    .map((x) => x.p)
}

export async function buildLesson(s: { name: string; skill: Skill; mode: Mode; difficulty: number }, o: LessonOptions = {}): Promise<LessonPlan> {
  const today = o.today ?? localDate()
  const guides = await guidesFor(s.name, s.skill)
  const rnd = rng(hash(`${today}|${s.name}`))
  const seen = await getSeen()

  // perguntas: as dos guias que combinam, o que ainda nao foi visto (ou foi ha mais tempo) primeiro; depois completa com os guias padrao da habilidade
  const pool: { id: string; q: Q; tie: number }[] = []
  const slugs = [...guides.map((g) => g.slug), ...GUIDE_BY_SKILL[s.skill]]
  for (const slug of [...new Set(slugs)]) (QUIZ[slug] ?? []).forEach((q, i) => pool.push({ id: `${slug}:${i}`, q, tie: rnd() }))
  const order = (a: { id: string; tie: number }, b: { id: string; tie: number }) =>
    (seen[a.id] ?? '').localeCompare(seen[b.id] ?? '') || a.tie - b.tie
  const own = pool.filter((x) => guides.some((g) => x.id.startsWith(`${g.slug}:`))).sort(order)
  const rest = pool.filter((x) => !own.includes(x)).sort(order)
  const ranked = [...own, ...rest]
  const explainIn = o.explainIn ?? 'en'
  const mcq = (n: number): LessonStep => {
    const take = ranked.splice(0, n)
    return { kind: 'mcq', ids: take.map((x) => x.id), questions: take.map((x) => ({ q: x.q.q, options: x.q.options, answer: x.q.answer, explain: x.q[explainIn] })) }
  }

  const phrasePool = guides.flatMap((g) => examplePhrases(g.body))
  const used = new Set<string>()
  const phrases = (n: number): string[] => {
    const got = pickPhrases(phrasePool, n, s.difficulty, rnd, used)
    got.forEach((p) => used.add(p))
    return got
  }

  const speak = o.speak !== false && phrasePool.length >= 2
  const listen = o.listen !== false && phrasePool.length >= 2
  const steps: LessonStep[] = []
  const audio = (f: AudioFormat): void => {
    if (f === 'dictation' ? speak : listen) steps.push({ kind: f, phrases: phrases(2) })
    else steps.push(mcq(2)) // o aparelho nao fala/ouve: o passo vira perguntas
  }

  // Adaptacao: com historico suficiente, o formato de audio vem de uma amostragem (Thompson) sobre o que costuma funcionar para esta
  // pessoa; sem historico, segue o padrao da camada de pratica. Nunca tira o quiz: ele e a recuperacao mais barata.
  const stats = o.stats ?? formatStats(await db.allTopics())
  const avail: AudioFormat[] = [...(speak ? (['dictation'] as const) : []), ...(listen ? (['pronunciation'] as const) : [])]
  const picked = totalSamples(stats) >= MIN_SAMPLES && avail.length > 1 ? (chooseFormat(stats, avail, rnd) as AudioFormat) : null
  const byMode: AudioFormat = s.mode === 'discrimination' ? 'pronunciation' : 'dictation'
  const fmt = picked ?? (avail.includes(byMode) || !avail.length ? byMode : avail[0])
  const other: AudioFormat = fmt === 'dictation' ? 'pronunciation' : 'dictation'

  if (s.mode === 'composition') {
    audio(fmt)
    audio(other)
    steps.push(mcq(3))
  } else {
    steps.push(mcq(s.mode === 'discrimination' ? 4 : 3))
    audio(fmt)
  }
  return {
    topic: s.name, skill: s.skill, mode: s.mode, guides: guides.map((g) => g.title), pickedFormat: picked,
    steps: steps.filter((x) => (x.questions?.length ?? 0) > 0 || (x.phrases?.length ?? 0) > 0),
  }
}

/**
 * Cria os exercicios da licao (cartoes avulsos: nao ha conversa, so o assunto) e marca as perguntas como vistas.
 * Todos levam a habilidade do assunto: o servico faz o assunto assumir a habilidade do ultimo exercicio, e a estacao nao deve mudar de tipo por causa disso.
 */
export async function createLessonExercises(plan: LessonPlan, chatId = 'daily'): Promise<{ id: string; kind: LessonStep['kind'] }[]> {
  const out: { id: string; kind: LessonStep['kind'] }[] = []
  const today = localDate()
  const seen = await getSeen()
  const own = async (ex: Exercise): Promise<string> => {
    await db.putExercise({ ...ex, skill: plan.skill })
    return ex.id
  }
  for (const step of plan.steps) {
    if (step.kind === 'mcq') {
      const ex = await L.createMcq(chatId, plan.topic, plan.skill, t('lessonQuizTitle', { topic: plan.topic }), step.questions ?? [], 'practice', true, plan.mode)
      out.push({ id: await own(ex), kind: 'mcq' })
      for (const id of step.ids ?? []) seen[id] = today
    } else if (step.kind === 'dictation') {
      const ex = await L.createDictation(chatId, plan.topic, t('lessonDictationTitle', { topic: plan.topic }), step.phrases ?? [])
      out.push({ id: await own(ex), kind: 'dictation' })
    } else {
      const ex = await L.createPronunciation(chatId, plan.topic, t('lessonPronTitle', { topic: plan.topic }), step.phrases ?? [])
      out.push({ id: await own(ex), kind: 'pronunciation' })
    }
  }
  await (await db.getDb()).put('kv', seen, 'lessonSeen')
  return out
}
