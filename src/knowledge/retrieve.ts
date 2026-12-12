// Recuperacao para o agente: busca lexical (e, se a pessoa ligou, tambem por significado) nos trechos de todas as notas,
// com tres ajustes que usam o segundo cerebro:
// (1) notas ligadas a assuntos em que a pessoa tem dificuldade ganham peso; (2) no maximo 2 trechos por nota;
// (3) um vizinho de 1 salto do melhor resultado entra junto, se tambem combinar com a pergunta.

import * as db from '../core/db.ts'
import type { NoteRow } from '../core/db.ts'
import { struggling, localDate } from '../learning/srs.ts'
import { Bm25 } from './bm25.ts'
import { chunkNote } from './chunk.ts'
import type { Chunk } from './chunk.ts'
import { chunkHash, embedSetup, syncEmbeddings, vectorSearch } from './embed.ts'
import { backlinks, extractLinks, norm, outlinks } from './notes.ts'

export interface Hit {
  noteId: string
  title: string
  trust: NoteRow['trust']
  origin: string
  heading: string
  text: string
  score: number
  via?: string // titulo do resultado de onde esta nota foi alcancada pelo link
}

interface Index {
  sig: string
  notes: NoteRow[]
  chunks: Map<string, Chunk>
  bm25: Bm25
}

let cache: Index | null = null

/** Indice em memoria, refeito so quando as notas mudam (quantidade, ultima edicao). */
async function load(): Promise<Index> {
  const notes = await db.allNotes()
  const sig = `${notes.length}:${notes.reduce((m, n) => Math.max(m, n.updated), 0)}:${notes.reduce((s, n) => s + n.body.length + n.title.length, 0)}`
  if (cache?.sig === sig) return cache
  const chunks = new Map<string, Chunk>()
  for (const n of notes) for (const c of chunkNote(n)) chunks.set(c.id, c)
  // o titulo conta em dobro: quem procura "code review" acha a nota pelo nome
  const bm25 = new Bm25([...chunks.values()].map((c) => ({ id: c.id, text: `${c.title} ${c.title} ${c.heading} ${c.text}` })))
  cache = { sig, notes, chunks, bm25 }
  return cache
}

export function resetIndex(): void {
  cache = null
  syncedFor = ''
}

let syncedFor = ''

/** Com a busca por significado ligada, atualiza os vetores em segundo plano quando as notas mudaram (uma vez por mudanca). */
function maybeSync(idx: Index, model: string): void {
  const stamp = `${idx.sig}|${model}`
  if (syncedFor === stamp) return
  syncedFor = stamp
  void syncEmbeddings().catch(() => {
    syncedFor = '' // sem rede ou sem chave agora: tenta de novo na proxima busca
  })
}

/**
 * Busca por significado ligada: junta a lista lexical com a dos vetores pela posicao de cada trecho em cada uma (RRF), entao
 * quem aparece bem nas duas sobe. Se nao ha vetores, a rede falhou ou a chave sumiu, a busca segue so com a lexical (nunca quebra).
 */
async function fuse(lexical: { id: string; score: number }[], query: string, idx: Index): Promise<{ id: string; score: number }[]> {
  const setup = embedSetup()
  if (!setup) return lexical
  maybeSync(idx, setup.model)
  let vec: { id: string; score: number; h: string }[]
  try {
    vec = await vectorSearch(query, 40)
  } catch {
    return lexical
  }
  // vetor de um trecho que mudou desde que foi calculado nao vale (o texto de hoje e outro)
  vec = vec.filter((v) => {
    const c = idx.chunks.get(v.id)
    return !!c && v.h === chunkHash(setup.model, c)
  })
  if (!vec.length) return lexical
  const rrf = new Map<string, number>()
  for (const list of [lexical, vec]) list.forEach((x, i) => rrf.set(x.id, (rrf.get(x.id) ?? 0) + 1 / (60 + i)))
  return [...rrf].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score)
}

