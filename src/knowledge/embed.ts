// Busca por significado (opcional). Cada trecho das notas vira um vetor (embedding) calculado pelo provedor que a pessoa escolher;
// a busca compara o vetor da pergunta com os dos trechos. Desligada por padrao: ligada, o TEXTO das notas e dos guias vai ao provedor.
// Os vetores ficam no aparelho (banco, store "chunks"), nao entram no backup e sao refeitos quando o texto ou o modelo mudam.

import * as db from '../core/db.ts'
import { hash } from '../core/rng.ts'
import { getKey } from '../core/secrets.ts'
import { providerConfig, settings } from '../core/settings.ts'
import { OpenAiProvider } from '../llm/openai.ts'
import { chunkNote } from './chunk.ts'
import type { Chunk } from './chunk.ts'

/** Provedores que tem /embeddings e o modelo sugerido. Anthropic, Groq, DeepSeek e a assinatura do ChatGPT nao tem. */
export const EMBED_PROVIDERS: Record<string, string> = {
  openai: 'text-embedding-3-small',
  openrouter: 'openai/text-embedding-3-small',
  gemini: 'gemini-embedding-001',
  local: 'nomic-embed-text',
  custom: '',
}

/** Abaixo disso o trecho nao tem relacao com a pergunta (cosseno de vetores normalizados). */
export const MIN_SIM = 0.28
const BATCH = 32

export interface EmbedSetup {
  providerId: string
  model: string
}

/** A configuracao valida, ou null se a busca por significado esta desligada ou sem modelo. */
export function embedSetup(): EmbedSetup | null {
  const e = settings.value.embeddings
  if (!e.on || !(e.providerId in EMBED_PROVIDERS)) return null
  const model = (e.model || EMBED_PROVIDERS[e.providerId]).trim()
  return model ? { providerId: e.providerId, model } : null
}

async function providerFor(id: string): Promise<OpenAiProvider | null> {
  const cfg = providerConfig(id)
  const key = await getKey(id)
  return key || cfg.keyOptional ? new OpenAiProvider(cfg, key) : null
}

export function normalize(v: number[]): Float32Array {
  let n = 0
  for (const x of v) n += x * x
  n = Math.sqrt(n) || 1
  const out = new Float32Array(v.length)
  for (let i = 0; i < v.length; i++) out[i] = v[i] / n
  return out
}

export function dot(a: Float32Array, b: Float32Array): number {
  let s = 0
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) s += a[i] * b[i]
  return s
}

/** O texto que representa um trecho: titulo da nota, secao e o proprio trecho. */
const chunkText = (c: Chunk) => `${c.title}${c.heading ? ` > ${c.heading}` : ''}\n${c.text}`.slice(0, 6000)
export const chunkHash = (model: string, c: Chunk) => hash(`${model}|${chunkText(c)}`).toString(16)

export async function embedTexts(texts: string[], signal?: AbortSignal): Promise<Float32Array[]> {
  const setup = embedSetup()
  if (!setup) throw new Error('semantic search is off')
  const p = await providerFor(setup.providerId)
  if (!p) throw new Error(`no API key saved for ${setup.providerId}`)
  const out: Float32Array[] = []
  for (let i = 0; i < texts.length; i += BATCH) out.push(...(await p.embed(texts.slice(i, i + BATCH), setup.model, signal)).map(normalize))
  return out
}

export interface SyncStats {
  total: number // trechos nas notas
  embedded: number // trechos com vetor em dia
  model: string | null
}

async function allChunks(): Promise<Chunk[]> {
  return (await db.allNotes()).flatMap((n) => chunkNote(n))
}

/** Quantos trechos ja tem vetor em dia para o modelo escolhido (sem chamar a rede). */
export async function embeddingStats(): Promise<SyncStats> {
  const setup = embedSetup()
  const chunks = await allChunks()
  if (!setup) return { total: chunks.length, embedded: 0, model: null }
  const rows = new Map((await db.allChunkVecs()).map((r) => [r.id, r]))
  const embedded = chunks.filter((c) => {
    const r = rows.get(c.id)
    return !!r && r.model === setup.model && r.h === chunkHash(setup.model, c)
  }).length
  return { total: chunks.length, embedded, model: setup.model }
}

let running: Promise<SyncStats> | null = null
let cache: { model: string; rows: db.ChunkVec[] } | null = null

/**
 * Calcula os vetores que faltam (ou ficaram velhos) e apaga os de trechos que nao existem mais. So o que mudou vai ao provedor.
 * Cada lote e gravado ao terminar: se a conexao cair no meio, o que ja foi calculado fica.
 */
export function syncEmbeddings(o: { onProgress?: (done: number, total: number) => void; signal?: AbortSignal } = {}): Promise<SyncStats> {
  running ??= doSync(o).finally(() => {
    running = null
  })
  return running
}

async function doSync(o: { onProgress?: (done: number, total: number) => void; signal?: AbortSignal }): Promise<SyncStats> {
  const setup = embedSetup()
  const chunks = await allChunks()
  const wanted = new Map(chunks.map((c) => [c.id, c]))
  const rows = await db.allChunkVecs()
  const stale = rows.filter((r) => !wanted.has(r.id)).map((r) => r.id)
  if (stale.length) await db.deleteChunkVecs(stale)
  cache = null
  if (!setup) return { total: chunks.length, embedded: 0, model: null }

  const have = new Map(rows.filter((r) => wanted.has(r.id)).map((r) => [r.id, r]))
  const todo = chunks.filter((c) => {
    const r = have.get(c.id)
    return !r || r.model !== setup.model || r.h !== chunkHash(setup.model, c)
  })
  let done = 0
  for (let i = 0; i < todo.length; i += BATCH) {
    if (o.signal?.aborted) break
    const part = todo.slice(i, i + BATCH)
    const vecs = await embedTexts(part.map(chunkText), o.signal)
    await db.putChunkVecs(part.map((c, k) => ({ id: c.id, noteId: c.noteId, h: chunkHash(setup.model, c), model: setup.model, vec: vecs[k] })))
    done += part.length
    o.onProgress?.(done, todo.length)
  }
  cache = null
  return embeddingStats()
}

/** Apaga todos os vetores (ao desligar ou trocar de modelo). As notas nao sao tocadas. */
export async function clearEmbeddings(): Promise<void> {
  await db.clearChunkVecs()
  cache = null
}

/** Trechos mais parecidos com a pergunta, do mais para o menos parecido; so os acima de MIN_SIM. Vazio se nao ha vetores. */
export async function vectorSearch(query: string, k = 40, signal?: AbortSignal): Promise<{ id: string; score: number; h: string }[]> {
  const setup = embedSetup()
  if (!setup) return []
  if (!cache || cache.model !== setup.model) cache = { model: setup.model, rows: (await db.allChunkVecs()).filter((r) => r.model === setup.model) }
  if (!cache.rows.length) return []
  const [q] = await embedTexts([query], signal)
  return cache.rows
    .map((r) => ({ id: r.id, score: dot(q, r.vec), h: r.h }))
    .filter((x) => x.score >= MIN_SIM)
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
}
