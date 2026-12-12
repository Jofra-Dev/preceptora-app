// Onde cada coisa fica na trilha (360 de largura). Os nos andam em ondas pela esquerda, o texto de cada estacao fica a direita
// e os desenhos de "paisagem" ficam nas bordas, entre uma estacao e a seguinte.

export const W = 360
export const STEP = 132
export const TOP = 60
export const NODE_R = 40
export const CURRENT_R = 46

export const nodeX = (i: number) => Math.round(92 + 34 * Math.sin(i * 1.15))
export const nodeY = (i: number) => TOP + i * STEP

/** Caixa do texto da estacao i: comeca depois do no e vai quase ate a borda. */
export function labelBox(i: number): { left: number; width: number; top: number } {
  const left = nodeX(i) + 54
  return { left, width: W - left - 6, top: nodeY(i) - 38 }
}

export const LANDMARKS = ['coffee', 'laptop', 'branch', 'bug', 'terminal', 'plant'] as const
export type LandmarkName = (typeof LANDMARKS)[number]

/** Desenho entre a estacao i e a i+1: alterna direita e esquerda e repete a lista de objetos. */
export function landmarkAt(i: number): { name: LandmarkName; x: number; y: number; size: number } {
  return { name: LANDMARKS[i % LANDMARKS.length], x: i % 2 === 0 ? 322 : 36, y: nodeY(i) + STEP / 2 + 2, size: 54 }
}

/** Altura total para `n` estacoes mais a meta no fim. */
export const trailHeight = (n: number) => TOP + n * STEP + 128

/** Curva suave passando pelos nos `from` a `to` (tangentes verticais em cada no). */
export function curve(from: number, to: number): string {
  let d = ''
  for (let i = from; i <= to; i++) {
    const x = nodeX(i)
    const y = nodeY(i)
    if (i === from) d = `M ${x} ${y}`
    else {
      const qy = nodeY(i - 1)
      const my = (qy + y) / 2
      d += ` C ${nodeX(i - 1)} ${my}, ${x} ${my}, ${x} ${y}`
    }
  }
  return d
}
