import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const vault = new Map<string, string>()
vi.mock('@aparajita/capacitor-secure-storage', () => ({
  SecureStorage: {
    get: async (k: string) => vault.get(k) ?? null,
    set: async (k: string, v: string) => void vault.set(k, v),
    remove: async (k: string) => vault.delete(k),
    keys: async () => [...vault.keys()],
  },
}))

import * as db from '../core/db.ts'
import { hash } from '../core/rng.ts'
import { DEFAULTS, settings } from '../core/settings.ts'
import { setFetch } from '../llm/http.ts'
import { OpenAiProvider } from '../llm/openai.ts'
import { EMBED_PROVIDERS, clearEmbeddings, dot, embedSetup, embeddingStats, normalize, syncEmbeddings, vectorSearch } from './embed.ts'
import { createNote, removeNote, updateNote } from './notes.ts'
import { resetIndex, search } from './retrieve.ts'

// "modelo" falso: cada conceito (polite/courteous/kind...) e uma dimensao; palavras fora dos conceitos caem em dimensoes de ruido
const CONCEPTS = [
  ['polite', 'courteous', 'kind', 'respectful'], ['feedback', 'remarks', 'comments', 'review'], ['code', 'source', 'program'],
  ['meeting', 'call', 'sync', 'standup'], ['deploy', 'release', 'ship'], ['bug', 'defect', 'issue', 'error'],
]
function fakeVec(text: string): number[] {
  const v = new Array(CONCEPTS.length + 64).fill(0)
  for (const w of text.toLowerCase().split(/[^a-z]+/)) {
    const c = CONCEPTS.findIndex((g) => g.includes(w))
    if (c >= 0) v[c] += 1
    else if (w) v[CONCEPTS.length + (hash(w) % 64)] += 0.15
  }
  return v
}

let calls: { url: string; model: string; n: number; auth: string | null }[] = []
let failAt = 0 // numero da chamada que deve falhar (0 = nenhuma)
function installFetch(): void {
  calls = []
  setFetch(async (input, init) => {
    const url = String(input)
    const body = JSON.parse(String(init?.body ?? '{}')) as { model: string; input: string[] }
    const headers = new Headers(init?.headers)
    calls.push({ url, model: body.model, n: body.input.length, auth: headers.get('authorization') })
    if (failAt && calls.length === failAt) return new Response(JSON.stringify({ error: { message: 'boom' } }), { status: 500 })
    // devolve fora de ordem de proposito: o cliente precisa reordenar pelo "index"
    const data = body.input.map((t, index) => ({ index, embedding: fakeVec(t) })).reverse()
    return new Response(JSON.stringify({ data }), { status: 200, headers: { 'content-type': 'application/json' } })
  })
}

function enable(model = 'fake-embed', providerId = 'openai'): void {
  settings.value = { ...DEFAULTS, embeddings: { on: true, providerId, model } }
  vault.set(`preceptora.key.${providerId}`, 'sk-test')
}

beforeEach(async () => {
  await db.resetDb()
  resetIndex()
  vault.clear()
  failAt = 0
  settings.value = { ...DEFAULTS }
  installFetch()
})
afterEach(() => setFetch(null))

describe('OpenAiProvider.embed', () => {
  const cfg = { id: 'openai', kind: 'openai' as const, label: 'OpenAI', baseUrl: 'https://api.openai.com/v1/', model: '' }

  it('manda modelo e textos, usa a chave e devolve na ordem dos textos', async () => {
    const out = await new OpenAiProvider(cfg, 'sk-abc').embed(['polite code', 'bug'], 'm1')
    expect(calls).toEqual([{ url: 'https://api.openai.com/v1/embeddings', model: 'm1', n: 2, auth: 'Bearer sk-abc' }])
    expect(out[0]).toEqual(fakeVec('polite code'))
    expect(out[1]).toEqual(fakeVec('bug'))
  })
  it('erro HTTP vira mensagem clara; resposta fora do formato tambem', async () => {
    failAt = 1
    await expect(new OpenAiProvider(cfg, 'k').embed(['a'], 'm')).rejects.toThrow(/HTTP 500/)
    setFetch(async () => new Response(JSON.stringify({ data: [{ index: 0, embedding: [] }] }), { status: 200 }))
    await expect(new OpenAiProvider(cfg, 'k').embed(['a'], 'nome-errado')).rejects.toThrow(/nome-errado/)
    setFetch(async () => new Response(JSON.stringify({ data: [] }), { status: 200 }))
    await expect(new OpenAiProvider(cfg, 'k').embed(['a'], 'm')).rejects.toThrow(/inesperados/)
  })
})

