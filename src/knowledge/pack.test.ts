import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import * as db from '../core/db.ts'
import { createNote, extractLinks, norm, updateNote } from './notes.ts'
import { installPack, packHash, packNotes, parsePackFile } from './pack.ts'

beforeEach(async () => {
  await db.resetDb()
})

describe('arquivos do pacote', () => {
  const notes = packNotes()

  it('le titulo e corpo, aceitando ":" no titulo e fim de linha do Windows', () => {
    const n = parsePackFile('./pack/x-y.md', '---\r\ntitle: Async writing: Slack and email\r\n---\r\nCorpo aqui.\r\n')
    expect(n).toMatchObject({ id: 'pack_x-y', title: 'Async writing: Slack and email', body: 'Corpo aqui.', origin: 'Preceptora' })
    expect(parsePackFile('./pack/sem.md', 'so texto').title).toBe('sem')
  })

  it('tem os guias de ingles de trabalho, com titulos unicos e corpo', () => {
    expect(notes.length).toBeGreaterThanOrEqual(10)
    expect(new Set(notes.map((n) => norm(n.title))).size).toBe(notes.length)
    expect(new Set(notes.map((n) => n.id)).size).toBe(notes.length)
    for (const n of notes) expect(n.body.length).toBeGreaterThan(300)
  })

  it('todo [[link]] de um guia aponta para outro guia que existe', () => {
    const titles = new Set(notes.map((n) => norm(n.title)))
    for (const n of notes) for (const l of extractLinks(n.body)) expect(titles.has(norm(l)), `${n.title} -> [[${l}]]`).toBe(true)
  })

  it('cada guia e citado por pelo menos outro (o mapa nao tem ilhas)', () => {
    const cited = new Set(notes.flatMap((n) => extractLinks(n.body).map(norm)))
    for (const n of notes) expect(cited.has(norm(n.title)), n.title).toBe(true)
  })
})

describe('installPack', () => {
  it('instala como fonte somente leitura e nao refaz nada na segunda vez', async () => {
    const first = await installPack()
    expect(first.changed).toBe(true)
    const rows = await db.allNotes()
    expect(rows).toHaveLength(first.installed)
    expect(rows.every((n) => n.trust === 'curated' && n.kind === 'source')).toBe(true)
    await expect(updateNote(rows[0].id, { body: 'x' })).rejects.toThrow(/read-only/)

    const stamp = Object.fromEntries(rows.map((n) => [n.id, n.updated]))
    const again = await installPack()
    expect(again.changed).toBe(false)
    expect(Object.fromEntries((await db.allNotes()).map((n) => [n.id, n.updated]))).toEqual(stamp)
  })

  it('atualiza quando o conteudo muda, mantem a data de criacao e remove guias que sairam', async () => {
    const v1 = { './pack/a.md': '---\ntitle: A\n---\ncorpo 1', './pack/b.md': '---\ntitle: B\n---\ncorpo b' }
    await installPack(v1)
    const created = (await db.getNote('pack_a'))!.created
    const v2 = { './pack/a.md': '---\ntitle: A novo\n---\ncorpo 2' }
    const r = await installPack(v2)
    expect(r.changed).toBe(true)
    const rows = await db.allNotes()
    expect(rows.map((n) => n.title)).toEqual(['A novo'])
    expect(rows[0]).toMatchObject({ body: 'corpo 2', created })
  })

  it('nao mexe nas notas do usuario', async () => {
    const mine = await createNote({ title: 'Minha', body: 'texto' })
    await installPack()
    await installPack({ './pack/z.md': '---\ntitle: Z\n---\nz' })
    expect((await db.getNote(mine.id))?.body).toBe('texto')
  })

  it('o hash muda com o conteudo', () => {
    const a = [{ id: 'pack_a', title: 'A', body: 'x', origin: 'P' }]
    expect(packHash(a)).toBe(packHash([...a]))
    expect(packHash(a)).not.toBe(packHash([{ ...a[0], body: 'y' }]))
  })
})
