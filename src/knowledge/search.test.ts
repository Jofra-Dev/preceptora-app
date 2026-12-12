import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import * as db from '../core/db.ts'
import { newTopic } from '../learning/srs.ts'
import { Bm25, stem, tokens } from './bm25.ts'
import { chunkNote } from './chunk.ts'
import { createNote } from './notes.ts'
import { installPack } from './pack.ts'
import { formatHits, knowledgeContext, resetIndex, search } from './retrieve.ts'

beforeEach(async () => {
  await db.resetDb()
  resetIndex()
})

describe('tokens e BM25', () => {
  it('ignora acento, caixa, pontuacao e palavras vazias', () => {
    expect(tokens('A revisão do Código, em PT: "the Review"!')).toEqual(['revisao', 'codigo', 'pt', 'review'])
  })
  it('junta formas da mesma palavra', () => {
    expect(stem('reviewing')).toBe(stem('reviews'))
    expect(stem('reviewed')).toBe(stem('review'))
    expect(stem('changing')).toBe(stem('change'))
    expect(stem('policies')).toBe(stem('policy'))
    expect(stem('class')).toBe('class') // "ss" nao e plural
  })
  it('ordena pelo que combina mais e devolve vazio quando nada combina', () => {
    const idx = new Bm25([
      { id: 'a', text: 'reviewing pull requests politely' },
      { id: 'b', text: 'database migration and rollback' },
      { id: 'c', text: 'the weather today' },
    ])
    expect(idx.search('review a pull request').map((r) => r.id)).toEqual(['a'])
    expect(idx.search('rollback migrations')[0].id).toBe('b')
    expect(idx.search('zzz qqq')).toEqual([])
    expect(idx.search('the and of')).toEqual([]) // so palavras vazias
    expect(new Bm25([]).search('algo')).toEqual([])
  })
  it('termo raro pesa mais que termo comum', () => {
    const idx = new Bm25([
      { id: 'a', text: 'team team team team meeting' },
      { id: 'b', text: 'kubernetes meeting' },
      { id: 'c', text: 'team lunch' },
      { id: 'd', text: 'team offsite' },
      { id: 'e', text: 'team retro' },
    ])
    expect(idx.search('kubernetes team')[0].id).toBe('b')
  })
})

