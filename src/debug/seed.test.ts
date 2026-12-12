import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { toChatMessages } from '../agent/loop.ts'
import * as db from '../core/db.ts'
import { createNote, extractLinks, findByTitle, norm } from '../knowledge/notes.ts'
import { resetIndex } from '../knowledge/retrieve.ts'
import { planDay } from '../learning/path.ts'
import { localDate } from '../learning/srs.ts'
import { autoSeed, clearDemo, seedDemo } from './seed.ts'

beforeEach(async () => {
  await db.resetDb()
  resetIndex()
})

describe('dados de exemplo (so desenvolvimento)', () => {
  it('cria assuntos, notas, conversas e cartoes de exercicio', async () => {
    const r = await seedDemo()
    expect(r).toEqual({ topics: 12, notes: 6, chats: 2 })
    expect(await db.allTopics()).toHaveLength(12)
    const chats = await db.listChats()
    expect(chats).toHaveLength(2)
    const main = chats.find((c) => c.title === 'Stand-up practice')!
    const exercises = await db.exercisesByChat(main.id)
    expect(exercises.map((e) => e.kind).sort()).toEqual(['dictation', 'mcq', 'pronunciation'])
    expect(exercises.every((e) => e.result === null)).toBe(true) // nada respondido: da para ver o estado inicial
    expect((await db.getProfile()).level).toBe('B1')
  })

  it('a trilha de hoje fica variada: 2 feitas, 4 por fazer, uma atual, e uma sequencia', async () => {
    await seedDemo()
    const plan = planDay(await db.allTopics(), localDate())
    expect(plan.stations.map((s) => s.state)).toEqual(['done', 'done', 'current', 'todo', 'todo', 'todo'])
    expect(plan.streak).toBe(7)
    expect(new Set(plan.stations.map((s) => s.skill)).size).toBeGreaterThanOrEqual(3)
  })

  it('os assuntos tem estados diferentes (em dificuldade, vencido, em dia) para o design mostrar cada um', async () => {
    await seedDemo()
    const topics = await db.allTopics()
    const today = localDate()
    expect(topics.some((t) => t.difficulties.length >= 2 && t.srs.lapses >= 2)).toBe(true)
    expect(topics.filter((t) => t.srs.due <= today).length).toBeGreaterThanOrEqual(4)
    expect(topics.some((t) => t.srs.due > today && t.difficulties.length === 0)).toBe(true)
    expect(Math.max(...topics.map((t) => t.level ?? 0))).toBeGreaterThan(75)
    expect(Math.min(...topics.map((t) => t.level ?? 100))).toBeLessThan(40)
  })

  it('as notas ligam guias e assuntos: nenhum [[link]] fica sem destino', async () => {
    await seedDemo()
    const notes = await db.allNotes()
    const topics = await db.allTopics()
    for (const n of notes.filter((x) => x.trust === 'user')) {
      for (const l of extractLinks(n.body)) {
        const ok = !!findByTitle(notes, l) || topics.some((t) => norm(t.name) === norm(l))
        expect(ok, `${n.title} -> [[${l}]]`).toBe(true)
      }
    }
    expect(notes.filter((n) => n.trust === 'curated').length).toBeGreaterThanOrEqual(10)
  })

  it('a conversa de exemplo e valida para continuar com um modelo (toda chamada tem resultado)', async () => {
    await seedDemo()
    const main = (await db.listChats()).find((c) => c.title === 'Stand-up practice')!
    const rows = await db.listMessages(main.id)
    const calls = rows.flatMap((r) => r.toolCalls ?? []).map((c) => c.id)
    const results = rows.filter((r) => r.role === 'tool').map((r) => r.toolCallId)
    expect(results.sort()).toEqual(calls.sort())
    expect(toChatMessages(rows).filter((m) => m.role === 'tool')).toHaveLength(calls.length)
  })

  it('rodar duas vezes nao duplica nada', async () => {
    await seedDemo()
    await seedDemo()
    expect(await db.allTopics()).toHaveLength(12)
    expect((await db.allNotes()).filter((n) => n.trust === 'user')).toHaveLength(6)
    expect(await db.listChats()).toHaveLength(2)
  })

  it('remover apaga so o que o seed criou e deixa o que a pessoa fez', async () => {
    await seedDemo()
    const mine = await createNote({ title: 'Minha nota de verdade', body: 'fica' })
    const chat = await db.createChat('Minha conversa')
    await clearDemo()
    expect(await db.allTopics()).toEqual([])
    expect((await db.allNotes()).filter((n) => n.trust === 'user').map((n) => n.id)).toEqual([mine.id])
    expect((await db.listChats()).map((c) => c.id)).toEqual([chat.id])
    expect((await db.getProfile()).goal).toBe('')
    expect(await (await db.getDb()).getAll('exercises')).toEqual([])
    await clearDemo() // sem nada para apagar: nao quebra
  })

  it('autoSeed so enche um banco vazio, uma unica vez', async () => {
    expect(await autoSeed()).toBe(true)
    await clearDemo()
    expect(await autoSeed()).toBe(false) // depois de remover, nao volta sozinho
    await db.resetDb()
    await db.createChat('ja uso o app')
    expect(await autoSeed()).toBe(false) // banco com dados da pessoa: nao mexe
  })
})

describe('conversa que abre por padrao', () => {
  it('e a principal, com os cartoes (a mais recente)', async () => {
    await seedDemo()
    expect((await db.listChats())[0].title).toBe('Stand-up practice')
  })
})