export async function search(query: string, opts: { k?: number; today?: string } = {}): Promise<Hit[]> {
  const k = Math.max(1, Math.min(8, opts.k ?? 4))
  const idx = await load()
  const raw = await fuse(idx.bm25.search(query, 40), query, idx)
  if (!raw.length) return []

  // notas ligadas a assuntos que pedem atencao
  const today = opts.today ?? localDate()
  const hot = new Set((await db.allTopics()).filter((t) => struggling(t) || t.srs.due <= today).map((t) => norm(t.name)))
  const boosted = new Set<string>()
  if (hot.size) for (const n of idx.notes) if (hot.has(norm(n.title)) || extractLinks(n.body).some((l) => hot.has(norm(l)))) boosted.add(n.id)

  const scored = raw.map((r) => {
    const c = idx.chunks.get(r.id)!
    return { c, score: r.score * (boosted.has(c.noteId) ? 1.25 : 1) }
  }).sort((a, b) => b.score - a.score)

  const perNote = new Map<string, number>()
  const picked: { c: Chunk; score: number; via?: string }[] = []
  for (const s of scored) {
    if (picked.length >= k) break
    const n = perNote.get(s.c.noteId) ?? 0
    if (n >= 2) continue
    perNote.set(s.c.noteId, n + 1)
    picked.push(s)
  }

  // um vizinho de 1 salto do melhor resultado, se combina com a pergunta
  const top = picked[0]
  const topNote = idx.notes.find((n) => n.id === top.c.noteId)!
  const near = new Set([...outlinks(idx.notes, topNote), ...backlinks(idx.notes, topNote)].map((n) => n.id))
  const extra = scored.find((s) => near.has(s.c.noteId) && !perNote.has(s.c.noteId) && s.score >= top.score * 0.35)
  if (extra) picked.push({ ...extra, via: topNote.title })

  return picked.map(({ c, score, via }) => {
    const n = idx.notes.find((x) => x.id === c.noteId)!
    return { noteId: c.noteId, title: c.title, trust: n.trust, origin: n.origin, heading: c.heading, text: c.text, score, via }
  })
}

/** Texto para o modelo: curto (o historico guarda tudo e o orcamento de contexto e finito). */
export function formatHits(hits: Hit[], cap = 1800): string {
  const lines: string[] = []
  let total = 0
  for (const [i, h] of hits.entries()) {
    const label = h.trust === 'curated' ? 'built-in guide' : "user's own note"
    const head = `[${i + 1}] ${h.title}${h.heading ? ` > ${h.heading}` : ''} (${label}${h.via ? `, linked from "${h.via}"` : ''})`
    const room = Math.max(200, Math.floor((cap - total) / (hits.length - i)))
    const body = h.text.length > room ? `${h.text.slice(0, room - 1)}…` : h.text
    const block = `${head}\n${body}`
    lines.push(block)
    total += block.length
  }
  return lines.join('\n\n')
}

/** Uma linha para o prompt: o que existe no segundo cerebro (so os titulos), para o modelo saber o que procurar. */
export async function knowledgeContext(): Promise<string> {
  const notes = await db.allNotes()
  if (!notes.length) return ''
  const own = notes.filter((n) => n.trust === 'user').map((n) => n.title)
  const built = notes.filter((n) => n.trust === 'curated').map((n) => n.title)
  const cut = (xs: string[], max: number) => {
    let s = ''
    for (const x of xs) {
      if (s.length + x.length > max) break
      s += `${s ? '; ' : ''}${x}`
    }
    return s
  }
  return [
    'KNOWLEDGE BASE (search it with search_knowledge; read one with read_note):',
    built.length ? `- built-in guides: ${cut(built, 600)}` : '',
    own.length ? `- user's notes (${own.length}): ${cut(own, 500)}` : '',
  ].filter(Boolean).join('\n')
}