describe('chunkNote', () => {
  it('uma nota curta vira um trecho; titulos de secao separam trechos', () => {
    expect(chunkNote({ id: 'n', title: 'T', body: 'so uma linha' })).toHaveLength(1)
    const c = chunkNote({ id: 'n', title: 'T', body: 'intro\n\n## Um\ntexto um\n\n## Dois\ntexto dois' })
    expect(c.map((x) => x.heading)).toEqual(['', 'Um', 'Dois'])
    expect(c.map((x) => x.id)).toEqual(['n#0', 'n#1', 'n#2'])
  })
  it('paragrafos grandes sao quebrados e nenhum trecho passa muito do limite', () => {
    const body = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} says something useful.`).join(' ')
    const c = chunkNote({ id: 'n', title: 'T', body }, 300)
    expect(c.length).toBeGreaterThan(3)
    expect(Math.max(...c.map((x) => x.text.length))).toBeLessThanOrEqual(450)
    expect(c.map((x) => x.text).join(' ').replace(/\s+/g, ' ')).toContain('Sentence number 39')
  })
  it('texto vazio nao gera trechos', () => {
    expect(chunkNote({ id: 'n', title: 'T', body: '\n\n  \n' })).toEqual([])
  })
})

describe('busca nas notas', () => {
  it('acha nota do usuario e guia embutido, com a origem de cada um', async () => {
    await installPack()
    await createNote({ title: 'Minhas frases de PR', body: 'My pull request description habit: this PR adds validation for the signup form.' })
    const hits = await search('pull request description validation signup')
    expect(hits.some((h) => h.trust === 'user' && h.title === 'Minhas frases de PR')).toBe(true)
    expect(hits.some((h) => h.trust === 'curated' && h.title === 'Writing pull request descriptions')).toBe(true)
  })

  it('no maximo dois trechos por nota e o numero pedido de resultados', async () => {
    await installPack()
    const hits = await search('meeting phrases', { k: 5 })
    const per = new Map<string, number>()
    for (const h of hits) per.set(h.noteId, (per.get(h.noteId) ?? 0) + 1)
    expect(Math.max(...per.values())).toBeLessThanOrEqual(2)
    expect(hits.length).toBeLessThanOrEqual(6) // k + 1 vizinho
  })

  it('sem nada parecido devolve lista vazia', async () => {
    await installPack()
    expect(await search('quantum chromodynamics lagrangian')).toEqual([])
    expect(await search('   ')).toEqual([])
  })

  it('assunto em dificuldade da peso as notas ligadas a ele', async () => {
    const a = await createNote({ title: 'Nota A', body: 'Notes about contracts and deadlines for the team.' })
    const b = await createNote({ title: 'Nota B', body: 'Notes about contracts and deadlines for the team. Practise [[Past simple]].' })
    const weak = { ...newTopic('Past simple', 'grammar'), difficulties: ['irregular verbs'], level: 30 }
    await db.putTopic({ ...weak, srs: { ...weak.srs, due: '2099-01-01' } })
    const hits = await search('contracts deadlines team', { today: '2026-12-12' })
    expect(hits.map((h) => h.noteId)).toEqual([b.id, a.id])
  })

  it('traz um vizinho de 1 salto do melhor resultado quando ele tambem combina', async () => {
    const hub = await createNote({ title: 'Hub', body: 'Deploy checklist: run the smoke tests before every deploy. See [[Rollback plan]].' })
    const nb = await createNote({ title: 'Rollback plan', body: 'If the smoke tests fail after a deploy, rollback first and ask questions later.' })
    await createNote({ title: 'Outra', body: 'Lunch menu for Friday with pasta and salad.' })
    const hits = await search('smoke tests deploy', { k: 1 })
    expect(hits[0].noteId).toBe(hub.id)
    expect(hits[1]).toMatchObject({ noteId: nb.id, via: 'Hub' })
  })

  it('o indice acompanha edicoes e apagamentos', async () => {
    const n = await createNote({ title: 'Efemera', body: 'zebra crossing vocabulary' })
    expect((await search('zebra')).map((h) => h.noteId)).toEqual([n.id])
    await db.putNote({ ...n, body: 'giraffe vocabulary', updated: n.updated + 5 })
    expect(await search('zebra')).toEqual([])
    expect((await search('giraffe')).length).toBe(1)
    await db.deleteNote(n.id)
    expect(await search('giraffe')).toEqual([])
  })

  it('formatHits e curto e numera as fontes', async () => {
    await installPack()
    const text = formatHits(await search('false friends actually pretend library', { k: 4 }), 900)
    expect(text.startsWith('[1] False friends for Portuguese speakers')).toBe(true)
    expect(text.length).toBeLessThan(1400)
    expect(text).toContain('built-in guide')
  })

  it('knowledgeContext lista os titulos, e fica vazio sem notas', async () => {
    expect(await knowledgeContext()).toBe('')
    await installPack()
    await createNote({ title: 'Minha nota' })
    const ctx = await knowledgeContext()
    expect(ctx).toContain('KNOWLEDGE BASE')
    expect(ctx).toContain('Giving a stand-up update')
    expect(ctx).toContain("user's notes (1): Minha nota")
    expect(ctx.length).toBeLessThan(1300)
  })
})

// Avaliacao: para perguntas escritas como uma pessoa faria, o guia certo aparece entre os 3 primeiros?
describe('avaliacao da busca (recall@3 no pacote embutido)', () => {
  const CASES: [string, string][] = [
    ["how do I write a polite comment on a teammate's code", 'Writing code review comments'],
    ['what should I say in the daily meeting about my blockers', 'Giving a stand-up update'],
    ['template for describing what changed in a pull request and how to test it', 'Writing pull request descriptions'],
    ['steps to reproduce a bug, expected and actual behaviour', 'Explaining a bug'],
    ['blameless postmortem with timeline and root cause after an outage', 'Incident updates and postmortems'],
    ['clarifying questions before I start coding in an interview', 'Technical interview English'],
    ['how to follow up politely on a slack message', 'Async writing: Slack and email'],
    ['how to disagree politely in a meeting', 'Meetings: speaking up'],
    ['difference between actually and atualmente', 'False friends for Portuguese speakers'],
    ['is information countable? feedback plural', 'False friends for Portuguese speakers'],
    ['how to give an estimate and say we are behind schedule', 'Describing trade-offs and estimates'],
    ['explain why we chose one database over another', 'Describing trade-offs and estimates'],
    ['what is a nit in a review', 'Writing code review comments'],
    ['status update while the service is down', 'Incident updates and postmortems'],
    ['STAR method for behavioural questions', 'Technical interview English'],
    ['you are on mute and share my screen', 'Meetings: speaking up'],
  ]
  it('o guia certo aparece entre os 3 primeiros em pelo menos 90% das perguntas', async () => {
    await installPack()
    let ok = 0
    const misses: string[] = []
    for (const [q, title] of CASES) {
      const top = [...new Set((await search(q, { k: 3 })).map((h) => h.title))].slice(0, 3)
      if (top.includes(title)) ok++
      else misses.push(`${q} -> ${top.join(' | ')}`)
    }
    // o corte de cobertura (bm25.ts, MIN_COVERAGE) troca um pouco de recall por nao devolver guias sem relacao: ver a avaliacao E09
    expect(ok / CASES.length, misses.join(' | ')).toBeGreaterThanOrEqual(0.9)
  })
})
