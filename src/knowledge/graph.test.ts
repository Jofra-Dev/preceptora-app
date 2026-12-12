import { describe, expect, it } from 'vitest'
import type { NoteRow } from '../core/db.ts'
import { newTopic } from '../learning/srs.ts'
import type { Topic } from '../learning/types.ts'
import { buildGraph, layout, limitGraph, neighborhood, noteNode, topicNode } from './graph.ts'

const TODAY = '2026-12-12'
const note = (id: string, title: string, body = '', kind: NoteRow['kind'] = 'note'): NoteRow => ({ id, title, body, kind, trust: 'user', origin: '', created: 0, updated: 0 })
const topic = (name: string, due = '2099-01-01'): Topic => {
  const t = newTopic(name, 'grammar', 0, TODAY)
  return { ...t, srs: { ...t.srs, due } }
}

describe('buildGraph', () => {
  it('liga notas por [[titulo]], sem repetir e sem duplicar a ida e a volta', () => {
    const g = buildGraph([note('a', 'A', '[[B]] [[b]]'), note('b', 'B', '[[A]]'), note('c', 'C', '[[Nao existe]]')], [], TODAY)
    expect(g.edges).toEqual([[noteNode('a'), noteNode('b')]])
    const deg = Object.fromEntries(g.nodes.map((n) => [n.ref, n.degree]))
    expect(deg).toEqual({ a: 1, b: 1, c: 0 })
  })

  it('liga nota a assunto por link e pelo mesmo nome', () => {
    const g = buildGraph([note('n1', 'Notas de aula', 'revisar [[Past simple]]'), note('n2', 'Phrasal verbs')], [topic('Past simple'), topic('Phrasal verbs')], TODAY)
    expect(g.edges).toContainEqual([noteNode('n1'), topicNode('past-simple')])
    expect(g.edges).toContainEqual([noteNode('n2'), topicNode('phrasal-verbs')])
    expect(g.edges).toHaveLength(2)
  })

  it('assunto vencido ou em dificuldade pede atencao; os outros nao', () => {
    const weak = { ...topic('Fraco'), difficulties: ['x'], level: 30 }
    const g = buildGraph([], [topic('Em dia'), topic('Vence hoje', TODAY), weak], TODAY)
    const hot = Object.fromEntries(g.nodes.map((n) => [n.label, n.hot]))
    expect(hot['Em dia']).toBe(false)
    expect(hot['Vence hoje']).toBe(true)
    expect(hot['Fraco']).toBe(true)
    expect(g.nodes.every((n) => n.recall !== null && n.recall >= 0 && n.recall <= 1)).toBe(true)
  })

  it('fonte aparece como no de fonte; um link para si mesma nao conta', () => {
    const g = buildGraph([note('s', 'Guia', '[[Guia]]', 'source')], [], TODAY)
    expect(g.nodes[0].kind).toBe('source')
    expect(g.edges).toEqual([])
  })
})

describe('neighborhood e limitGraph', () => {
  const g = buildGraph(
    [note('a', 'A', '[[B]]'), note('b', 'B', '[[C]]'), note('c', 'C', '[[D]]'), note('d', 'D'), note('x', 'X')],
    [], TODAY,
  )
  it('visao local: ate N saltos', () => {
    expect(neighborhood(g, noteNode('a'), 1).nodes.map((n) => n.ref)).toEqual(['a', 'b'])
    expect(neighborhood(g, noteNode('a'), 2).nodes.map((n) => n.ref)).toEqual(['a', 'b', 'c'])
    expect(neighborhood(g, noteNode('a'), 2).edges).toHaveLength(2)
    expect(neighborhood(g, 'note:nao-existe').nodes).toEqual([])
  })
  it('limite: fica com os mais ligados e solta as ligacoes que perderam ponta', () => {
    const small = limitGraph(g, 2)
    expect(small.nodes).toHaveLength(2)
    expect(small.edges.every(([a, b]) => small.nodes.some((n) => n.id === a) && small.nodes.some((n) => n.id === b))).toBe(true)
    expect(limitGraph(g, 99)).toBe(g)
  })
})

describe('layout', () => {
  const ids = Array.from({ length: 12 }, (_, i) => `n${i}`)
  // dois grupos de 6, cada um todo ligado por dentro, e uma unica ponte
  const edges: [string, string][] = []
  for (const group of [ids.slice(0, 6), ids.slice(6)]) for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) edges.push([group[i], group[j]])
  edges.push(['n0', 'n6'])

  it('e determinista', () => {
    expect([...layout(ids, edges)]).toEqual([...layout(ids, edges)])
    expect([...layout(ids, edges, { seed: 1 })]).not.toEqual([...layout(ids, edges, { seed: 2 })])
  })

  it('cabe no quadrado pedido e nao gera NaN', () => {
    const pos = layout(ids, edges, { size: 600 })
    for (const p of pos.values()) {
      expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true)
      expect(Math.abs(p.x)).toBeLessThanOrEqual(300.001)
      expect(Math.abs(p.y)).toBeLessThanOrEqual(300.001)
    }
  })

  it('quem esta no mesmo grupo fica mais perto do que quem esta no outro', () => {
    const pos = layout(ids, edges)
    const dist = (a: string, b: string) => Math.hypot(pos.get(a)!.x - pos.get(b)!.x, pos.get(a)!.y - pos.get(b)!.y)
    const mean = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length
    const inside = mean([dist('n1', 'n2'), dist('n2', 'n3'), dist('n7', 'n8'), dist('n8', 'n9')])
    const across = mean([dist('n1', 'n8'), dist('n2', 'n9'), dist('n3', 'n10'), dist('n4', 'n11')])
    expect(inside).toBeLessThan(across)
  })

  it('casos pequenos: vazio, um no, ligacoes para ids que nao existem', () => {
    expect(layout([], []).size).toBe(0)
    expect(layout(['a'], []).get('a')).toEqual({ x: 0, y: 0 })
    expect(layout(['a', 'b'], [['a', 'fantasma']]).size).toBe(2)
  })

  it('300 nos calculam em tempo curto', () => {
    const many = Array.from({ length: 300 }, (_, i) => `m${i}`)
    const ring: [string, string][] = many.map((id, i) => [id, many[(i + 1) % many.length]])
    const t0 = performance.now()
    layout(many, ring)
    expect(performance.now() - t0).toBeLessThan(2000)
  })
})

describe('layout com grupos sem ligacao', () => {
  it('dois grupos separados ficam perto um do outro, e nao nos cantos', () => {
    const a = Array.from({ length: 10 }, (_, i) => `a${i}`)
    const b = Array.from({ length: 4 }, (_, i) => `b${i}`)
    const edges: [string, string][] = [...a.slice(1).map((id): [string, string] => [a[0], id]), ...b.slice(1).map((id): [string, string] => [b[0], id])]
    const pos = layout([...a, ...b], edges, { size: 340 })
    const cx = (ids: string[]) => ({ x: ids.reduce((s, id) => s + pos.get(id)!.x, 0) / ids.length, y: ids.reduce((s, id) => s + pos.get(id)!.y, 0) / ids.length })
    const ca = cx(a)
    const cb = cx(b)
    expect(Math.hypot(ca.x - cb.x, ca.y - cb.y)).toBeLessThan(260)
    // o grupo grande ocupa boa parte da area (nao fica espremido)
    const xs = a.map((id) => pos.get(id)!.x)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(120)
  })
})
