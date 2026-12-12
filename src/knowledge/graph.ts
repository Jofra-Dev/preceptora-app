// Mapa do segundo cerebro: monta o grafo (notas, fontes e assuntos) e calcula as posicoes. Funcoes puras, sem tela.

import type { NoteRow } from '../core/db.ts'
import { recallNow } from '../learning/practice.ts'
import { struggling } from '../learning/srs.ts'
import type { Topic } from '../learning/types.ts'
import { extractLinks, norm } from './notes.ts'

export type NodeKind = 'note' | 'source' | 'topic'

export interface GNode {
  id: string // "note:<id>" ou "topic:<id>"
  ref: string // id da nota ou do assunto
  kind: NodeKind
  label: string
  degree: number
  /** So para assuntos: quanto da pra lembrar hoje (0 a 1), e se pede atencao (em dificuldade ou vencido). */
  recall: number | null
  hot: boolean
}

export interface Graph {
  nodes: GNode[]
  edges: [string, string][]
}

export const noteNode = (id: string) => `note:${id}`
export const topicNode = (id: string) => `topic:${id}`

/**
 * Nos: uma nota (ou fonte) por nota, um no por assunto. Ligacoes: [[Titulo]] no texto da nota (para outra nota ou para
 * um assunto de mesmo nome) e nota com o mesmo nome de um assunto. Links sem destino nao aparecem.
 */
export function buildGraph(notes: NoteRow[], topics: Topic[], today: string): Graph {
  const nodes = new Map<string, GNode>()
  const byTitle = new Map<string, string>()

  for (const n of notes) {
    nodes.set(noteNode(n.id), { id: noteNode(n.id), ref: n.id, kind: n.kind === 'source' ? 'source' : 'note', label: n.title, degree: 0, recall: null, hot: false })
    byTitle.set(norm(n.title), noteNode(n.id))
  }
  const topicByName = new Map<string, string>()
  for (const t of topics) {
    nodes.set(topicNode(t.id), {
      id: topicNode(t.id), ref: t.id, kind: 'topic', label: t.name, degree: 0, recall: recallNow(t, today) , hot: struggling(t) || t.srs.due <= today,
    })
    topicByName.set(norm(t.name), topicNode(t.id))
  }

  const seen = new Set<string>()
  const edges: [string, string][] = []
  const link = (a: string, b: string) => {
    if (a === b) return
    const key = a < b ? `${a}|${b}` : `${b}|${a}`
    if (seen.has(key)) return
    seen.add(key)
    edges.push([a, b])
    nodes.get(a)!.degree++
    nodes.get(b)!.degree++
  }

  for (const n of notes) {
    const from = noteNode(n.id)
    for (const title of extractLinks(n.body)) {
      const k = norm(title)
      const to = byTitle.get(k) ?? topicByName.get(k)
      if (to) link(from, to)
    }
    const same = topicByName.get(norm(n.title))
    if (same) link(from, same)
  }
  return { nodes: [...nodes.values()], edges }
}

/** Subgrafo ate `hops` saltos a partir de um no (visao local). */
export function neighborhood(g: Graph, id: string, hops = 2): Graph {
  if (!g.nodes.some((n) => n.id === id)) return { nodes: [], edges: [] }
  const adj = new Map<string, string[]>()
  for (const [a, b] of g.edges) {
    adj.set(a, [...(adj.get(a) ?? []), b])
    adj.set(b, [...(adj.get(b) ?? []), a])
  }
  const keep = new Set([id])
  let frontier = [id]
  for (let i = 0; i < hops; i++) {
    const next: string[] = []
    for (const f of frontier) for (const nb of adj.get(f) ?? []) if (!keep.has(nb)) { keep.add(nb); next.push(nb) }
    frontier = next
  }
  return { nodes: g.nodes.filter((n) => keep.has(n.id)), edges: g.edges.filter(([a, b]) => keep.has(a) && keep.has(b)) }
}

