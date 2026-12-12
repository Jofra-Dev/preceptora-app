import { describe, expect, it } from 'vitest'
import { blobPath } from './doodles.tsx'
import { CURRENT_R, LANDMARKS, NODE_R, STEP, W, curve, labelBox, landmarkAt, nodeX, nodeY, trailHeight } from './trailGeometry.ts'

describe('geometria da trilha', () => {
  it('os nos ficam dentro da largura e descem em passos iguais', () => {
    for (let i = 0; i < 12; i++) {
      expect(nodeX(i) - CURRENT_R).toBeGreaterThanOrEqual(0)
      expect(nodeX(i) + CURRENT_R).toBeLessThan(W / 2 + 40)
      if (i) expect(nodeY(i) - nodeY(i - 1)).toBe(STEP)
    }
  })

  it('o texto da estacao cabe ao lado do no, sem passar da borda, e com largura para 2 ou 3 linhas', () => {
    for (let i = 0; i < 12; i++) {
      const b = labelBox(i)
      expect(b.left).toBeGreaterThan(nodeX(i) + NODE_R)
      expect(b.left + b.width).toBeLessThanOrEqual(W)
      expect(b.width).toBeGreaterThanOrEqual(150)
    }
  })

  it('os desenhos de paisagem alternam de lado, ficam entre estacoes e nao repetem seguidos', () => {
    for (let i = 0; i < 12; i++) {
      const m = landmarkAt(i)
      expect(m.y).toBeGreaterThan(nodeY(i) + NODE_R)
      expect(m.y).toBeLessThan(nodeY(i + 1) - NODE_R)
      expect(m.x > W / 2).toBe(i % 2 === 0)
      expect(m.x - m.size / 2).toBeGreaterThanOrEqual(0)
      expect(m.x + m.size / 2).toBeLessThanOrEqual(W)
      if (i) expect(m.name).not.toBe(landmarkAt(i - 1).name)
    }
    expect(new Set(Array.from({ length: LANDMARKS.length }, (_, i) => landmarkAt(i).name)).size).toBe(LANDMARKS.length)
  })

  it('a altura inclui a meta no fim, abaixo da ultima estacao', () => {
    expect(trailHeight(6)).toBeGreaterThan(nodeY(6) + 60)
  })

  it('a curva passa por todos os nos, em ordem', () => {
    const d = curve(0, 3)
    expect(d.startsWith(`M ${nodeX(0)} ${nodeY(0)}`)).toBe(true)
    expect(d.match(/C/g)).toHaveLength(3)
    expect(d.endsWith(`${nodeX(3)} ${nodeY(3)}`)).toBe(true)
    expect(curve(2, 2)).toBe(`M ${nodeX(2)} ${nodeY(2)}`)
  })
})

describe('blobPath (circulo a mao)', () => {
  it('e determinista, fecha o desenho e muda com a semente', () => {
    expect(blobPath(40, 40, 35, 3)).toBe(blobPath(40, 40, 35, 3))
    expect(blobPath(40, 40, 35, 3)).not.toBe(blobPath(40, 40, 35, 4))
    const d = blobPath(40, 40, 35, 3)
    expect(d.endsWith('Z')).toBe(true)
    expect(d.match(/C/g)).toHaveLength(12)
    expect(d).not.toContain('NaN')
  })
  it('fica perto de um circulo: todo ponto dentro de ~8% do raio', () => {
    const nums = blobPath(50, 50, 40, 9, 0.05).replace(/[MCZ,]/g, ' ').trim().split(/\s+/).map(Number)
    const pts = nums.filter((_, i) => i % 2 === 0).map((x, i) => [x, nums[i * 2 + 1]])
    for (const [x, y] of pts) expect(Math.abs(Math.hypot(x - 50, y - 50) - 40)).toBeLessThan(40 * 0.12)
  })
})
