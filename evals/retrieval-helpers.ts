// Pontuacao compartilhada pelas avaliacoes da busca (lexical e com embeddings).
import { mean } from './harness.ts'
import { search } from '../src/knowledge/retrieve.ts'
import type { Category, Query } from './data/retrieval.ts'
import { QUERIES } from './data/retrieval.ts'

export const slugOf = (noteId: string) => noteId.replace(/^pack_/, '')

/** Para uma pergunta: guias distintos devolvidos, na ordem. */
export async function ranked(q: string, k = 3): Promise<string[]> {
  const hits = await search(q, { k })
  return [...new Set(hits.map((h) => slugOf(h.noteId)))]
}

export interface Scores {
  recall1: number
  recall3: number
  mrr: number
  none: number // fracao sem nenhum resultado (para "fora")
  n: number
}

export async function scoreByCategory(set: Query[] = QUERIES, rank: (q: string) => Promise<string[]> = ranked): Promise<Record<Category, Scores>> {
  const out = {} as Record<Category, Scores>
  for (const cat of ['exata', 'estilo-modelo', 'parafrase', 'fora'] as Category[]) {
    const qs = set.filter((x) => x.cat === cat)
    if (!qs.length) continue
    const rows = []
    for (const x of qs) {
      const r = await rank(x.q)
      const first = r.findIndex((s) => x.ok.includes(s))
      rows.push({ r1: first === 0 ? 1 : 0, r3: first >= 0 && first < 3 ? 1 : 0, rr: first >= 0 ? 1 / (first + 1) : 0, none: r.length === 0 ? 1 : 0 })
    }
    out[cat] = { recall1: mean(rows.map((x) => x.r1)), recall3: mean(rows.map((x) => x.r3)), mrr: mean(rows.map((x) => x.rr)), none: mean(rows.map((x) => x.none)), n: qs.length }
  }
  return out
}

