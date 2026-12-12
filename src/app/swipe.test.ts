import { describe, expect, it } from 'vitest'
import { TAB_ORDER, blocked, neighbour, slideDirection, swipeDirection } from './swipe.ts'

const p = (x: number, y: number, t = 0) => ({ x, y, t })

describe('swipeDirection', () => {
  it('dedo para a esquerda vai para a proxima aba; para a direita, a anterior', () => {
    expect(swipeDirection(p(300, 400), p(180, 410, 200))).toBe(1)
    expect(swipeDirection(p(100, 400), p(240, 390, 200))).toBe(-1)
  })
  it('ignora movimento curto', () => {
    expect(swipeDirection(p(300, 400), p(260, 400, 100))).toBe(0)
  })
  it('ignora quando e mais vertical (rolagem) mesmo que ande bastante de lado', () => {
    expect(swipeDirection(p(300, 200), p(220, 420, 200))).toBe(0)
    expect(swipeDirection(p(300, 400), p(200, 330, 200))).toBe(0) // 100 de lado, 70 de altura: 100 < 70 x 1,6
    expect(swipeDirection(p(300, 400), p(200, 350, 200))).toBe(1) // 100 de lado, 50 de altura: ainda e um deslize
  })
  it('ignora arrasto lento (quem segura e solta devagar nao esta deslizando)', () => {
    expect(swipeDirection(p(300, 400), p(100, 400, 1200))).toBe(0)
  })
  it('limites ajustaveis', () => {
    expect(swipeDirection(p(300, 400), p(260, 400, 100), { minDx: 30 })).toBe(1)
  })
})

describe('neighbour e slideDirection', () => {
  it('segue a ordem da barra e para nas pontas', () => {
    expect(TAB_ORDER).toEqual(['today', 'chat', 'notes', 'progress', 'settings'])
    expect(neighbour('today', 1)).toBe('chat')
    expect(neighbour('notes', -1)).toBe('chat')
    expect(neighbour('today', -1)).toBeNull()
    expect(neighbour('settings', 1)).toBeNull()
  })
  it('a animacao entra pelo lado certo', () => {
    expect(slideDirection('today', 'notes')).toBe('fwd')
    expect(slideDirection('progress', 'chat')).toBe('back')
    expect(slideDirection('chat', 'chat')).toBe('')
  })
})

describe('onde o deslize nao vale', () => {
  const el = (matches: boolean) => ({ closest: () => (matches ? {} : null) })
  it('mapa, campos, codigo e folhas', () => {
    expect(blocked(el(true))).toBe(true)
    expect(blocked(el(false))).toBe(false)
    expect(blocked(null)).toBe(false)
  })
})
