import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import * as db from '../core/db.ts'
import { QUIZ } from '../knowledge/quizbank.ts'
import { installPack, packNotes } from '../knowledge/pack.ts'
import { resetIndex } from '../knowledge/retrieve.ts'
import { GUIDE_BY_SKILL, buildLesson, createLessonExercises, examplePhrases, guidesFor } from './lesson.ts'
import { planDay } from './path.ts'
import * as L from './service.ts'
import { localDate } from './srs.ts'

const lang = { target: 'en', targetName: 'English', native: 'pt-BR', nativeName: 'Brazilian Portuguese' }
const STATION = { name: 'Code review phrasing', skill: 'writing' as const, mode: 'recall' as const, difficulty: 2 }

beforeEach(async () => {
  await db.resetDb()
  resetIndex()
  L.setLang(lang)
  await installPack()
})

describe('banco de perguntas', () => {
  const slugs = packNotes().map((n) => n.id.replace(/^pack_/, ''))

  it('todo guia do pacote tem perguntas, e toda pergunta e de um guia que existe', () => {
    for (const s of slugs) expect(QUIZ[s]?.length ?? 0, s).toBeGreaterThanOrEqual(3)
    for (const k of Object.keys(QUIZ)) expect(slugs, k).toContain(k)
  })

  it('cada pergunta e valida: 2 a 4 opcoes diferentes, resposta dentro, explicacao nos dois idiomas', () => {
    const seen = new Set<string>()
    for (const [slug, qs] of Object.entries(QUIZ)) {
      for (const [i, q] of qs.entries()) {
        const at = `${slug}:${i}`
        expect(q.options.length, at).toBeGreaterThanOrEqual(2)
        expect(q.options.length, at).toBeLessThanOrEqual(4)
        expect(new Set(q.options.map((o) => o.toLowerCase())).size, at).toBe(q.options.length)
        expect(q.answer, at).toBeGreaterThanOrEqual(0)
        expect(q.answer, at).toBeLessThan(q.options.length)
        expect(q.en.length, at).toBeGreaterThan(10)
        expect(q.pt.length, at).toBeGreaterThan(10)
        expect(seen.has(q.q), `pergunta repetida: ${q.q}`).toBe(false)
        seen.add(q.q)
      }
    }
  })
})

