// Pacote de guias embutido no app (src/knowledge/pack/*.md): ingles no trabalho de tecnologia. Texto original do projeto.
// Entra no banco como notas "curated" (somente leitura) e e reinstalado sozinho quando o conteudo muda.

import * as db from '../core/db.ts'
import type { NoteRow } from '../core/db.ts'

const files = import.meta.glob('./pack/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

export interface PackNote {
  id: string
  title: string
  body: string
  origin: string
}

/** Le "---\ntitulo: ...\n---\ncorpo". So `title` e `origin` sao usados. */
export function parsePackFile(path: string, raw: string): PackNote {
  const slug = path.replace(/^.*\//, '').replace(/\.md$/, '')
  const m = raw.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/)
  const meta: Record<string, string> = {}
  for (const line of (m?.[1] ?? '').split('\n')) {
    const i = line.indexOf(':')
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  return { id: `pack_${slug}`, title: meta.title || slug, body: (m ? m[2] : raw).trim(), origin: meta.origin || 'Preceptora' }
}

export function packNotes(source: Record<string, string> = files): PackNote[] {
  return Object.entries(source).sort(([a], [b]) => a.localeCompare(b)).map(([path, raw]) => parsePackFile(path, raw))
}

/** Hash simples (FNV-1a) do conteudo: muda o conteudo, muda o hash, o pacote e reinstalado. */
export function packHash(notes: PackNote[]): string {
  let h = 0x811c9dc5
  for (const c of notes.map((n) => `${n.id}\n${n.title}\n${n.origin}\n${n.body}`).join('\n\u0000\n')) {
    h ^= c.charCodeAt(0)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16)
}

/** Instala ou atualiza o pacote. Barato quando nada mudou (uma leitura). Remove guias que sairam do pacote. */
export async function installPack(source?: Record<string, string>): Promise<{ installed: number; changed: boolean }> {
  const notes = packNotes(source)
  const hash = packHash(notes)
  const dbh = await db.getDb()
  const have = (await db.allNotes()).filter((n) => n.trust === 'curated')
  if ((await dbh.get('kv', 'packHash')) === hash && have.length === notes.length) return { installed: notes.length, changed: false }

  const now = Date.now()
  const keep = new Set(notes.map((n) => n.id))
  for (const old of have) if (!keep.has(old.id)) await db.deleteNote(old.id)
  for (const n of notes) {
    const prev = have.find((x) => x.id === n.id)
    const row: NoteRow = { id: n.id, title: n.title, body: n.body, kind: 'source', trust: 'curated', origin: n.origin, created: prev?.created ?? now, updated: now }
    await db.putNote(row)
  }
  await dbh.put('kv', hash, 'packHash')
  return { installed: notes.length, changed: true }
}