describe('configuracao', () => {
  it('desligada por padrao; ligada usa o modelo sugerido do provedor; provedor sem embeddings nao vale', () => {
    expect(embedSetup()).toBeNull()
    settings.value = { ...DEFAULTS, embeddings: { on: true, providerId: 'gemini', model: '' } }
    expect(embedSetup()).toEqual({ providerId: 'gemini', model: EMBED_PROVIDERS.gemini })
    settings.value = { ...DEFAULTS, embeddings: { on: true, providerId: 'openai', model: ' meu-modelo ' } }
    expect(embedSetup()?.model).toBe('meu-modelo')
    for (const bad of ['anthropic', 'groq', 'deepseek', 'chatgpt']) {
      settings.value = { ...DEFAULTS, embeddings: { on: true, providerId: bad, model: 'x' } }
      expect(embedSetup()).toBeNull()
    }
    settings.value = { ...DEFAULTS, embeddings: { on: true, providerId: 'custom', model: '' } } // outro servidor: precisa dizer o modelo
    expect(embedSetup()).toBeNull()
  })
  it('normalize deixa comprimento 1 e dot e o cosseno', () => {
    const a = normalize([3, 4])
    expect(Math.hypot(a[0], a[1])).toBeCloseTo(1)
    expect(dot(normalize([1, 0]), normalize([0, 1]))).toBeCloseTo(0)
    expect(dot(a, a)).toBeCloseTo(1)
    expect(normalize([0, 0])).toEqual(new Float32Array([0, 0]))
  })
})

describe('syncEmbeddings', () => {
  it('calcula os vetores, e na segunda vez nao chama o provedor', async () => {
    enable()
    await createNote({ title: 'A', body: 'Be polite in code review.' })
    await createNote({ title: 'B', body: 'Deploy on Friday.' })
    const first = await syncEmbeddings()
    expect(first).toEqual({ total: 2, embedded: 2, model: 'fake-embed' })
    expect(calls).toHaveLength(1)
    expect(calls[0].n).toBe(2)
    expect((await db.allChunkVecs()).every((r) => r.vec instanceof Float32Array)).toBe(true)
    await syncEmbeddings()
    expect(calls).toHaveLength(1)
    expect(await embeddingStats()).toEqual({ total: 2, embedded: 2, model: 'fake-embed' })
  })

  it('so o que mudou vai ao provedor; nota apagada some do indice; trocar de modelo refaz tudo', async () => {
    enable()
    const a = await createNote({ title: 'A', body: 'Be polite in code review.' })
    const b = await createNote({ title: 'B', body: 'Deploy on Friday.' })
    await syncEmbeddings()
    calls.length = 0

    await updateNote(a.id, { body: 'Be respectful in code review.' })
    await syncEmbeddings()
    expect(calls.map((c) => c.n)).toEqual([1]) // so a nota A

    await removeNote(b.id)
    await syncEmbeddings()
    expect((await db.allChunkVecs()).map((r) => r.noteId)).toEqual([a.id])
    expect(calls).toHaveLength(1)

    settings.value = { ...settings.value, embeddings: { on: true, providerId: 'openai', model: 'outro-modelo' } }
    expect(await embeddingStats()).toMatchObject({ total: 1, embedded: 0, model: 'outro-modelo' })
    await syncEmbeddings()
    expect(calls.at(-1)).toMatchObject({ model: 'outro-modelo', n: 1 })
  })

  it('trabalha em lotes de 32 e, se a conexao cai no meio, guarda o que ja foi calculado', async () => {
    enable()
    for (let i = 0; i < 70; i++) await createNote({ title: `Nota ${i}`, body: `texto numero ${i}` })
    failAt = 3
    await expect(syncEmbeddings()).rejects.toThrow(/HTTP 500/)
    expect(calls.map((c) => c.n)).toEqual([32, 32, 6])
    expect(await db.allChunkVecs()).toHaveLength(64)
    failAt = 0
    calls.length = 0
    expect((await syncEmbeddings()).embedded).toBe(70)
    expect(calls.map((c) => c.n)).toEqual([6]) // so o resto
  })

  it('sem chave guardada nao chama a rede e avisa', async () => {
    settings.value = { ...DEFAULTS, embeddings: { on: true, providerId: 'openai', model: 'm' } }
    await createNote({ title: 'A', body: 'texto' })
    await expect(syncEmbeddings()).rejects.toThrow(/no API key/)
    expect(calls).toHaveLength(0)
  })

  it('desligada, nao calcula nada e limpa vetores de notas que sumiram', async () => {
    expect(await syncEmbeddings()).toEqual({ total: 0, embedded: 0, model: null })
    expect(calls).toHaveLength(0)
  })

  it('apagar os vetores nao toca nas notas', async () => {
    enable()
    await createNote({ title: 'A', body: 'texto' })
    await syncEmbeddings()
    await clearEmbeddings()
    expect(await db.allChunkVecs()).toEqual([])
    expect(await db.allNotes()).toHaveLength(1)
  })
})