describe('examplePhrases', () => {
  it('pega so frases inteiras entre aspas, sem reticencias, codigo, ticket ou espaco reservado', () => {
    const body = [
      '- "Yesterday I finished the login bug and opened a PR for it."',
      '- "nit: ..."',
      '- "Could we rename this to `retryCount`?"',
      '- "Review PR #482 by Thursday."',
      '- "Short one."',
      '- "I am blocked on X right now, please help."',
      'Texto solto com "aspas no meio" nao conta.',
      '- "No blockers on my side."',
      '- "Said this" / "or that thing here"',
    ].join('\n')
    expect(examplePhrases(body)).toEqual(['Yesterday I finished the login bug and opened a PR for it.', 'No blockers on my side.'])
  })
  it('os guias de verdade rendem frases suficientes', () => {
    const all = packNotes().flatMap((n) => examplePhrases(n.body))
    expect(all.length).toBeGreaterThanOrEqual(25)
    for (const p of all) expect(p).not.toMatch(/\.\.\.|`|#/)
  })
})

describe('guidesFor', () => {
  it('acha o guia pelo assunto', async () => {
    expect((await guidesFor('Code review phrasing', 'writing'))[0].slug).toBe('code-review')
    expect((await guidesFor('Incident status updates', 'writing')).map((g) => g.slug)).toContain('incident')
  })
  it('sem combinacao cai nos guias padrao da habilidade; nunca fica sem guia', async () => {
    const g = await guidesFor('zzz qqq xxx', 'conversation')
    expect(g.map((x) => x.slug)).toEqual(GUIDE_BY_SKILL.conversation)
    for (const skill of Object.keys(GUIDE_BY_SKILL) as (keyof typeof GUIDE_BY_SKILL)[]) expect((await guidesFor('zzz qqq', skill)).length).toBeGreaterThan(0)
  })
})

describe('buildLesson', () => {
  const kinds = (p: Awaited<ReturnType<typeof buildLesson>>) => p.steps.map((s) => s.kind)

  it('a camada de pratica define a ordem dos passos', async () => {
    expect(kinds(await buildLesson({ ...STATION, mode: 'recall' }))).toEqual(['mcq', 'dictation'])
    expect(kinds(await buildLesson({ ...STATION, mode: 'discrimination' }))).toEqual(['mcq', 'pronunciation'])
    expect(kinds(await buildLesson({ ...STATION, mode: 'composition' }))).toEqual(['dictation', 'pronunciation', 'mcq'])
  })

  it('sem voz no aparelho os passos de audio viram perguntas', async () => {
    const p = await buildLesson({ ...STATION, mode: 'composition' }, { speak: false, listen: false })
    expect(kinds(p)).toEqual(['mcq', 'mcq', 'mcq'])
    expect(p.steps.reduce((n, s) => n + (s.questions?.length ?? 0), 0)).toBe(7)
  })

  it('perguntas validas para o exercicio, com a explicacao no idioma pedido', async () => {
    const en = await buildLesson(STATION, { explainIn: 'en' })
    const pt = await buildLesson(STATION, { explainIn: 'pt' })
    const q = en.steps[0].questions![0]
    expect(q.options.length).toBeGreaterThanOrEqual(2)
    expect(q.answer).toBeLessThan(q.options.length)
    expect(pt.steps[0].questions![0].explain).not.toBe(q.explain)
    expect(en.guides).toContain('Writing code review comments')
  })

  it('e repetivel no mesmo dia e a dificuldade muda o tamanho das frases', async () => {
    const a = await buildLesson({ ...STATION, mode: 'composition' }, { today: '2026-12-12' })
    const b = await buildLesson({ ...STATION, mode: 'composition' }, { today: '2026-12-12' })
    expect(a).toEqual(b)
    const words = (p: Awaited<ReturnType<typeof buildLesson>>) => p.steps.flatMap((s) => s.phrases ?? []).map((x) => x.split(/\s+/).length)
    const avg = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length
    const easy = avg(words(await buildLesson({ ...STATION, mode: 'composition', difficulty: 1 }, { today: '2026-12-12' })))
    const hard = avg(words(await buildLesson({ ...STATION, mode: 'composition', difficulty: 5 }, { today: '2026-12-12' })))
    expect(hard).toBeGreaterThan(easy)
  })

  it('dictado e pronuncia nao repetem a mesma frase', async () => {
    const p = await buildLesson({ ...STATION, mode: 'composition' })
    const phrases = p.steps.flatMap((s) => s.phrases ?? [])
    expect(new Set(phrases).size).toBe(phrases.length)
  })
})

describe('createLessonExercises', () => {
  it('cria os cartoes avulsos e a proxima licao traz perguntas que ainda nao foram vistas', async () => {
    const first = await buildLesson(STATION)
    const made = await createLessonExercises(first)
    expect(made.map((m) => m.kind)).toEqual(first.steps.map((s) => s.kind))
    const ex = await db.getExercise(made[0].id)
    expect(ex).toMatchObject({ kind: 'mcq', chatId: 'daily', topic: 'Code review phrasing', purpose: 'practice', result: null })
    expect(ex!.title).toContain('Code review phrasing')

    const second = await buildLesson(STATION)
    const ids = (p: typeof first) => p.steps.flatMap((s) => s.ids ?? [])
    expect(ids(second).some((id) => ids(first).includes(id))).toBe(false)
  })

  it('a estacao mantem a habilidade mesmo depois de um ditado ou de uma pronuncia', async () => {
    const plan = await buildLesson({ ...STATION, mode: 'composition' })
    const made = await createLessonExercises(plan)
    for (const m of made) expect((await db.getExercise(m.id))!.skill).toBe('writing')
    const dict = made.find((m) => m.kind === 'dictation')!
    await L.answer(dict.id, { answers: ['x', 'y'] })
    expect((await db.allTopics()).find((tp) => tp.name === 'Code review phrasing')!.skill).toBe('writing')
  })

  it('responder pela trilha atualiza a memoria do assunto e a estacao vira "feita"', async () => {
    const plan = await buildLesson(STATION)
    const [quiz] = await createLessonExercises(plan)
    const ex = (await db.getExercise(quiz.id))!
    expect(ex.kind).toBe('mcq')
    const answers = (ex.kind === 'mcq' ? ex.items : []).map((it) => it.answer) // todas certas
    const done = await L.answer(quiz.id, { answers })
    expect(done.result?.score).toBe(1)
    const topic = (await db.allTopics()).find((t) => t.name === 'Code review phrasing')!
    expect(topic.srs.last).toBe(localDate())
    expect(planDay(await db.allTopics()).stations.find((s) => s.id === topic.id)?.state).toBe('done')
  })
})
