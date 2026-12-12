import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { t } from '../core/i18n.ts'
import { layout } from '../knowledge/graph.ts'
import type { GNode, Graph } from '../knowledge/graph.ts'

// Mapa em SVG puro. O viewBox acompanha o tamanho real da area (1 unidade = 1 pixel); o usuario move e amplia com gestos.
const MIN_K = 0.4
const MAX_K = 6

interface View { x: number; y: number; k: number }

const radius = (n: GNode) => 5 + Math.min(9, Math.sqrt(n.degree) * 2.2)
const clip = (s: string) => (s.length > 22 ? `${s.slice(0, 21)}…` : s)

function Shape({ n, r, on }: { n: GNode; r: number; on: boolean }) {
  const stroke = n.hot ? 'var(--accent)' : 'var(--muted)'
  if (n.kind === 'topic') {
    const inner = Math.max(0, (r - 3) * (n.recall ?? 0))
    return (
      <>
        <circle r={r} fill="var(--bg)" stroke={stroke} stroke-width="2" />
        {inner > 0.5 ? <circle r={inner} fill={n.hot ? 'var(--accent)' : 'var(--text)'} opacity=".85" /> : null}
        {on ? <circle r={r + 5} fill="none" stroke="var(--accent)" stroke-width="1.5" /> : null}
      </>
    )
  }
  if (n.kind === 'source') {
    const d = r * 1.25
    return (
      <>
        <polygon points={`0,${-d} ${d},0 0,${d} ${-d},0`} fill="var(--muted)" />
        {on ? <polygon points={`0,${-d - 5} ${d + 5},0 0,${d + 5} ${-d - 5},0`} fill="none" stroke="var(--accent)" stroke-width="1.5" /> : null}
      </>
    )
  }
  return (
    <>
      <circle r={r} fill="var(--muted)" />
      {on ? <circle r={r + 5} fill="none" stroke="var(--accent)" stroke-width="1.5" /> : null}
    </>
  )
}

export function GraphView({ graph, selected, onSelect }: { graph: Graph; selected: string | null; onSelect: (id: string | null) => void }) {
  const [dim, setDim] = useState({ w: 360, h: 560 })
  const pos = useMemo(() => layout(graph.nodes.map((n) => n.id), graph.edges, { size: Math.min(dim.w, dim.h) * 0.82 }), [graph, dim.w, dim.h])
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 })
  const svg = useRef<SVGSVGElement>(null)
  const ptrs = useRef(new Map<number, { x: number; y: number }>())
  const travelled = useRef(0)

  useEffect(() => {
    const el = svg.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      if (r.width && r.height) setDim({ w: Math.round(r.width), h: Math.round(r.height) })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const near = useMemo(() => {
    const s = new Set<string>()
    if (!selected) return s
    for (const [a, b] of graph.edges) {
      if (a === selected) s.add(b)
      else if (b === selected) s.add(a)
    }
    return s
  }, [graph, selected])

  /** Pixel da tela -> coordenadas do viewBox, medido a partir do centro do mapa. */
  const toBox = (cx: number, cy: number) => {
    const r = svg.current!.getBoundingClientRect()
    return { x: cx - r.left - r.width / 2, y: cy - r.top - r.height / 2 }
  }

  const zoomAt = (v: View, px: number, py: number, factor: number): View => {
    const k = Math.min(MAX_K, Math.max(MIN_K, v.k * factor))
    const f = k / v.k
    return { k, x: px - (px - v.x) * f, y: py - (py - v.y) * f }
  }

  const onDown = (e: PointerEvent) => {
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (ptrs.current.size === 1) travelled.current = 0
  }
  const onMove = (e: PointerEvent) => {
    const prev = ptrs.current.get(e.pointerId)
    if (!prev) return
    const cur = { x: e.clientX, y: e.clientY }
    const others = [...ptrs.current.entries()].filter(([id]) => id !== e.pointerId).map(([, p]) => p)
    travelled.current += Math.hypot(cur.x - prev.x, cur.y - prev.y)
    if (travelled.current > 6 && !svg.current!.hasPointerCapture(e.pointerId)) svg.current!.setPointerCapture(e.pointerId)
    if (others.length === 0) {
      if (travelled.current > 6) {
        setView((v) => ({ ...v, x: v.x + cur.x - prev.x, y: v.y + cur.y - prev.y }))
      }
    } else {
      const o = others[0]
      const before = Math.hypot(prev.x - o.x, prev.y - o.y) || 1
      const after = Math.hypot(cur.x - o.x, cur.y - o.y) || 1
      const mid = toBox((cur.x + o.x) / 2, (cur.y + o.y) / 2)
      setView((v) => zoomAt(v, mid.x, mid.y, after / before))
    }
    ptrs.current.set(e.pointerId, cur)
  }
  const onUp = (e: PointerEvent) => {
    ptrs.current.delete(e.pointerId)
  }
  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    const p = toBox(e.clientX, e.clientY)
    setView((v) => zoomAt(v, p.x, p.y, Math.exp(-e.deltaY * 0.0015)))
  }
  const tapped = () => travelled.current <= 6

  const labelled = (n: GNode) => (selected ? n.id === selected || near.has(n.id) : graph.nodes.length <= 18 || view.k >= 1.8 || n.degree >= 3)

  return (
    <div class="graph">
      <svg
        ref={svg} viewBox={`${-dim.w / 2} ${-dim.h / 2} ${dim.w} ${dim.h}`} role="img" aria-label={t('notesMap')}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel}
        onClick={(e) => { if (e.target === svg.current && tapped()) onSelect(null) }}
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {graph.edges.map(([a, b]) => {
            const pa = pos.get(a)
            const pb = pos.get(b)
            if (!pa || !pb) return null
            const lit = selected !== null && (a === selected || b === selected)
            return <line key={`${a}|${b}`} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} stroke={lit ? 'var(--accent)' : 'var(--dim)'} stroke-opacity={lit ? 0.9 : selected ? 0.18 : 0.55} stroke-width="1" vector-effect="non-scaling-stroke" />
          })}
          {graph.nodes.map((n) => {
            const p = pos.get(n.id)
            if (!p) return null
            const r = radius(n)
            const dim = selected !== null && n.id !== selected && !near.has(n.id)
            const on = n.id === selected
            return (
              <g key={n.id} class="g-node" transform={`translate(${p.x} ${p.y})`} opacity={dim ? 0.25 : 1} onClick={() => { if (tapped()) onSelect(on ? null : n.id) }}>
                <circle r={r + 10} fill="transparent" />
                <Shape n={n} r={r} on={on} />
                {labelled(n) ? (
                  <text y={r + 14 / view.k} text-anchor="middle" font-size={11 / view.k} fill={on ? 'var(--text)' : 'var(--muted)'} stroke="var(--bg)" stroke-width={3 / view.k} paint-order="stroke" pointer-events="none">{clip(n.label)}</text>
                ) : null}
              </g>
            )
          })}
        </g>
      </svg>
      <div class="g-hint">{t('graphHint')}</div>
      <div class="g-legend" aria-hidden="true">
        <span><svg width="10" height="10"><circle cx="5" cy="5" r="4" fill="var(--muted)" /></svg>{t('kindNote')}</span>
        <span><svg width="10" height="10"><polygon points="5,0 10,5 5,10 0,5" fill="var(--muted)" /></svg>{t('kindSource')}</span>
        <span><svg width="10" height="10"><circle cx="5" cy="5" r="3.5" fill="none" stroke="var(--muted)" stroke-width="1.5" /></svg>{t('kindTopic')}</span>
      </div>
    </div>
  )
}