describe('busca por significado', () => {
  async function setup() {
    await createNote({ title: 'Tone', body: 'Be polite and kind when you give feedback on code.' })
    await createNote({ title: 'Releases', body: 'Ship the deploy on Friday after the standup.' })
    await createNote({ title: 'Lunch', body: 'Pasta and salad on the menu.' })
  }

  it('acha por sinonimo o que a busca por palavras nao acha', async () => {
    await setup()
    expect(await search('courteous remarks')).toEqual([]) // nenhuma palavra em comum
    enable()
    await syncEmbeddings()
    const hits = await search('courteous remarks')
    expect(hits.map((h) => h.title)).toEqual(['Tone'])
  })

  it('quem aparece bem nas duas listas sobe: palavra e significado juntos', async () => {
    await setup()
    enable()
    await syncEmbeddings()
    const hits = await search('polite feedback on source')
    expect(hits[0].title).toBe('Tone')
  })

  it('perguntas sem relacao continuam sem resultado (limite minimo de semelhanca)', async () => {
    await setup()
    enable()
    await syncEmbeddings()
    expect(await search('zebra giraffe')).toEqual([])
    expect(await vectorSearch('zebra giraffe')).toEqual([])
  })

  it('se a rede cai na hora da busca, segue so com a lexical, sem quebrar', async () => {
    await setup()
    enable()
    await syncEmbeddings()
    failAt = calls.length + 1
    const hits = await search('deploy friday')
    expect(hits[0].title).toBe('Releases')
  })

  it('desligar volta ao comportamento de antes', async () => {
    await setup()
    enable()
    await syncEmbeddings()
    settings.value = { ...settings.value, embeddings: { ...settings.value.embeddings, on: false } }
    const before = calls.length
    expect(await search('courteous remarks')).toEqual([])
    expect(calls.length).toBe(before)
  })
})

describe('banco v2 para v3', () => {
  it('abre um banco da versao 2 sem perder as notas e cria o armazem de vetores', async () => {
    await db.resetDb('migracao-v2')
    const old = await openDB('migracao-v2', 2, {
      upgrade(d) {
        d.createObjectStore('kv')
        d.createObjectStore('topics', { keyPath: 'id' })
        d.createObjectStore('exercises', { keyPath: 'id' }).createIndex('chatId', 'chatId')
        d.createObjectStore('sessions', { keyPath: 'chatId' })
        d.createObjectStore('chats', { keyPath: 'id' }).createIndex('updated', 'updated')
        d.createObjectStore('messages', { keyPath: 'id', autoIncrement: true }).createIndex('chatId', 'chatId')
        d.createObjectStore('audio')
        d.createObjectStore('notes', { keyPath: 'id' }).createIndex('updated', 'updated')
      },
    })
    await old.put('notes', { id: 'n1', title: 'Velha', body: 'texto', kind: 'note', trust: 'user', origin: '', created: 1, updated: 1 })
    old.close()
    expect((await db.allNotes()).map((n) => n.title)).toEqual(['Velha'])
    expect(await db.allChunkVecs()).toEqual([])
  })
})
