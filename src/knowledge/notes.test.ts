import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { beforeEach, describe, expect, it } from 'vitest'
import * as db from '../core/db.ts'
import { md } from '../ui/md.ts'
import { backlinks, createNote, extractLinks, findByTitle, norm, openOrCreate, outlinks, removeNote, restoreNote, snippet, updateNote } from './notes.ts'

beforeEach(async () => {
  await db.resetDb()
})

describe('links [[...]]', () => {
  it('extrai os titulos, sem repetir, com apelido e com espacos nas pontas', () => {
    expect(extractLinks('Veja [[Past simple]] e [[ Phrasal verbs |verbos]] e de novo [[past  SIMPLE]].')).toEqual(['Past simple', 'Phrasal verbs'])
  })
  it('ignora colchetes vazios, quebrados ou em varias linhas', () => {
    expect(extractLinks('[[]] [[a\nb]] [ [x] ] [[ok]')).toEqual([])
  })
  it('compara titulos sem acento, sem caixa e com espacos colapsados', () => {
    expect(norm('  Revisão   de Código ')).toBe('revisao de codigo')
  })
})

describe('notas', () => {
  it('cria com titulo unico: repetir o titulo acrescenta um numero', async () => {
    const a = await createNote({ title: 'Stand-up' })
    const b = await createNote({ title: 'stand-up' })
    expect([a.title, b.title]).toEqual(['Stand-up', 'stand-up 2'])
  })

  it('acha backlinks e links de saida pelo titulo', async () => {
    const pr = await createNote({ title: 'Pull request', body: 'Escrevo para o [[Code review]]' })
    const cr = await createNote({ title: 'Code review', body: 'Ver [[Pull request]] e [[Nada aqui]]' })
    const lonely = await createNote({ title: 'Sozinha' })
    const all = await db.allNotes()
    expect(backlinks(all, cr).map((n) => n.id)).toEqual([pr.id])
    expect(outlinks(all, cr).map((n) => n.id)).toEqual([pr.id]) // [[Nada aqui]] nao existe: nao conta
    expect(backlinks(all, lonely)).toEqual([])
    expect(findByTitle(all, 'CODE REVIEW')?.id).toBe(cr.id)
  })

  it('renomear leva junto os links nas outras notas (mantendo o apelido)', async () => {
    const a = await createNote({ title: 'Daily' })
    const b = await createNote({ title: 'Outra', body: 'Hoje: [[daily]] e [[Daily|a reuniao]] e [[Outra coisa]]' })
    await updateNote(a.id, { title: 'Stand-up' })
    expect((await db.getNote(b.id))?.body).toBe('Hoje: [[Stand-up]] e [[Stand-up|a reuniao]] e [[Outra coisa]]')
  })

  it('renomear nao quebra com "$" no titulo novo', async () => {
    const a = await createNote({ title: 'Preco' })
    const b = await createNote({ title: 'B', body: '[[Preco]]' })
    await updateNote(a.id, { title: 'Custo $& total' })
    expect((await db.getNote(b.id))?.body).toBe('[[Custo $& total]]')
  })

  it('nota curada e somente leitura e nao e apagada', async () => {
    const src = await createNote({ title: 'Fonte', trust: 'curated', kind: 'source' })
    await expect(updateNote(src.id, { body: 'x' })).rejects.toThrow(/read-only/)
    expect(await removeNote(src.id)).toBeNull()
    expect(await db.getNote(src.id)).toBeDefined()
  })

  it('apagar devolve a copia e restaurar traz a nota de volta', async () => {
    const a = await createNote({ title: 'Efemera', body: 'texto' })
    const copy = await removeNote(a.id)
    expect(await db.getNote(a.id)).toBeUndefined()
    await restoreNote(copy!)
    expect((await db.getNote(a.id))?.body).toBe('texto')
  })

  it('abrir um titulo que nao existe cria a nota; que existe, devolve a mesma', async () => {
    const x = await openOrCreate('Nova ideia')
    const y = await openOrCreate('nova IDEIA')
    expect(y.id).toBe(x.id)
    expect(await db.allNotes()).toHaveLength(1)
  })

  it('resumo: primeira linha util, sem marcacao de titulo nem de link', () => {
    expect(snippet('\n## Ola [[Mundo]] e [[A|b]]\nresto')).toBe('Ola Mundo e b')
    expect(snippet('x'.repeat(200), 20)).toHaveLength(20)
  })
})

describe('markdown com links internos', () => {
  it('so vira link interno quando pedido, e escapa o HTML', () => {
    expect(md('veja [[Past simple]]')).not.toContain('class="wl"')
    expect(md('veja [[Past simple]]', true)).toContain('<a href="#" class="wl" data-wl="Past simple">Past simple</a>')
    expect(md('[[Tom|o <b>x</b>]]', true)).toContain('o &lt;b&gt;x&lt;/b&gt;')
  })
  it('a formatacao do resto nao mexe dentro do titulo', () => {
    expect(md('[[snake_case_name]] e **forte**', true)).toContain('data-wl="snake_case_name">snake_case_name</a> e <b>forte</b>')
  })
})

describe('banco v1 para v2', () => {
  it('abre um banco antigo sem perder dados e cria o armazem de notas', async () => {
    await db.resetDb('migracao-teste')
    const old = await openDB('migracao-teste', 1, {
      upgrade(d) {
        d.createObjectStore('kv')
        d.createObjectStore('topics', { keyPath: 'id' })
        d.createObjectStore('exercises', { keyPath: 'id' }).createIndex('chatId', 'chatId')
        d.createObjectStore('sessions', { keyPath: 'chatId' })
        d.createObjectStore('chats', { keyPath: 'id' }).createIndex('updated', 'updated')
        d.createObjectStore('messages', { keyPath: 'id', autoIncrement: true }).createIndex('chatId', 'chatId')
        d.createObjectStore('audio')
      },
    })
    await old.put('topics', { id: 'past-simple', name: 'Past simple' })
    old.close()

    expect(await db.allTopics()).toEqual([{ id: 'past-simple', name: 'Past simple' }])
    expect(await db.allNotes()).toEqual([])
    await createNote({ title: 'Funciona' })
    expect(await db.allNotes()).toHaveLength(1)
  })
})
