// Segundo cerebro: notas em markdown que se ligam por [[Titulo]]. Os links ficam no proprio texto e sao lidos de la.

import * as db from '../core/db.ts'
import type { NoteKind, NoteRow } from '../core/db.ts'

/** Titulo comparavel: sem acento, sem caixa, espacos colapsados. "[[Past  Simple]]" acha "past simple". */
export function norm(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

const WIKI = /\[\[([^[\]\n|]+)(?:\|[^\]\n]*)?\]\]/g

/** Titulos citados em [[...]] (sem repetir, na ordem em que aparecem). `[[Titulo|texto]]` conta como Titulo. */
export function extractLinks(body: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const m of body.matchAll(WIKI)) {
    const title = m[1].trim()
    const key = norm(title)
    if (key && !seen.has(key)) {
      seen.add(key)
      out.push(title)
    }
  }
  return out
}

export function findByTitle(notes: NoteRow[], title: string): NoteRow | undefined {
  const key = norm(title)
  return key ? notes.find((n) => norm(n.title) === key) : undefined
}

/** Notas que citam `note` em algum [[...]]. */
export function backlinks(notes: NoteRow[], note: NoteRow): NoteRow[] {
  const key = norm(note.title)
  return notes.filter((n) => n.id !== note.id && extractLinks(n.body).some((l) => norm(l) === key))
}

/** Notas que `note` cita e que existem. */
export function outlinks(notes: NoteRow[], note: NoteRow): NoteRow[] {
  const out: NoteRow[] = []
  for (const l of extractLinks(note.body)) {
    const hit = findByTitle(notes, l)
    if (hit && hit.id !== note.id && !out.includes(hit)) out.push(hit)
  }
  return out
}

/** Primeira linha util do texto, sem marcacao, para listas. */
export function snippet(body: string, max = 110): string {
  const line = body.split('\n').map((l) => l.replace(/^#+\s*/, '').replace(/\[\[([^[\]|]+)(?:\|([^\]]*))?\]\]/g, (_m, a: string, b?: string) => b ?? a).trim()).find(Boolean) ?? ''
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

const TITLE_MAX = 120

function uniqueTitle(notes: NoteRow[], wanted: string, except?: string): string {
  const base = wanted.trim().slice(0, TITLE_MAX) || 'Untitled'
  let title = base
  for (let i = 2; notes.some((n) => n.id !== except && norm(n.title) === norm(title)); i++) title = `${base} ${i}`
  return title
}

export interface NewNote {
  title: string
  body?: string
  kind?: NoteKind
  trust?: 'user' | 'curated'
  origin?: string
}

export async function createNote(input: NewNote): Promise<NoteRow> {
  const notes = await db.allNotes()
  const now = Date.now()
  const note: NoteRow = {
    id: db.uid('note'), title: uniqueTitle(notes, input.title), body: input.body ?? '', kind: input.kind ?? 'note',
    trust: input.trust ?? 'user', origin: input.origin ?? '', created: now, updated: now,
  }
  await db.putNote(note)
  return note
}

/** Reescreve [[Antigo]] para [[Novo]] no texto, mantendo o `|texto` quando houver. */
function relink(body: string, from: string, to: string): string {
  const key = norm(from)
  return body.replace(WIKI, (all, title: string) => (norm(title) === key ? all.replace(title, () => to) : all))
}

/** Edita titulo e/ou texto. Ao renomear, os links nas outras notas acompanham. Notas curadas sao somente leitura. */
export async function updateNote(id: string, patch: { title?: string; body?: string }): Promise<NoteRow> {
  const notes = await db.allNotes()
  const cur = notes.find((n) => n.id === id)
  if (!cur) throw new Error('note not found')
  if (cur.trust === 'curated') throw new Error('note is read-only')
  const now = Date.now()
  const title = patch.title === undefined ? cur.title : uniqueTitle(notes, patch.title, id)
  const next: NoteRow = { ...cur, title, body: patch.body ?? cur.body, updated: now }
  if (norm(title) !== norm(cur.title)) {
    for (const o of notes) {
      if (o.id === id || o.trust === 'curated') continue
      const body = relink(o.body, cur.title, title)
      if (body !== o.body) await db.putNote({ ...o, body, updated: now })
    }
  }
  await db.putNote(next)
  return next
}

/** Apaga e devolve a copia para "desfazer". Os links que apontavam para ela ficam no texto (viram links sem destino). */
export async function removeNote(id: string): Promise<NoteRow | null> {
  const cur = await db.getNote(id)
  if (!cur || cur.trust === 'curated') return null
  await db.deleteNote(id)
  return cur
}

export async function restoreNote(note: NoteRow): Promise<void> {
  const notes = await db.allNotes()
  await db.putNote({ ...note, title: uniqueTitle(notes, note.title, note.id) })
}

/** Abre a nota com esse titulo; se nao existir, cria uma vazia (como clicar num link novo). */
export async function openOrCreate(title: string): Promise<NoteRow> {
  const hit = findByTitle(await db.allNotes(), title)
  return hit ?? createNote({ title })
}
