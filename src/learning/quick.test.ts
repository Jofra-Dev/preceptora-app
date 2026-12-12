import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import * as db from '../core/db.ts'
import { installPack } from '../knowledge/pack.ts'
import { resetIndex } from '../knowledge/retrieve.ts'
import { createLessonExercises } from './lesson.ts'
import { planDay } from './path.ts'
import { QuickUnavailable, buildQuick } from './quick.ts'
import * as L from './service.ts'
import { localDate, newTopic } from './srs.ts'

const lang = { target: 'en', targetName: 'English', native: 'pt-BR', nativeName: 'Brazilian Portuguese' }

beforeEach(async () => {
  await db.resetDb()
  resetIndex()
  L.setLang(lang)
  await installPack()
})

async function withTopics() {
  for (const [name, skill, level] of [['Code review phrasing', 'writing', 40], ['Stand-up updates', 'conversation', 70]] as const) {
    const t = newTopic(name, skill)
    await db.putTopic({ ...t, level, srs: { ...t.srs, due: localDate() } })
  }
}

describe('verificacao de nivel (sem IA)', () => {
  it('4 guias, 2 perguntas de cada, cada passo com assunto e habilidade do proprio guia', async () => {
    const { plan } = await buildQuick('level')
    expect(plan.steps).toHaveLength(4)
    expect(plan.steps.every((s) => s.kind === 'mcq' && s.questions?.length === 2)).toBe(true)
    expect(new Set(plan.steps.map((s) => s.topic)).size).toBe(4)
    expect(plan.steps.every((s) => !!s.skill)).toBe(true)
    expect(plan.guides).toEqual(plan.steps.map((s) => s.topic))
  })

  it('e repetivel no mesmo dia', async () => {
    expect((await buildQuick('level', { today: '2026-12-12' })).plan).toEqual((await buildQuick('level', { today: '2026-12-12' })).plan)
  })

  it('cada guia vira um assunto na memoria, e a trilha de quem comeca ja nasce preenchida', async () => {
    expect(planDay(await db.allTopics()).total).toBe(0)
    const { plan } = await buildQuick('level')
    const made = await createLessonExercises(plan)
    expect(made.map((m) => m.topic)).toEqual(plan.steps.map((s) => s.topic))
    for (const m of made) {
      const ex = (await db.getExercise(m.id))!
      expect(ex.kind === 'mcq' && ex.items.length).toBe(2)
      await L.answer(m.id, { answers: ex.kind === 'mcq' ? ex.items.map((it) => it.answer) : [] })
    }
    const topics = await db.allTopics()
    expect(topics.map((t) => t.name).sort()).toEqual([...plan.guides].sort())
    for (const s of plan.steps) expect(topics.find((t) => t.name === s.topic)?.skill).toBe(s.skill)
    expect(planDay(topics).done).toBe(4)
  })

  it('a proxima verificacao traz perguntas que ainda nao foram vistas', async () => {
    const first = (await buildQuick('level', { today: '2026-12-12' })).plan
    await createLessonExercises(first)
    const second = (await buildQuick('level', { today: '2026-12-12' })).plan
    const ids = (p: typeof first) => p.steps.flatMap((s) => s.ids ?? [])
    expect(ids(second).filter((id) => ids(first).includes(id))).toEqual([])
  })
})

describe('revisar', () => {
  it('sem nada na memoria, comeca pela verificacao de nivel', async () => {
    const { plan } = await buildQuick('review')
    expect(plan.steps).toHaveLength(4)
    expect(plan.steps.every((s) => !!s.topic)).toBe(true)
  })
  it('com assuntos, e a licao da estacao atual da trilha', async () => {
    await withTopics()
    const current = planDay(await db.allTopics()).stations.find((s) => s.state === 'current')!
    const { title, plan } = await buildQuick('review')
    expect(title).toBe(current.name)
    expect(plan.topic).toBe(current.name)
    expect(plan.steps.some((s) => s.kind === 'mcq')).toBe(true)
  })
})

describe('ditado e pronuncia avulsos', () => {
  it('uma pratica so do formato pedido, com 4 frases', async () => {
    await withTopics()
    for (const kind of ['dictation', 'pronunciation'] as const) {
      const { plan } = await buildQuick(kind)
      expect(plan.steps).toHaveLength(1)
      expect(plan.steps[0].kind).toBe(kind)
      expect(plan.steps[0].phrases).toHaveLength(4)
      expect(new Set(plan.steps[0].phrases).size).toBe(4)
    }
  })

  it('sem assuntos na memoria usa um guia de partida', async () => {
    expect((await buildQuick('dictation')).title).toBe('Giving a stand-up update')
    expect((await buildQuick('pronunciation')).title).toBe('Technical interview English')
  })

  it('o aparelho sem voz ou sem reconhecimento de fala avisa em vez de abrir uma pratica que nao da para fazer', async () => {
    await expect(buildQuick('dictation', { speak: false })).rejects.toMatchObject({ reason: 'noVoice' })
    await expect(buildQuick('pronunciation', { listen: false })).rejects.toBeInstanceOf(QuickUnavailable)
    await expect(buildQuick('pronunciation', { listen: false })).rejects.toMatchObject({ reason: 'sttMissing' })
    expect((await buildQuick('dictation', { listen: false })).plan.steps[0].kind).toBe('dictation') // so a pronuncia depende de ouvir
  })

  it('a pratica avulsa grava na memoria do assunto e mantem a habilidade', async () => {
    await withTopics()
    const { plan } = await buildQuick('dictation')
    const [made] = await createLessonExercises(plan)
    await L.answer(made.id, { answers: ['a', 'b', 'c', 'd'] })
    const topic = (await db.allTopics()).find((t) => t.name === plan.topic)!
    expect(topic.srs.last).toBe(localDate())
    expect(topic.skill).toBe(plan.skill)
  })
})