/** Mantem os `max` nos mais ligados (e os assuntos que pedem atencao em caso de empate); o mapa fica legivel no celular. */
export function limitGraph(g: Graph, max: number): Graph {
  if (g.nodes.length <= max) return g
  const ranked = [...g.nodes].sort((a, b) => b.degree - a.degree || Number(b.hot) - Number(a.hot) || a.label.localeCompare(b.label))
  const keep = new Set(ranked.slice(0, max).map((n) => n.id))
  return { nodes: g.nodes.filter((n) => keep.has(n.id)), edges: g.edges.filter(([a, b]) => keep.has(a) && keep.has(b)) }
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface Pos { x: number; y: number }

/**
 * Posicoes por forcas (Fruchterman-Reingold): nos se repelem, ligacoes puxam, um peso leve segura tudo perto do centro.
 * Determinista (mesma entrada, mesmo desenho). O resultado cabe em um quadrado de lado `size` centrado em 0 (grafos pequenos ficam mais juntos que isso).
 */
export function layout(ids: string[], edges: [string, string][], opts: { iterations?: number; seed?: number; size?: number } = {}): Map<string, Pos> {
  const { iterations = 240, seed = 7, size = 600 } = opts
  const n = ids.length
  const out = new Map<string, Pos>()
  if (n === 0) return out
  if (n === 1) return out.set(ids[0], { x: 0, y: 0 })

  const rnd = mulberry32(seed)
  const index = new Map(ids.map((id, i) => [id, i]))
  const x = new Float64Array(n)
  const y = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n
    const r = size * (0.2 + 0.25 * rnd())
    x[i] = Math.cos(a) * r
    y[i] = Math.sin(a) * r
  }
  const pairs: [number, number][] = []
  for (const [a, b] of edges) {
    const i = index.get(a)
    const j = index.get(b)
    if (i !== undefined && j !== undefined && i !== j) pairs.push([i, j])
  }

  const k = Math.min(0.8 * Math.sqrt((size * size) / n), 110) // poucos nos nao precisam ficar longe uns dos outros
  const reach = 3 * k // alem disso a repulsao some: grupos sem ligacao entre si ficam perto em vez de fugir para os cantos
  let temp = size / 6
  const dx = new Float64Array(n)
  const dy = new Float64Array(n)
  for (let it = 0; it < iterations; it++) {
    dx.fill(0)
    dy.fill(0)
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let ex = x[i] - x[j]
        let ey = y[i] - y[j]
        let d = Math.hypot(ex, ey)
        if (d < 0.01) { ex = rnd() - 0.5; ey = rnd() - 0.5; d = Math.hypot(ex, ey) || 0.01 }
        if (d > reach) continue
        const f = (k * k) / d / d
        dx[i] += ex * f; dy[i] += ey * f
        dx[j] -= ex * f; dy[j] -= ey * f
      }
    }
    for (const [i, j] of pairs) {
      const ex = x[i] - x[j]
      const ey = y[i] - y[j]
      const d = Math.hypot(ex, ey) || 0.01
      const f = d / k
      dx[i] -= ex * f; dy[i] -= ey * f
      dx[j] += ex * f; dy[j] += ey * f
    }
    for (let i = 0; i < n; i++) {
      dx[i] -= x[i] * 0.06
      dy[i] -= y[i] * 0.06
      const d = Math.hypot(dx[i], dy[i]) || 0.01
      const m = Math.min(d, temp)
      x[i] += (dx[i] / d) * m
      y[i] += (dy[i] / d) * m
    }
    temp = Math.max(temp * 0.97, 0.5)
  }

  // centraliza e encaixa no quadrado
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, x[i]); maxX = Math.max(maxX, x[i])
    minY = Math.min(minY, y[i]); maxY = Math.max(maxY, y[i])
  }
  const span = Math.max(maxX - minX, maxY - minY, 1)
  const s = Math.min(size / span, 1.4)
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  ids.forEach((id, i) => out.set(id, { x: (x[i] - cx) * s, y: (y[i] - cy) * s }))
  return out
}
