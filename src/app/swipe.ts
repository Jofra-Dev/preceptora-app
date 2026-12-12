// Deslizar entre as abas. So a decisao (e pura, para testar): o app liga isso aos eventos de toque.

import type { Tab } from './state.ts'

export const TAB_ORDER: Tab[] = ['today', 'chat', 'notes', 'progress', 'settings']

export interface Point {
  x: number
  y: number
  t: number // ms
}

/** Onde o deslize NAO vale: o mapa usa o gesto para mover, campos de texto para selecionar, codigo e folhas rolam de lado. */
export const NO_SWIPE = '.graph, input, textarea, select, pre, .sheet, .seg, [data-noswipe]'

export function blocked(target: { closest(selector: string): unknown } | null): boolean {
  return !!target?.closest?.(NO_SWIPE)
}

/** +1 = proxima aba (dedo foi para a esquerda), -1 = aba anterior, 0 = nao foi um deslize. Precisa ser rapido, longo e bem mais horizontal que vertical. */
export function swipeDirection(from: Point, to: Point, o: { minDx?: number; maxMs?: number; ratio?: number } = {}): -1 | 0 | 1 {
  const { minDx = 64, maxMs = 700, ratio = 1.6 } = o
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (to.t - from.t > maxMs) return 0
  if (Math.abs(dx) < minDx || Math.abs(dx) < Math.abs(dy) * ratio) return 0
  return dx < 0 ? 1 : -1
}

/** Aba vizinha na ordem da barra; null nas pontas (nao da a volta). */
export function neighbour(current: Tab, dir: -1 | 1): Tab | null {
  return TAB_ORDER[TAB_ORDER.indexOf(current) + dir] ?? null
}

/** Sentido da animacao ao ir de uma aba para outra. */
export function slideDirection(from: Tab, to: Tab): 'fwd' | 'back' | '' {
  const a = TAB_ORDER.indexOf(from)
  const b = TAB_ORDER.indexOf(to)
  return a === b ? '' : b > a ? 'fwd' : 'back'
}
